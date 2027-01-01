import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import zlib from 'node:zlib';
import AdmZip from 'adm-zip';

const MAX_ZIP_ENTRIES = 2000;
const MAX_UNCOMPRESSED_SIZE_BYTES = 150 * 1024 * 1024;

interface WorkerInput {
  filePath: string;
}

function validate(filePath: string): { ok: true } | { ok: false; error: string; statusCode: number } {
  try {
    const zip = new AdmZip(filePath);
    const rawEntries = zip.getEntries();

    if (rawEntries.length > MAX_ZIP_ENTRIES) {
      return {
        ok: false,
        error: 'Presentation archive contains too many entries.',
        statusCode: 400,
      };
    }

    let totalUncompressedBytes = 0;
    const entries = new Set<string>();

    for (const entry of rawEntries) {
      const name = entry.entryName;
      if (name.includes('..') || path.isAbsolute(name)) {
        return {
          ok: false,
          error: 'Invalid PPTX archive: unsafe entry path detected.',
          statusCode: 400,
        };
      }

      if (entry.header.size > MAX_UNCOMPRESSED_SIZE_BYTES) {
        return {
          ok: false,
          error: 'Presentation archive exceeds the maximum allowed uncompressed size.',
          statusCode: 400,
        };
      }

      if (!entry.isDirectory) {
        const remaining = MAX_UNCOMPRESSED_SIZE_BYTES - totalUncompressedBytes;
        const compressed = entry.getCompressedData();
        let actualSize: number;

        if (entry.header.method === 0) {
          actualSize = compressed.length;
        } else {
          const inflated = zlib.inflateRawSync(compressed, {
            maxOutputLength: remaining,
          });
          actualSize = inflated.length;
        }

        totalUncompressedBytes += actualSize;
        if (totalUncompressedBytes > MAX_UNCOMPRESSED_SIZE_BYTES) {
          return {
            ok: false,
            error: 'Presentation archive exceeds the maximum allowed uncompressed size.',
            statusCode: 400,
          };
        }
      }

      entries.add(name);
    }

    if (
      !entries.has('[Content_Types].xml') ||
      !entries.has('ppt/presentation.xml')
    ) {
      return {
        ok: false,
        error: 'Invalid PPTX file structure. Please upload a valid .pptx presentation.',
        statusCode: 400,
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Unable to read PPTX file. Please upload a valid .pptx presentation.',
      statusCode: 400,
    };
  }
}

const input = workerData as WorkerInput;
parentPort?.postMessage(validate(input.filePath));
