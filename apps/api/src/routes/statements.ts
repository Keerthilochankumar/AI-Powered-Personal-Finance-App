import { confirmStatementInputSchema } from '@nemo/shared';
import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db/client.js';
import { transactions } from '../db/schema.js';
import { getRequestUserId } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import {
  extractUploadedFile,
  optionalSingleFile,
  pdfUpload,
} from '../middleware/upload.js';
import { invalidateUserDashboardCache } from '../services/dashboardCache.js';
import { parseBankStatementPdf } from '../services/gemini.js';
import { mapTransactionRow } from '../services/userContext.js';

export const statementsRouter = Router();

statementsRouter.post(
  '/parse',
  optionalSingleFile(pdfUpload.single('file')),
  asyncHandler(async (req, res) => {
    getRequestUserId(req);
    const uploaded = extractUploadedFile(req, 'statement.pdf', 'application/pdf');
    if (!uploaded) {
      throw new AppError(
        400,
        'Missing PDF upload. Send multipart/form-data ("file") or JSON ("fileBase64").',
        'MISSING_FILE',
      );
    }

    const result = await parseBankStatementPdf(uploaded.buffer, uploaded.fileName);
    res.json(result);
  }),
);

statementsRouter.post(
  '/confirm',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const input = confirmStatementInputSchema.parse(req.body);

    const rowsToInsert = input.transactions.map((tx) => ({
      id: crypto.randomUUID(),
      userId,
      type: tx.type,
      amount: tx.amount,
      category: tx.category.trim().toLowerCase(),
      merchant: tx.merchant.trim(),
      description: tx.description ?? null,
      date: tx.date.slice(0, 10),
      source: 'statement',
      dataSource: 'actual',
      isRecurring: tx.isRecurring,
      notes: input.sourceStatementName
        ? `Imported from ${input.sourceStatementName}`
        : null,
    }));

    const inserted = await db
      .insert(transactions)
      .values(rowsToInsert)
      .returning();

    invalidateUserDashboardCache(userId);
    res.status(201).json({
      inserted: inserted.length,
      transactions: inserted.map(mapTransactionRow),
    });
  }),
);
