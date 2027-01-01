import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Readable } from 'node:stream';
import { Worker } from 'node:worker_threads';

const DEFAULT_TIMEOUT_MS = 45_000;
const DEFAULT_MAX_CONCURRENT = 2;
const DEFAULT_MAX_OUTPUT_PDF_MB = 50;
const VALIDATION_TIMEOUT_MS = 10_000;
const MAX_STDIO_BYTES = 64 * 1024;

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

function isBwrapEnabled(): boolean {
  return process.env.ENABLE_BWRAP_SANDBOX?.trim().toLowerCase() === 'true';
}

function getBwrapPath(): string {
  return process.env.BWRAP_PATH?.trim() || '/usr/bin/bwrap';
}

function getMaxOutputPdfBytes(): number {
  const parsed = Number.parseInt(
    process.env.MAX_OUTPUT_PDF_SIZE_MB ?? '',
    10
  );
  const mb =
    Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_OUTPUT_PDF_MB;
  return mb * 1024 * 1024;
}

export async function validatePptxStructure(filePath: string): Promise<void> {
  const workerUrl = new URL('../workers/pptxValidateWorker.js', import.meta.url);

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const worker = new Worker(workerUrl, {
      workerData: { filePath },
      resourceLimits: {
        maxOldGenerationSizeMb: 64,
        maxYoungGenerationSizeMb: 16,
      },
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void worker.terminate();
      reject(
        new ConversionError(
          'PPTX validation timed out. The archive may be malformed or too complex.',
          400
        )
      );
    }, VALIDATION_TIMEOUT_MS);

    worker.on(
      'message',
      (result: { ok: boolean; error?: string; statusCode?: number }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (result.ok) {
          resolve();
        } else {
          reject(
            new ConversionError(
              result.error || 'Invalid PPTX file.',
              result.statusCode || 400
            )
          );
        }
      }
    );

    worker.on('error', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(
        new ConversionError(
          'PPTX validation failed due to archive resource limits.',
          400
        )
      );
    });

    worker.on('exit', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        reject(
          new ConversionError(
            'Unable to validate PPTX archive.',
            400
          )
        );
      }
    });
  });
}

function killProcessTree(child: ChildProcess): void {
  if (!child.pid) return;
  try {
    if (process.platform === 'win32') {
      child.kill('SIGKILL');
    } else {
      process.kill(-child.pid, 'SIGKILL');
    }
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      // Process already exited
    }
  }
}

function drainStreamWithCap(stream: Readable | null): void {
  if (!stream) return;
  let bytes = 0;
  stream.on('data', (chunk: Buffer) => {
    bytes += chunk.length;
    if (bytes > MAX_STDIO_BYTES) {
      stream.destroy();
    }
  });
}

async function runLibreOffice(
  sofficePath: string,
  inputPath: string,
  outputDir: string,
  profileDir: string,
  timeoutMs: number
): Promise<void> {
  const useBwrap = isBwrapEnabled();
  if (useBwrap && process.platform !== 'linux') {
    throw new ConversionError(
      'Bubblewrap sandboxing is enabled but only supported on Linux.',
      500
    );
  }

  let command = sofficePath;
  let args: string[];

  if (useBwrap) {
    const inputFilename = path.basename(inputPath);
    command = getBwrapPath();
    args = [
      '--unshare-net',
      '--unshare-pid',
      '--unshare-ipc',
      '--unshare-uts',
      '--die-with-parent',
      '--new-session',
      '--ro-bind',
      '/usr',
      '/usr',
      '--ro-bind',
      '/lib',
      '/lib',
      '--ro-bind-try',
      '/lib64',
      '/lib64',
      '--ro-bind-try',
      '/etc/fonts',
      '/etc/fonts',
      '--ro-bind-try',
      '/etc/ld.so.cache',
      '/etc/ld.so.cache',
      '--ro-bind-try',
      '/etc/ld.so.conf',
      '/etc/ld.so.conf',
      '--ro-bind-try',
      '/etc/ld.so.conf.d',
      '/etc/ld.so.conf.d',
      '--ro-bind-try',
      '/etc/localtime',
      '/etc/localtime',
      '--ro-bind-try',
      '/etc/libreoffice',
      '/etc/libreoffice',
      '--ro-bind-try',
      '/bin',
      '/bin',
      '--ro-bind-try',
      '/sbin',
      '/sbin',
      '--proc',
      '/proc',
      '--dev',
      '/dev',
      '--tmpfs',
      '/tmp',
      '--bind',
      outputDir,
      '/work',
      '--clearenv',
      '--setenv',
      'HOME',
      '/tmp',
      '--setenv',
      'TMPDIR',
      '/tmp',
      '--setenv',
      'PATH',
      '/usr/bin:/bin',
      '--setenv',
      'LANG',
      'C.UTF-8',
      '--',
      sofficePath,
      '--headless',
      '--norestore',
      '--nolockcheck',
      '-env:UserInstallation=file:///tmp/lo-profile',
      '--convert-to',
      'pdf',
      '--outdir',
      '/work',
      `/work/${inputFilename}`,
    ];
  } else {
    const profileUrl = pathToFileURL(profileDir).href;
    args = [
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
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let timedOut = false;
    const child = spawn(command, args, {
      shell: false,
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    drainStreamWithCap(child.stdout);
    drainStreamWithCap(child.stderr);

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
    }, timeoutMs);

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err.code === 'ENOENT') {
        reject(
          new ConversionError(
            useBwrap
              ? 'Bubblewrap or LibreOffice executable not found.'
              : 'LibreOffice is not installed or LIBREOFFICE_PATH is not configured correctly.',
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
      if (timedOut) {
        reject(
          new ConversionError(
            'Document conversion timed out. Please try a smaller presentation.',
            504
          )
        );
      } else if (code === 0) {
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

  const workDir = path.join(
    os.tmpdir(),
    `visualflow-convert-${crypto.randomUUID()}`
  );
  const profileDir = path.join(workDir, 'lo-profile');
  const safeInputPath = path.join(workDir, 'input.pptx');
  const expectedPdfPath = path.join(workDir, 'input.pdf');

  activeConversions += 1;

  try {
    await validatePptxStructure(uploadedFilePath);

    await fs.mkdir(profileDir, { recursive: true });
    await fs.copyFile(uploadedFilePath, safeInputPath);

    await runLibreOffice(
      getLibreOfficeExecutable(),
      safeInputPath,
      workDir,
      profileDir,
      getTimeoutMs()
    );

    const pdfStat = await fs.stat(expectedPdfPath).catch(() => null);
    if (!pdfStat) {
      throw new ConversionError(
        'Conversion completed but did not produce a valid PDF.',
        500
      );
    }

    if (pdfStat.size > getMaxOutputPdfBytes()) {
      throw new ConversionError(
        'Converted PDF exceeds the maximum allowed output size.',
        413
      );
    }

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
