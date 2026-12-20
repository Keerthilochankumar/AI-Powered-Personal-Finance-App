import { Router } from 'express';
import { getRequestUserId } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import {
  extractUploadedFile,
  imageUpload,
  optionalSingleFile,
} from '../middleware/upload.js';
import { scanReceiptImage } from '../services/gemini.js';

export const receiptsRouter = Router();

receiptsRouter.post(
  '/scan',
  optionalSingleFile(imageUpload.single('file')),
  asyncHandler(async (req, res) => {
    getRequestUserId(req);
    const uploaded = extractUploadedFile(req, 'receipt.jpg', 'image/jpeg');
    if (!uploaded) {
      throw new AppError(
        400,
        'Missing receipt image upload. Send multipart/form-data ("file") or JSON ("fileBase64").',
        'MISSING_FILE',
      );
    }

    const result = await scanReceiptImage(uploaded.buffer, uploaded.mimeType);
    res.json(result);
  }),
);
