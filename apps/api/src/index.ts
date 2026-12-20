import 'dotenv/config';
import os from 'node:os';
import cors from 'cors';
import express from 'express';
import { sql } from 'drizzle-orm';
import { db } from './db/client.js';
import { optionalClerkMiddleware, requireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/logger.js';
import { budgetsRouter } from './routes/budgets.js';
import { chatRouter } from './routes/chat.js';
import { dashboardRouter } from './routes/dashboard.js';
import { goalsRouter } from './routes/goals.js';
import { healthRouter } from './routes/health.js';
import { notificationsRouter } from './routes/notifications.js';
import { profileRouter } from './routes/profile.js';
import { receiptsRouter } from './routes/receipts.js';
import { simulatorRouter } from './routes/simulator.js';
import { statementsRouter } from './routes/statements.js';
import { transactionsRouter } from './routes/transactions.js';
import { streamTtsClip, voiceRouter } from './routes/voice.js';

const app = express();
const port = Number(process.env.PORT ?? 4000);

// Core middleware
app.use(
  cors({
    origin: true,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Demo-User'],
  }),
);
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));
app.use(optionalClerkMiddleware);
app.use(requestLogger);

// Public health check
app.use('/api/health', healthRouter);

// Authenticated REST API routes
app.use('/api/dashboard', requireAuth, dashboardRouter);
app.use('/api/profile', requireAuth, profileRouter);
app.use('/api/transactions', requireAuth, transactionsRouter);
app.use('/api/budgets', requireAuth, budgetsRouter);
app.use('/api/goals', requireAuth, goalsRouter);
app.use('/api/statements', requireAuth, statementsRouter);
app.use('/api/receipts', requireAuth, receiptsRouter);
// Public ephemeral TTS audio clip stream (Android ExoPlayer friendly)
app.get('/api/voice/tts/clip/:clipId', streamTtsClip);
app.use('/api/voice', requireAuth, voiceRouter);
app.use('/api/chat', requireAuth, chatRouter);
app.use('/api/simulator', requireAuth, simulatorRouter);
app.use('/api/notifications', requireAuth, notificationsRouter);

// 404 & centralized error handler
app.use(notFoundHandler);
app.use(errorHandler);

if (process.env.NODE_ENV !== 'test') {
  app.listen(port, '0.0.0.0', () => {
    console.log(`Nemo API listening on http://localhost:${port}`);
    const nets = os.networkInterfaces();
    for (const entries of Object.values(nets)) {
      for (const net of entries ?? []) {
        if (net.family === 'IPv4' && !net.internal) {
          console.log(`  LAN: http://${net.address}:${port}`);
        }
      }
    }
    console.log(
      `  Config: gemini=${Boolean(process.env.GEMINI_API_KEY?.trim())} clerk=${Boolean(process.env.CLERK_SECRET_KEY?.trim())} db=${Boolean(process.env.DATABASE_URL?.trim())}`,
    );
    // Warm up Neon Postgres compute in the background so the first request is fast
    void db
      .execute(sql`SELECT 1`)
      .then(() => console.log('  Neon DB warmed up'))
      .catch((err) => console.warn('  Neon warm-up skipped:', err instanceof Error ? err.message : err));
  });
}

export default app;
