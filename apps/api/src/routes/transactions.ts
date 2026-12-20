import {
  createTransactionInputSchema,
  transactionTypeSchema,
  updateTransactionInputSchema,
} from '@nemo/shared';
import crypto from 'node:crypto';
import { and, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { transactions } from '../db/schema.js';
import { getRequestUserId } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { invalidateUserDashboardCache } from '../services/dashboardCache.js';
import { getMonthDateBounds, mapTransactionRow } from '../services/userContext.js';

export const transactionsRouter = Router();

const listQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  type: transactionTypeSchema.optional(),
  category: z.string().min(1).optional(),
  search: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

transactionsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const query = listQuerySchema.parse(req.query);

    const conditions = [eq(transactions.userId, userId)];

    if (query.month) {
      const { start, end } = getMonthDateBounds(query.month);
      conditions.push(gte(transactions.date, start), lte(transactions.date, end));
    }
    if (query.type) {
      conditions.push(eq(transactions.type, query.type));
    }
    if (query.category) {
      conditions.push(eq(transactions.category, query.category.toLowerCase()));
    }
    if (query.search?.trim()) {
      const pattern = `%${query.search.trim()}%`;
      const searchCond = or(
        ilike(transactions.merchant, pattern),
        ilike(transactions.description, pattern),
        ilike(transactions.category, pattern),
        ilike(transactions.notes, pattern),
      );
      if (searchCond) conditions.push(searchCond);
    }

    const whereClause = and(...conditions);

    const [rows, countResult] = await Promise.all([
      db
        .select()
        .from(transactions)
        .where(whereClause)
        .orderBy(desc(transactions.date), desc(transactions.createdAt))
        .limit(query.limit)
        .offset(query.offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(transactions)
        .where(whereClause),
    ]);

    res.json({
      transactions: rows.map(mapTransactionRow),
      total: Number(countResult[0]?.count ?? 0),
    });
  }),
);

transactionsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const input = createTransactionInputSchema.parse(req.body);

    const [inserted] = await db
      .insert(transactions)
      .values({
        id: crypto.randomUUID(),
        userId,
        type: input.type,
        amount: input.amount,
        category: input.category.trim().toLowerCase(),
        merchant: input.merchant.trim(),
        description: input.description ?? null,
        date: input.date.slice(0, 10),
        source: input.source,
        dataSource: input.dataSource,
        isRecurring: input.isRecurring,
        notes: input.notes ?? null,
      })
      .returning();

    invalidateUserDashboardCache(userId);
    res.status(201).json(mapTransactionRow(inserted));
  }),
);

transactionsRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const { id } = req.params;
    const input = updateTransactionInputSchema.parse(req.body);

    const existing = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
      .limit(1);

    if (existing.length === 0) {
      throw new AppError(404, 'Transaction not found.', 'NOT_FOUND');
    }

    const [updated] = await db
      .update(transactions)
      .set({
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.amount !== undefined ? { amount: input.amount } : {}),
        ...(input.category !== undefined
          ? { category: input.category.trim().toLowerCase() }
          : {}),
        ...(input.merchant !== undefined ? { merchant: input.merchant.trim() } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.date !== undefined ? { date: input.date.slice(0, 10) } : {}),
        ...(input.source !== undefined ? { source: input.source } : {}),
        ...(input.dataSource !== undefined ? { dataSource: input.dataSource } : {}),
        ...(input.isRecurring !== undefined ? { isRecurring: input.isRecurring } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      })
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
      .returning();

    invalidateUserDashboardCache(userId);
    res.json(mapTransactionRow(updated));
  }),
);

transactionsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const { id } = req.params;

    const deleted = await db
      .delete(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
      .returning({ id: transactions.id });

    if (deleted.length === 0) {
      throw new AppError(404, 'Transaction not found.', 'NOT_FOUND');
    }

    invalidateUserDashboardCache(userId);
    res.json({ deleted: true, id });
  }),
);
