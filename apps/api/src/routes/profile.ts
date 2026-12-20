import { financialProfileInputSchema } from '@nemo/shared';
import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../db/client.js';
import { financialProfiles } from '../db/schema.js';
import { getRequestUserId } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { invalidateUserDashboardCache } from '../services/dashboardCache.js';
import { mapProfileRow } from '../services/userContext.js';

export const profileRouter = Router();

profileRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const rows = await db
      .select()
      .from(financialProfiles)
      .where(eq(financialProfiles.userId, userId))
      .limit(1);

    if (rows.length === 0) {
      res.json(null);
      return;
    }

    res.json(mapProfileRow(rows[0]));
  }),
);

profileRouter.put(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const input = financialProfileInputSchema.parse(req.body);

    const existing = await db
      .select()
      .from(financialProfiles)
      .where(eq(financialProfiles.userId, userId))
      .limit(1);

    const now = new Date();

    if (existing.length === 0) {
      const [inserted] = await db
        .insert(financialProfiles)
        .values({
          id: crypto.randomUUID(),
          userId,
          displayName: input.displayName ?? 'Friend',
          currency: input.currency ?? 'USD',
          monthlyIncome: input.monthlyIncome ?? 0,
          fixedExpenses: input.fixedExpenses ?? 0,
          monthlyDebtPayment: input.monthlyDebtPayment ?? 0,
          totalDebt: input.totalDebt ?? 0,
          currentSavings: input.currentSavings ?? 0,
          savingsTargetRate: input.savingsTargetRate ?? 0.2,
          paydayDayOfMonth: input.paydayDayOfMonth ?? 1,
          riskTolerance: input.riskTolerance ?? 'balanced',
          primaryGoal: input.primaryGoal ?? null,
          onboardingCompleted: input.onboardingCompleted ?? false,
          dataSource: input.dataSource ?? 'estimated',
          updatedAt: now,
        })
        .returning();

      invalidateUserDashboardCache(userId);
      res.json(mapProfileRow(inserted));
      return;
    }

    const [updated] = await db
      .update(financialProfiles)
      .set({
        ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.monthlyIncome !== undefined ? { monthlyIncome: input.monthlyIncome } : {}),
        ...(input.fixedExpenses !== undefined ? { fixedExpenses: input.fixedExpenses } : {}),
        ...(input.monthlyDebtPayment !== undefined
          ? { monthlyDebtPayment: input.monthlyDebtPayment }
          : {}),
        ...(input.totalDebt !== undefined ? { totalDebt: input.totalDebt } : {}),
        ...(input.currentSavings !== undefined ? { currentSavings: input.currentSavings } : {}),
        ...(input.savingsTargetRate !== undefined
          ? { savingsTargetRate: input.savingsTargetRate }
          : {}),
        ...(input.paydayDayOfMonth !== undefined
          ? { paydayDayOfMonth: input.paydayDayOfMonth }
          : {}),
        ...(input.riskTolerance !== undefined ? { riskTolerance: input.riskTolerance } : {}),
        ...(input.primaryGoal !== undefined ? { primaryGoal: input.primaryGoal } : {}),
        ...(input.onboardingCompleted !== undefined
          ? { onboardingCompleted: input.onboardingCompleted }
          : {}),
        ...(input.dataSource !== undefined ? { dataSource: input.dataSource } : {}),
        updatedAt: now,
      })
      .where(eq(financialProfiles.userId, userId))
      .returning();

    invalidateUserDashboardCache(userId);
    res.json(mapProfileRow(updated));
  }),
);
