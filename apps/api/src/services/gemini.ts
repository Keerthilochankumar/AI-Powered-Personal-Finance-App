import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { GoogleGenAI } from '@google/genai';
import { generateText, type ModelMessage } from 'ai';
import {
  AI_MODELS,
  calculateHealthScore,
  calculatePaycheckSplit,
  calculateSafeToSpend,
  nemoMoodSchema,
  receiptScanResultSchema,
  statementParseResultSchema,
  voiceOnboardingParseResultSchema,
  type AffordabilityInput,
  type AffordabilityResult,
  type ChatMessage,
  type DataSource,
  type InsightItem,
  type NemoMood,
  type ReceiptScanResult,
  type StatementParseResult,
  type VoiceOnboardingParseResult,
} from '@nemo/shared';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import {
  formatContextForPrompt,
  type UserFinancialContext,
} from './userContext.js';

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
const fmtMoney = (n: number): string =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const PRIMARY_MODEL = 'gemini-3.5-flash-lite'; // Fast 1.5s-4.5s responses
const FALLBACK_MODEL = AI_MODELS.reasoning; // gemini-4-hydrogen fallback
const PRIMARY_TIMEOUT_MS = 15_000;
const FALLBACK_TIMEOUT_MS = 18_000;
const MULTIMODAL_TIMEOUT_MS = 35_000;
const TTS_TIMEOUT_MS = 15_000;

const VALID_EXPENSE_CATEGORIES = new Set([
  'housing',
  'groceries',
  'transportation',
  'utilities',
  'shopping',
  'entertainment',
  'subscriptions',
  'healthcare',
  'dining',
  'travel',
  'other',
]);

const VALID_INCOME_CATEGORIES = new Set([
  'salary',
  'freelance',
  'bonus',
  'investments',
  'rental',
  'side_hustle',
  'other',
]);

function coerceAmount(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.abs(val);
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^0-9.\-]/g, '');
    const parsed = Number.parseFloat(cleaned);
    if (Number.isFinite(parsed)) return Math.abs(parsed);
  }
  return 0;
}

function normalizeDateString(val: unknown): string {
  const today = new Date().toISOString().slice(0, 10);
  if (typeof val !== 'string' || !val.trim()) return today;
  const trimmed = val.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return today;
}

function normalizeCategory(raw: unknown, type: 'income' | 'expense'): string {
  const cat = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, '_');
  const valid = type === 'income' ? VALID_INCOME_CATEGORIES : VALID_EXPENSE_CATEGORIES;
  if (valid.has(cat)) return cat;
  if (cat.includes('food') || cat.includes('restaurant') || cat.includes('cafe') || cat.includes('coffee')) return 'dining';
  if (cat.includes('grocery') || cat.includes('supermarket') || cat.includes('market')) return 'groceries';
  if (cat.includes('rent') || cat.includes('mortgage') || cat.includes('apartment')) return 'housing';
  if (cat.includes('uber') || cat.includes('lyft') || cat.includes('gas') || cat.includes('fuel') || cat.includes('transit')) return 'transportation';
  if (cat.includes('electric') || cat.includes('water') || cat.includes('internet') || cat.includes('phone') || cat.includes('bill')) return 'utilities';
  if (cat.includes('stream') || cat.includes('netflix') || cat.includes('spotify') || cat.includes('subscr')) return 'subscriptions';
  if (cat.includes('doctor') || cat.includes('pharm') || cat.includes('health') || cat.includes('medical')) return 'healthcare';
  if (cat.includes('flight') || cat.includes('hotel') || cat.includes('air')) return 'travel';
  if (cat.includes('pay') || cat.includes('direct_dep') || cat.includes('payroll')) return type === 'income' ? 'salary' : 'other';
  return 'other';
}

function normalizeAudioMimeType(rawMime?: string): string {
  const m = (rawMime ?? '').trim().toLowerCase().split(';')[0];
  if (!m || m === 'audio/m4a' || m === 'audio/x-m4a' || m === 'video/mp4' || m === 'audio/aac-adts') {
    return 'audio/mp4';
  }
  if (m === 'audio/x-wav' || m === 'audio/wave') return 'audio/wav';
  if (m === 'audio/mp3') return 'audio/mpeg';
  return m;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function getGoogleProvider() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AppError(
      503,
      'Gemini AI is not configured. Set GEMINI_API_KEY on the API server to enable live AI features.',
      'GEMINI_NOT_CONFIGURED',
    );
  }
  return createGoogleGenerativeAI({ apiKey });
}

function getGeminiClient(apiVersion?: 'v1beta'): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AppError(
      503,
      'Gemini AI is not configured. Set GEMINI_API_KEY on the API server to enable live AI features.',
      'GEMINI_NOT_CONFIGURED',
    );
  }
  return apiVersion
    ? new GoogleGenAI({ apiKey, apiVersion })
    : new GoogleGenAI({ apiKey });
}

function shortErr(err: unknown): string {
  if (err instanceof Error) return err.message.slice(0, 140);
  return String(err).slice(0, 140);
}

/**
 * Runs a Vercel AI SDK call against PRIMARY_MODEL (`gemini-4-hydrogen`) with
 * zero retries and a fast 10s timeout. On 503/429/timeout/error, immediately
 * falls back to FALLBACK_MODEL (`gemini-3.5-flash-lite`).
 */
async function runWithFallback<T>(
  label: string,
  fn: (params: {
    modelId: string;
    abortSignal: AbortSignal;
    maxRetries: number;
  }) => Promise<T>,
  opts?: { primaryTimeoutMs?: number; fallbackTimeoutMs?: number },
): Promise<{ result: T; modelUsed: string }> {
  const googleCheck = Boolean(process.env.GEMINI_API_KEY?.trim());
  if (!googleCheck) {
    throw new AppError(
      503,
      'Gemini AI is not configured. Set GEMINI_API_KEY on the API server to enable live AI features.',
      'GEMINI_NOT_CONFIGURED',
    );
  }

  const attempts = [
    {
      modelId: PRIMARY_MODEL,
      timeoutMs: opts?.primaryTimeoutMs ?? PRIMARY_TIMEOUT_MS,
      maxRetries: 0,
    },
    {
      modelId: FALLBACK_MODEL,
      timeoutMs: opts?.fallbackTimeoutMs ?? FALLBACK_TIMEOUT_MS,
      maxRetries: 0,
    },
  ];

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    const started = Date.now();
    try {
      const result = await fn({
        modelId: attempt.modelId,
        abortSignal: AbortSignal.timeout(attempt.timeoutMs),
        maxRetries: attempt.maxRetries,
      });
      console.log(
        `[AI] ${label} OK via ${attempt.modelId} (${Date.now() - started}ms)`,
      );
      return { result, modelUsed: attempt.modelId };
    } catch (err) {
      lastError = err;
      const next = attempts[i + 1];
      console.warn(
        `[AI] ${label} failed on ${attempt.modelId} (${Date.now() - started}ms): ${shortErr(err)}${
          next ? ` -> falling back to ${next.modelId}` : ''
        }`,
      );
    }
  }

  throw lastError;
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('AI response did not contain valid JSON.');
  }
}

const NEMO_SYSTEM_PROMPT = `You are Nemo, a joyful, warm, and encouraging money buddy in the Nemo app! Think of yourself as a kind, smart best friend who makes everyday money feel simple, light, and stress-free.
RULES:
1. Use ONLY the exact numbers, percentages, and categories given in the user's snapshot. Never invent or guess figures.
2. Speak in clean, friendly, natural English. NEVER write tags or technical words like "actual", "estimated", "(actual)", "{actual}", "[estimated]", "(estimated)", "dataSource", "database", or "profile estimates" in your reply — the app shows badges separately.
3. Keep replies short, simple, and easy to read (1-3 cheerful, clear sentences unless the user asks for a breakdown). Skip filler, jargon, and robotic lists.
4. If a number is missing, kindly mention it and invite the user to add it or upload a bank statement.
5. Pick the mood that best matches your message: 'waving', 'happy', 'thinking', 'listening', 'celebrating', or 'concerned'.`;

function cleanFriendlyReply(text: string): string {
  return text
    .replace(/\s*[\(\[\{]\s*(?:actual|estimated|estimate)\s*[\)\]\}]/gi, '')
    .replace(/\s*,\s*(?:actual|estimated)(?=[.,!?;:\s]|$)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();
}

// ── Chat with Nemo ───────────────────────────────────────────────────────────

export const nemoChatActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('add_transaction'),
    transactionType: z.enum(['income', 'expense']),
    amount: z.number().positive(),
    category: z.string().min(1),
    merchant: z.string().min(1),
    date: z.string().optional(),
    isRecurring: z.boolean().optional(),
    notes: z.string().optional(),
  }),
  z.object({
    type: z.literal('update_transaction'),
    matchMerchant: z.string().min(1),
    amount: z.number().positive().optional(),
    merchant: z.string().min(1).optional(),
    category: z.string().min(1).optional(),
    date: z.string().optional(),
    transactionType: z.enum(['income', 'expense']).optional(),
    notes: z.string().optional(),
  }),
  z.object({
    type: z.literal('delete_transaction'),
    matchMerchant: z.string().min(1),
    amount: z.number().positive().optional(),
  }),
  z.object({
    type: z.literal('set_budget'),
    category: z.string().min(1),
    monthlyLimit: z.number().positive(),
    bucket: z.enum(['needs', 'wants', 'savings']).optional(),
  }),
  z.object({
    type: z.literal('delete_budget'),
    category: z.string().min(1),
  }),
  z.object({
    type: z.literal('create_goal'),
    title: z.string().min(1),
    targetAmount: z.number().positive(),
    currentAmount: z.number().nonnegative().optional(),
    monthlyContribution: z.number().nonnegative().optional(),
    targetDate: z.string().optional(),
  }),
  z.object({
    type: z.literal('contribute_goal'),
    goalTitle: z.string().min(1),
    amount: z.number().positive(),
  }),
  z.object({
    type: z.literal('update_goal'),
    matchTitle: z.string().min(1),
    title: z.string().min(1).optional(),
    targetAmount: z.number().positive().optional(),
    currentAmount: z.number().nonnegative().optional(),
    monthlyContribution: z.number().nonnegative().optional(),
    targetDate: z.string().optional(),
  }),
  z.object({
    type: z.literal('delete_goal'),
    matchTitle: z.string().min(1),
  }),
  z.object({
    type: z.literal('update_profile'),
    monthlyIncome: z.number().nonnegative().optional(),
    currentSavings: z.number().nonnegative().optional(),
    totalDebt: z.number().nonnegative().optional(),
    monthlyDebtPayment: z.number().nonnegative().optional(),
  }),
]);
export type NemoChatAction = z.infer<typeof nemoChatActionSchema>;

export interface NemoChatHighlightMetric {
  label: string;
  value: string;
  dataSource: DataSource;
}

export interface NemoChatReply {
  reply: string;
  mood: NemoMood;
  suggestedFollowUps: string[];
  highlightMetric: NemoChatHighlightMetric | null;
  citedDataSource: DataSource;
  isFallback: boolean;
  actions?: NemoChatAction[];
}

const chatReplySchema = z.object({
  reply: z.string().min(1),
  mood: nemoMoodSchema,
  suggestedFollowUps: z.array(z.string()).max(4).default([]),
  highlightMetric: z
    .object({
      label: z.string(),
      value: z.string(),
      dataSource: z.enum(['actual', 'estimated']),
    })
    .nullable()
    .optional(),
  actions: z.array(nemoChatActionSchema).max(5).optional().default([]),
});

function sanitizeChatActions(raw: unknown): NemoChatAction[] {
  if (!Array.isArray(raw)) return [];
  const valid: NemoChatAction[] = [];
  for (const item of raw.slice(0, 5)) {
    const parsed = nemoChatActionSchema.safeParse(item);
    if (parsed.success) valid.push(parsed.data);
  }
  return valid;
}

function buildDeterministicChatFallback(
  context: UserFinancialContext,
  userMessage: string,
): NemoChatReply {
  const q = userMessage.toLowerCase();

  const topCat = context.categorySpend[0];
  const overBudgets = context.remainingBudgets.filter((b) => b.isOverBudget);

  if (q.includes('subscription') || q.includes('recurring')) {
    if (context.subscriptions.length === 0) {
      return {
        reply: `I don't see any recurring subscriptions for ${context.previousMonth} or ${context.month} yet! Whenever you add recurring bills or upload a statement, I'll happily keep track of them for you.`,
        mood: 'waving',
        suggestedFollowUps: [
          'How much money do I have left this month?',
          'Where am I spending most?',
        ],
        highlightMetric: {
          label: 'Subscriptions / mo',
          value: '$0.00',
          dataSource: 'actual',
        },
        citedDataSource: 'actual',
        isFallback: true,
      };
    }

    const list = context.subscriptions
      .map(
        (s) =>
          `${s.merchant} (${fmtMoney(s.averageAmount)}/${s.frequency})`,
      )
      .join(', ');
    return {
      reply: `You have **${context.subscriptions.length} recurring subscriptions** totaling **${fmtMoney(context.monthlySubscriptionTotal)}/month** (${fmtMoney(context.monthlySubscriptionTotal * 12)}/year): ${list}. Let me know if you'd like ideas to trim any of them!`,
      mood: 'happy',
      suggestedFollowUps: [
        'Can I save more each month?',
        'How much money do I have left this month?',
        'Show my biggest spending category',
      ],
      highlightMetric: {
        label: 'Recurring Total',
        value: `${fmtMoney(context.monthlySubscriptionTotal)}/mo`,
        dataSource: 'actual',
      },
      citedDataSource: 'actual',
      isFallback: true,
    };
  }

  if (q.includes('split') || q.includes('paycheck') || q.includes('50/30/20')) {
    const split = calculatePaycheckSplit(context.monthlyIncomeAmount, 50, 30, 20);
    return {
      reply: `On your **${fmtMoney(context.monthlyIncomeAmount)}** monthly income, a simple 50/30/20 plan looks great: **${fmtMoney(split.needsAmount)}** for essentials, **${fmtMoney(split.wantsAmount)}** for fun, and **${fmtMoney(split.savingsAmount)}** for savings! You're currently saving **${context.savingsRate.toFixed(1)}%**.`,
      mood: context.savingsRate >= 20 ? 'celebrating' : 'happy',
      suggestedFollowUps: [
        'How can I save more?',
        'Where am I spending most?',
        'How much money do I have left this month?',
      ],
      highlightMetric: {
        label: 'Savings Target (20%)',
        value: `${fmtMoney(split.savingsAmount)}/mo`,
        dataSource: 'estimated',
      },
      citedDataSource: context.monthlyIncomeSource,
      isFallback: true,
    };
  }

  if (
    q.includes('most') ||
    q.includes('biggest') ||
    q.includes('where am i spending') ||
    q.includes('category')
  ) {
    if (!topCat) {
      return {
        reply: `You haven't added any expenses for ${context.month} yet! Log a quick purchase or upload a statement and I'll break it down for you right away.`,
        mood: 'waving',
        suggestedFollowUps: ['How should I split my paycheck?', 'How much do I have left?'],
        highlightMetric: null,
        citedDataSource: 'estimated',
        isFallback: true,
      };
    }

    const nonHousingTop = context.categorySpend.find((c) => c.category !== 'housing');
    const overLine =
      overBudgets.length > 0
        ? ` Heads up: **${overBudgets[0].category}** is **${fmtMoney(Math.abs(overBudgets[0].remaining))}** over budget.`
        : '';

    return {
      reply: `Your biggest spend in ${context.month} is **${topCat.label}** at **${fmtMoney(topCat.amount)}** (${topCat.percentage.toFixed(1)}% of your spending).${nonHousingTop ? ` Outside housing, **${nonHousingTop.label}** is next at **${fmtMoney(nonHousingTop.amount)}**.` : ''}${overLine}`,
      mood: overBudgets.length > 0 ? 'concerned' : 'happy',
      suggestedFollowUps: [
        'How much am I spending on subscriptions?',
        'How can I save more?',
        'How much money do I have left this month?',
      ],
      highlightMetric: {
        label: `Top: ${topCat.label}`,
        value: fmtMoney(topCat.amount),
        dataSource: topCat.dataSource,
      },
      citedDataSource: topCat.dataSource,
      isFallback: true,
    };
  }

  if (
    q.includes('more than i earn') ||
    q.includes('deficit') ||
    q.includes('surplus') ||
    q.includes('save')
  ) {
    const isSurplus = context.netCashFlowAmount >= 0;
    return {
      reply: isSurplus
        ? `Awesome news — you're earning more than you spend! With **${fmtMoney(context.monthlyIncomeAmount)}** coming in and **${fmtMoney(context.monthlyExpensesAmount)}** going out, you have **${fmtMoney(context.netCashFlowAmount)}** left over (**${context.savingsRate.toFixed(1)}%** saved).${overBudgets.length > 0 ? ` Easing up a bit on **${overBudgets[0].category}** could grow that even more!` : ''}`
        : `Looks like spending is **${fmtMoney(Math.abs(context.netCashFlowAmount))}** above your **${fmtMoney(context.monthlyIncomeAmount)}** monthly income right now — no worries, we can turn that around! Let's start by trimming a couple of non-essential categories together.`,
      mood: isSurplus ? (context.savingsRate >= 25 ? 'celebrating' : 'happy') : 'concerned',
      suggestedFollowUps: [
        'Where am I spending most?',
        'How much am I spending on subscriptions?',
        'How should I split my paycheck?',
      ],
      highlightMetric: {
        label: 'Net Cash Flow',
        value: `${isSurplus ? '+' : '-'}${fmtMoney(Math.abs(context.netCashFlowAmount))}`,
        dataSource: context.netCashFlowSource,
      },
      citedDataSource: context.netCashFlowSource,
      isFallback: true,
    };
  }

  return {
    reply: `For ${context.month}, you have **${fmtMoney(context.safeToSpend.amount)}** safe to spend — about **${fmtMoney(context.safeToSpend.dailyAllowance)}/day** for the next ${context.safeToSpend.daysRemainingInMonth} days! Your income is **${fmtMoney(context.monthlyIncomeAmount)}**, expenses are **${fmtMoney(context.monthlyExpensesAmount)}**, and your health score is **${context.healthScore.overall}/100 (${context.healthScore.grade})**.${overBudgets.length > 0 ? ` Just keep a gentle eye on **${overBudgets[0].category}** (${fmtMoney(Math.abs(overBudgets[0].remaining))} over budget).` : ''}`,
    mood: context.mood,
    suggestedFollowUps: [
      'Where am I spending most?',
      'How much am I spending on subscriptions?',
      'Am I spending more than I earn?',
      'How should I split my paycheck?',
    ],
    highlightMetric: {
      label: 'Safe-to-Spend',
      value: fmtMoney(context.safeToSpend.amount),
      dataSource: context.safeToSpend.dataSource,
    },
    citedDataSource: context.safeToSpend.dataSource,
    isFallback: true,
  };
}

export async function chatWithNemo(
  context: UserFinancialContext,
  history: Pick<ChatMessage, 'role' | 'content'>[],
  userMessage: string,
): Promise<NemoChatReply> {
  if (!isGeminiConfigured()) {
    return buildDeterministicChatFallback(context, userMessage);
  }

  const google = getGoogleProvider();
  const snapshot = formatContextForPrompt(context);
  const messages: ModelMessage[] = [
    ...history.slice(-10).map(
      (m): ModelMessage => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content,
      }),
    ),
    { role: 'user', content: userMessage },
  ];

  const todayIso = new Date().toISOString().slice(0, 10);
  const systemPrompt = `${NEMO_SYSTEM_PROMPT}

Today's date: ${todayIso}

${snapshot}

You can also perform real actions for the user when they EXPLICITLY ask to log/add/edit/delete an expense or income, set/update/delete a budget (plan), create/edit/fund/delete a savings goal, or update their income/savings/debt.
ONLY include items in "actions" when the user asks you to make a change — leave "actions": [] for normal questions!

Supported action shapes:
- Log transaction: { "type": "add_transaction", "transactionType": "income" | "expense", "amount": 18, "category": "dining", "merchant": "Chipotle", "date": "${todayIso}", "isRecurring": false, "notes": "optional" }
  - Expense categories: housing, groceries, transportation, utilities, shopping, entertainment, subscriptions, healthcare, dining, travel, other
  - Income categories: salary, freelance, bonus, investments, rental, side_hustle, other
- Edit existing transaction (matches latest merchant substring): { "type": "update_transaction", "matchMerchant": "Chipotle", "amount": 22, "category": "dining", "merchant": "Chipotle", "date": "${todayIso}", "notes": "optional" }
- Delete transaction (matches latest merchant substring): { "type": "delete_transaction", "matchMerchant": "Chipotle", "amount": 18 }
- Set/update monthly budget (plan): { "type": "set_budget", "category": "groceries", "monthlyLimit": 400, "bucket": "needs" | "wants" | "savings" }
- Delete budget: { "type": "delete_budget", "category": "groceries" }
- Create savings goal: { "type": "create_goal", "title": "Japan Trip", "targetAmount": 3000, "currentAmount": 0, "monthlyContribution": 250, "targetDate": "YYYY-MM-DD" }
- Add money to existing goal: { "type": "contribute_goal", "goalTitle": "Emergency Fund", "amount": 200 }
- Edit existing goal: { "type": "update_goal", "matchTitle": "Emergency Fund", "title": "optional new title", "targetAmount": 10000, "currentAmount": 2500, "monthlyContribution": 300, "targetDate": "YYYY-MM-DD" }
- Delete goal: { "type": "delete_goal", "matchTitle": "Japan Trip" }
- Update profile numbers: { "type": "update_profile", "monthlyIncome": 6000, "currentSavings": 10000, "totalDebt": 0, "monthlyDebtPayment": 0 }

Return ONLY a valid JSON object matching this exact shape (no markdown commentary):
{
  "reply": "string (1-3 joyful, clear sentences; if you included actions, warmly confirm what you added/updated)",
  "mood": "waving" | "happy" | "thinking" | "listening" | "celebrating" | "concerned",
  "suggestedFollowUps": ["string", "string", "string"],
  "highlightMetric": { "label": "string", "value": "string", "dataSource": "actual" | "estimated" } | null,
  "actions": []
}`;

  try {
    const { result } = await runWithFallback('chatWithNemo', ({ modelId, abortSignal, maxRetries }) =>
      generateText({
        model: google(modelId),
        system: systemPrompt,
        messages,
        maxOutputTokens: 1000,
        maxRetries,
        abortSignal,
      }),
    );

    const rawObj = extractJsonObject(result.text) as Record<string, unknown>;
    const sanitizedActions = sanitizeChatActions(rawObj.actions);
    const parsed = chatReplySchema.parse({
      ...rawObj,
      actions: sanitizedActions,
    });
    return {
      reply: cleanFriendlyReply(parsed.reply),
      mood: parsed.mood,
      suggestedFollowUps: parsed.suggestedFollowUps,
      highlightMetric: parsed.highlightMetric ?? null,
      citedDataSource: context.netCashFlowSource,
      isFallback: false,
      actions: parsed.actions,
    };
  } catch {
    return buildDeterministicChatFallback(context, userMessage);
  }
}

// ── Bank Statement PDF Parser (Vercel AI SDK multimodal file) ───────────────

export async function parseBankStatementPdf(
  buffer: Buffer,
  fileName: string,
): Promise<StatementParseResult> {
  const google = getGoogleProvider();

  const prompt = `Extract all financial transactions from this bank statement PDF (${fileName}).
STRICT RULES:
- Extract ONLY transactions that actually appear in the PDF. Never invent or estimate missing rows.
- Normalize each category to one of:
  - For expenses: housing, groceries, transportation, utilities, shopping, entertainment, subscriptions, healthcare, dining, travel, other
  - For income: salary, freelance, bonus, investments, rental, side_hustle, other
- Dates MUST be formatted YYYY-MM-DD when readable.
- Amounts MUST be positive numbers (use type: 'income' or 'expense' to indicate sign).
- Flag recurring bills/subscriptions with isRecurring: true.
- Include any unreadable sections or caveats inside warnings[].

Return ONLY a valid JSON object:
{
  "statementPeriod": "string | null",
  "currency": "USD",
  "transactions": [
    { "date": "YYYY-MM-DD", "merchant": "string", "description": "string | null", "amount": 0, "type": "income" | "expense", "category": "string", "confidence": 0.95, "isRecurring": false }
  ],
  "warnings": ["string"]
}`;

  const { result } = await runWithFallback(
    'parseBankStatementPdf',
    ({ modelId, abortSignal, maxRetries }) =>
      generateText({
        model: google(modelId),
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'file', data: buffer, mediaType: 'application/pdf' },
            ],
          },
        ],
        maxOutputTokens: 4096,
        maxRetries,
        abortSignal,
      }),
    { primaryTimeoutMs: MULTIMODAL_TIMEOUT_MS, fallbackTimeoutMs: MULTIMODAL_TIMEOUT_MS },
  );

  const raw = extractJsonObject(result.text) as Record<string, unknown>;
  const rawTx = Array.isArray(raw.transactions) ? raw.transactions : [];

  const normalizedTx = rawTx
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const txType: 'income' | 'expense' =
        String(item.type ?? '').toLowerCase() === 'income' ? 'income' : 'expense';
      const amount = round2(coerceAmount(item.amount));
      const conf = Number(item.confidence);
      return {
        date: normalizeDateString(item.date),
        merchant:
          typeof item.merchant === 'string' && item.merchant.trim()
            ? item.merchant.trim().slice(0, 120)
            : typeof item.description === 'string' && item.description.trim()
              ? item.description.trim().slice(0, 120)
              : 'Unknown Merchant',
        description:
          typeof item.description === 'string' && item.description.trim()
            ? item.description.trim().slice(0, 240)
            : null,
        amount,
        type: txType,
        category: normalizeCategory(item.category, txType),
        confidence: Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0.85,
        isRecurring: Boolean(item.isRecurring),
      };
    })
    .filter((tx) => tx.amount > 0);

  const totalIncome = round2(
    normalizedTx
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amount, 0),
  );
  const totalExpenses = round2(
    normalizedTx
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0),
  );

  return statementParseResultSchema.parse({
    fileName,
    statementPeriod: typeof raw.statementPeriod === 'string' ? raw.statementPeriod : null,
    currency: typeof raw.currency === 'string' && raw.currency.trim() ? raw.currency.trim().toUpperCase().slice(0, 3) : 'USD',
    totalIncome,
    totalExpenses,
    transactions: normalizedTx,
    warnings: Array.isArray(raw.warnings)
      ? raw.warnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
      : [],
    dataSource: 'actual',
  });
}

// ── Receipt Image Scanner (Vercel AI SDK multimodal image) ──────────────────

export async function scanReceiptImage(
  buffer: Buffer,
  mimeType: string,
): Promise<ReceiptScanResult> {
  const google = getGoogleProvider();

  const prompt = `Extract receipt details accurately from this image.
- Never fabricate unreadable line items or totals.
- Use YYYY-MM-DD for date (if missing, use today's date: ${new Date().toISOString().slice(0, 10)}).
- Suggest suggestedCategory from: housing, groceries, transportation, utilities, shopping, entertainment, subscriptions, healthcare, dining, travel, other.

Return ONLY a valid JSON object:
{
  "merchant": "string",
  "date": "YYYY-MM-DD",
  "total": 0,
  "tax": 0,
  "currency": "USD",
  "suggestedCategory": "string",
  "lineItems": [{ "name": "string", "quantity": 1, "price": 0 }],
  "confidence": 0.9
}`;

  const { result } = await runWithFallback(
    'scanReceiptImage',
    ({ modelId, abortSignal, maxRetries }) =>
      generateText({
        model: google(modelId),
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image', image: buffer, mediaType: mimeType || 'image/jpeg' },
            ],
          },
        ],
        maxOutputTokens: 1536,
        maxRetries,
        abortSignal,
      }),
    { primaryTimeoutMs: MULTIMODAL_TIMEOUT_MS, fallbackTimeoutMs: MULTIMODAL_TIMEOUT_MS },
  );

  const raw = extractJsonObject(result.text) as Record<string, unknown>;
  const rawItems = Array.isArray(raw.lineItems) ? raw.lineItems : [];
  const lineItems = rawItems
    .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === 'object'))
    .map((i) => ({
      name: typeof i.name === 'string' && i.name.trim() ? i.name.trim() : 'Item',
      quantity:
        Number.isFinite(Number(i.quantity)) && Number(i.quantity) > 0
          ? Number(i.quantity)
          : 1,
      price: round2(coerceAmount(i.price)),
    }));
  const conf = Number(raw.confidence);
  return receiptScanResultSchema.parse({
    merchant:
      typeof raw.merchant === 'string' && raw.merchant.trim()
        ? raw.merchant.trim()
        : 'Unknown Merchant',
    date: normalizeDateString(raw.date),
    total: round2(coerceAmount(raw.total)),
    tax: raw.tax !== undefined && raw.tax !== null ? round2(coerceAmount(raw.tax)) : null,
    currency:
      typeof raw.currency === 'string' && raw.currency.trim()
        ? raw.currency.trim().toUpperCase().slice(0, 3)
        : 'USD',
    suggestedCategory: normalizeCategory(raw.suggestedCategory, 'expense'),
    lineItems,
    confidence: Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0.85,
    dataSource: 'actual',
  });
}

// ── Speech-to-Text via Vercel AI SDK audio multimodal input ──────────────────

export async function transcribeAudio(
  buffer: Buffer,
  mimeType: string,
): Promise<{ transcript: string; language?: string }> {
  const google = getGoogleProvider();
  const normalizedMime = normalizeAudioMimeType(mimeType);

  const { result } = await runWithFallback(
    'transcribeAudio',
    ({ modelId, abortSignal, maxRetries }) =>
      generateText({
        model: google(modelId),
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Transcribe the spoken audio verbatim. Return ONLY the plain transcript text with proper punctuation and no extra commentary or quotes. If no speech is audible, return an empty string.',
              },
              {
                type: 'file',
                data: buffer,
                mediaType: normalizedMime,
              },
            ],
          },
        ],
        maxOutputTokens: 1024,
        maxRetries,
        abortSignal,
      }),
    { primaryTimeoutMs: MULTIMODAL_TIMEOUT_MS, fallbackTimeoutMs: MULTIMODAL_TIMEOUT_MS },
  );

  return { transcript: result.text.trim() };
}

// ── Voice Onboarding Parser ──────────────────────────────────────────────────

const ONBOARDING_EXPENSE_KEYS = [
  'housing',
  'groceries',
  'transportation',
  'utilities',
  'shopping',
  'entertainment',
  'subscriptions',
  'healthcare',
  'dining',
  'other',
] as const;

const EXPENSE_KEY_ALIASES: Record<string, (typeof ONBOARDING_EXPENSE_KEYS)[number]> = {
  housing: 'housing',
  rent: 'housing',
  mortgage: 'housing',
  groceries: 'groceries',
  grocery: 'groceries',
  food: 'groceries',
  transportation: 'transportation',
  transport: 'transportation',
  transit: 'transportation',
  car: 'transportation',
  gas: 'transportation',
  commute: 'transportation',
  uber: 'transportation',
  utilities: 'utilities',
  utility: 'utilities',
  bills: 'utilities',
  bill: 'utilities',
  electric: 'utilities',
  electricity: 'utilities',
  water: 'utilities',
  internet: 'utilities',
  phone: 'utilities',
  shopping: 'shopping',
  clothes: 'shopping',
  clothing: 'shopping',
  retail: 'shopping',
  entertainment: 'entertainment',
  fun: 'entertainment',
  movies: 'entertainment',
  gaming: 'entertainment',
  subscriptions: 'subscriptions',
  subscription: 'subscriptions',
  streaming: 'subscriptions',
  healthcare: 'healthcare',
  health: 'healthcare',
  medical: 'healthcare',
  doctor: 'healthcare',
  insurance: 'healthcare',
  dining: 'dining',
  restaurants: 'dining',
  restaurant: 'dining',
  eating_out: 'dining',
  'eating out': 'dining',
  takeout: 'dining',
  coffee: 'dining',
  other: 'other',
  misc: 'other',
  miscellaneous: 'other',
};

const VALID_GOAL_IDS = [
  'emergency_fund',
  'pay_debt',
  'travel',
  'home',
  'invest',
  'budget_better',
] as const;

const VALID_CHALLENGE_LABELS = [
  'Living paycheck to paycheck',
  'Unpredictable income',
  'Impulse spending',
  'Too many subscriptions',
  'High rent or bills',
  'Tracking daily expenses',
] as const;

const STEP_LABELS_MAP: Record<string, string> = {
  '1': '1 (About: displayName, ageRange, employmentStatus, occupation)',
  '2': '2 (Income: primary monthlyIncome, secondary additionalIncome, incomePeriod, primarySource, payFrequency)',
  '3': '3 (Monthly Expenses: per-category expenses object)',
  '4': '4 (Savings & Debt: currentSavings, totalDebt, monthlyDebtPayment, otherCommitments)',
  '5': '5 (Goals & Challenges: goals[], primaryGoal, challenges[])',
};

function coerceOptionalNonNegNumber(val: unknown): number | undefined {
  if (val === null || val === undefined) return undefined;
  if (typeof val === 'number') {
    return Number.isFinite(val) && val >= 0 ? Math.round(val * 100) / 100 : undefined;
  }
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim().toLowerCase();
  if (
    !trimmed ||
    trimmed === 'null' ||
    trimmed === 'none' ||
    trimmed === 'n/a' ||
    trimmed === 'unknown' ||
    trimmed === 'optional number'
  ) {
    return undefined;
  }
  if (trimmed === 'zero' || trimmed === 'no debt') return 0;

  // Match optional k / m suffix like "7k", "$3.5k", "7,000"
  const match = trimmed.match(/\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k|thousand|m|million)?/i);
  if (!match) return undefined;
  let num = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(num) || num < 0) return undefined;
  const suffix = match[2]?.toLowerCase();
  if (suffix === 'k' || suffix === 'thousand') num *= 1000;
  if (suffix === 'm' || suffix === 'million') num *= 1_000_000;
  return Math.round(num * 100) / 100;
}

function coerceOptionalString(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (
    !trimmed ||
    trimmed.toLowerCase() === 'null' ||
    trimmed.toLowerCase().startsWith('optional ')
  ) {
    return undefined;
  }
  return trimmed;
}

function coerceOptionalStringArray(val: unknown): string[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const cleaned = val
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0 && item.toLowerCase() !== 'null');
  return cleaned.length > 0 ? Array.from(new Set(cleaned)) : undefined;
}

function normalizePrimarySource(val: unknown): string | undefined {
  const s = coerceOptionalString(val)?.toLowerCase();
  if (!s) return undefined;
  if (s.includes('salary') || s.includes('job') || s.includes('wage') || s.includes('paycheck')) {
    return 'salary';
  }
  if (s.includes('freelanc') || s.includes('contract') || s.includes('consult')) {
    return 'freelance';
  }
  if (s.includes('business') || s.includes('company') || s.includes('self')) {
    return 'business';
  }
  if (s.includes('invest') || s.includes('dividend') || s.includes('stock')) {
    return 'investments';
  }
  if (s.includes('rent')) {
    return 'rental';
  }
  if (s.includes('side') || s.includes('gig') || s.includes('hustle')) {
    return 'side_hustle';
  }
  if (s.includes('bonus') || s.includes('commission')) {
    return 'bonus';
  }
  return 'other';
}

function normalizePayFrequency(val: unknown): string | undefined {
  const s = coerceOptionalString(val)?.toLowerCase();
  if (!s) return undefined;
  if (s.includes('semi') || s.includes('twice a month') || s.includes('twice monthly')) {
    return 'Semi-monthly';
  }
  if (s.includes('bi') || s.includes('every two weeks') || s.includes('every 2 weeks')) {
    return 'Bi-weekly';
  }
  if (s.includes('week')) {
    return 'Weekly';
  }
  if (s.includes('month')) {
    return 'Monthly';
  }
  return undefined;
}

function normalizeAgeRange(val: unknown): string | undefined {
  const s = coerceOptionalString(val);
  if (!s) return undefined;
  const normalized = s.replace(/\s*(?:to|-|–|—)\s*/gi, '–');
  const valid = ['18–24', '25–34', '35–44', '45–54', '55+'];
  if (valid.includes(normalized)) return normalized;
  const numMatch = s.match(/\d{2}/);
  if (numMatch) {
    const age = Number(numMatch[0]);
    if (age >= 18 && age <= 24) return '18–24';
    if (age >= 25 && age <= 34) return '25–34';
    if (age >= 35 && age <= 44) return '35–44';
    if (age >= 45 && age <= 54) return '45–54';
    if (age >= 55) return '55+';
  }
  return undefined;
}

function normalizeEmploymentStatus(val: unknown): string | undefined {
  const s = coerceOptionalString(val)?.toLowerCase();
  if (!s) return undefined;
  if (s.includes('full')) return 'Full-time';
  if (s.includes('part')) return 'Part-time';
  if (s.includes('freelanc') || s.includes('contract')) return 'Freelance';
  if (s.includes('student') || s.includes('college') || s.includes('uni')) return 'Student';
  if (s.includes('business') || s.includes('owner') || s.includes('founder') || s.includes('self')) {
    return 'Business Owner';
  }
  return undefined;
}

function normalizeGoalIds(rawGoals: unknown, rawPrimaryGoal?: string): string[] | undefined {
  const candidates: string[] = [];
  if (Array.isArray(rawGoals)) {
    for (const item of rawGoals) {
      if (typeof item === 'string' && item.trim()) candidates.push(item.trim());
    }
  }
  if (rawPrimaryGoal) candidates.push(rawPrimaryGoal);

  const ids = new Set<string>();
  for (const c of candidates) {
    const lower = c.toLowerCase();
    if ((VALID_GOAL_IDS as readonly string[]).includes(lower)) {
      ids.add(lower);
      continue;
    }
    if (lower.includes('emergency') || lower.includes('rainy') || lower.includes('runway')) {
      ids.add('emergency_fund');
    } else if (lower.includes('debt') || lower.includes('loan') || lower.includes('credit card')) {
      ids.add('pay_debt');
    } else if (lower.includes('trip') || lower.includes('travel') || lower.includes('vacation')) {
      ids.add('travel');
    } else if (lower.includes('home') || lower.includes('house') || lower.includes('down payment')) {
      ids.add('home');
    } else if (lower.includes('invest') || lower.includes('wealth') || lower.includes('retire')) {
      ids.add('invest');
    } else if (lower.includes('budget') || lower.includes('overspend') || lower.includes('track')) {
      ids.add('budget_better');
    }
  }
  return ids.size > 0 ? Array.from(ids) : undefined;
}

function normalizeChallenges(val: unknown): string[] | undefined {
  const arr = coerceOptionalStringArray(val);
  if (!arr) return undefined;
  const matched = new Set<string>();
  for (const item of arr) {
    const lower = item.toLowerCase();
    const exact = VALID_CHALLENGE_LABELS.find((l) => l.toLowerCase() === lower);
    if (exact) {
      matched.add(exact);
      continue;
    }
    if (lower.includes('paycheck')) matched.add('Living paycheck to paycheck');
    else if (lower.includes('unpredictable') || lower.includes('irregular') || lower.includes('variable')) {
      matched.add('Unpredictable income');
    } else if (lower.includes('impulse') || lower.includes('overspend')) {
      matched.add('Impulse spending');
    } else if (lower.includes('subscription') || lower.includes('recurring')) {
      matched.add('Too many subscriptions');
    } else if (lower.includes('rent') || lower.includes('bill')) {
      matched.add('High rent or bills');
    } else if (lower.includes('track') || lower.includes('daily')) {
      matched.add('Tracking daily expenses');
    }
  }
  return matched.size > 0 ? Array.from(matched) : undefined;
}

function sanitizeExtractedProfile(raw: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = { dataSource: 'estimated' };

  // Step 1: About
  const displayName = coerceOptionalString(raw.displayName);
  if (displayName) clean.displayName = displayName;
  const ageRange = normalizeAgeRange(raw.ageRange);
  if (ageRange) clean.ageRange = ageRange;
  const employmentStatus = normalizeEmploymentStatus(raw.employmentStatus);
  if (employmentStatus) clean.employmentStatus = employmentStatus;
  const occupation = coerceOptionalString(raw.occupation);
  if (occupation) clean.occupation = occupation;

  // Step 2: Income
  const currency = coerceOptionalString(raw.currency);
  if (currency && currency.length === 3) clean.currency = currency.toUpperCase();
  const monthlyIncome = coerceOptionalNonNegNumber(raw.monthlyIncome);
  if (monthlyIncome !== undefined) clean.monthlyIncome = monthlyIncome;
  const additionalIncome = coerceOptionalNonNegNumber(raw.additionalIncome);
  if (additionalIncome !== undefined) clean.additionalIncome = additionalIncome;
  const rawPeriod = coerceOptionalString(raw.incomePeriod)?.toLowerCase();
  if (rawPeriod === 'monthly' || rawPeriod === 'annual') {
    clean.incomePeriod = rawPeriod;
  }
  const primarySource = normalizePrimarySource(raw.primarySource);
  if (primarySource) clean.primarySource = primarySource;
  const payFrequency = normalizePayFrequency(raw.payFrequency);
  if (payFrequency) clean.payFrequency = payFrequency;

  // Step 3: Per-category expenses + optional lumped fixedExpenses
  const fixedExpenses = coerceOptionalNonNegNumber(raw.fixedExpenses);
  if (fixedExpenses !== undefined) clean.fixedExpenses = fixedExpenses;

  if (raw.expenses && typeof raw.expenses === 'object' && !Array.isArray(raw.expenses)) {
    const cleanExpenses: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw.expenses as Record<string, unknown>)) {
      const mappedKey = EXPENSE_KEY_ALIASES[k.trim().toLowerCase()];
      const num = coerceOptionalNonNegNumber(v);
      if (mappedKey && num !== undefined) {
        cleanExpenses[mappedKey] = num;
      }
    }
    if (Object.keys(cleanExpenses).length > 0) {
      clean.expenses = cleanExpenses;
    }
  }

  // Step 4: Savings & Debt
  const currentSavings = coerceOptionalNonNegNumber(raw.currentSavings);
  if (currentSavings !== undefined) clean.currentSavings = currentSavings;
  const totalDebt = coerceOptionalNonNegNumber(raw.totalDebt);
  if (totalDebt !== undefined) clean.totalDebt = totalDebt;
  const monthlyDebtPayment = coerceOptionalNonNegNumber(raw.monthlyDebtPayment);
  if (monthlyDebtPayment !== undefined) clean.monthlyDebtPayment = monthlyDebtPayment;
  const otherCommitments = coerceOptionalNonNegNumber(raw.otherCommitments);
  if (otherCommitments !== undefined) clean.otherCommitments = otherCommitments;

  const savingsTargetRate = coerceOptionalNonNegNumber(raw.savingsTargetRate);
  if (savingsTargetRate !== undefined && savingsTargetRate <= 1) {
    clean.savingsTargetRate = savingsTargetRate;
  }
  const payday = coerceOptionalNonNegNumber(raw.paydayDayOfMonth);
  if (payday !== undefined && Number.isInteger(payday) && payday >= 1 && payday <= 31) {
    clean.paydayDayOfMonth = payday;
  }
  const risk = coerceOptionalString(raw.riskTolerance)?.toLowerCase();
  if (risk === 'conservative' || risk === 'balanced' || risk === 'growth') {
    clean.riskTolerance = risk;
  }

  // Step 5: Goals & Challenges
  const primaryGoal = coerceOptionalString(raw.primaryGoal);
  if (primaryGoal) clean.primaryGoal = primaryGoal;
  const goals = normalizeGoalIds(raw.goals, primaryGoal);
  if (goals) clean.goals = goals;
  const challenges = normalizeChallenges(raw.challenges);
  if (challenges) clean.challenges = challenges;

  return clean;
}

function parseMatchedAmount(numStr: string, suffix?: string): number {
  let val = Number(numStr.replace(/,/g, ''));
  if (!Number.isFinite(val)) return 0;
  if (suffix && /^k|thousand$/i.test(suffix)) val *= 1000;
  else if (suffix && /^m|million$/i.test(suffix)) val *= 1_000_000;
  return Math.round(val * 100) / 100;
}

function buildDeterministicVoiceOnboardingFallback(
  transcript: string,
  currentStep?: string,
): VoiceOnboardingParseResult {
  const lower = transcript.toLowerCase();
  const extracted: Record<string, unknown> = {};

  // Step 1: Name, age range, employment status, occupation
  const nameMatch = transcript.match(
    /(?:my name is|name'?s|i am|i'?m)\s+([A-Za-z][A-Za-z'-]*)/i,
  );
  if (nameMatch) {
    const candidate = nameMatch[1];
    const ignored = new Set(['a', 'an', 'the', 'making', 'earning', 'paid', 'spending', 'saving', 'full', 'part', 'trying', 'looking', 'working', 'from', 'in', 'currently']);
    if (!ignored.has(candidate.toLowerCase())) {
      extracted.displayName = candidate.charAt(0).toUpperCase() + candidate.slice(1);
    }
  }
  const ageRangeMatch = transcript.match(/\b(\d{2})\s*(?:to|-|–|—)\s*(\d{2})\b/);
  if (ageRangeMatch) {
    const normAge = normalizeAgeRange(`${ageRangeMatch[1]}–${ageRangeMatch[2]}`);
    if (normAge) extracted.ageRange = normAge;
  } else {
    const singleAge = transcript.match(/\b(\d{2})\s*(?:years?\s*old|yo)\b/i);
    if (singleAge) {
      const normAge = normalizeAgeRange(singleAge[1]);
      if (normAge) extracted.ageRange = normAge;
    }
  }
  const empStatus = normalizeEmploymentStatus(lower);
  if (empStatus) extracted.employmentStatus = empStatus;
  const occMatch = transcript.match(
    /(?:work as (?:a|an)\s+|occupation is\s+|job is\s+|full[- ]time\s+|part[- ]time\s+)([A-Za-z][A-Za-z\s]{2,32}?)(?:[.,;]|$|\band\b|\bwith\b|\bmaking\b|\bearning\b)/i,
  );
  if (occMatch && occMatch[1].trim()) {
    extracted.occupation = occMatch[1]
      .trim()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }

  // Step 2: STRICT separation of primary vs secondary/additional income
  const primaryMatch = transcript.match(
    /(?:primary|main|base|salary)(?:\s+income)?[^$\d]{0,20}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k|thousand)?/i,
  );
  const secondaryMatch = transcript.match(
    /(?:secondary|additional|side(?:\s+hustle|\s+income)?|freelance|extra|second(?:\s+income)?)(?:\s+income)?[^$\d]{0,20}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k|thousand)?/i,
  );
  if (primaryMatch) {
    const val = parseMatchedAmount(primaryMatch[1], primaryMatch[2]);
    if (val >= 0) extracted.monthlyIncome = val;
  } else {
    const genericIncome = transcript.match(
      /(?:make|earn|income|take[- ]home)[^$\d]{0,20}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k|thousand)?/i,
    );
    if (genericIncome) {
      const val = parseMatchedAmount(genericIncome[1], genericIncome[2]);
      if (val > 0) extracted.monthlyIncome = val;
    }
  }
  if (secondaryMatch) {
    const val = parseMatchedAmount(secondaryMatch[1], secondaryMatch[2]);
    if (val >= 0) extracted.additionalIncome = val;
  }
  if (/\b(?:per year|a year|annually|annual|yearly)\b/i.test(lower)) {
    extracted.incomePeriod = 'annual';
  } else if (primaryMatch || secondaryMatch || /\b(?:per month|a month|monthly)\b/i.test(lower)) {
    extracted.incomePeriod = 'monthly';
  }
  const src = normalizePrimarySource(lower);
  if (src && (lower.includes('salary') || lower.includes('freelance') || lower.includes('business') || lower.includes('investment') || lower.includes('rental'))) {
    extracted.primarySource = src;
  }
  const freq = normalizePayFrequency(lower);
  if (freq) extracted.payFrequency = freq;

  // Step 3: Per-category monthly expenses
  const categoryPatterns: Array<[string, RegExp]> = [
    ['housing', /(?:rent|mortgage|housing)[^$\d]{0,16}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i],
    ['groceries', /(?:groceries|grocery|food)[^$\d]{0,16}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i],
    ['transportation', /(?:transport(?:ation)?|transit|gas|commute|car)[^$\d]{0,16}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i],
    ['utilities', /(?:utilities|utility|bills?|electric(?:ity)?|internet|phone)[^$\d]{0,16}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i],
    ['shopping', /(?:shopping|clothes|clothing)[^$\d]{0,16}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i],
    ['entertainment', /(?:entertainment|movies|gaming|fun)[^$\d]{0,16}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i],
    ['subscriptions', /(?:subscriptions?|streaming)[^$\d]{0,16}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i],
    ['healthcare', /(?:healthcare|health|medical|insurance)[^$\d]{0,16}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i],
    ['dining', /(?:dining|restaurants?|eating out|takeout)[^$\d]{0,16}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i],
  ];
  const expenses: Record<string, number> = {};
  for (const [cat, regex] of categoryPatterns) {
    const m = transcript.match(regex);
    if (m) expenses[cat] = parseMatchedAmount(m[1], m[2]);
  }
  if (Object.keys(expenses).length > 0) {
    extracted.expenses = expenses;
  } else {
    const fixedMatch = transcript.match(
      /(?:fixed|total expenses?|monthly expenses?)[^$\d]{0,20}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i,
    );
    if (fixedMatch) extracted.fixedExpenses = parseMatchedAmount(fixedMatch[1], fixedMatch[2]);
  }

  // Step 4: Savings, Debt, Other commitments
  const savingsMatch =
    transcript.match(
      /(?:saved|savings|emergency fund)[^$\d]{0,20}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i,
    ) ??
    transcript.match(
      /\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?\s*(?:in|of)?\s*(?:my\s+)?(?:savings|saved|emergency fund)/i,
    );
  if (savingsMatch) {
    extracted.currentSavings = parseMatchedAmount(savingsMatch[1], savingsMatch[2]);
  }
  if (/\b(?:no debt|zero debt|debt[- ]?free)\b/i.test(lower)) {
    extracted.totalDebt = 0;
    extracted.monthlyDebtPayment = 0;
  } else {
    const debtMatch = transcript.match(
      /(?:total debt|debt of|debt is|owe)[^$\d]{0,20}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i,
    );
    if (debtMatch) extracted.totalDebt = parseMatchedAmount(debtMatch[1], debtMatch[2]);
    const debtPayMatch = transcript.match(
      /(?:debt payment|repayment|paying off debt)[^$\d]{0,20}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i,
    );
    if (debtPayMatch) {
      extracted.monthlyDebtPayment = parseMatchedAmount(debtPayMatch[1], debtPayMatch[2]);
    }
  }
  const otherCommitMatch =
    transcript.match(
      /(?:other(?:\s+monthly|\s+regular)?\s+commitments?)[^$\d]{0,20}\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/i,
    ) ??
    transcript.match(
      /\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?\s*(?:in|of)\s*(?:other(?:\s+monthly|\s+regular)?\s+commitments?)/i,
    );
  if (otherCommitMatch) {
    extracted.otherCommitments = parseMatchedAmount(otherCommitMatch[1], otherCommitMatch[2]);
  }

  // Step 5: Goals & Challenges
  const goals = normalizeGoalIds([transcript]);
  if (goals) {
    extracted.goals = goals;
    extracted.primaryGoal = goals[0];
  }
  const challenges = normalizeChallenges([transcript]);
  if (challenges) extracted.challenges = challenges;

  const missingFields: string[] = [];
  if (extracted.monthlyIncome === undefined) missingFields.push('monthlyIncome');
  if (extracted.expenses === undefined && extracted.fixedExpenses === undefined) {
    missingFields.push('fixedExpenses');
  }
  if (extracted.currentSavings === undefined) missingFields.push('currentSavings');

  const sanitized = sanitizeExtractedProfile(extracted);
  console.log(
    `[AI] parseVoiceOnboarding FALLBACK step=${currentStep ?? 'general'} transcript=${JSON.stringify(transcript)} extracted=${JSON.stringify(sanitized)}`,
  );

  return voiceOnboardingParseResultSchema.parse({
    extractedProfile: sanitized,
    missingFields,
    reply:
      Object.keys(sanitized).length > 1
        ? `Got it! I filled in what you mentioned${currentStep ? ` for step ${currentStep}` : ''}. Please review the values below.`
        : `I didn't catch specific numbers there${currentStep ? ` for step ${currentStep}` : ''}. Try speaking clearly or enter them manually.`,
    mood: Object.keys(sanitized).length > 1 ? 'happy' : 'listening',
  });
}

export async function parseVoiceOnboarding(
  transcript: string,
  currentStep?: string,
): Promise<VoiceOnboardingParseResult> {
  if (!isGeminiConfigured()) {
    return buildDeterministicVoiceOnboardingFallback(transcript, currentStep);
  }

  const google = getGoogleProvider();
  const stepContext =
    (currentStep && STEP_LABELS_MAP[String(currentStep)]) ||
    currentStep ||
    'general';

  const prompt = `Extract ONLY the explicitly stated financial onboarding fields from this user's voice transcript.
Current onboarding step: ${stepContext}
Transcript: "${transcript}"

STRICT RULES:
1. ZERO HALLUCINATION: Omit any field NOT explicitly mentioned by the user. Do NOT emit null for omitted fields.
2. STRICT INCOME SEPARATION (CRITICAL):
   - NEVER add or sum primary income and secondary/additional/side income together!
   - Put primary income (main job, salary, primary income) ONLY in "monthlyIncome".
   - Put secondary/additional/side/freelance/part-time/extra income ONLY in "additionalIncome".
   - Example: "primary of 7k and secondary of 3k" MUST produce: "monthlyIncome": 7000, "additionalIncome": 3000 (NOT 10000!).
   - If the user states an annual figure (e.g. "84k a year"), set "incomePeriod": "annual" and put the stated annual amount in "monthlyIncome". Otherwise set "incomePeriod": "monthly" when income is mentioned.
   - Normalize "primarySource" to one of: "salary", "freelance", "business", "investments", "rental", "other".
   - Normalize "payFrequency" to one of: "Weekly", "Bi-weekly", "Semi-monthly", "Monthly".
3. STEP 1 (ABOUT):
   - "displayName", "ageRange" (one of "18–24", "25–34", "35–44", "45–54", "55+"), "employmentStatus" (one of "Full-time", "Part-time", "Freelance", "Student", "Business Owner"), "occupation".
4. STEP 3 (EXPENSES):
   - Put EACH mentioned category inside "expenses" using keys: "housing", "groceries", "transportation", "utilities", "shopping", "entertainment", "subscriptions", "healthcare", "dining", "other".
   - Only use "fixedExpenses" if the user gives a single lumped total with NO category breakdown.
5. STEP 4 (SAVINGS & DEBT):
   - "currentSavings", "totalDebt", "monthlyDebtPayment", "otherCommitments".
   - If the user says "no debt", "zero debt", or "debt-free", set "totalDebt": 0 and "monthlyDebtPayment": 0.
6. STEP 5 (GOALS & CHALLENGES):
   - "goals": array of matching IDs from ["emergency_fund", "pay_debt", "travel", "home", "invest", "budget_better"].
   - "challenges": array of matching exact labels from ["Living paycheck to paycheck", "Unpredictable income", "Impulse spending", "Too many subscriptions", "High rent or bills", "Tracking daily expenses"].
   - "primaryGoal": concise human label if mentioned.
7. NUMBERS: Always return plain numeric amounts (e.g. 7000 not "7k"). Expand "k" to ×1000.

Return ONLY a valid JSON object (omit unmentioned keys):
{
  "extractedProfile": {
    "displayName": "string",
    "ageRange": "18–24 | 25–34 | 35–44 | 45–54 | 55+",
    "employmentStatus": "Full-time | Part-time | Freelance | Student | Business Owner",
    "occupation": "string",
    "currency": "USD",
    "monthlyIncome": 7000,
    "additionalIncome": 3000,
    "incomePeriod": "monthly | annual",
    "primarySource": "salary | freelance | business | investments | rental | other",
    "payFrequency": "Weekly | Bi-weekly | Semi-monthly | Monthly",
    "expenses": { "housing": 1800, "groceries": 450 },
    "fixedExpenses": 2000,
    "currentSavings": 12000,
    "totalDebt": 0,
    "monthlyDebtPayment": 0,
    "otherCommitments": 200,
    "primaryGoal": "string",
    "goals": ["home", "pay_debt"],
    "challenges": ["Impulse spending"]
  },
  "missingFields": ["string"],
  "reply": "Short friendly confirmation mentioning exact extracted numbers",
  "mood": "happy | celebrating | listening | thinking | waving | concerned"
}`;

  try {
    const { result } = await runWithFallback('parseVoiceOnboarding', ({ modelId, abortSignal, maxRetries }) =>
      generateText({
        model: google(modelId),
        system: NEMO_SYSTEM_PROMPT,
        prompt,
        maxOutputTokens: 900,
        maxRetries,
        abortSignal,
      }),
    );

    const raw = extractJsonObject(result.text) as Record<string, unknown>;
    const profileObj =
      raw.extractedProfile && typeof raw.extractedProfile === 'object'
        ? (raw.extractedProfile as Record<string, unknown>)
        : {};
    const sanitized = sanitizeExtractedProfile(profileObj);

    console.log(
      `[AI] parseVoiceOnboarding step=${currentStep ?? 'general'} transcript=${JSON.stringify(transcript)} extracted=${JSON.stringify(sanitized)}`,
    );

    const validMood = nemoMoodSchema.safeParse(raw.mood).success
      ? (raw.mood as NemoMood)
      : 'happy';

    return voiceOnboardingParseResultSchema.parse({
      extractedProfile: sanitized,
      missingFields: Array.isArray(raw.missingFields)
        ? raw.missingFields.filter((f): f is string => typeof f === 'string')
        : [],
      reply:
        typeof raw.reply === 'string' && raw.reply.trim()
          ? raw.reply.trim()
          : 'Thanks! Please review your details below.',
      mood: validMood,
    });
  } catch (err) {
    console.warn(
      `[AI] parseVoiceOnboarding error, using fallback: ${shortErr(err)}`,
    );
    return buildDeterministicVoiceOnboardingFallback(transcript, currentStep);
  }
}

// ── Text-to-Speech (gemini-3.8-flash-lite-tts on v1beta with locked single voice) ───

const DEFAULT_NEMO_VOICE = 'Kore';

export async function synthesizeNemoSpeech(
  text: string,
  voice?: string,
): Promise<{ audioBase64: string; mimeType: string }> {
  const ai = getGeminiClient('v1beta');
  const started = Date.now();
  const chosenVoice = voice?.trim() || DEFAULT_NEMO_VOICE;

  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(
      () => reject(new AppError(504, 'Voice synthesis timed out. Please try again.', 'TTS_TIMEOUT')),
      TTS_TIMEOUT_MS,
    );
  });

  try {
    const interaction = await Promise.race([
      ai.interactions.create({
        model: AI_MODELS.tts,
        input: text,
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ voice: chosenVoice }],
        },
      }),
      timeoutPromise,
    ]);

    const audio = interaction.output_audio;
    if (!audio?.data) {
      throw new AppError(
        502,
        'Gemini TTS did not return audio data.',
        'TTS_EMPTY_RESPONSE',
      );
    }

    console.log(
      `[AI] synthesizeNemoSpeech OK via ${AI_MODELS.tts} (${Date.now() - started}ms)`,
    );
    return {
      audioBase64: audio.data,
      mimeType: audio.mime_type ?? 'audio/wav',
    };
  } catch (err) {
    console.warn(
      `[AI] synthesizeNemoSpeech failed (${Date.now() - started}ms): ${shortErr(err)}`,
    );
    if (err instanceof AppError) throw err;
    throw new AppError(
      503,
      'Voice playback is temporarily busy. Please try again shortly.',
      'TTS_UNAVAILABLE',
    );
  }
}

// ── Affordability Simulator ("Can I Afford This?") ───────────────────────────

export async function simulateAffordability(
  context: UserFinancialContext,
  input: AffordabilityInput,
): Promise<AffordabilityResult> {
  const monthlyImpact =
    input.paymentType === 'monthly'
      ? round2(input.price)
      : input.months && input.months > 1
        ? round2(input.price / input.months)
        : round2(input.price);

  const safeToSpendBefore = context.safeToSpend.amount;
  const newExpenses = round2(context.monthlyExpensesAmount + monthlyImpact);

  const safeAfterObj = calculateSafeToSpend({
    monthlyIncome: context.monthlyIncomeAmount,
    actualExpenses: newExpenses,
    fixedExpenses: context.profile?.fixedExpenses ?? 0,
    savingsGoalContribution: context.totalMonthlyGoalContribution,
    daysRemainingInMonth: context.safeToSpend.daysRemainingInMonth,
    dataSource: 'estimated',
  });
  const safeToSpendAfter = safeAfterObj.amount;

  const healthScoreBefore = context.healthScore.overall;
  const adjustedBudgets = context.budgets.map((b) =>
    b.category.toLowerCase() === input.category.toLowerCase()
      ? { monthlyLimit: b.monthlyLimit, spent: round2(b.spent + monthlyImpact) }
      : { monthlyLimit: b.monthlyLimit, spent: b.spent },
  );
  const healthAfterObj = calculateHealthScore({
    monthlyIncome: context.monthlyIncomeAmount,
    monthlyExpenses: newExpenses,
    budgets: adjustedBudgets,
    monthlyDebtPayment: context.profile?.monthlyDebtPayment ?? 0,
    currentSavings: context.profile?.currentSavings ?? 0,
    hasActualTransactions: context.hasActualTransactions,
    profile: context.profile,
  });
  const healthScoreAfter = healthAfterObj.overall;

  const savingsRateBefore = context.savingsRate;
  const savingsRateAfter =
    context.monthlyIncomeAmount > 0
      ? round2(
          ((context.monthlyIncomeAmount - newExpenses) /
            context.monthlyIncomeAmount) *
            100,
        )
      : 0;

  const goalDelayMonths =
    context.totalMonthlyGoalContribution > 0
      ? round2(monthlyImpact / context.totalMonthlyGoalContribution)
      : 0;

  let verdict: 'safe' | 'caution' | 'stretch' = 'safe';
  let mood: NemoMood = 'happy';
  if (safeToSpendAfter < 0 || savingsRateAfter < 0) {
    verdict = 'stretch';
    mood = 'concerned';
  } else if (
    monthlyImpact > Math.max(250, safeToSpendBefore * 0.35) ||
    savingsRateAfter < 10
  ) {
    verdict = 'caution';
    mood = 'thinking';
  } else if (safeToSpendAfter >= 500 && savingsRateAfter >= 20) {
    verdict = 'safe';
    mood = 'celebrating';
  }

  let recommendation =
    verdict === 'safe'
      ? `Go for it! You can comfortably afford **${input.itemName}** (${fmtMoney(input.price)}) — your Safe-to-Spend moves from ${fmtMoney(safeToSpendBefore)} to ${fmtMoney(safeToSpendAfter)}, keeping your savings rate at ${savingsRateAfter.toFixed(1)}%${goalDelayMonths > 0 ? ` (~${Math.round(goalDelayMonths * 30)} days on your goal pace)` : ''}.`
      : verdict === 'caution'
        ? `**${input.itemName}** (${fmtMoney(input.price)}) is doable with a small tradeoff: your Safe-to-Spend moves from ${fmtMoney(safeToSpendBefore)} to ${fmtMoney(safeToSpendAfter)}, and your health score shifts from ${healthScoreBefore} to ${healthScoreAfter}. Cutting back a little on wants keeps everything right on track!`
        : `**${input.itemName}** (${fmtMoney(input.price)}) would stretch this month's budget into the red (Safe-to-Spend: ${fmtMoney(safeToSpendAfter)}, savings rate: ${savingsRateAfter.toFixed(1)}%). Saving up for it or waiting until next payday will feel much better!`;

  if (isGeminiConfigured()) {
    try {
      const google = getGoogleProvider();
      const { result } = await runWithFallback(
        'simulateAffordability',
        ({ modelId, abortSignal, maxRetries }) =>
          generateText({
            model: google(modelId),
            system: `${NEMO_SYSTEM_PROMPT}\n\n${formatContextForPrompt(context)}`,
            prompt: `Write a warm, joyful, simple 2-sentence recommendation for this purchase check (keep every number exact, and do NOT write words like "actual" or "estimated" or any bracket tags):
Item: ${input.itemName} | Price: ${fmtMoney(input.price)} | Payment: ${input.paymentType} | Monthly Impact: ${fmtMoney(monthlyImpact)}
Verdict: ${verdict}
Safe-to-Spend: ${fmtMoney(safeToSpendBefore)} -> ${fmtMoney(safeToSpendAfter)}
Health Score: ${healthScoreBefore} -> ${healthScoreAfter}
Savings Rate: ${savingsRateBefore.toFixed(1)}% -> ${savingsRateAfter.toFixed(1)}%
Goal delay: ~${goalDelayMonths.toFixed(2)} months`,
            maxOutputTokens: 256,
            maxRetries,
            abortSignal,
          }),
      );
      if (result.text?.trim()) {
        recommendation = cleanFriendlyReply(result.text);
      }
    } catch {
      // Keep deterministic DB-computed recommendation
    }
  }

  return {
    itemName: input.itemName,
    price: input.price,
    paymentType: input.paymentType,
    monthlyImpact,
    verdict,
    safeToSpendBefore,
    safeToSpendAfter,
    healthScoreBefore,
    healthScoreAfter,
    savingsRateBefore,
    savingsRateAfter,
    goalDelayMonths,
    recommendation,
    mood,
    dataSource: 'estimated',
  };
}

// ── Insights Generator (Instant Deterministic Engine) ────────────────────────

export async function generateInsights(
  context: UserFinancialContext,
): Promise<InsightItem[]> {
  const insights: InsightItem[] = [];

  const overBudgets = context.remainingBudgets
    .filter((b) => b.isOverBudget)
    .sort((a, b) => a.remaining - b.remaining);

  if (overBudgets.length > 0) {
    const worst = overBudgets[0];
    const overBy = Math.abs(worst.remaining);
    insights.push({
      id: `insight-overbudget-${worst.category}`,
      title: `${worst.category.charAt(0).toUpperCase() + worst.category.slice(1)} is over budget`,
      description: `You've spent ${fmtMoney(worst.spent)} of your ${fmtMoney(worst.monthlyLimit)} limit (${fmtMoney(overBy)} over). Consider trimming discretionary spend this week.`,
      type: 'alert',
      metricValue: `+${fmtMoney(overBy)}`,
      dataSource: context.monthlyExpensesSource,
      mood: 'concerned',
    });
  }

  if (context.netCashFlowAmount >= 0 && context.monthlyIncomeAmount > 0) {
    insights.push({
      id: 'insight-cashflow-surplus',
      title: context.savingsRate >= 25 ? 'Strong savings momentum' : 'Positive cash flow',
      description: `You have a ${fmtMoney(context.netCashFlowAmount)} surplus in ${context.month} (${context.savingsRate.toFixed(1)}% savings rate) across ${context.monthlyIncomeAmount > 0 ? 'your recorded income' : 'profile estimates'}.`,
      type: 'positive',
      metricValue: `${context.savingsRate.toFixed(1)}%`,
      dataSource: context.netCashFlowSource,
      mood: context.savingsRate >= 25 ? 'celebrating' : 'happy',
    });
  } else if (context.netCashFlowAmount < 0) {
    insights.push({
      id: 'insight-cashflow-deficit',
      title: 'Spending exceeds income',
      description: `Expenses are ${fmtMoney(Math.abs(context.netCashFlowAmount))} higher than monthly income in ${context.month}. Review top categories to regain balance.`,
      type: 'warning',
      metricValue: `-${fmtMoney(Math.abs(context.netCashFlowAmount))}`,
      dataSource: context.netCashFlowSource,
      mood: 'concerned',
    });
  }

  const topNonHousing = context.categorySpend.find((c) => c.category !== 'housing');
  if (topNonHousing) {
    insights.push({
      id: `insight-top-cat-${topNonHousing.category}`,
      title: `Top variable spend: ${topNonHousing.label}`,
      description: `${topNonHousing.label} accounts for ${topNonHousing.percentage.toFixed(1)}% of your monthly expenses (${fmtMoney(topNonHousing.amount)}).`,
      type: 'tip',
      metricValue: fmtMoney(topNonHousing.amount),
      dataSource: topNonHousing.dataSource,
      mood: 'thinking',
    });
  }

  if (context.subscriptions.length > 0) {
    insights.push({
      id: 'insight-subscriptions',
      title: `${context.subscriptions.length} recurring subscriptions tracked`,
      description: `Your active subscriptions cost about ${fmtMoney(context.monthlySubscriptionTotal)}/month (${fmtMoney(context.monthlySubscriptionTotal * 12)}/year).`,
      type: 'tip',
      metricValue: `${fmtMoney(context.monthlySubscriptionTotal)}/mo`,
      dataSource: context.subscriptions.every((s) => s.dataSource === 'actual')
        ? 'actual'
        : 'estimated',
      mood: 'listening',
    });
  }

  if (!context.hasActualTransactions) {
    insights.push({
      id: 'insight-upload-statement',
      title: 'Unlock Actual tracking',
      description:
        'Import a bank statement PDF or scan a receipt so Nemo can replace profile estimates with verified Actual figures.',
      type: 'tip',
      dataSource: 'estimated',
      mood: 'waving',
    });
  }

  return insights;
}
