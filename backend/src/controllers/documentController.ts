import fs from 'node:fs/promises';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import {
  ConversionError,
  convertPptxToPdf,
} from '../services/documentConversionService.js';

const ALLOWED_MIME_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/octet-stream',
]);

export async function convertDocument(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const file = req.file;

  if (!file) {
    res.status(400).json({
      error: 'No file uploaded. Please attach a .pptx file under field "file".',
    });
    return;
  }

  try {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== '.pptx') {
      throw new ConversionError(
        'Unsupported file extension. Only .pptx files are supported.',
        400
      );
    }

    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw new ConversionError(
        'Unsupported MIME type. Please upload a valid .pptx presentation.',
        400
      );
    }

    const pdfBuffer = await convertPptxToPdf(file.path);
    const baseName =
      path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9._-]/g, '_') ||
      'presentation';

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${baseName}.pdf"`
    );
    res.setHeader('Content-Length', String(pdfBuffer.length));
    res.status(200).send(pdfBuffer);
  } catch (err) {
    next(err);
  } finally {
    await fs.unlink(file.path).catch(() => {});
  }
}
