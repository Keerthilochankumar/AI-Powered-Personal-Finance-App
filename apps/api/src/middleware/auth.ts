import { clerkMiddleware, getAuth } from '@clerk/express';
import { eq } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import { db } from '../db/client.js';
import { users } from '../db/schema.js';
import { DEMO_USER_ID, seedDemoUser } from '../db/seedData.js';
import { AppError } from './errorHandler.js';

declare global {
  namespace Express {
    interface Request {
      authUserId?: string;
      isDemoUser?: boolean;
    }
  }
}

export function isClerkConfigured(): boolean {
  return Boolean(process.env.CLERK_SECRET_KEY?.trim());
}

const clerkHandler = clerkMiddleware();

export function optionalClerkMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!isClerkConfigured()) {
    next();
    return;
  }
  const demoHeader = req.header('x-demo-user');
  if (demoHeader?.toLowerCase() === 'true') {
    next();
    return;
  }
  clerkHandler(req, res, next);
}

let demoSeedPromise: Promise<void> | null = null;
let demoSeedVerified = false;

export async function ensureDemoUserExists(): Promise<void> {
  if (demoSeedVerified) {
    return;
  }
  if (!demoSeedPromise) {
    demoSeedPromise = seedDemoUser({ forceReset: false })
      .then(() => {
        demoSeedVerified = true;
      })
      .finally(() => {
        demoSeedPromise = null;
      });
  }
  await demoSeedPromise;
}

const knownUsersCache = new Set<string>();

async function ensureUserRecord(
  userId: string,
  email?: string,
  name?: string,
): Promise<void> {
  if (knownUsersCache.has(userId)) {
    return;
  }

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (existing.length === 0) {
    await db
      .insert(users)
      .values({
        id: userId,
        email: email ?? `${userId}@clerk.nemo.finance`,
        name: name ?? 'Nemo Member',
        isDemo: false,
      })
      .onConflictDoNothing({ target: users.id });
  }

  knownUsersCache.add(userId);
}

export function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const demoHeader = req.header('x-demo-user');
  if (demoHeader?.toLowerCase() === 'true') {
    ensureDemoUserExists()
      .then(() => {
        req.authUserId = DEMO_USER_ID;
        req.isDemoUser = true;
        next();
      })
      .catch(next);
    return;
  }

  if (isClerkConfigured()) {
    try {
      const auth = getAuth(req);
      if (auth?.userId) {
        const claims = auth.sessionClaims as
          | Record<string, unknown>
          | undefined;
        const claimEmail =
          typeof claims?.email === 'string' ? claims.email : undefined;
        const claimName =
          typeof claims?.name === 'string'
            ? claims.name
            : typeof claims?.first_name === 'string'
              ? claims.first_name
              : undefined;

        ensureUserRecord(auth.userId, claimEmail, claimName)
          .then(() => {
            req.authUserId = auth.userId;
            req.isDemoUser = false;
            next();
          })
          .catch(next);
        return;
      }
    } catch {
      // Fall through to 401
    }
  }

  next(
    new AppError(
      401,
      'Unauthorized. Provide a valid Clerk Bearer token or X-Demo-User: true header.',
      'UNAUTHORIZED',
    ),
  );
}

export function getRequestUserId(req: Request): string {
  if (!req.authUserId) {
    throw new AppError(401, 'Unauthorized', 'UNAUTHORIZED');
  }
  return req.authUserId;
}
