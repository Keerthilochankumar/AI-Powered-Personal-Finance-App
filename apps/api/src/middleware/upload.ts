import type { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { AppError } from './errorHandler.js';

const memoryStorage = multer.memoryStorage();

/**
 * Allows routes to accept either standard `multipart/form-data` (via Multer)
 * OR `application/json` payloads containing `{ fileBase64, fileName, mimeType }`.
 * Avoids React Native Android FormData/OkHttp multipart upload flakiness.
 */
export function optionalSingleFile(multerHandler: RequestHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.is('application/json')) {
      next();
      return;
    }
    multerHandler(req, res, next);
  };
}

export interface ExtractedUpload {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
}

export function extractUploadedFile(
  req: Request,
  fallbackName: string,
  fallbackMime: string,
): ExtractedUpload | null {
  if (req.file) {
    return {
      buffer: req.file.buffer,
      mimeType: req.file.mimetype || fallbackMime,
      fileName: req.file.originalname || fallbackName,
    };
  }

  const body = req.body as Record<string, unknown> | undefined;
  if (body && typeof body.fileBase64 === 'string' && body.fileBase64.trim()) {
    const raw = body.fileBase64.trim();
    const commaIdx = raw.indexOf(',');
    const headerMime =
      raw.startsWith('data:') && commaIdx > 5
        ? raw.slice(5, commaIdx).split(';')[0]?.trim()
        : undefined;
    const base64Payload = raw.startsWith('data:') && commaIdx !== -1
      ? raw.slice(commaIdx + 1)
      : raw;
    const buffer = Buffer.from(base64Payload, 'base64');
    if (buffer.length > 0) {
      return {
        buffer,
        mimeType:
          (typeof body.mimeType === 'string' && body.mimeType.trim()) ||
          headerMime ||
          fallbackMime,
        fileName:
          (typeof body.fileName === 'string' && body.fileName.trim()) ||
          fallbackName,
      };
    }
  }

  return null;
}

export const pdfUpload = multer({
  storage: memoryStorage,
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB max for PDF bank statements
  },
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === 'application/pdf' ||
      file.originalname.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      cb(new AppError(400, 'Only PDF files are accepted.', 'INVALID_FILE_TYPE'));
      return;
    }
    cb(null, true);
  },
});

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

export const imageUpload = multer({
  storage: memoryStorage,
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB max for receipt photos
  },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.toLowerCase();
    const validExt =
      ext.endsWith('.jpg') ||
      ext.endsWith('.jpeg') ||
      ext.endsWith('.png') ||
      ext.endsWith('.webp') ||
      ext.endsWith('.heic') ||
      ext.endsWith('.heif');
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype.toLowerCase()) && !validExt) {
      cb(
        new AppError(
          400,
          'Only JPEG, PNG, WEBP, or HEIC images are accepted.',
          'INVALID_FILE_TYPE',
        ),
      );
      return;
    }
    cb(null, true);
  },
});

const ALLOWED_AUDIO_PREFIX = 'audio/';

export const audioUpload = multer({
  storage: memoryStorage,
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB max for voice audio clips
  },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.toLowerCase();
    const validExt =
      ext.endsWith('.m4a') ||
      ext.endsWith('.mp3') ||
      ext.endsWith('.wav') ||
      ext.endsWith('.webm') ||
      ext.endsWith('.ogg') ||
      ext.endsWith('.aac') ||
      ext.endsWith('.flac') ||
      ext.endsWith('.mp4');
    if (
      !file.mimetype.toLowerCase().startsWith(ALLOWED_AUDIO_PREFIX) &&
      file.mimetype !== 'video/mp4' &&
      !validExt
    ) {
      cb(
        new AppError(
          400,
          'Only audio files (m4a, mp3, wav, webm, ogg, aac) are accepted.',
          'INVALID_FILE_TYPE',
        ),
      );
      return;
    }
    cb(null, true);
  },
});
