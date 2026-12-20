import { sendMessageInputSchema } from '@nemo/shared';
import crypto from 'node:crypto';
import { and, asc, desc, eq } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import {
  budgets,
  conversations,
  financialProfiles,
  messages,
  savingsGoals,
  transactions,
} from '../db/schema.js';
import { getRequestUserId } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { invalidateUserDashboardCache } from '../services/dashboardCache.js';
import { chatWithNemo, type NemoChatAction } from '../services/gemini.js';
import {
  buildUserFinancialContext,
  getCurrentMonth,
  mapConversationRow,
  mapMessageRow,
} from '../services/userContext.js';

export const chatRouter = Router();

interface ExecutedActionSummary {
  type: NemoChatAction['type'];
  summary: string;
}

async function executeNemoActions(
  userId: string,
  actions: NemoChatAction[],
): Promise<ExecutedActionSummary[]> {
  const executed: ExecutedActionSummary[] = [];
  const todayIso = new Date().toISOString().slice(0, 10);
  const currentMonth = getCurrentMonth();

  for (const action of actions) {
    try {
      if (action.type === 'add_transaction') {
        const cleanDate =
          action.date && /^\d{4}-\d{2}-\d{2}/.test(action.date)
            ? action.date.slice(0, 10)
            : todayIso;
        const cleanCategory = action.category.trim().toLowerCase();
        await db.insert(transactions).values({
          id: crypto.randomUUID(),
          userId,
          type: action.transactionType,
          amount: action.amount,
          category: cleanCategory,
          merchant: action.merchant.trim(),
          description: null,
          date: cleanDate,
          source: 'manual',
          dataSource: 'actual',
          isRecurring: Boolean(action.isRecurring),
          notes: action.notes?.trim() || null,
        });
        executed.push({
          type: 'add_transaction',
          summary: `Logged ${action.transactionType}: $${action.amount.toFixed(2)} at ${action.merchant.trim()} (${cleanCategory})`,
        });
      } else if (action.type === 'set_budget') {
        const cleanCategory = action.category.trim().toLowerCase();
        const existing = await db
          .select({ id: budgets.id })
          .from(budgets)
          .where(
            and(
              eq(budgets.userId, userId),
              eq(budgets.category, cleanCategory),
              eq(budgets.month, currentMonth),
            ),
          )
          .limit(1);

        if (existing.length > 0) {
          await db
            .update(budgets)
            .set({
              monthlyLimit: action.monthlyLimit,
              ...(action.bucket ? { bucket: action.bucket } : {}),
              dataSource: 'estimated',
              updatedAt: new Date(),
            })
            .where(eq(budgets.id, existing[0].id));
        } else {
          await db.insert(budgets).values({
            id: crypto.randomUUID(),
            userId,
            category: cleanCategory,
            monthlyLimit: action.monthlyLimit,
            month: currentMonth,
            bucket: action.bucket ?? 'wants',
            dataSource: 'estimated',
          });
        }
        executed.push({
          type: 'set_budget',
          summary: `Set ${cleanCategory} budget to $${action.monthlyLimit.toFixed(2)}/mo`,
        });
      } else if (action.type === 'create_goal') {
        await db.insert(savingsGoals).values({
          id: crypto.randomUUID(),
          userId,
          title: action.title.trim(),
          targetAmount: action.targetAmount,
          currentAmount: action.currentAmount ?? 0,
          monthlyContribution: action.monthlyContribution ?? 0,
          targetDate: action.targetDate?.slice(0, 10) ?? null,
          category: 'savings',
          icon: 'Target',
          color: '#00C9B7',
          dataSource: 'actual',
        });
        executed.push({
          type: 'create_goal',
          summary: `Created goal "${action.title.trim()}" ($${action.targetAmount.toFixed(2)})`,
        });
      } else if (action.type === 'contribute_goal') {
        const userGoals = await db
          .select()
          .from(savingsGoals)
          .where(eq(savingsGoals.userId, userId));
        const needle = action.goalTitle.trim().toLowerCase();
        const match = userGoals.find(
          (g) =>
            g.title.toLowerCase().includes(needle) ||
            needle.includes(g.title.toLowerCase()),
        );
        if (match) {
          await db
            .update(savingsGoals)
            .set({
              currentAmount: match.currentAmount + action.amount,
              updatedAt: new Date(),
            })
            .where(eq(savingsGoals.id, match.id));
          executed.push({
            type: 'contribute_goal',
            summary: `Added $${action.amount.toFixed(2)} to "${match.title}"`,
          });
        }
      } else if (action.type === 'update_profile') {
        const patch: Partial<typeof financialProfiles.$inferInsert> = {};
        if (action.monthlyIncome !== undefined) patch.monthlyIncome = action.monthlyIncome;
        if (action.currentSavings !== undefined) patch.currentSavings = action.currentSavings;
        if (action.totalDebt !== undefined) patch.totalDebt = action.totalDebt;
        if (action.monthlyDebtPayment !== undefined) patch.monthlyDebtPayment = action.monthlyDebtPayment;
        if (Object.keys(patch).length > 0) {
          patch.updatedAt = new Date();
          await db
            .update(financialProfiles)
            .set(patch)
            .where(eq(financialProfiles.userId, userId));
          executed.push({
            type: 'update_profile',
            summary: 'Updated your financial profile',
          });
        }
      }
    } catch (err) {
      console.warn(
        `[AI ACTION] Failed ${action.type} for ${userId}:`,
        err instanceof Error ? err.message : err,
      );
    }
  }

  if (executed.length > 0) {
    invalidateUserDashboardCache(userId);
    console.log(
      `[AI ACTION] userId=${userId} executed=${JSON.stringify(executed)}`,
    );
  }

  return executed;
}

const createConversationSchema = z.object({
  title: z.string().min(1).max(120).optional(),
});

chatRouter.get(
  '/conversations',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const rows = await db
      .select()
      .from(conversations)
      .where(eq(conversations.userId, userId))
      .orderBy(desc(conversations.updatedAt));

    res.json({
      conversations: rows.map(mapConversationRow),
    });
  }),
);

chatRouter.post(
  '/conversations',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const input = createConversationSchema.parse(req.body ?? {});

    const [inserted] = await db
      .insert(conversations)
      .values({
        id: crypto.randomUUID(),
        userId,
        title: input.title?.trim() ?? 'New conversation',
      })
      .returning();

    res.status(201).json(mapConversationRow(inserted));
  }),
);

chatRouter.delete(
  '/conversations/:id',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const { id } = req.params;

    const deleted = await db
      .delete(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.userId, userId)))
      .returning({ id: conversations.id });

    if (deleted.length === 0) {
      throw new AppError(404, 'Conversation not found.', 'NOT_FOUND');
    }

    res.json({ deleted: true, id });
  }),
);

chatRouter.get(
  '/conversations/:id/messages',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const { id } = req.params;

    const conv = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.userId, userId)))
      .limit(1);

    if (conv.length === 0) {
      throw new AppError(404, 'Conversation not found.', 'NOT_FOUND');
    }

    const rows = await db
      .select()
      .from(messages)
      .where(
        and(eq(messages.conversationId, id), eq(messages.userId, userId)),
      )
      .orderBy(asc(messages.createdAt));

    res.json({
      messages: rows.map(mapMessageRow),
    });
  }),
);

chatRouter.post(
  '/conversations/:id/messages',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const { id } = req.params;
    const input = sendMessageInputSchema.parse(req.body);

    const convRows = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.userId, userId)))
      .limit(1);

    if (convRows.length === 0) {
      throw new AppError(404, 'Conversation not found.', 'NOT_FOUND');
    }

    const historyRows = await db
      .select()
      .from(messages)
      .where(
        and(eq(messages.conversationId, id), eq(messages.userId, userId)),
      )
      .orderBy(asc(messages.createdAt));

    const history = historyRows.map(mapMessageRow);

    const [userMsgRow] = await db
      .insert(messages)
      .values({
        id: crypto.randomUUID(),
        conversationId: id,
        userId,
        role: 'user',
        content: input.content.trim(),
        mood: null,
        citedDataSource: null,
      })
      .returning();

    const context = await buildUserFinancialContext(userId);
    const aiReply = await chatWithNemo(context, history, input.content.trim());
    const executedActions =
      aiReply.actions && aiReply.actions.length > 0
        ? await executeNemoActions(userId, aiReply.actions)
        : [];

    const [assistantMsgRow] = await db
      .insert(messages)
      .values({
        id: crypto.randomUUID(),
        conversationId: id,
        userId,
        role: 'assistant',
        content: aiReply.reply,
        mood: aiReply.mood,
        citedDataSource: aiReply.citedDataSource,
      })
      .returning();

    // Auto-title conversation from first message if still default title
    const currentTitle = convRows[0].title;
    const normalizedTitle = currentTitle.trim().toLowerCase();
    const shouldRetitle =
      history.length === 0 &&
      (normalizedTitle === 'new conversation' || normalizedTitle === 'new chat');
    const nextTitle = shouldRetitle
      ? input.content.trim().slice(0, 48) + (input.content.trim().length > 48 ? '…' : '')
      : currentTitle;

    await db
      .update(conversations)
      .set({ title: nextTitle, updatedAt: new Date() })
      .where(eq(conversations.id, id));

    const mappedAssistant = mapMessageRow(assistantMsgRow);
    res.status(201).json({
      userMessage: mapMessageRow(userMsgRow),
      assistantMessage: {
        ...mappedAssistant,
        suggestedFollowUps: aiReply.suggestedFollowUps,
        highlightMetric: aiReply.highlightMetric,
        isFallback: aiReply.isFallback,
      },
      suggestedFollowUps: aiReply.suggestedFollowUps,
      highlightMetric: aiReply.highlightMetric,
      isFallback: aiReply.isFallback,
      executedActions,
    });
  }),
);
