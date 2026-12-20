import {
  buildCategorySpendMap,
  calculateHealthScore,
  calculateSafeToSpend,
  detectRecurringSubscriptions,
  type Budget,
  type CategorySpendItem,
  type ChatMessage,
  type Conversation,
  type DataSource,
  type FinancialProfile,
  type HealthScoreBreakdown,
  type NemoMood,
  type NotificationPreferences,
  type SafeToSpend,
  type SavingsGoal,
  type SubscriptionItem,
  type Transaction,
} from '@nemo/shared';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  budgets,
  financialProfiles,
  savingsGoals,
  transactions,
  type BudgetRow,
  type ConversationRow,
  type FinancialProfileRow,
  type MessageRow,
  type NotificationPreferencesRow,
  type SavingsGoalRow,
  type TransactionRow,
} from '../db/schema.js';

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

// ── Date Helpers ─────────────────────────────────────────────────────────────

export function getCurrentMonth(reference = new Date()): string {
  const year = reference.getUTCFullYear();
  const month = String(reference.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getPreviousMonth(month: string): string {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const prev = new Date(Date.UTC(year, monthIdx - 1, 1));
  return `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function getMonthDateBounds(month: string): { start: string; end: string } {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const lastDay = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
  return {
    start: `${month}-01`,
    end: `${month}-${String(lastDay).padStart(2, '0')}`,
  };
}

// ── Row-to-DTO Mappers ───────────────────────────────────────────────────────

function asDataSource(value: string): DataSource {
  return value === 'actual' ? 'actual' : 'estimated';
}

function asRiskTolerance(value: string): 'conservative' | 'balanced' | 'growth' {
  if (value === 'conservative' || value === 'growth') return value;
  return 'balanced';
}

function asBucket(value: string): 'needs' | 'wants' | 'savings' {
  if (value === 'needs' || value === 'savings') return value;
  return 'wants';
}

function asTxSource(
  value: string,
): 'manual' | 'statement' | 'receipt' | 'voice' | 'recurring' {
  if (
    value === 'statement' ||
    value === 'receipt' ||
    value === 'voice' ||
    value === 'recurring'
  ) {
    return value;
  }
  return 'manual';
}

function asMood(value: string | null): NemoMood | null {
  if (
    value === 'waving' ||
    value === 'happy' ||
    value === 'thinking' ||
    value === 'listening' ||
    value === 'celebrating' ||
    value === 'concerned'
  ) {
    return value;
  }
  return null;
}

export function mapProfileRow(row: FinancialProfileRow): FinancialProfile {
  return {
    id: row.id,
    userId: row.userId,
    displayName: row.displayName,
    currency: row.currency,
    monthlyIncome: row.monthlyIncome,
    fixedExpenses: row.fixedExpenses,
    monthlyDebtPayment: row.monthlyDebtPayment,
    totalDebt: row.totalDebt,
    currentSavings: row.currentSavings,
    savingsTargetRate: row.savingsTargetRate,
    paydayDayOfMonth: row.paydayDayOfMonth,
    riskTolerance: asRiskTolerance(row.riskTolerance),
    primaryGoal: row.primaryGoal ?? null,
    onboardingCompleted: row.onboardingCompleted,
    dataSource: asDataSource(row.dataSource),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapTransactionRow(row: TransactionRow): Transaction {
  return {
    id: row.id,
    userId: row.userId,
    type: row.type === 'income' ? 'income' : 'expense',
    amount: row.amount,
    category: row.category,
    merchant: row.merchant,
    description: row.description ?? null,
    date: row.date,
    source: asTxSource(row.source),
    dataSource: asDataSource(row.dataSource),
    isRecurring: row.isRecurring,
    notes: row.notes ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapBudgetRow(row: BudgetRow, spent = 0): Budget {
  return {
    id: row.id,
    userId: row.userId,
    category: row.category,
    monthlyLimit: row.monthlyLimit,
    spent: round2(Math.max(0, spent)),
    month: row.month,
    bucket: asBucket(row.bucket),
    dataSource: asDataSource(row.dataSource),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapGoalRow(row: SavingsGoalRow): SavingsGoal {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    targetAmount: row.targetAmount,
    currentAmount: row.currentAmount,
    targetDate: row.targetDate ?? null,
    monthlyContribution: row.monthlyContribution,
    category: row.category,
    icon: row.icon,
    color: row.color,
    dataSource: asDataSource(row.dataSource),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapConversationRow(row: ConversationRow): Conversation {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapMessageRow(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    conversationId: row.conversationId,
    userId: row.userId,
    role: row.role === 'assistant' ? 'assistant' : 'user',
    content: row.content,
    mood: asMood(row.mood),
    citedDataSource: row.citedDataSource ? asDataSource(row.citedDataSource) : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function mapNotificationPrefsRow(
  row: NotificationPreferencesRow,
): NotificationPreferences {
  return {
    userId: row.userId,
    billReminders: row.billReminders,
    budgetAlerts: row.budgetAlerts,
    weeklyDigest: row.weeklyDigest,
    goalMilestones: row.goalMilestones,
    safeToSpendAlerts: row.safeToSpendAlerts,
    quietHoursStart: row.quietHoursStart,
    quietHoursEnd: row.quietHoursEnd,
    updatedAt: row.updatedAt.toISOString(),
  };
}

// ── Full User Financial Context ──────────────────────────────────────────────

export interface BudgetRemainingSummary {
  category: string;
  monthlyLimit: number;
  spent: number;
  remaining: number;
  utilizationPct: number;
  isOverBudget: boolean;
}

export interface UserFinancialContext {
  userId: string;
  month: string;
  previousMonth: string;
  profile: FinancialProfile | null;
  hasActualTransactions: boolean;
  monthTransactions: Transaction[];
  previousMonthTransactions: Transaction[];
  recentTransactions: Transaction[];
  budgets: Budget[];
  remainingBudgets: BudgetRemainingSummary[];
  goals: SavingsGoal[];
  totalMonthlyGoalContribution: number;
  actualIncome: number;
  actualExpenses: number;
  monthlyIncomeAmount: number;
  monthlyIncomeSource: DataSource;
  monthlyExpensesAmount: number;
  monthlyExpensesSource: DataSource;
  netCashFlowAmount: number;
  savingsRate: number;
  netCashFlowSource: DataSource;
  safeToSpend: SafeToSpend;
  healthScore: HealthScoreBreakdown;
  categorySpend: CategorySpendItem[];
  subscriptions: SubscriptionItem[];
  monthlySubscriptionTotal: number;
  mood: NemoMood;
}

export function deriveNemoMood(params: {
  hasActualTransactions: boolean;
  netCashFlow: number;
  savingsRate: number;
  healthScore: number;
  overBudgetCount: number;
  safeToSpend: number;
}): NemoMood {
  if (!params.hasActualTransactions) return 'waving';
  if (params.netCashFlow < 0 || params.safeToSpend < 0) return 'concerned';
  if (params.overBudgetCount >= 2) return 'concerned';
  if (params.healthScore >= 85 && params.savingsRate >= 25 && params.overBudgetCount === 0) {
    return 'celebrating';
  }
  if (params.overBudgetCount === 1) return 'thinking';
  return 'happy';
}

export async function buildUserFinancialContext(
  userId: string,
  targetMonth?: string,
): Promise<UserFinancialContext> {
  const month = targetMonth ?? getCurrentMonth();
  const previousMonth = getPreviousMonth(month);
  const prevBounds = getMonthDateBounds(previousMonth);
  const currBounds = getMonthDateBounds(month);

  const [profileRows, txRows, budgetRows, goalRows] = await Promise.all([
    db
      .select()
      .from(financialProfiles)
      .where(eq(financialProfiles.userId, userId))
      .limit(1),
    db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          gte(transactions.date, prevBounds.start),
          lte(transactions.date, currBounds.end),
        ),
      )
      .orderBy(desc(transactions.date), desc(transactions.createdAt)),
    db
      .select()
      .from(budgets)
      .where(and(eq(budgets.userId, userId), eq(budgets.month, month))),
    db
      .select()
      .from(savingsGoals)
      .where(eq(savingsGoals.userId, userId))
      .orderBy(desc(savingsGoals.createdAt)),
  ]);

  const profile = profileRows[0] ? mapProfileRow(profileRows[0]) : null;
  const allRecentTx = txRows.map(mapTransactionRow);

  const monthTransactions = allRecentTx.filter((t) => t.date.startsWith(month));
  const previousMonthTransactions = allRecentTx.filter((t) =>
    t.date.startsWith(previousMonth),
  );

  const monthIncomeTx = monthTransactions.filter((t) => t.type === 'income');
  const monthExpenseTx = monthTransactions.filter((t) => t.type === 'expense');

  const actualIncome = round2(monthIncomeTx.reduce((sum, t) => sum + t.amount, 0));
  const actualExpenses = round2(monthExpenseTx.reduce((sum, t) => sum + t.amount, 0));

  const hasActualIncome = monthIncomeTx.length > 0;
  const hasActualExpenses = monthExpenseTx.length > 0;
  const hasActualTransactions = monthTransactions.length > 0;

  const monthlyIncomeAmount = hasActualIncome
    ? actualIncome
    : round2(profile?.monthlyIncome ?? 0);
  const monthlyIncomeSource: DataSource = hasActualIncome
    ? monthIncomeTx.every((t) => t.dataSource === 'actual')
      ? 'actual'
      : 'estimated'
    : 'estimated';

  const monthlyExpensesAmount = hasActualExpenses
    ? actualExpenses
    : round2(profile?.fixedExpenses ?? 0);
  const monthlyExpensesSource: DataSource = hasActualExpenses
    ? monthExpenseTx.every((t) => t.dataSource === 'actual')
      ? 'actual'
      : 'estimated'
    : 'estimated';

  const netCashFlowAmount = round2(monthlyIncomeAmount - monthlyExpensesAmount);
  const savingsRate =
    monthlyIncomeAmount > 0
      ? round2((netCashFlowAmount / monthlyIncomeAmount) * 100)
      : 0;
  const netCashFlowSource: DataSource =
    monthlyIncomeSource === 'actual' && monthlyExpensesSource === 'actual'
      ? 'actual'
      : 'estimated';

  // Category spend totals for target month
  const spendByCategory = new Map<string, number>();
  for (const tx of monthExpenseTx) {
    const key = tx.category.trim().toLowerCase();
    spendByCategory.set(key, round2((spendByCategory.get(key) ?? 0) + tx.amount));
  }

  const mappedBudgets = budgetRows.map((row) =>
    mapBudgetRow(row, spendByCategory.get(row.category.trim().toLowerCase()) ?? 0),
  );

  const remainingBudgets: BudgetRemainingSummary[] = mappedBudgets.map((b) => {
    const remaining = round2(b.monthlyLimit - b.spent);
    const utilizationPct =
      b.monthlyLimit > 0 ? round2((b.spent / b.monthlyLimit) * 100) : 0;
    return {
      category: b.category,
      monthlyLimit: b.monthlyLimit,
      spent: b.spent,
      remaining,
      utilizationPct,
      isOverBudget: b.spent > b.monthlyLimit,
    };
  });

  const goals = goalRows.map(mapGoalRow);
  const totalMonthlyGoalContribution = round2(
    goals.reduce((sum, g) => sum + g.monthlyContribution, 0),
  );

  const safeToSpend = calculateSafeToSpend({
    monthlyIncome: monthlyIncomeAmount,
    actualExpenses: monthlyExpensesAmount,
    fixedExpenses: profile?.fixedExpenses ?? 0,
    savingsGoalContribution: totalMonthlyGoalContribution,
    dataSource: netCashFlowSource,
  });

  const healthScore = calculateHealthScore({
    monthlyIncome: monthlyIncomeAmount,
    monthlyExpenses: monthlyExpensesAmount,
    budgets: mappedBudgets,
    monthlyDebtPayment: profile?.monthlyDebtPayment ?? 0,
    currentSavings: profile?.currentSavings ?? 0,
    hasActualTransactions,
    profile,
  });

  const categorySpend = buildCategorySpendMap(monthTransactions, mappedBudgets);
  const subscriptions = detectRecurringSubscriptions(allRecentTx);
  const monthlySubscriptionTotal = round2(
    subscriptions.reduce((sum, s) => {
      if (s.frequency === 'weekly') return sum + s.averageAmount * (52 / 12);
      if (s.frequency === 'yearly') return sum + s.averageAmount / 12;
      return sum + s.averageAmount;
    }, 0),
  );

  const overBudgetCount = remainingBudgets.filter((b) => b.isOverBudget).length;
  const mood = deriveNemoMood({
    hasActualTransactions,
    netCashFlow: netCashFlowAmount,
    savingsRate,
    healthScore: healthScore.overall,
    overBudgetCount,
    safeToSpend: safeToSpend.amount,
  });

  return {
    userId,
    month,
    previousMonth,
    profile,
    hasActualTransactions,
    monthTransactions,
    previousMonthTransactions,
    recentTransactions: monthTransactions.slice(0, 15),
    budgets: mappedBudgets,
    remainingBudgets,
    goals,
    totalMonthlyGoalContribution,
    actualIncome,
    actualExpenses,
    monthlyIncomeAmount,
    monthlyIncomeSource,
    monthlyExpensesAmount,
    monthlyExpensesSource,
    netCashFlowAmount,
    savingsRate,
    netCashFlowSource,
    safeToSpend,
    healthScore,
    categorySpend,
    subscriptions,
    monthlySubscriptionTotal,
    mood,
  };
}

export function formatContextForPrompt(ctx: UserFinancialContext): string {
  const topCategories = ctx.categorySpend
    .slice(0, 6)
    .map(
      (c) =>
        `  - ${c.label}: $${c.amount.toFixed(2)} (${c.percentage.toFixed(1)}%)${c.budgetLimit ? ` / budget $${c.budgetLimit.toFixed(2)}` : ''} [${c.dataSource}]`,
    )
    .join('\n');

  const budgetLines = ctx.remainingBudgets
    .map(
      (b) =>
        `  - ${b.category}: spent $${b.spent.toFixed(2)} of $${b.monthlyLimit.toFixed(2)} (${b.remaining >= 0 ? `$${b.remaining.toFixed(2)} left` : `$${Math.abs(b.remaining).toFixed(2)} OVER`})`,
    )
    .join('\n');

  const subLines = ctx.subscriptions
    .map(
      (s) =>
        `  - ${s.merchant}: $${s.averageAmount.toFixed(2)}/${s.frequency} ($${s.annualizedCost.toFixed(2)}/yr) [${s.dataSource}]`,
    )
    .join('\n');

  const goalLines = ctx.goals
    .map(
      (g) =>
        `  - ${g.title}: $${g.currentAmount.toFixed(2)} / $${g.targetAmount.toFixed(2)} ($${g.monthlyContribution.toFixed(2)}/mo)`,
    )
    .join('\n');

  return [
    `USER FINANCIAL SNAPSHOT — Month: ${ctx.month}`,
    `User: ${ctx.profile?.displayName ?? 'Friend'} | Currency: ${ctx.profile?.currency ?? 'USD'}`,
    `Monthly Income: $${ctx.monthlyIncomeAmount.toFixed(2)} [${ctx.monthlyIncomeSource}]`,
    `Monthly Expenses: $${ctx.monthlyExpensesAmount.toFixed(2)} [${ctx.monthlyExpensesSource}]`,
    `Net Cash Flow: $${ctx.netCashFlowAmount.toFixed(2)} (Savings Rate: ${ctx.savingsRate.toFixed(1)}%) [${ctx.netCashFlowSource}]`,
    `Safe-to-Spend Remaining: $${ctx.safeToSpend.amount.toFixed(2)} ($${ctx.safeToSpend.dailyAllowance.toFixed(2)}/day for ${ctx.safeToSpend.daysRemainingInMonth} days) [${ctx.safeToSpend.dataSource}]`,
    `Financial Health Score: ${ctx.healthScore.overall}/100 (Grade ${ctx.healthScore.grade}) [${ctx.healthScore.dataSource}]`,
    `  - Savings Rate: ${ctx.healthScore.savingsRate.valueLabel} (${ctx.healthScore.savingsRate.score}/100)`,
    `  - Budget Adherence: ${ctx.healthScore.budgetAdherence.valueLabel} (${ctx.healthScore.budgetAdherence.score}/100)`,
    `  - Debt Ratio: ${ctx.healthScore.debtRatio.valueLabel} (${ctx.healthScore.debtRatio.score}/100)`,
    `  - Emergency Runway: ${ctx.healthScore.emergencyRunway.valueLabel} (${ctx.healthScore.emergencyRunway.score}/100)`,
    `Current Savings: $${(ctx.profile?.currentSavings ?? 0).toFixed(2)} | Total Debt: $${(ctx.profile?.totalDebt ?? 0).toFixed(2)} | Monthly Debt Payment: $${(ctx.profile?.monthlyDebtPayment ?? 0).toFixed(2)}`,
    `Monthly Goal Commitments: $${ctx.totalMonthlyGoalContribution.toFixed(2)}`,
    `Recurring Subscriptions (~$${ctx.monthlySubscriptionTotal.toFixed(2)}/mo):`,
    subLines || '  (none detected)',
    `Category Spend:`,
    topCategories || '  (no transactions recorded this month)',
    `Budgets:`,
    budgetLines || '  (no budgets configured)',
    `Savings Goals:`,
    goalLines || '  (no savings goals yet)',
  ].join('\n');
}
