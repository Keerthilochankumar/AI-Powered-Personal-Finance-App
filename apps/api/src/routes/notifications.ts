import { notificationPreferencesInputSchema } from '@nemo/shared';
import { eq } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../db/client.js';
import { notificationPreferences } from '../db/schema.js';
import { getRequestUserId } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { mapNotificationPrefsRow } from '../services/userContext.js';

export const notificationsRouter = Router();

notificationsRouter.get(
  '/preferences',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const rows = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);

    if (rows.length > 0) {
      res.json(mapNotificationPrefsRow(rows[0]));
      return;
    }

    const [created] = await db
      .insert(notificationPreferences)
      .values({ userId })
      .onConflictDoNothing({ target: notificationPreferences.userId })
      .returning();

    if (created) {
      res.json(mapNotificationPrefsRow(created));
      return;
    }

    const [refetched] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);
    res.json(mapNotificationPrefsRow(refetched));
  }),
);

notificationsRouter.put(
  '/preferences',
  asyncHandler(async (req, res) => {
    const userId = getRequestUserId(req);
    const input = notificationPreferencesInputSchema.parse(req.body);

    const existing = await db
      .select({ userId: notificationPreferences.userId })
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);

    const now = new Date();

    if (existing.length === 0) {
      const [inserted] = await db
        .insert(notificationPreferences)
        .values({
          userId,
          billReminders: input.billReminders ?? true,
          budgetAlerts: input.budgetAlerts ?? true,
          weeklyDigest: input.weeklyDigest ?? true,
          goalMilestones: input.goalMilestones ?? true,
          safeToSpendAlerts: input.safeToSpendAlerts ?? true,
          quietHoursStart: input.quietHoursStart ?? '22:00',
          quietHoursEnd: input.quietHoursEnd ?? '08:00',
          updatedAt: now,
        })
        .returning();

      res.json(mapNotificationPrefsRow(inserted));
      return;
    }

    const [updated] = await db
      .update(notificationPreferences)
      .set({
        ...(input.billReminders !== undefined
          ? { billReminders: input.billReminders }
          : {}),
        ...(input.budgetAlerts !== undefined
          ? { budgetAlerts: input.budgetAlerts }
          : {}),
        ...(input.weeklyDigest !== undefined
          ? { weeklyDigest: input.weeklyDigest }
          : {}),
        ...(input.goalMilestones !== undefined
          ? { goalMilestones: input.goalMilestones }
          : {}),
        ...(input.safeToSpendAlerts !== undefined
          ? { safeToSpendAlerts: input.safeToSpendAlerts }
          : {}),
        ...(input.quietHoursStart !== undefined
          ? { quietHoursStart: input.quietHoursStart }
          : {}),
        ...(input.quietHoursEnd !== undefined
          ? { quietHoursEnd: input.quietHoursEnd }
          : {}),
        updatedAt: now,
      })
      .where(eq(notificationPreferences.userId, userId))
      .returning();

    res.json(mapNotificationPrefsRow(updated));
  }),
);
