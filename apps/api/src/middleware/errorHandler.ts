import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code?: string;
  public readonly details?: unknown;

  constructor(
    statusCode: number,
    message: string,
    code?: string,
    details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function notFoundHandler(req: Request, res: Response): void {
  console.warn(`[API ERR] ${req.method} ${req.originalUrl} 404 NOT_FOUND`);
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
    code: 'NOT_FOUND',
  });
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    console.warn(
      `[API ERR] ${req.method} ${req.originalUrl} ${err.statusCode} ${err.code ?? 'APP_ERROR'}: ${err.message}`,
    );
    res.status(err.statusCode).json({
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    const flattened = err.flatten();
    console.warn(
      `[API ERR] ${req.method} ${req.originalUrl} 400 VALIDATION_ERROR:`,
      JSON.stringify(flattened.fieldErrors),
    );
    res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: flattened,
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    const isTooLarge = err.code === 'LIMIT_FILE_SIZE';
    const status = isTooLarge ? 413 : 400;
    const code = isTooLarge ? 'FILE_TOO_LARGE' : 'UPLOAD_ERROR';
    console.warn(`[API ERR] ${req.method} ${req.originalUrl} ${status} ${code}: ${err.message}`);
    res.status(status).json({
      error: isTooLarge
        ? 'Uploaded file exceeds the maximum allowed size limit.'
        : err.message,
      code,
    });
    return;
  }

  if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: number }).status === 400
  ) {
    console.warn(`[API ERR] ${req.method} ${req.originalUrl} 400 INVALID_JSON`);
    res.status(400).json({
      error: 'Invalid JSON request body',
      code: 'INVALID_JSON',
    });
    return;
  }

  const message =
    err instanceof Error ? err.message : 'An unexpected server error occurred.';
  console.error(`[API ERR] ${req.method} ${req.originalUrl} 500 INTERNAL_ERROR:`, err);

  res.status(500).json({
    error:
      process.env.NODE_ENV === 'production'
        ? 'Internal server error'
        : message,
    code: 'INTERNAL_ERROR',
  });
}
