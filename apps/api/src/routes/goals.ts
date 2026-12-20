import {
  contributeGoalInputSchema,
  createGoalInputSchema,
  updateGoalInputSchema,
} from '@nemo/shared';
import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../db/client.js';
import { savingsGoals } from '../db/schema.js';
import { getRequestUserId } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { invalidateUserDashboardCache } from '../services/dashboardCache.js';
import { mapGoalRow } from '../services/userContext.js';

export const goalsRouter = Router();

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

goalsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const rows = await db
      .select()
      .from(savingsGoals)
      .where(eq(savingsGoals.userId, userId))
      .orderBy(desc(savingsGoals.createdAt));

    res.json({ goals: rows.map(mapGoalRow) });
  }),
);

goalsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const input = createGoalInputSchema.parse(req.body);

    const [inserted] = await db
      .insert(savingsGoals)
      .values({
        id: crypto.randomUUID(),
        userId,
        title: input.title.trim(),
        targetAmount: input.targetAmount,
        currentAmount: input.currentAmount,
        targetDate: input.targetDate ?? null,
        monthlyContribution: input.monthlyContribution,
        category: input.category,
        icon: input.icon,
        color: input.color,
        dataSource: input.dataSource,
      })
      .returning();

    invalidateUserDashboardCache(userId);
    res.status(201).json(mapGoalRow(inserted));
  }),
);

goalsRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const { id } = req.params;
    const input = updateGoalInputSchema.parse(req.body);

    const existing = await db
      .select({ id: savingsGoals.id })
      .from(savingsGoals)
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.userId, userId)))
      .limit(1);

    if (existing.length === 0) {
      throw new AppError(404, 'Savings goal not found.', 'NOT_FOUND');
    }

    const [updated] = await db
      .update(savingsGoals)
      .set({
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.targetAmount !== undefined ? { targetAmount: input.targetAmount } : {}),
        ...(input.currentAmount !== undefined ? { currentAmount: input.currentAmount } : {}),
        ...(input.targetDate !== undefined ? { targetDate: input.targetDate } : {}),
        ...(input.monthlyContribution !== undefined
          ? { monthlyContribution: input.monthlyContribution }
          : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.dataSource !== undefined ? { dataSource: input.dataSource } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.userId, userId)))
      .returning();

    invalidateUserDashboardCache(userId);
    res.json(mapGoalRow(updated));
  }),
);

goalsRouter.post(
  '/:id/contribute',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const { id } = req.params;
    const input = contributeGoalInputSchema.parse(req.body);

    const existing = await db
      .select()
      .from(savingsGoals)
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.userId, userId)))
      .limit(1);

    if (existing.length === 0) {
      throw new AppError(404, 'Savings goal not found.', 'NOT_FOUND');
    }

    const nextAmount = round2(existing[0].currentAmount + input.amount);
    const [updated] = await db
      .update(savingsGoals)
      .set({
        currentAmount: nextAmount,
        dataSource: 'actual',
        updatedAt: new Date(),
      })
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.userId, userId)))
      .returning();

    invalidateUserDashboardCache(userId);
    res.json(mapGoalRow(updated));
  }),
);

goalsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const { id } = req.params;

    const deleted = await db
      .delete(savingsGoals)
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.userId, userId)))
      .returning({ id: savingsGoals.id });

    if (deleted.length === 0) {
      throw new AppError(404, 'Savings goal not found.', 'NOT_FOUND');
    }

    invalidateUserDashboardCache(userId);
    res.json({ deleted: true, id });
  }),
);
