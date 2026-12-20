import { type DashboardResponse } from '@nemo/shared';
import { Router } from 'express';
import { z } from 'zod';
import { getRequestUserId } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import {
  getCachedDashboard,
  setCachedDashboard,
} from '../services/dashboardCache.js';
import { generateInsights } from '../services/gemini.js';
import { buildUserFinancialContext } from '../services/userContext.js';

export const dashboardRouter = Router();

const querySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'month must be in YYYY-MM format')
    .optional(),
});

dashboardRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const { month } = querySchema.parse(req.query);

    const cached = getCachedDashboard(userId, month);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      res.json(cached);
      return;
    }

    const ctx = await buildUserFinancialContext(userId, month);
    const insights = await generateInsights(ctx);

    const payload: DashboardResponse = {
      month: ctx.month,
      profile: ctx.profile,
      mood: ctx.mood,
      safeToSpend: ctx.safeToSpend,
      healthScore: ctx.healthScore,
      monthlyIncome: {
        amount: ctx.monthlyIncomeAmount,
        dataSource: ctx.monthlyIncomeSource,
      },
      monthlyExpenses: {
        amount: ctx.monthlyExpensesAmount,
        dataSource: ctx.monthlyExpensesSource,
      },
      netCashFlow: {
        amount: ctx.netCashFlowAmount,
        savingsRate: ctx.savingsRate,
        dataSource: ctx.netCashFlowSource,
      },
      categorySpend: ctx.categorySpend,
      budgets: ctx.budgets,
      goals: ctx.goals,
      recentTransactions: ctx.recentTransactions,
      subscriptions: ctx.subscriptions,
      insights,
      hasActualTransactions: ctx.hasActualTransactions,
    };

    setCachedDashboard(userId, month, payload);
    res.setHeader('X-Cache', 'MISS');
    res.json(payload);
  }),
);
