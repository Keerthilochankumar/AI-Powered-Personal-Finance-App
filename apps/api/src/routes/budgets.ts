import {
  applySplitInputSchema,
  calculatePaycheckSplit,
  createBudgetInputSchema,
  updateBudgetInputSchema,
} from '@nemo/shared';
import crypto from 'node:crypto';
import { and, eq, gte, lte } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { budgets, financialProfiles, transactions } from '../db/schema.js';
import { getRequestUserId } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { invalidateUserDashboardCache } from '../services/dashboardCache.js';
import {
  getCurrentMonth,
  getMonthDateBounds,
  mapBudgetRow,
} from '../services/userContext.js';

export const budgetsRouter = Router();

const listQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
});

async function getSpendMapForMonth(
  userId: string,
  month: string,
): Promise<Map<string, number>> {
  const { start, end } = getMonthDateBounds(month);
  const rows = await db
    .select({
      category: transactions.category,
      amount: transactions.amount,
      type: transactions.type,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, 'expense'),
        gte(transactions.date, start),
        lte(transactions.date, end),
      ),
    );

  const map = new Map<string, number>();
  for (const row of rows) {
    const key = row.category.trim().toLowerCase();
    map.set(key, (map.get(key) ?? 0) + row.amount);
  }
  return map;
}

budgetsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const { month = getCurrentMonth() } = listQuerySchema.parse(req.query);

    const [budgetRows, spendMap] = await Promise.all([
      db
        .select()
        .from(budgets)
        .where(and(eq(budgets.userId, userId), eq(budgets.month, month))),
      getSpendMapForMonth(userId, month),
    ]);

    res.json({
      budgets: budgetRows.map((row) =>
        mapBudgetRow(row, spendMap.get(row.category.trim().toLowerCase()) ?? 0),
      ),
    });
  }),
);

budgetsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const input = createBudgetInputSchema.parse(req.body);
    const category = input.category.trim().toLowerCase();

    const existing = await db
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.userId, userId),
          eq(budgets.category, category),
          eq(budgets.month, input.month),
        ),
      )
      .limit(1);

    const spendMap = await getSpendMapForMonth(userId, input.month);
    const spent = spendMap.get(category) ?? 0;

    if (existing.length > 0) {
      const [updated] = await db
        .update(budgets)
        .set({
          monthlyLimit: input.monthlyLimit,
          bucket: input.bucket,
          dataSource: input.dataSource,
          updatedAt: new Date(),
        })
        .where(eq(budgets.id, existing[0].id))
        .returning();

      invalidateUserDashboardCache(userId);
      res.status(201).json(mapBudgetRow(updated, spent));
      return;
    }

    const [inserted] = await db
      .insert(budgets)
      .values({
        id: crypto.randomUUID(),
        userId,
        category,
        monthlyLimit: input.monthlyLimit,
        month: input.month,
        bucket: input.bucket,
        dataSource: input.dataSource,
      })
      .returning();

    invalidateUserDashboardCache(userId);
    res.status(201).json(mapBudgetRow(inserted, spent));
  }),
);

budgetsRouter.post(
  '/apply-split',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const input = applySplitInputSchema.parse(req.body);
    const month = input.month ?? getCurrentMonth();

    let monthlyIncome = input.monthlyIncome;
    if (!monthlyIncome) {
      const profileRows = await db
        .select({ monthlyIncome: financialProfiles.monthlyIncome })
        .from(financialProfiles)
        .where(eq(financialProfiles.userId, userId))
        .limit(1);
      monthlyIncome = profileRows[0]?.monthlyIncome ?? 0;
    }

    if (!monthlyIncome || monthlyIncome <= 0) {
      throw new AppError(
        400,
        'Monthly income is required to apply a paycheck split.',
        'MISSING_INCOME',
      );
    }

    const split = calculatePaycheckSplit(
      monthlyIncome,
      input.needsPct,
      input.wantsPct,
      input.savingsPct,
    );

    const spendMap = await getSpendMapForMonth(userId, month);
    const savedRows = [];
    const now = new Date();

    for (const alloc of split.categoryAllocations) {
      if (alloc.amount <= 0) continue;
      const existing = await db
        .select({ id: budgets.id })
        .from(budgets)
        .where(
          and(
            eq(budgets.userId, userId),
            eq(budgets.category, alloc.category),
            eq(budgets.month, month),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        const [updated] = await db
          .update(budgets)
          .set({
            monthlyLimit: alloc.amount,
            bucket: alloc.bucket,
            dataSource: 'estimated',
            updatedAt: now,
          })
          .where(eq(budgets.id, existing[0].id))
          .returning();
        savedRows.push(updated);
      } else {
        const [inserted] = await db
          .insert(budgets)
          .values({
            id: crypto.randomUUID(),
            userId,
            category: alloc.category,
            monthlyLimit: alloc.amount,
            month,
            bucket: alloc.bucket,
            dataSource: 'estimated',
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        savedRows.push(inserted);
      }
    }

    invalidateUserDashboardCache(userId);
    res.json({
      split,
      budgets: savedRows.map((row) =>
        mapBudgetRow(row, spendMap.get(row.category.trim().toLowerCase()) ?? 0),
      ),
    });
  }),
);

budgetsRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const { id } = req.params;
    const input = updateBudgetInputSchema.parse(req.body);

    const existing = await db
      .select()
      .from(budgets)
      .where(and(eq(budgets.id, id), eq(budgets.userId, userId)))
      .limit(1);

    if (existing.length === 0) {
      throw new AppError(404, 'Budget not found.', 'NOT_FOUND');
    }

    const [updated] = await db
      .update(budgets)
      .set({
        ...(input.category !== undefined
          ? { category: input.category.trim().toLowerCase() }
          : {}),
        ...(input.monthlyLimit !== undefined ? { monthlyLimit: input.monthlyLimit } : {}),
        ...(input.month !== undefined ? { month: input.month } : {}),
        ...(input.bucket !== undefined ? { bucket: input.bucket } : {}),
        ...(input.dataSource !== undefined ? { dataSource: input.dataSource } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(budgets.id, id), eq(budgets.userId, userId)))
      .returning();

    const spendMap = await getSpendMapForMonth(userId, updated.month);
    invalidateUserDashboardCache(userId);
    res.json(
      mapBudgetRow(updated, spendMap.get(updated.category.trim().toLowerCase()) ?? 0),
    );
  }),
);

budgetsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const { id } = req.params;

    const deleted = await db
      .delete(budgets)
      .where(and(eq(budgets.id, id), eq(budgets.userId, userId)))
      .returning({ id: budgets.id });

    if (deleted.length === 0) {
      throw new AppError(404, 'Budget not found.', 'NOT_FOUND');
    }

    invalidateUserDashboardCache(userId);
    res.json({ deleted: true, id });
  }),
);
