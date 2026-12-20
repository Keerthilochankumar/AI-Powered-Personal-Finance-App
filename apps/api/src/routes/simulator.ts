import { affordabilityInputSchema } from '@nemo/shared';
import { Router } from 'express';
import { getRequestUserId } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { isGeminiConfigured, simulateAffordability } from '../services/gemini.js';
import { buildUserFinancialContext } from '../services/userContext.js';

export const simulatorRouter = Router();

simulatorRouter.post(
  '/affordability',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const body =
      req.body && typeof req.body === 'object'
        ? (req.body as Record<string, unknown>)
        : {};
    const normalized = {
      ...body,
      itemName: body.itemName ?? body.item,
    };
    const input = affordabilityInputSchema.parse(normalized);
    const context = await buildUserFinancialContext(userId);
    const result = await simulateAffordability(context, input);
    res.json({
      ...result,
      goalDelayDays: Math.round(result.goalDelayMonths * 30),
      isFallback: !isGeminiConfigured(),
    });
  }),
);
