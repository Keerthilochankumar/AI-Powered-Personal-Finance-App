import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  AI_MODELS,
  affordabilityResultSchema,
  calculateHealthScore,
  calculatePaycheckSplit,
  calculateSafeToSpend,
  dashboardResponseSchema,
  detectRecurringSubscriptions,
} from '@nemo/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../index.js';
import {
  chatWithNemo,
  generateInsights,
  parseVoiceOnboarding,
  simulateAffordability,
} from '../services/gemini.js';
import type { UserFinancialContext } from '../services/userContext.js';

function makeMockContext(overrides: Partial<UserFinancialContext> = {}): UserFinancialContext {
  const safeToSpend = calculateSafeToSpend({
    monthlyIncome: 6250,
    actualExpenses: 3228.07,
    fixedExpenses: 1964.47,
    savingsGoalContribution: 1000,
    daysRemainingInMonth: 12,
    dataSource: 'actual',
  });

  const budgets = [
    {
      id: 'b-shopping',
      userId: 'demo-user-001',
      category: 'shopping',
      monthlyLimit: 320,
      spent: 440.25,
      month: '2026-12',
      bucket: 'wants' as const,
      dataSource: 'actual' as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'b-groceries',
      userId: 'demo-user-001',
      category: 'groceries',
      monthlyLimit: 520,
      spent: 425.55,
      month: '2026-12',
      bucket: 'needs' as const,
      dataSource: 'actual' as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  const healthScore = calculateHealthScore({
    monthlyIncome: 6250,
    monthlyExpenses: 3228.07,
    budgets,
    monthlyDebtPayment: 220,
    currentSavings: 14200,
    hasActualTransactions: true,
    profile: { dataSource: 'actual' },
  });

  return {
    userId: 'demo-user-001',
    month: '2026-12',
    previousMonth: '2026-11',
    profile: {
      id: 'p-1',
      userId: 'demo-user-001',
      displayName: 'Alex',
      currency: 'USD',
      monthlyIncome: 5600,
      fixedExpenses: 1964.47,
      monthlyDebtPayment: 220,
      totalDebt: 6400,
      currentSavings: 14200,
      savingsTargetRate: 0.25,
      paydayDayOfMonth: 1,
      riskTolerance: 'balanced',
      primaryGoal: 'Emergency Fund',
      onboardingCompleted: true,
      dataSource: 'actual',
      updatedAt: new Date().toISOString(),
    },
    hasActualTransactions: true,
    monthTransactions: [],
    previousMonthTransactions: [],
    recentTransactions: [],
    budgets,
    remainingBudgets: [
      {
        category: 'shopping',
        monthlyLimit: 320,
        spent: 440.25,
        remaining: -120.25,
        utilizationPct: 137.58,
        isOverBudget: true,
      },
      {
        category: 'groceries',
        monthlyLimit: 520,
        spent: 425.55,
        remaining: 94.45,
        utilizationPct: 81.84,
        isOverBudget: false,
      },
    ],
    goals: [],
    totalMonthlyGoalContribution: 1000,
    actualIncome: 6250,
    actualExpenses: 3228.07,
    monthlyIncomeAmount: 6250,
    monthlyIncomeSource: 'actual',
    monthlyExpensesAmount: 3228.07,
    monthlyExpensesSource: 'actual',
    netCashFlowAmount: 3021.93,
    savingsRate: 48.35,
    netCashFlowSource: 'actual',
    safeToSpend,
    healthScore,
    categorySpend: [
      {
        category: 'housing',
        label: 'Housing',
        color: '#FF6B4A',
        amount: 1650,
        percentage: 51.11,
        budgetLimit: 1700,
        dataSource: 'actual',
      },
      {
        category: 'shopping',
        label: 'Shopping',
        color: '#C084FC',
        amount: 440.25,
        percentage: 13.64,
        budgetLimit: 320,
        dataSource: 'actual',
      },
    ],
    subscriptions: [
      {
        merchant: 'Netflix',
        category: 'subscriptions',
        averageAmount: 15.99,
        annualizedCost: 191.88,
        frequency: 'monthly',
        occurrences: 2,
        lastChargedDate: '2026-12-04',
        nextEstimatedDate: '2027-01-04',
        dataSource: 'actual',
      },
      {
        merchant: 'Equinox Local Gym',
        category: 'subscriptions',
        averageAmount: 49,
        annualizedCost: 588,
        frequency: 'monthly',
        occurrences: 2,
        lastChargedDate: '2026-12-01',
        nextEstimatedDate: '2027-01-01',
        dataSource: 'actual',
      },
    ],
    monthlySubscriptionTotal: 64.99,
    mood: 'thinking',
    ...overrides,
  };
}

describe('Approved Gemini Models policy', () => {
  it('uses only approved current Gemini models', () => {
    expect(AI_MODELS.reasoning).toBe('gemini-4-hydrogen');
    expect(AI_MODELS.stt).toBe('gemini-transcribe-1');
    expect(AI_MODELS.tts).toBe('gemini-3.8-flash-lite-tts');
  });
});

describe('@nemo/shared deterministic calculators', () => {
  it('calculates Safe-to-Spend respecting fixed expense floor', () => {
    const res = calculateSafeToSpend({
      monthlyIncome: 5000,
      actualExpenses: 1200,
      fixedExpenses: 2000,
      savingsGoalContribution: 500,
      daysRemainingInMonth: 10,
      dataSource: 'actual',
    });
    expect(res.amount).toBe(2500);
    expect(res.dailyAllowance).toBe(250);
    expect(res.projectedEndOfMonthBalance).toBe(3300);
    expect(res.dataSource).toBe('actual');
  });

  it('calculates Financial Health Score with valid bounds and sub-scores', () => {
    const score = calculateHealthScore({
      monthlyIncome: 6000,
      monthlyExpenses: 3500,
      budgets: [
        { monthlyLimit: 1000, spent: 800 },
        { monthlyLimit: 500, spent: 600 },
      ],
      monthlyDebtPayment: 200,
      currentSavings: 21000,
      hasActualTransactions: true,
    });
    expect(score.overall).toBeGreaterThanOrEqual(0);
    expect(score.overall).toBeLessThanOrEqual(100);
    expect(score.budgetAdherence.valueLabel).toBe('1/2 on track');
    expect(score.emergencyRunway.score).toBe(100);
    expect(score.dataSource).toBe('actual');
  });

  it('detects recurring monthly subscriptions across two months', () => {
    const subs = detectRecurringSubscriptions([
      {
        merchant: 'Netflix',
        amount: 15.99,
        category: 'subscriptions',
        date: '2026-11-04',
        type: 'expense',
        isRecurring: true,
        dataSource: 'actual',
      },
      {
        merchant: 'Netflix',
        amount: 15.99,
        category: 'subscriptions',
        date: '2026-12-04',
        type: 'expense',
        isRecurring: true,
        dataSource: 'actual',
      },
      {
        merchant: 'One-Off Cafe',
        amount: 6.5,
        category: 'dining',
        date: '2026-12-10',
        type: 'expense',
        isRecurring: false,
        dataSource: 'actual',
      },
    ]);
    expect(subs).toHaveLength(1);
    expect(subs[0].merchant).toBe('Netflix');
    expect(subs[0].frequency).toBe('monthly');
    expect(subs[0].annualizedCost).toBe(191.88);
    expect(subs[0].occurrences).toBe(2);
  });

  it('calculates 50/30/20 paycheck split accurately', () => {
    const split = calculatePaycheckSplit(6000, 50, 30, 20);
    expect(split.needsAmount).toBe(3000);
    expect(split.wantsAmount).toBe(1800);
    expect(split.savingsAmount).toBe(1200);
    expect(split.categoryAllocations.length).toBeGreaterThan(0);
  });
});

describe('Grounded deterministic AI fallbacks (when GEMINI_API_KEY is unset)', () => {
  const prevKey = process.env.GEMINI_API_KEY;

  beforeAll(() => {
    delete process.env.GEMINI_API_KEY;
  });

  afterAll(() => {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  });

  it('answers subscription questions with exact DB totals', async () => {
    const ctx = makeMockContext();
    const res = await chatWithNemo(ctx, [], 'How much am I spending on subscriptions?');
    expect(res.isFallback).toBe(true);
    expect(res.reply).toContain('$64.99');
    expect(res.reply).toContain('Netflix');
    expect(res.highlightMetric?.value).toBe('$64.99/mo');
  });

  it('generates grounded insights including over-budget alert', async () => {
    const ctx = makeMockContext();
    const insights = await generateInsights(ctx);
    expect(insights.some((i) => i.type === 'alert' && i.title.toLowerCase().includes('shopping'))).toBe(true);
    expect(insights.some((i) => i.id === 'insight-subscriptions')).toBe(true);
  });

  it('simulates affordability deterministically with verdict and goal delay', async () => {
    const ctx = makeMockContext();
    const safeRes = await simulateAffordability(ctx, {
      itemName: 'Sony Headphones',
      price: 200,
      category: 'shopping',
      paymentType: 'one_time',
    });
    expect(affordabilityResultSchema.parse(safeRes).verdict).toBe('safe');
    expect(safeRes.safeToSpendAfter).toBeCloseTo(safeRes.safeToSpendBefore - 200, 2);
    expect(safeRes.goalDelayMonths).toBeCloseTo(0.2, 2);

    const stretchRes = await simulateAffordability(ctx, {
      itemName: 'Luxury Watch',
      price: 5000,
      category: 'shopping',
      paymentType: 'one_time',
    });
    expect(stretchRes.verdict).toBe('stretch');
    expect(stretchRes.mood).toBe('concerned');
  });

  it('parses voice onboarding transcript deterministically in fallback mode', async () => {
    const res = await parseVoiceOnboarding(
      'My name is Jamie, I earn $5,200 a month, rent is $1,600, and I have $8,000 in savings.',
    );
    expect(res.extractedProfile.displayName).toBe('Jamie');
    expect(res.extractedProfile.monthlyIncome).toBe(5200);
    expect(res.extractedProfile.fixedExpenses).toBe(1600);
    expect(res.extractedProfile.currentSavings).toBe(8000);
    expect(res.missingFields).toHaveLength(0);
  });
});

describe('Live API + Neon Serverless Postgres smoke checks', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('GET /api/health reports DB connected and approved AI models', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      dbConnected: boolean;
      aiModels: Record<string, string>;
    };
    expect(body.status).toBe('ok');
    expect(body.dbConnected).toBe(true);
    expect(body.aiModels.reasoning).toBe('gemini-4-hydrogen');
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await fetch(`${baseUrl}/api/dashboard`);
    expect(res.status).toBe(401);
  });

  it('GET /api/dashboard returns valid seeded demo data via X-Demo-User: true', async () => {
    const res = await fetch(`${baseUrl}/api/dashboard`, {
      headers: { 'X-Demo-User': 'true' },
    });
    expect(res.status).toBe(200);
    const raw = await res.json();
    const parsed = dashboardResponseSchema.parse(raw);

    expect(parsed.hasActualTransactions).toBe(true);
    expect(parsed.profile?.displayName).toBe('Alex');
    expect(parsed.monthlyIncome.amount).toBe(6250);
    expect(parsed.subscriptions.length).toBeGreaterThanOrEqual(4);
    expect(parsed.goals.length).toBeGreaterThanOrEqual(3);
    expect(parsed.insights.some((i) => i.type === 'alert')).toBe(true);
  });

  it('POST /api/simulator/affordability returns valid AffordabilityResult from live DB context', async () => {
    const res = await fetch(`${baseUrl}/api/simulator/affordability`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Demo-User': 'true',
      },
      body: JSON.stringify({
        itemName: 'Weekend Getaway',
        price: 400,
        category: 'travel',
        paymentType: 'one_time',
      }),
    });
    expect(res.status).toBe(200);
    const parsed = affordabilityResultSchema.parse(await res.json());
    expect(parsed.itemName).toBe('Weekend Getaway');
    expect(parsed.safeToSpendAfter).toBeCloseTo(parsed.safeToSpendBefore - 400, 2);
  });

  it('reads seeded transactions, budgets, goals, chat conversations, and notification prefs', async () => {
    const headers = { 'X-Demo-User': 'true' };
    const [txRes, budRes, goalRes, convRes, notifRes] = await Promise.all([
      fetch(`${baseUrl}/api/transactions`, { headers }),
      fetch(`${baseUrl}/api/budgets`, { headers }),
      fetch(`${baseUrl}/api/goals`, { headers }),
      fetch(`${baseUrl}/api/chat/conversations`, { headers }),
      fetch(`${baseUrl}/api/notifications/preferences`, { headers }),
    ]);

    expect(txRes.status).toBe(200);
    expect(budRes.status).toBe(200);
    expect(goalRes.status).toBe(200);
    expect(convRes.status).toBe(200);
    expect(notifRes.status).toBe(200);

    const txBody = (await txRes.json()) as { transactions: unknown[]; total: number };
    const convBody = (await convRes.json()) as { conversations: { id: string }[] };
    expect(txBody.total).toBeGreaterThan(20);
    expect(convBody.conversations.length).toBeGreaterThanOrEqual(1);
  });
});
