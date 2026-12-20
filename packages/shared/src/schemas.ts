import { z } from 'zod';

// ── Core Enums & Constants ───────────────────────────────────────────────────

export const nemoMoodSchema = z.enum([
  'waving',
  'happy',
  'thinking',
  'listening',
  'celebrating',
  'concerned',
]);
export type NemoMood = z.infer<typeof nemoMoodSchema>;

export const dataSourceSchema = z.enum(['actual', 'estimated']);
export type DataSource = z.infer<typeof dataSourceSchema>;

export const transactionTypeSchema = z.enum(['income', 'expense']);
export type TransactionType = z.infer<typeof transactionTypeSchema>;

export const transactionSourceSchema = z.enum([
  'manual',
  'statement',
  'receipt',
  'voice',
  'recurring',
]);
export type TransactionSource = z.infer<typeof transactionSourceSchema>;

export const AI_MODELS = {
  reasoning: 'gemini-4-hydrogen',
  stt: 'gemini-transcribe-1',
  tts: 'gemini-3.8-flash-lite-tts',
} as const;

// ── Financial Profile ────────────────────────────────────────────────────────

export const financialProfileSchema = z.object({
  id: z.string(),
  userId: z.string(),
  displayName: z.string().min(1).default('Friend'),
  currency: z.string().min(3).max(3).default('USD'),
  monthlyIncome: z.number().nonnegative(),
  fixedExpenses: z.number().nonnegative().default(0),
  monthlyDebtPayment: z.number().nonnegative().default(0),
  totalDebt: z.number().nonnegative().default(0),
  currentSavings: z.number().nonnegative().default(0),
  savingsTargetRate: z.number().min(0).max(1).default(0.2),
  paydayDayOfMonth: z.number().int().min(1).max(31).default(1),
  riskTolerance: z.enum(['conservative', 'balanced', 'growth']).default('balanced'),
  primaryGoal: z.string().optional().nullable(),
  onboardingCompleted: z.boolean().default(false),
  dataSource: dataSourceSchema.default('estimated'),
  updatedAt: z.string(),
});
export type FinancialProfile = z.infer<typeof financialProfileSchema>;

export const financialProfileInputSchema = financialProfileSchema
  .omit({ id: true, userId: true, updatedAt: true })
  .partial();
export type FinancialProfileInput = z.infer<typeof financialProfileInputSchema>;

// ── Transactions ─────────────────────────────────────────────────────────────

export const transactionSchema = z.object({
  id: z.string(),
  userId: z.string(),
  type: transactionTypeSchema,
  amount: z.number().positive(),
  category: z.string().min(1),
  merchant: z.string().min(1),
  description: z.string().optional().nullable(),
  date: z.string(), // YYYY-MM-DD or ISO date string
  source: transactionSourceSchema.default('manual'),
  dataSource: dataSourceSchema.default('actual'),
  isRecurring: z.boolean().default(false),
  notes: z.string().optional().nullable(),
  createdAt: z.string(),
});
export type Transaction = z.infer<typeof transactionSchema>;

export const createTransactionInputSchema = z.object({
  type: transactionTypeSchema,
  amount: z.number().positive(),
  category: z.string().min(1),
  merchant: z.string().min(1),
  description: z.string().optional().nullable(),
  date: z.string().min(4),
  source: transactionSourceSchema.default('manual'),
  dataSource: dataSourceSchema.default('actual'),
  isRecurring: z.boolean().default(false),
  notes: z.string().optional().nullable(),
});
export type CreateTransactionInput = z.infer<typeof createTransactionInputSchema>;

export const updateTransactionInputSchema = createTransactionInputSchema.partial();
export type UpdateTransactionInput = z.infer<typeof updateTransactionInputSchema>;

// ── Budgets ──────────────────────────────────────────────────────────────────

export const budgetSchema = z.object({
  id: z.string(),
  userId: z.string(),
  category: z.string().min(1),
  monthlyLimit: z.number().positive(),
  spent: z.number().nonnegative().default(0),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  bucket: z.enum(['needs', 'wants', 'savings']).default('wants'),
  dataSource: dataSourceSchema.default('estimated'),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Budget = z.infer<typeof budgetSchema>;

export const createBudgetInputSchema = z.object({
  category: z.string().min(1),
  monthlyLimit: z.number().positive(),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  bucket: z.enum(['needs', 'wants', 'savings']).default('wants'),
  dataSource: dataSourceSchema.default('estimated'),
});
export type CreateBudgetInput = z.infer<typeof createBudgetInputSchema>;

export const updateBudgetInputSchema = createBudgetInputSchema.partial();
export type UpdateBudgetInput = z.infer<typeof updateBudgetInputSchema>;

export const applySplitInputSchema = z.object({
  monthlyIncome: z.number().positive().optional(),
  needsPct: z.number().min(0).max(100),
  wantsPct: z.number().min(0).max(100),
  savingsPct: z.number().min(0).max(100),
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
});
export type ApplySplitInput = z.infer<typeof applySplitInputSchema>;

// ── Savings Goals ────────────────────────────────────────────────────────────

export const savingsGoalSchema = z.object({
  id: z.string(),
  userId: z.string(),
  title: z.string().min(1),
  targetAmount: z.number().positive(),
  currentAmount: z.number().nonnegative().default(0),
  targetDate: z.string().optional().nullable(),
  monthlyContribution: z.number().nonnegative().default(0),
  category: z.string().default('savings'),
  icon: z.string().default('Target'),
  color: z.string().default('#2DD4BF'),
  dataSource: dataSourceSchema.default('actual'),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SavingsGoal = z.infer<typeof savingsGoalSchema>;

export const createGoalInputSchema = z.object({
  title: z.string().min(1),
  targetAmount: z.number().positive(),
  currentAmount: z.number().nonnegative().default(0),
  targetDate: z.string().optional().nullable(),
  monthlyContribution: z.number().nonnegative().default(0),
  category: z.string().default('savings'),
  icon: z.string().default('Target'),
  color: z.string().default('#2DD4BF'),
  dataSource: dataSourceSchema.default('actual'),
});
export type CreateGoalInput = z.infer<typeof createGoalInputSchema>;

export const updateGoalInputSchema = createGoalInputSchema.partial();
export type UpdateGoalInput = z.infer<typeof updateGoalInputSchema>;

export const contributeGoalInputSchema = z.object({
  amount: z.number().positive(),
  note: z.string().optional(),
});
export type ContributeGoalInput = z.infer<typeof contributeGoalInputSchema>;

// ── Chat & Conversations ─────────────────────────────────────────────────────

export const conversationSchema = z.object({
  id: z.string(),
  userId: z.string(),
  title: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Conversation = z.infer<typeof conversationSchema>;

export const chatMessageSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  userId: z.string(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  mood: nemoMoodSchema.optional().nullable(),
  citedDataSource: dataSourceSchema.optional().nullable(),
  createdAt: z.string(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const sendMessageInputSchema = z.object({
  content: z.string().min(1).max(4000),
});
export type SendMessageInput = z.infer<typeof sendMessageInputSchema>;

// ── Notification Preferences ─────────────────────────────────────────────────

export const notificationPreferencesSchema = z.object({
  userId: z.string(),
  billReminders: z.boolean().default(true),
  budgetAlerts: z.boolean().default(true),
  weeklyDigest: z.boolean().default(true),
  goalMilestones: z.boolean().default(true),
  safeToSpendAlerts: z.boolean().default(true),
  quietHoursStart: z.string().default('22:00'),
  quietHoursEnd: z.string().default('08:00'),
  updatedAt: z.string(),
});
export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;

export const notificationPreferencesInputSchema = notificationPreferencesSchema
  .omit({ userId: true, updatedAt: true })
  .partial();
export type NotificationPreferencesInput = z.infer<
  typeof notificationPreferencesInputSchema
>;

// ── Bank Statement Parsing ───────────────────────────────────────────────────

export const statementTransactionSchema = z.object({
  date: z.string(),
  merchant: z.string().min(1),
  description: z.string().optional().nullable(),
  amount: z.number().positive(),
  type: transactionTypeSchema,
  category: z.string().min(1),
  confidence: z.number().min(0).max(1).default(0.9),
  isRecurring: z.boolean().default(false),
});
export type StatementTransaction = z.infer<typeof statementTransactionSchema>;

export const statementParseResultSchema = z.object({
  fileName: z.string(),
  statementPeriod: z.string().optional().nullable(),
  currency: z.string().default('USD'),
  totalIncome: z.number().nonnegative(),
  totalExpenses: z.number().nonnegative(),
  transactions: z.array(statementTransactionSchema),
  warnings: z.array(z.string()).default([]),
  dataSource: dataSourceSchema.default('actual'),
});
export type StatementParseResult = z.infer<typeof statementParseResultSchema>;

export const confirmStatementInputSchema = z.object({
  transactions: z.array(statementTransactionSchema).min(1),
  sourceStatementName: z.string().optional(),
});
export type ConfirmStatementInput = z.infer<typeof confirmStatementInputSchema>;

// ── Receipt Scanning ─────────────────────────────────────────────────────────

export const receiptLineItemSchema = z.object({
  name: z.string(),
  quantity: z.number().positive().default(1),
  price: z.number().nonnegative(),
});

export const receiptScanResultSchema = z.object({
  merchant: z.string().min(1),
  date: z.string(),
  total: z.number().positive(),
  tax: z.number().nonnegative().optional().nullable(),
  currency: z.string().default('USD'),
  suggestedCategory: z.string().default('other'),
  lineItems: z.array(receiptLineItemSchema).default([]),
  confidence: z.number().min(0).max(1).default(0.85),
  dataSource: dataSourceSchema.default('actual'),
});
export type ReceiptScanResult = z.infer<typeof receiptScanResultSchema>;

// ── Voice Onboarding ─────────────────────────────────────────────────────────

export const voiceOnboardingExpensesSchema = z.object({
  housing: z.number().nonnegative().optional(),
  groceries: z.number().nonnegative().optional(),
  transportation: z.number().nonnegative().optional(),
  utilities: z.number().nonnegative().optional(),
  shopping: z.number().nonnegative().optional(),
  entertainment: z.number().nonnegative().optional(),
  subscriptions: z.number().nonnegative().optional(),
  healthcare: z.number().nonnegative().optional(),
  dining: z.number().nonnegative().optional(),
  other: z.number().nonnegative().optional(),
});
export type VoiceOnboardingExpenses = z.infer<
  typeof voiceOnboardingExpensesSchema
>;

export const voiceExtractedProfileSchema = financialProfileInputSchema.extend({
  // Step 1: About
  ageRange: z.string().optional(),
  employmentStatus: z.string().optional(),
  occupation: z.string().optional(),
  // Step 2: Income
  additionalIncome: z.number().nonnegative().optional(),
  incomePeriod: z.enum(['monthly', 'annual']).optional(),
  primarySource: z.string().optional(),
  payFrequency: z.string().optional(),
  // Step 3: Per-category monthly expenses
  expenses: voiceOnboardingExpensesSchema.optional(),
  // Step 4: Other regular commitments
  otherCommitments: z.number().nonnegative().optional(),
  // Step 5: Goals & challenges
  goals: z.array(z.string()).optional(),
  challenges: z.array(z.string()).optional(),
});
export type VoiceExtractedProfile = z.infer<typeof voiceExtractedProfileSchema>;

export const voiceOnboardingParseInputSchema = z.object({
  transcript: z.string().min(1),
});
export type VoiceOnboardingParseInput = z.infer<
  typeof voiceOnboardingParseInputSchema
>;

export const voiceOnboardingParseResultSchema = z.object({
  extractedProfile: voiceExtractedProfileSchema,
  missingFields: z.array(z.string()),
  reply: z.string(),
  mood: nemoMoodSchema,
});
export type VoiceOnboardingParseResult = z.infer<
  typeof voiceOnboardingParseResultSchema
>;

export const voiceTtsInputSchema = z.object({
  text: z.string().min(1).max(2000),
  voice: z.string().optional(),
});
export type VoiceTtsInput = z.infer<typeof voiceTtsInputSchema>;

// ── Simulator ────────────────────────────────────────────────────────────────

export const affordabilityInputSchema = z.object({
  itemName: z.string().min(1),
  price: z.number().positive(),
  category: z.string().default('shopping'),
  paymentType: z.enum(['one_time', 'monthly']).default('one_time'),
  months: z.number().int().min(1).max(120).optional(),
});
export type AffordabilityInput = z.infer<typeof affordabilityInputSchema>;

export const affordabilityResultSchema = z.object({
  itemName: z.string(),
  price: z.number().positive(),
  paymentType: z.enum(['one_time', 'monthly']),
  monthlyImpact: z.number().nonnegative(),
  verdict: z.enum(['safe', 'caution', 'stretch']),
  safeToSpendBefore: z.number(),
  safeToSpendAfter: z.number(),
  healthScoreBefore: z.number().min(0).max(100),
  healthScoreAfter: z.number().min(0).max(100),
  savingsRateBefore: z.number(),
  savingsRateAfter: z.number(),
  goalDelayMonths: z.number().nonnegative().default(0),
  recommendation: z.string(),
  mood: nemoMoodSchema,
  dataSource: dataSourceSchema.default('estimated'),
});
export type AffordabilityResult = z.infer<typeof affordabilityResultSchema>;

// ── Insights, Health Score, Subscriptions, Paycheck Split ────────────────────

export const insightItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  type: z.enum(['positive', 'warning', 'tip', 'alert']),
  metricValue: z.string().optional(),
  dataSource: dataSourceSchema.default('actual'),
  mood: nemoMoodSchema.default('happy'),
});
export type InsightItem = z.infer<typeof insightItemSchema>;

export const healthScoreSubScoreSchema = z.object({
  score: z.number().min(0).max(100),
  label: z.string(),
  valueLabel: z.string(),
  status: z.enum(['excellent', 'good', 'fair', 'needs_attention']),
  dataSource: dataSourceSchema.default('actual'),
});

export const healthScoreBreakdownSchema = z.object({
  overall: z.number().min(0).max(100),
  grade: z.enum(['A', 'B', 'C', 'D', 'F']),
  savingsRate: healthScoreSubScoreSchema,
  budgetAdherence: healthScoreSubScoreSchema,
  debtRatio: healthScoreSubScoreSchema,
  emergencyRunway: healthScoreSubScoreSchema,
  dataSource: dataSourceSchema.default('actual'),
});
export type HealthScoreBreakdown = z.infer<typeof healthScoreBreakdownSchema>;

export const subscriptionItemSchema = z.object({
  merchant: z.string(),
  category: z.string(),
  averageAmount: z.number().positive(),
  annualizedCost: z.number().positive(),
  frequency: z.enum(['weekly', 'monthly', 'yearly']),
  occurrences: z.number().int().min(1),
  lastChargedDate: z.string(),
  nextEstimatedDate: z.string(),
  dataSource: dataSourceSchema.default('actual'),
});
export type SubscriptionItem = z.infer<typeof subscriptionItemSchema>;

export const paycheckSplitSchema = z.object({
  monthlyIncome: z.number().nonnegative(),
  needsPct: z.number().min(0).max(100),
  wantsPct: z.number().min(0).max(100),
  savingsPct: z.number().min(0).max(100),
  needsAmount: z.number().nonnegative(),
  wantsAmount: z.number().nonnegative(),
  savingsAmount: z.number().nonnegative(),
  categoryAllocations: z.array(
    z.object({
      category: z.string(),
      bucket: z.enum(['needs', 'wants', 'savings']),
      amount: z.number().nonnegative(),
    }),
  ),
  dataSource: dataSourceSchema.default('estimated'),
});
export type PaycheckSplit = z.infer<typeof paycheckSplitSchema>;

// ── Dashboard Response ───────────────────────────────────────────────────────

export const categorySpendItemSchema = z.object({
  category: z.string(),
  label: z.string(),
  color: z.string(),
  amount: z.number().nonnegative(),
  percentage: z.number().min(0).max(100),
  budgetLimit: z.number().nonnegative().optional(),
  dataSource: dataSourceSchema.default('actual'),
});
export type CategorySpendItem = z.infer<typeof categorySpendItemSchema>;

export const safeToSpendSchema = z.object({
  amount: z.number(),
  dailyAllowance: z.number(),
  daysRemainingInMonth: z.number().int().nonnegative(),
  projectedEndOfMonthBalance: z.number(),
  dataSource: dataSourceSchema,
});
export type SafeToSpend = z.infer<typeof safeToSpendSchema>;

export const dashboardResponseSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  profile: financialProfileSchema.nullable(),
  mood: nemoMoodSchema,
  safeToSpend: safeToSpendSchema,
  healthScore: healthScoreBreakdownSchema,
  monthlyIncome: z.object({
    amount: z.number().nonnegative(),
    dataSource: dataSourceSchema,
  }),
  monthlyExpenses: z.object({
    amount: z.number().nonnegative(),
    dataSource: dataSourceSchema,
  }),
  netCashFlow: z.object({
    amount: z.number(),
    savingsRate: z.number(),
    dataSource: dataSourceSchema,
  }),
  categorySpend: z.array(categorySpendItemSchema),
  budgets: z.array(budgetSchema),
  goals: z.array(savingsGoalSchema),
  recentTransactions: z.array(transactionSchema),
  subscriptions: z.array(subscriptionItemSchema),
  insights: z.array(insightItemSchema),
  hasActualTransactions: z.boolean(),
});
export type DashboardResponse = z.infer<typeof dashboardResponseSchema>;
