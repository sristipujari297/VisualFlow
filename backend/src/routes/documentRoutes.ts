import crypto from 'node:crypto';
import os from 'node:os';
import { Router } from 'express';
import multer from 'multer';
import { convertDocument } from '../controllers/documentController.js';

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

/**
 * Local-development-only PPTX-to-PDF conversion endpoint.
 * Production deployment requires authentication, rate limiting, and isolated conversion workers.
 */
router.post('/convert', upload.single('file'), convertDocument);

export default router;
