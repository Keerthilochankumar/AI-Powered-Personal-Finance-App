import { getCategoryMeta } from './categories.js';
import type {
  Budget,
  CategorySpendItem,
  DataSource,
  FinancialProfile,
  HealthScoreBreakdown,
  PaycheckSplit,
  SafeToSpend,
  SubscriptionItem,
  Transaction,
} from './schemas.js';

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
const clamp = (n: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, n));

function scoreToStatus(
  score: number,
): 'excellent' | 'good' | 'fair' | 'needs_attention' {
  if (score >= 85) return 'excellent';
  if (score >= 70) return 'good';
  if (score >= 50) return 'fair';
  return 'needs_attention';
}

function scoreToGrade(score: number): 'A' | 'B' | 'C' | 'D' | 'F' {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

// ── Safe To Spend ────────────────────────────────────────────────────────────

export interface SafeToSpendInput {
  monthlyIncome: number;
  actualExpenses: number;
  fixedExpenses?: number;
  savingsGoalContribution?: number;
  daysRemainingInMonth?: number;
  dataSource?: DataSource;
}

export function calculateSafeToSpend(input: SafeToSpendInput): SafeToSpend {
  const daysRemaining = Math.max(
    1,
    input.daysRemainingInMonth ?? getDaysRemainingInMonth(),
  );
  const committedSavings = Math.max(0, input.savingsGoalContribution ?? 0);
  const fixedBaseline = Math.max(0, input.fixedExpenses ?? 0);

  // Use whichever is higher between recorded expenses and fixed expense baseline
  // so Safe-to-Spend never overstates liquidity before bills clear.
  const effectiveObligations =
    input.actualExpenses >= fixedBaseline ? input.actualExpenses : fixedBaseline;

  const remaining = input.monthlyIncome - effectiveObligations - committedSavings;
  const dailyAllowance = remaining / daysRemaining;
  const dataSource: DataSource =
    input.dataSource ?? (input.actualExpenses > 0 ? 'actual' : 'estimated');

  return {
    amount: round2(remaining),
    dailyAllowance: round2(dailyAllowance),
    daysRemainingInMonth: daysRemaining,
    projectedEndOfMonthBalance: round2(
      input.monthlyIncome - input.actualExpenses - committedSavings,
    ),
    dataSource,
  };
}

export function getDaysRemainingInMonth(referenceDate = new Date()): number {
  const year = referenceDate.getUTCFullYear();
  const month = referenceDate.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const currentDay = referenceDate.getUTCDate();
  return Math.max(1, daysInMonth - currentDay + 1);
}

// ── Health Score (0-100) ─────────────────────────────────────────────────────

export interface HealthScoreInput {
  monthlyIncome: number;
  monthlyExpenses: number;
  budgets: Pick<Budget, 'monthlyLimit' | 'spent'>[];
  monthlyDebtPayment: number;
  currentSavings: number;
  hasActualTransactions: boolean;
  profile?: Pick<FinancialProfile, 'dataSource'> | null;
}

export function calculateHealthScore(
  input: HealthScoreInput,
): HealthScoreBreakdown {
  const overallSource: DataSource = input.hasActualTransactions
    ? 'actual'
    : input.profile?.dataSource ?? 'estimated';

  const income = Math.max(0, input.monthlyIncome);
  const expenses = Math.max(0, input.monthlyExpenses);

  // 1. Savings Rate (30% weight) — target >= 20% = 100
  const savingsRateRatio = income > 0 ? (income - expenses) / income : 0;
  const savingsScore =
    income > 0 ? clamp(Math.round((savingsRateRatio / 0.25) * 100), 0, 100) : 0;

  // 2. Budget Adherence (25% weight) — % of budgets within limit
  let budgetScore = 75;
  let budgetValueLabel = 'No budgets set';
  if (input.budgets.length > 0) {
    const ratios = input.budgets.map((b) => {
      if (b.monthlyLimit <= 0) return 100;
      const pct = b.spent / b.monthlyLimit;
      if (pct <= 1) return 100;
      return clamp(Math.round(100 - (pct - 1) * 150), 0, 100);
    });
    budgetScore = Math.round(
      ratios.reduce((sum, r) => sum + r, 0) / ratios.length,
    );
    const onTrackCount = input.budgets.filter(
      (b) => b.spent <= b.monthlyLimit,
    ).length;
    budgetValueLabel = `${onTrackCount}/${input.budgets.length} on track`;
  }

  // 3. Debt-to-Income Ratio (20% weight) — <= 10% = 100, >= 50% = 0
  const debtRatio = income > 0 ? input.monthlyDebtPayment / income : 0;
  const debtScore =
    income > 0
      ? clamp(Math.round(100 - Math.max(0, debtRatio - 0.05) * 222), 0, 100)
      : input.monthlyDebtPayment === 0
        ? 80
        : 30;

  // 4. Emergency Runway (25% weight) — 6+ months = 100
  const monthlyBurn = expenses > 0 ? expenses : Math.max(1, income * 0.7);
  const runwayMonths = input.currentSavings / monthlyBurn;
  const runwayScore = clamp(Math.round((runwayMonths / 6) * 100), 0, 100);

  const overall = clamp(
    Math.round(
      savingsScore * 0.3 +
        budgetScore * 0.25 +
        debtScore * 0.2 +
        runwayScore * 0.25,
    ),
    0,
    100,
  );

  return {
    overall,
    grade: scoreToGrade(overall),
    savingsRate: {
      score: savingsScore,
      label: 'Savings Rate',
      valueLabel: `${round2(savingsRateRatio * 100)}%`,
      status: scoreToStatus(savingsScore),
      dataSource: overallSource,
    },
    budgetAdherence: {
      score: budgetScore,
      label: 'Budget Adherence',
      valueLabel: budgetValueLabel,
      status: scoreToStatus(budgetScore),
      dataSource: input.budgets.length > 0 ? overallSource : 'estimated',
    },
    debtRatio: {
      score: debtScore,
      label: 'Debt Ratio',
      valueLabel: `${round2(debtRatio * 100)}% DTI`,
      status: scoreToStatus(debtScore),
      dataSource: input.profile?.dataSource ?? overallSource,
    },
    emergencyRunway: {
      score: runwayScore,
      label: 'Emergency Runway',
      valueLabel: `${round2(runwayMonths)} mo`,
      status: scoreToStatus(runwayScore),
      dataSource: input.profile?.dataSource ?? overallSource,
    },
    dataSource: overallSource,
  };
}

// ── Recurring Subscriptions Detector ─────────────────────────────────────────

export function detectRecurringSubscriptions(
  transactions: Pick<
    Transaction,
    'merchant' | 'amount' | 'category' | 'date' | 'type' | 'isRecurring' | 'dataSource'
  >[],
): SubscriptionItem[] {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const groups = new Map<string, typeof expenses>();

  for (const tx of expenses) {
    const key = tx.merchant.trim().toLowerCase().replace(/\s+/g, ' ');
    const list = groups.get(key) ?? [];
    list.push(tx);
    groups.set(key, list);
  }

  const results: SubscriptionItem[] = [];

  for (const [, list] of groups.entries()) {
    const sorted = [...list].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
    );
    const flagged = sorted.some(
      (t) => t.isRecurring || t.category.toLowerCase() === 'subscriptions',
    );
    if (sorted.length < 2 && !flagged) continue;

    const avg =
      sorted.reduce((sum, t) => sum + t.amount, 0) / sorted.length;

    // Infer frequency from average day gap between charges
    let frequency: 'weekly' | 'monthly' | 'yearly' = 'monthly';
    if (sorted.length >= 2) {
      let totalGapDays = 0;
      for (let i = 1; i < sorted.length; i++) {
        const diffMs =
          new Date(sorted[i].date).getTime() -
          new Date(sorted[i - 1].date).getTime();
        totalGapDays += Math.abs(diffMs) / (1000 * 60 * 60 * 24);
      }
      const avgGap = totalGapDays / (sorted.length - 1);
      if (avgGap <= 10) frequency = 'weekly';
      else if (avgGap >= 300) frequency = 'yearly';
      else frequency = 'monthly';
    }

    const latest = sorted[sorted.length - 1];
    const nextDate = new Date(latest.date);
    if (Number.isNaN(nextDate.getTime())) continue;

    if (frequency === 'weekly') nextDate.setUTCDate(nextDate.getUTCDate() + 7);
    else if (frequency === 'yearly')
      nextDate.setUTCFullYear(nextDate.getUTCFullYear() + 1);
    else nextDate.setUTCMonth(nextDate.getUTCMonth() + 1);

    const multiplier =
      frequency === 'weekly' ? 52 : frequency === 'yearly' ? 1 : 12;

    results.push({
      merchant: latest.merchant,
      category: latest.category,
      averageAmount: round2(avg),
      annualizedCost: round2(avg * multiplier),
      frequency,
      occurrences: sorted.length,
      lastChargedDate: latest.date.slice(0, 10),
      nextEstimatedDate: nextDate.toISOString().slice(0, 10),
      dataSource: sorted.every((t) => t.dataSource === 'actual')
        ? 'actual'
        : 'estimated',
    });
  }

  return results.sort((a, b) => b.annualizedCost - a.annualizedCost);
}

// ── Paycheck Split (e.g., 50 / 30 / 20) ──────────────────────────────────────

export function calculatePaycheckSplit(
  monthlyIncome: number,
  needsPct = 50,
  wantsPct = 30,
  savingsPct = 20,
): PaycheckSplit {
  const totalPct = needsPct + wantsPct + savingsPct;
  const normNeeds = totalPct > 0 ? (needsPct / totalPct) * 100 : 50;
  const normWants = totalPct > 0 ? (wantsPct / totalPct) * 100 : 30;
  const normSavings = totalPct > 0 ? (savingsPct / totalPct) * 100 : 20;

  const income = Math.max(0, monthlyIncome);
  const needsAmount = round2((income * normNeeds) / 100);
  const wantsAmount = round2((income * normWants) / 100);
  const savingsAmount = round2((income * normSavings) / 100);

  return {
    monthlyIncome: round2(income),
    needsPct: round2(normNeeds),
    wantsPct: round2(normWants),
    savingsPct: round2(normSavings),
    needsAmount,
    wantsAmount,
    savingsAmount,
    categoryAllocations: [
      { category: 'housing', bucket: 'needs', amount: round2(needsAmount * 0.55) },
      { category: 'groceries', bucket: 'needs', amount: round2(needsAmount * 0.2) },
      { category: 'utilities', bucket: 'needs', amount: round2(needsAmount * 0.12) },
      { category: 'transportation', bucket: 'needs', amount: round2(needsAmount * 0.08) },
      { category: 'healthcare', bucket: 'needs', amount: round2(needsAmount * 0.05) },
      { category: 'dining', bucket: 'wants', amount: round2(wantsAmount * 0.35) },
      { category: 'shopping', bucket: 'wants', amount: round2(wantsAmount * 0.25) },
      { category: 'entertainment', bucket: 'wants', amount: round2(wantsAmount * 0.2) },
      { category: 'subscriptions', bucket: 'wants', amount: round2(wantsAmount * 0.1) },
      { category: 'travel', bucket: 'wants', amount: round2(wantsAmount * 0.1) },
    ],
    dataSource: 'estimated',
  };
}

// ── Category Spend Map ───────────────────────────────────────────────────────

export function buildCategorySpendMap(
  transactions: Pick<Transaction, 'type' | 'category' | 'amount' | 'dataSource'>[],
  budgets: Pick<Budget, 'category' | 'monthlyLimit'>[] = [],
): CategorySpendItem[] {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const totals = new Map<string, { amount: number; allActual: boolean }>();

  let grandTotal = 0;
  for (const tx of expenses) {
    const key = tx.category.trim().toLowerCase();
    const prev = totals.get(key) ?? { amount: 0, allActual: true };
    totals.set(key, {
      amount: prev.amount + tx.amount,
      allActual: prev.allActual && tx.dataSource === 'actual',
    });
    grandTotal += tx.amount;
  }

  const budgetByCategory = new Map<string, number>();
  for (const b of budgets) {
    budgetByCategory.set(b.category.trim().toLowerCase(), b.monthlyLimit);
  }

  const items: CategorySpendItem[] = [];
  for (const [category, info] of totals.entries()) {
    const meta = getCategoryMeta(category, 'expense');
    items.push({
      category: meta.id,
      label: meta.label,
      color: meta.color,
      amount: round2(info.amount),
      percentage: grandTotal > 0 ? round2((info.amount / grandTotal) * 100) : 0,
      budgetLimit: budgetByCategory.get(category),
      dataSource: info.allActual ? 'actual' : 'estimated',
    });
  }

  return items.sort((a, b) => b.amount - a.amount);
}
