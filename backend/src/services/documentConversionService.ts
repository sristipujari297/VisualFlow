import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import AdmZip from 'adm-zip';

const DEFAULT_TIMEOUT_MS = 45_000;
const DEFAULT_MAX_CONCURRENT = 2;
const MAX_ZIP_ENTRIES = 2000;
const MAX_UNCOMPRESSED_SIZE_BYTES = 150 * 1024 * 1024;

let activeConversions = 0;

export class ConversionError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 500) {
    super(message);
    this.name = 'ConversionError';
    this.statusCode = statusCode;
  }
}

function getLibreOfficeExecutable(): string {
  const configured = process.env.LIBREOFFICE_PATH?.trim();
  if (configured) return configured;

  if (process.platform === 'win32') {
    return 'C:\\Program Files\\LibreOffice\\program\\soffice.exe';
  }
  return 'soffice';
}

function getTimeoutMs(): number {
  const parsed = Number.parseInt(process.env.CONVERSION_TIMEOUT_MS ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TIMEOUT_MS;
}

function getMaxConcurrent(): number {
  const parsed = Number.parseInt(
    process.env.MAX_CONCURRENT_CONVERSIONS ?? '',
    10
  );
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : DEFAULT_MAX_CONCURRENT;
}

export function validatePptxStructure(filePath: string): void {
  try {
    const zip = new AdmZip(filePath);
    const rawEntries = zip.getEntries();

    if (rawEntries.length > MAX_ZIP_ENTRIES) {
      throw new ConversionError(
        'Presentation archive contains too many entries.',
        400
      );
    }

    let totalUncompressedBytes = 0;
    const entries = new Set<string>();

    for (const entry of rawEntries) {
      const name = entry.entryName;
      if (name.includes('..') || path.isAbsolute(name)) {
        throw new ConversionError(
          'Invalid PPTX archive: unsafe entry path detected.',
          400
        );
      }

      if (entry.header.size > MAX_UNCOMPRESSED_SIZE_BYTES) {
        throw new ConversionError(
          'Presentation archive exceeds the maximum allowed uncompressed size.',
          400
        );
      }

      if (!entry.isDirectory) {
        const data = entry.getData();
        totalUncompressedBytes += data.length;
        if (totalUncompressedBytes > MAX_UNCOMPRESSED_SIZE_BYTES) {
          throw new ConversionError(
            'Presentation archive exceeds the maximum allowed uncompressed size.',
            400
          );
        }
      }

      entries.add(name);
    }

    if (
      !entries.has('[Content_Types].xml') ||
      !entries.has('ppt/presentation.xml')
    ) {
      throw new ConversionError(
        'Invalid PPTX file structure. Please upload a valid .pptx presentation.',
        400
      );
    }
  } catch (err) {
    if (err instanceof ConversionError) throw err;
    throw new ConversionError(
      'Unable to read PPTX file. The file may be corrupted or not a valid .pptx archive.',
      400
    );
  }
}

async function runLibreOffice(
  sofficePath: string,
  inputPath: string,
  outputDir: string,
  profileDir: string,
  timeoutMs: number
): Promise<void> {
  const profileUrl = pathToFileURL(profileDir).href;
  const args = [
    '--headless',
    '--norestore',
    '--nolockcheck',
    `-env:UserInstallation=${profileUrl}`,
    '--convert-to',
    'pdf',
    '--outdir',
    outputDir,
    inputPath,
  ];

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const child = spawn(sofficePath, args, {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(
        new ConversionError(
          'Document conversion timed out. Please try a smaller presentation.',
          504
        )
      );
    }, timeoutMs);

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err.code === 'ENOENT') {
        reject(
          new ConversionError(
            'LibreOffice is not installed or LIBREOFFICE_PATH is not configured correctly.',
            503
          )
        );
      } else {
        reject(new ConversionError('Failed to start document conversion.', 500));
      }
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve();
      } else {
        reject(
          new ConversionError(
            'Document conversion failed. Please ensure the PPTX file is not corrupted.',
            422
          )
        );
      }
    });
  });
}

export async function convertPptxToPdf(
  uploadedFilePath: string
): Promise<Buffer> {
  const maxConcurrent = getMaxConcurrent();
  if (activeConversions >= maxConcurrent) {
    throw new ConversionError(
      'Too many conversions in progress. Please try again in a moment.',
      429
    );
  }

  validatePptxStructure(uploadedFilePath);

  const workDir = path.join(
    os.tmpdir(),
    `visualflow-convert-${crypto.randomUUID()}`
  );
  const profileDir = path.join(workDir, 'lo-profile');
  const safeInputPath = path.join(workDir, 'input.pptx');
  const expectedPdfPath = path.join(workDir, 'input.pdf');

  activeConversions += 1;

  try {
    await fs.mkdir(profileDir, { recursive: true });
    await fs.copyFile(uploadedFilePath, safeInputPath);

    await runLibreOffice(
      getLibreOfficeExecutable(),
      safeInputPath,
      workDir,
      profileDir,
      getTimeoutMs()
    );

    const pdfBuffer = await fs.readFile(expectedPdfPath).catch(() => null);
    if (
      !pdfBuffer ||
      pdfBuffer.length < 5 ||
      pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-'
    ) {
      throw new ConversionError(
        'Conversion completed but did not produce a valid PDF.',
        500
      );
    }

    return pdfBuffer;
  } finally {
    activeConversions = Math.max(0, activeConversions - 1);
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
