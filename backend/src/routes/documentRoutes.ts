import crypto from 'node:crypto';
import os from 'node:os';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { convertDocument } from '../controllers/documentController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

const maxUploadMb = Number.parseInt(
  process.env.MAX_UPLOAD_SIZE_MB ?? '50',
  10
);
const maxFileSizeBytes =
  (Number.isFinite(maxUploadMb) && maxUploadMb > 0 ? maxUploadMb : 50) *
  1024 *
  1024;

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, os.tmpdir());
    },
    filename: (_req, _file, cb) => {
      cb(null, `visualflow-upload-${crypto.randomUUID()}.pptx`);
    },
  }),
  limits: {
    fileSize: maxFileSizeBytes,
    files: 1,
  },
});

const rateLimitWindowMs = Number.parseInt(
  process.env.RATE_LIMIT_WINDOW_MS ?? '900000',
  10
);
const rateLimitMax = Number.parseInt(
  process.env.RATE_LIMIT_MAX_REQUESTS ?? '20',
  10
);

const conversionRateLimiter = rateLimit({
  windowMs:
    Number.isFinite(rateLimitWindowMs) && rateLimitWindowMs > 0
      ? rateLimitWindowMs
      : 900_000,
  max: Number.isFinite(rateLimitMax) && rateLimitMax > 0 ? rateLimitMax : 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many conversion requests. Please try again later.',
  },
});

router.post(
  '/convert',
  requireAuth,
  conversionRateLimiter,
  upload.single('file'),
  convertDocument
);

export default router;
