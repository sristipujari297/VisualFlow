import cors from 'cors';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import documentRoutes from './routes/documentRoutes.js';
import { ConversionError } from './services/documentConversionService.js';

const app = express();

if (process.env.TRUST_PROXY?.trim() === 'loopback') {
  app.set('trust proxy', 'loopback');
}

const frontendOrigin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173';

app.use(
  cors({
    origin: frontendOrigin,
  })
);
app.use(express.json());

app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    service: 'visualflow-backend',
  });
});

app.use('/api/documents', documentRoutes);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Endpoint not found.' });
});

app.use(
  (err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          error: 'Uploaded file exceeds the maximum allowed size limit.',
        });
        return;
      }
      res.status(400).json({ error: 'Invalid file upload request.' });
      return;
    }

    if (err instanceof ConversionError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }

    res.status(500).json({ error: 'Internal server error.' });
  }
);

export default app;
