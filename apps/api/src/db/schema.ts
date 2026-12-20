import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const financialProfiles = pgTable('financial_profiles', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  displayName: text('display_name').notNull().default('Friend'),
  currency: text('currency').notNull().default('USD'),
  monthlyIncome: doublePrecision('monthly_income').notNull().default(0),
  fixedExpenses: doublePrecision('fixed_expenses').notNull().default(0),
  monthlyDebtPayment: doublePrecision('monthly_debt_payment').notNull().default(0),
  totalDebt: doublePrecision('total_debt').notNull().default(0),
  currentSavings: doublePrecision('current_savings').notNull().default(0),
  savingsTargetRate: doublePrecision('savings_target_rate').notNull().default(0.2),
  paydayDayOfMonth: integer('payday_day_of_month').notNull().default(1),
  riskTolerance: text('risk_tolerance').notNull().default('balanced'),
  primaryGoal: text('primary_goal'),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  dataSource: text('data_source').notNull().default('estimated'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const transactions = pgTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(), // 'income' | 'expense'
    amount: doublePrecision('amount').notNull(),
    category: text('category').notNull(),
    merchant: text('merchant').notNull(),
    description: text('description'),
    date: text('date').notNull(), // YYYY-MM-DD
    source: text('source').notNull().default('manual'), // manual | statement | receipt | voice | recurring
    dataSource: text('data_source').notNull().default('actual'), // actual | estimated
    isRecurring: boolean('is_recurring').notNull().default(false),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('transactions_user_date_idx').on(table.userId, table.date),
    index('transactions_user_category_idx').on(table.userId, table.category),
  ],
);

export const budgets = pgTable(
  'budgets',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    monthlyLimit: doublePrecision('monthly_limit').notNull(),
    month: text('month').notNull(), // YYYY-MM
    bucket: text('bucket').notNull().default('wants'), // needs | wants | savings
    dataSource: text('data_source').notNull().default('estimated'), // actual | estimated
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('budgets_user_category_month_uidx').on(
      table.userId,
      table.category,
      table.month,
    ),
  ],
);

export const savingsGoals = pgTable(
  'savings_goals',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    targetAmount: doublePrecision('target_amount').notNull(),
    currentAmount: doublePrecision('current_amount').notNull().default(0),
    targetDate: text('target_date'),
    monthlyContribution: doublePrecision('monthly_contribution').notNull().default(0),
    category: text('category').notNull().default('savings'),
    icon: text('icon').notNull().default('Target'),
    color: text('color').notNull().default('#2DD4BF'),
    dataSource: text('data_source').notNull().default('actual'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('savings_goals_user_idx').on(table.userId)],
);

export const conversations = pgTable(
  'conversations',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('conversations_user_idx').on(table.userId)],
);

export const messages = pgTable(
  'messages',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // 'user' | 'assistant'
    content: text('content').notNull(),
    mood: text('mood'),
    citedDataSource: text('cited_data_source'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('messages_conversation_idx').on(table.conversationId)],
);

export const notificationPreferences = pgTable('notification_preferences', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  billReminders: boolean('bill_reminders').notNull().default(true),
  budgetAlerts: boolean('budget_alerts').notNull().default(true),
  weeklyDigest: boolean('weekly_digest').notNull().default(true),
  goalMilestones: boolean('goal_milestones').notNull().default(true),
  safeToSpendAlerts: boolean('safe_to_spend_alerts').notNull().default(true),
  quietHoursStart: text('quiet_hours_start').notNull().default('22:00'),
  quietHoursEnd: text('quiet_hours_end').notNull().default('08:00'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type UserRow = typeof users.$inferSelect;
export type FinancialProfileRow = typeof financialProfiles.$inferSelect;
export type TransactionRow = typeof transactions.$inferSelect;
export type BudgetRow = typeof budgets.$inferSelect;
export type SavingsGoalRow = typeof savingsGoals.$inferSelect;
export type ConversationRow = typeof conversations.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;
export type NotificationPreferencesRow = typeof notificationPreferences.$inferSelect;
