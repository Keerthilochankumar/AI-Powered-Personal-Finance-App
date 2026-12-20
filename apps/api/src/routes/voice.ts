import crypto from 'node:crypto';
import {
  voiceOnboardingParseInputSchema,
  voiceTtsInputSchema,
} from '@nemo/shared';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { getRequestUserId } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import {
  audioUpload,
  extractUploadedFile,
  optionalSingleFile,
} from '../middleware/upload.js';
import {
  parseVoiceOnboarding,
  synthesizeNemoSpeech,
  transcribeAudio,
} from '../services/gemini.js';

export const voiceRouter = Router();

interface CachedAudioClip {
  buffer: Buffer;
  mimeType: string;
  expiresAt: number;
}

const CLIP_TTL_MS = 2 * 60 * 1000;
const ttsClipCache = new Map<string, CachedAudioClip>();

function pruneExpiredClips() {
  const now = Date.now();
  for (const [id, clip] of ttsClipCache.entries()) {
    if (now > clip.expiresAt) ttsClipCache.delete(id);
  }
}

export function streamTtsClip(req: Request, res: Response): void {
  pruneExpiredClips();
  const clipId = req.params.clipId;
  const clip = clipId ? ttsClipCache.get(clipId) : undefined;
  if (!clip) {
    res.status(404).json({ error: 'Audio clip expired or not found.' });
    return;
  }

  res.setHeader('Content-Type', clip.mimeType || 'audio/wav');
  res.setHeader('Content-Length', String(clip.buffer.length));
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'no-store');
  res.send(clip.buffer);
}

const onboardingBodySchema = voiceOnboardingParseInputSchema.extend({
  currentStep: z.union([z.string(), z.number()]).transform(String).optional(),
});

voiceRouter.post(
  '/transcribe',
  optionalSingleFile(audioUpload.single('file')),
  asyncHandler(async (req, res) => {
    getRequestUserId(req);
    const uploaded = extractUploadedFile(req, 'recording.m4a', 'audio/mp4');
    if (!uploaded) {
      throw new AppError(
        400,
        'Missing audio upload. Send multipart/form-data ("file") or JSON ("fileBase64").',
        'MISSING_FILE',
      );
    }

    const result = await transcribeAudio(uploaded.buffer, uploaded.mimeType);
    res.json(result);
  }),
);

voiceRouter.post(
  '/onboarding-parse',
  asyncHandler(async (req, res) => {
    getRequestUserId(req);
    const input = onboardingBodySchema.parse(req.body);
    const result = await parseVoiceOnboarding(input.transcript, input.currentStep);
    res.json(result);
  }),
);

voiceRouter.post(
  '/tts',
  asyncHandler(async (req, res) => {
    getRequestUserId(req);
    const input = voiceTtsInputSchema.parse(req.body);
    const result = await synthesizeNemoSpeech(input.text, input.voice);

    const audioBuf = Buffer.from(result.audioBase64, 'base64');

    if (req.query.format === 'raw') {
      res.setHeader('Content-Type', result.mimeType);
      res.setHeader('Content-Length', String(audioBuf.length));
      res.send(audioBuf);
      return;
    }

    pruneExpiredClips();
    const clipId = crypto.randomUUID();
    ttsClipCache.set(clipId, {
      buffer: audioBuf,
      mimeType: result.mimeType || 'audio/wav',
      expiresAt: Date.now() + CLIP_TTL_MS,
    });

    res.json({
      ...result,
      audioUrl: `/api/voice/tts/clip/${clipId}`,
    });
  }),
);
