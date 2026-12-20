import { AI_MODELS } from '@nemo/shared';
import { sql } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../db/client.js';
import { isClerkConfigured } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { isGeminiConfigured } from '../services/gemini.js';

export const healthRouter = Router();

healthRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    let dbConnected = false;
    try {
      await db.execute(sql`SELECT 1`);
      dbConnected = true;
    } catch {
      dbConnected = false;
    }

    res.status(200).json({
      status: dbConnected ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      aiModels: AI_MODELS,
      dbConnected,
      services: {
        gemini: isGeminiConfigured(),
        clerk: isClerkConfigured(),
      },
    });
  }),
);
