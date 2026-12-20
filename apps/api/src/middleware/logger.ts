import type { NextFunction, Request, Response } from 'express';

const REDACTED_KEYS = new Set([
  'password',
  'token',
  'authorization',
  'secret',
  'apikey',
  'api_key',
  'audioBase64',
]);

function summarizeBody(body: unknown): string {
  if (!body || typeof body !== 'object') return '';
  if (Array.isArray(body)) return ` body=[array:${body.length}]`;
  const keys = Object.keys(body as Record<string, unknown>).filter(
    (k) => !REDACTED_KEYS.has(k.toLowerCase()),
  );
  if (keys.length === 0) return '';
  return ` keys=[${keys.slice(0, 12).join(', ')}${keys.length > 12 ? ', ...' : ''}]`;
}

export function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const start = Date.now();
  const timestamp = new Date().toISOString();
  const authMode = req.header('x-demo-user')?.toLowerCase() === 'true'
    ? 'demo'
    : req.header('authorization')
      ? 'clerk'
      : 'none';
  const bodySummary =
    req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH'
      ? summarizeBody(req.body)
      : '';

  console.log(
    `[API -->] ${timestamp} ${req.method} ${req.originalUrl} auth=${authMode}${bodySummary}`,
  );

  res.on('finish', () => {
    const durationMs = Date.now() - start;
    const userLabel = req.authUserId ?? 'anon';
    const level =
      res.statusCode >= 500
        ? 'ERROR'
        : res.statusCode >= 400
          ? 'WARN'
          : 'OK';
    console.log(
      `[API <--] ${req.method} ${req.originalUrl} ${res.statusCode} ${level} (${durationMs}ms) user=${userLabel}`,
    );
  });

  next();
}
