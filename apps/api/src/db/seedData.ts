import { eq } from 'drizzle-orm';
import { db } from './client.js';
import {
  budgets,
  conversations,
  financialProfiles,
  messages,
  notificationPreferences,
  savingsGoals,
  transactions,
  users,
} from './schema.js';

export const DEMO_USER_ID = 'demo-user-001';
export const DEMO_USER_EMAIL = 'demo@nemo.finance';
export const DEMO_USER_NAME = 'Alex Rivera';

function formatMonth(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function getDateInMonth(year: number, monthIndex: number, day: number): string {
  const maxDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(Math.max(1, day), maxDay);
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

function getCurrentAndPrevMonths(reference = new Date()) {
  const currYear = reference.getUTCFullYear();
  const currMonthIdx = reference.getUTCMonth();
  const prevDate = new Date(Date.UTC(currYear, currMonthIdx - 1, 1));
  const prevYear = prevDate.getUTCFullYear();
  const prevMonthIdx = prevDate.getUTCMonth();

  return {
    currentMonth: formatMonth(new Date(Date.UTC(currYear, currMonthIdx, 1))),
    prevMonth: formatMonth(prevDate),
    currYear,
    currMonthIdx,
    prevYear,
    prevMonthIdx,
    todayDay: reference.getUTCDate(),
  };
}

function buildDemoTransactions(reference = new Date()) {
  const { currYear, currMonthIdx, prevYear, prevMonthIdx, todayDay } =
    getCurrentAndPrevMonths(reference);

  const cur = (day: number) => getDateInMonth(currYear, currMonthIdx, Math.min(day, Math.max(1, todayDay)));
  const prev = (day: number) => getDateInMonth(prevYear, prevMonthIdx, day);

  return [
    // ── Current Month Income ───────────────────────────────────────────
    {
      id: 'demo-tx-cur-inc-salary',
      userId: DEMO_USER_ID,
      type: 'income',
      amount: 5600,
      category: 'salary',
      merchant: 'Oceanic Systems Payroll',
      description: 'Monthly salary direct deposit',
      date: cur(1),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: true,
      notes: 'Net take-home pay',
    },
    {
      id: 'demo-tx-cur-inc-freelance',
      userId: DEMO_USER_ID,
      type: 'income',
      amount: 650,
      category: 'freelance',
      merchant: 'Northstar Design Studio',
      description: 'UI architecture consulting sprint',
      date: cur(12),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: false,
      notes: 'Invoice #1042 paid',
    },

    // ── Current Month Fixed & Essential Expenses ───────────────────────
    {
      id: 'demo-tx-cur-exp-rent',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 1650,
      category: 'housing',
      merchant: 'Harborview Apartments',
      description: 'Monthly apartment rent',
      date: cur(2),
      source: 'recurring',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },
    {
      id: 'demo-tx-cur-exp-utilities',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 148.5,
      category: 'utilities',
      merchant: 'Pacific Gas & Electric',
      description: 'Electric and gas bill',
      date: cur(6),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },
    {
      id: 'demo-tx-cur-exp-internet',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 79.0,
      category: 'utilities',
      merchant: 'Sonic Fiber Internet',
      description: 'Gigabit home internet',
      date: cur(9),
      source: 'recurring',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },
    {
      id: 'demo-tx-cur-exp-health',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 95.0,
      category: 'healthcare',
      merchant: 'Bayfront Wellness Clinic',
      description: 'Preventive checkup copay & Rx',
      date: cur(11),
      source: 'receipt',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },

    // ── Current Month Groceries & Dining ───────────────────────────────
    {
      id: 'demo-tx-cur-exp-groc-1',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 164.8,
      category: 'groceries',
      merchant: 'Trader Joe’s',
      description: 'Weekly grocery run',
      date: cur(3),
      source: 'receipt',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },
    {
      id: 'demo-tx-cur-exp-groc-2',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 142.35,
      category: 'groceries',
      merchant: 'Whole Foods Market',
      description: 'Produce and pantry restock',
      date: cur(10),
      source: 'receipt',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },
    {
      id: 'demo-tx-cur-exp-groc-3',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 118.4,
      category: 'groceries',
      merchant: 'Trader Joe’s',
      description: 'Mid-month groceries',
      date: cur(17),
      source: 'manual',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },
    {
      id: 'demo-tx-cur-exp-dine-1',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 68.5,
      category: 'dining',
      merchant: 'Nami Ramen House',
      description: 'Dinner with friends',
      date: cur(5),
      source: 'receipt',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },
    {
      id: 'demo-tx-cur-exp-dine-2',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 54.2,
      category: 'dining',
      merchant: 'Blue Bottle Coffee',
      description: 'Coffee & brunch',
      date: cur(13),
      source: 'manual',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },
    {
      id: 'demo-tx-cur-exp-dine-3',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 82.9,
      category: 'dining',
      merchant: 'Solstice Bistro',
      description: 'Friday night dinner',
      date: cur(18),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },

    // ── Current Month Transportation ───────────────────────────────────
    {
      id: 'demo-tx-cur-exp-trans-1',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 62.4,
      category: 'transportation',
      merchant: 'Shell Station',
      description: 'Fuel refill',
      date: cur(7),
      source: 'receipt',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },
    {
      id: 'demo-tx-cur-exp-trans-2',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 34.8,
      category: 'transportation',
      merchant: 'Uber',
      description: 'Downtown rides',
      date: cur(15),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },

    // ── Current Month Shopping (intentionally over budget!) ────────────
    {
      id: 'demo-tx-cur-exp-shop-1',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 189.0,
      category: 'shopping',
      merchant: 'Uniqlo',
      description: 'Winter jacket & knitwear',
      date: cur(8),
      source: 'receipt',
      dataSource: 'actual',
      isRecurring: false,
      notes: 'Seasonal wardrobe refresh',
    },
    {
      id: 'demo-tx-cur-exp-shop-2',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 156.75,
      category: 'shopping',
      merchant: 'Amazon Marketplace',
      description: 'Desk accessories & home gear',
      date: cur(14),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },
    {
      id: 'demo-tx-cur-exp-shop-3',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 94.5,
      category: 'shopping',
      merchant: 'Target',
      description: 'Household items & gifts',
      date: cur(19),
      source: 'manual',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },

    // ── Current Month Recurring Subscriptions ──────────────────────────
    {
      id: 'demo-tx-cur-sub-netflix',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 15.99,
      category: 'subscriptions',
      merchant: 'Netflix',
      description: 'Standard streaming plan',
      date: cur(4),
      source: 'recurring',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },
    {
      id: 'demo-tx-cur-sub-spotify',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 11.99,
      category: 'subscriptions',
      merchant: 'Spotify',
      description: 'Spotify Individual Premium',
      date: cur(6),
      source: 'recurring',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },
    {
      id: 'demo-tx-cur-sub-icloud',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 9.99,
      category: 'subscriptions',
      merchant: 'iCloud+',
      description: '2TB cloud storage plan',
      date: cur(9),
      source: 'recurring',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },
    {
      id: 'demo-tx-cur-sub-gym',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 49.0,
      category: 'subscriptions',
      merchant: 'Equinox Local Gym',
      description: 'Monthly gym membership',
      date: cur(1),
      source: 'recurring',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },

    // ── Previous Month Income ──────────────────────────────────────────
    {
      id: 'demo-tx-prev-inc-salary',
      userId: DEMO_USER_ID,
      type: 'income',
      amount: 5600,
      category: 'salary',
      merchant: 'Oceanic Systems Payroll',
      description: 'Monthly salary direct deposit',
      date: prev(1),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: true,
      notes: 'Net take-home pay',
    },
    {
      id: 'demo-tx-prev-inc-freelance',
      userId: DEMO_USER_ID,
      type: 'income',
      amount: 450,
      category: 'freelance',
      merchant: 'Northstar Design Studio',
      description: 'Design QA review',
      date: prev(18),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },

    // ── Previous Month Expenses & Matching Recurring Subscriptions ─────
    {
      id: 'demo-tx-prev-exp-rent',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 1650,
      category: 'housing',
      merchant: 'Harborview Apartments',
      description: 'Monthly apartment rent',
      date: prev(2),
      source: 'recurring',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },
    {
      id: 'demo-tx-prev-exp-utilities',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 136.2,
      category: 'utilities',
      merchant: 'Pacific Gas & Electric',
      description: 'Electric and gas bill',
      date: prev(6),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },
    {
      id: 'demo-tx-prev-exp-internet',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 79.0,
      category: 'utilities',
      merchant: 'Sonic Fiber Internet',
      description: 'Gigabit home internet',
      date: prev(9),
      source: 'recurring',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },
    {
      id: 'demo-tx-prev-exp-groc-1',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 215.4,
      category: 'groceries',
      merchant: 'Trader Joe’s',
      description: 'Bi-weekly grocery stockup',
      date: prev(11),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },
    {
      id: 'demo-tx-prev-exp-groc-2',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 189.6,
      category: 'groceries',
      merchant: 'Whole Foods Market',
      description: 'Monthly groceries',
      date: prev(23),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },
    {
      id: 'demo-tx-prev-exp-dine-1',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 124.5,
      category: 'dining',
      merchant: 'Harbor Grill',
      description: 'Weekend dinners',
      date: prev(16),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },
    {
      id: 'demo-tx-prev-exp-trans-1',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 88.2,
      category: 'transportation',
      merchant: 'Shell Station',
      description: 'Fuel & parking',
      date: prev(14),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },
    {
      id: 'demo-tx-prev-exp-shop-1',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 245.0,
      category: 'shopping',
      merchant: 'Amazon Marketplace',
      description: 'Home essentials',
      date: prev(21),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: false,
      notes: null,
    },
    {
      id: 'demo-tx-prev-sub-netflix',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 15.99,
      category: 'subscriptions',
      merchant: 'Netflix',
      description: 'Standard streaming plan',
      date: prev(4),
      source: 'recurring',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },
    {
      id: 'demo-tx-prev-sub-spotify',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 11.99,
      category: 'subscriptions',
      merchant: 'Spotify',
      description: 'Spotify Individual Premium',
      date: prev(6),
      source: 'recurring',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },
    {
      id: 'demo-tx-prev-sub-icloud',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 9.99,
      category: 'subscriptions',
      merchant: 'iCloud+',
      description: '2TB cloud storage plan',
      date: prev(9),
      source: 'recurring',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },
    {
      id: 'demo-tx-prev-sub-gym',
      userId: DEMO_USER_ID,
      type: 'expense',
      amount: 49.0,
      category: 'subscriptions',
      merchant: 'Equinox Local Gym',
      description: 'Monthly gym membership',
      date: prev(1),
      source: 'recurring',
      dataSource: 'actual',
      isRecurring: true,
      notes: null,
    },
  ];
}

function buildDemoBudgets(currentMonth: string) {
  return [
    {
      id: `demo-budget-housing-${currentMonth}`,
      userId: DEMO_USER_ID,
      category: 'housing',
      monthlyLimit: 1700,
      month: currentMonth,
      bucket: 'needs',
      dataSource: 'actual',
    },
    {
      id: `demo-budget-groceries-${currentMonth}`,
      userId: DEMO_USER_ID,
      category: 'groceries',
      monthlyLimit: 520,
      month: currentMonth,
      bucket: 'needs',
      dataSource: 'actual',
    },
    {
      id: `demo-budget-utilities-${currentMonth}`,
      userId: DEMO_USER_ID,
      category: 'utilities',
      monthlyLimit: 260,
      month: currentMonth,
      bucket: 'needs',
      dataSource: 'actual',
    },
    {
      id: `demo-budget-transportation-${currentMonth}`,
      userId: DEMO_USER_ID,
      category: 'transportation',
      monthlyLimit: 180,
      month: currentMonth,
      bucket: 'needs',
      dataSource: 'actual',
    },
    {
      id: `demo-budget-healthcare-${currentMonth}`,
      userId: DEMO_USER_ID,
      category: 'healthcare',
      monthlyLimit: 150,
      month: currentMonth,
      bucket: 'needs',
      dataSource: 'actual',
    },
    {
      id: `demo-budget-dining-${currentMonth}`,
      userId: DEMO_USER_ID,
      category: 'dining',
      monthlyLimit: 280,
      month: currentMonth,
      bucket: 'wants',
      dataSource: 'actual',
    },
    {
      id: `demo-budget-shopping-${currentMonth}`,
      userId: DEMO_USER_ID,
      category: 'shopping',
      monthlyLimit: 320, // Intentionally exceeded ($440.25 spent) so Nemo reacts!
      month: currentMonth,
      bucket: 'wants',
      dataSource: 'actual',
    },
    {
      id: `demo-budget-subscriptions-${currentMonth}`,
      userId: DEMO_USER_ID,
      category: 'subscriptions',
      monthlyLimit: 100,
      month: currentMonth,
      bucket: 'wants',
      dataSource: 'actual',
    },
  ];
}

export async function seedDemoUser(options?: { forceReset?: boolean }): Promise<void> {
  const { currentMonth } = getCurrentAndPrevMonths();

  // Upsert demo user
  await db
    .insert(users)
    .values({
      id: DEMO_USER_ID,
      email: DEMO_USER_EMAIL,
      name: DEMO_USER_NAME,
      isDemo: true,
    })
    .onConflictDoNothing({ target: users.id });

  // Check if profile already exists (if not forceReset, keep user modifications intact)
  const existingProfile = await db
    .select({ id: financialProfiles.id })
    .from(financialProfiles)
    .where(eq(financialProfiles.userId, DEMO_USER_ID))
    .limit(1);

  if (existingProfile.length > 0 && !options?.forceReset) {
    return;
  }

  // Upsert profile
  await db
    .insert(financialProfiles)
    .values({
      id: 'demo-profile-001',
      userId: DEMO_USER_ID,
      displayName: 'Alex',
      currency: 'USD',
      monthlyIncome: 5600,
      fixedExpenses: 1964.47, // rent + utilities + internet + recurring subs
      monthlyDebtPayment: 220,
      totalDebt: 6400,
      currentSavings: 14200,
      savingsTargetRate: 0.25,
      paydayDayOfMonth: 1,
      riskTolerance: 'balanced',
      primaryGoal: 'Build a 6-month Emergency Fund & save for Japan Trip',
      onboardingCompleted: true,
      dataSource: 'actual',
    })
    .onConflictDoNothing({ target: financialProfiles.userId });

  // Transactions (idempotent via fixed IDs)
  const demoTx = buildDemoTransactions();
  for (const tx of demoTx) {
    await db.insert(transactions).values(tx).onConflictDoNothing({ target: transactions.id });
  }

  // Budgets (idempotent via unique user/category/month)
  const demoBudgets = buildDemoBudgets(currentMonth);
  for (const b of demoBudgets) {
    await db.insert(budgets).values(b).onConflictDoNothing({ target: budgets.id });
  }

  // Savings goals
  const demoGoals = [
    {
      id: 'demo-goal-emergency',
      userId: DEMO_USER_ID,
      title: 'Emergency Fund',
      targetAmount: 18000,
      currentAmount: 14200,
      targetDate: '2027-06-30',
      monthlyContribution: 500,
      category: 'emergency',
      icon: 'ShieldCheck',
      color: '#2DD4BF',
      dataSource: 'actual',
    },
    {
      id: 'demo-goal-japan',
      userId: DEMO_USER_ID,
      title: 'Japan Trip',
      targetAmount: 4500,
      currentAmount: 2150,
      targetDate: '2027-10-15',
      monthlyContribution: 300,
      category: 'travel',
      icon: 'Plane',
      color: '#FF6B4A',
      dataSource: 'actual',
    },
    {
      id: 'demo-goal-laptop',
      userId: DEMO_USER_ID,
      title: 'New Laptop',
      targetAmount: 2200,
      currentAmount: 980,
      targetDate: '2027-04-30',
      monthlyContribution: 200,
      category: 'tech',
      icon: 'Laptop',
      color: '#FBBF24',
      dataSource: 'actual',
    },
  ];
  for (const g of demoGoals) {
    await db.insert(savingsGoals).values(g).onConflictDoNothing({ target: savingsGoals.id });
  }

  // Notification preferences
  await db
    .insert(notificationPreferences)
    .values({
      userId: DEMO_USER_ID,
      billReminders: true,
      budgetAlerts: true,
      weeklyDigest: true,
      goalMilestones: true,
      safeToSpendAlerts: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '08:00',
    })
    .onConflictDoNothing({ target: notificationPreferences.userId });

  // Rich starter Nemo conversation
  const convId = 'demo-conv-001';
  await db
    .insert(conversations)
    .values({
      id: convId,
      userId: DEMO_USER_ID,
      title: 'Monthly check-in with Nemo',
    })
    .onConflictDoNothing({ target: conversations.id });

  const starterMessages = [
    {
      id: 'demo-msg-001',
      conversationId: convId,
      userId: DEMO_USER_ID,
      role: 'user',
      content: 'Hey Nemo, how am I doing so far this month?',
      mood: null,
      citedDataSource: null,
      createdAt: new Date(Date.now() - 1000 * 60 * 15),
    },
    {
      id: 'demo-msg-002',
      conversationId: convId,
      userId: DEMO_USER_ID,
      role: 'assistant',
      content:
        'You are in solid shape overall this month, Alex! Your verified income is $6,250.00 ($5,600.00 salary + $650.00 freelance) and actual expenses are $3,228.07, leaving a healthy surplus of $3,021.93 before goal transfers. One heads-up: **Shopping** is at $440.25 against a $320.00 budget ($120.25 over). Want to rebalance from Dining or set a soft cap for the rest of the month?',
      mood: 'happy',
      citedDataSource: 'actual',
      createdAt: new Date(Date.now() - 1000 * 60 * 14),
    },
    {
      id: 'demo-msg-003',
      conversationId: convId,
      userId: DEMO_USER_ID,
      role: 'user',
      content: 'What about my recurring subscriptions?',
      mood: null,
      citedDataSource: null,
      createdAt: new Date(Date.now() - 1000 * 60 * 10),
    },
    {
      id: 'demo-msg-004',
      conversationId: convId,
      userId: DEMO_USER_ID,
      role: 'assistant',
      content:
        'I detected 4 recurring subscriptions appearing in both this month and last month: **Equinox Local Gym ($49.00/mo)**, **Netflix ($15.99/mo)**, **Spotify ($11.99/mo)**, and **iCloud+ ($9.99/mo)**. Together that is **$86.97/month** ($1,043.64/year) — comfortably inside your $100.00 subscriptions budget!',
      mood: 'thinking',
      citedDataSource: 'actual',
      createdAt: new Date(Date.now() - 1000 * 60 * 9),
    },
  ];

  for (const m of starterMessages) {
    await db.insert(messages).values(m).onConflictDoNothing({ target: messages.id });
  }
}
