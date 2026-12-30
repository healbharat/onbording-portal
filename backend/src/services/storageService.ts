import crypto from 'node:crypto';
import path from 'node:path';
import sharp, { type Metadata } from 'sharp';
import { env, isMalwareScannerConfigured, isStorageConfigured } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export class StorageNotConfiguredError extends AppError {
  constructor(
    message = 'File uploads and persistent storage are disabled on the current free-tier deployment. Configure STORAGE_PROVIDER=supabase with Supabase Free Storage credentials to enable file uploads.'
  ) {
    super(503, 'STORAGE_NOT_CONFIGURED', message);
    Object.setPrototypeOf(this, StorageNotConfiguredError.prototype);
  }
}

export interface StorageProvider {
  readonly name: string;
  save(storagePath: string, buffer: Buffer, contentType: string): Promise<void>;
  read(storagePath: string): Promise<{ buffer: Buffer; contentType: string }>;
  delete(storagePath: string): Promise<void>;
}

// In-memory fallback store used ONLY when running in unit/mocked test environments
const testFallbackStorage = new Map<string, { buffer: Buffer; contentType: string }>();

class TestMemoryStorageProvider implements StorageProvider {
  readonly name = 'test-memory';

  async save(storagePath: string, buffer: Buffer, contentType: string): Promise<void> {
    testFallbackStorage.set(storagePath, { buffer, contentType });
  }

  async read(storagePath: string): Promise<{ buffer: Buffer; contentType: string }> {
    const entry = testFallbackStorage.get(storagePath);
    if (!entry) {
      throw new Error('File not found in storage');
    }
    return entry;
  }

  async delete(storagePath: string): Promise<void> {
    testFallbackStorage.delete(storagePath);
  }
}

const STORAGE_MAX_ATTEMPTS = 3;
const STORAGE_REQUEST_TIMEOUT_MS = 15_000;

function isTransientStorageStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

async function sleepWithBackoff(attempt: number): Promise<void> {
  if (process.env.NODE_ENV === 'test') return;
  const baseMs = 300 * Math.pow(3, attempt - 1);
  const jitterMs = Math.floor(Math.random() * 100);
  await new Promise((resolve) => setTimeout(resolve, baseMs + jitterMs));
}

class SupabaseStorageProvider implements StorageProvider {
  readonly name = 'supabase';

  private objectUrl(storagePath: string): string {
    const encodedPath = storagePath
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    return `${env.supabaseUrl}/storage/v1/object/${encodeURIComponent(env.supabaseStorageBucket)}/${encodedPath}`;
  }

  private authHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${env.supabaseServiceRoleKey}`,
      apikey: env.supabaseServiceRoleKey,
    };
  }

  async save(storagePath: string, buffer: Buffer, contentType: string): Promise<void> {
    let lastStatus = 0;
    let lastDetail = '';
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= STORAGE_MAX_ATTEMPTS; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), STORAGE_REQUEST_TIMEOUT_MS);
      try {
        const resp = await fetch(this.objectUrl(storagePath), {
          method: 'POST',
          headers: {
            ...this.authHeaders(),
            'Content-Type': contentType,
            'x-upsert': 'true',
          },
          body: new Uint8Array(buffer),
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (resp.ok) {
          return;
        }

        lastStatus = resp.status;
        lastDetail = await resp.text().catch(() => resp.statusText);
        console.error('[SUPABASE_STORAGE_UPLOAD_ERROR]', {
          storagePath,
          contentType,
          sizeBytes: buffer.length,
          attempt,
          maxAttempts: STORAGE_MAX_ATTEMPTS,
          status: lastStatus,
          detail: lastDetail.slice(0, 500),
        });

        if (!isTransientStorageStatus(lastStatus) || attempt === STORAGE_MAX_ATTEMPTS) {
          break;
        }
      } catch (err) {
        clearTimeout(timer);
        lastError = err;
        console.error('[SUPABASE_STORAGE_UPLOAD_EXCEPTION]', {
          storagePath,
          contentType,
          sizeBytes: buffer.length,
          attempt,
          maxAttempts: STORAGE_MAX_ATTEMPTS,
          error: err instanceof Error ? err.message : String(err),
        });
        if (attempt === STORAGE_MAX_ATTEMPTS) {
          break;
        }
      }
      await sleepWithBackoff(attempt);
    }

    throw new AppError(
      502,
      'STORAGE_UPLOAD_FAILED',
      lastStatus === 413
        ? 'The generated document exceeds the storage file size limit.'
        : 'Unable to save the document to private storage right now. Please try again in a moment.',
      {
        upstreamStatus: lastStatus || undefined,
        retried: STORAGE_MAX_ATTEMPTS,
        cause: lastError instanceof Error ? lastError.message : undefined,
      }
    );
  }

  async read(storagePath: string): Promise<{ buffer: Buffer; contentType: string }> {
    let lastStatus = 0;
    for (let attempt = 1; attempt <= STORAGE_MAX_ATTEMPTS; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), STORAGE_REQUEST_TIMEOUT_MS);
      try {
        const resp = await fetch(this.objectUrl(storagePath), {
          method: 'GET',
          headers: this.authHeaders(),
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (resp.status === 404 || resp.status === 400) {
          throw new Error('File not found in storage');
        }
        if (resp.ok) {
          const arrayBuffer = await resp.arrayBuffer();
          return {
            buffer: Buffer.from(arrayBuffer),
            contentType: resp.headers.get('content-type') || 'application/octet-stream',
          };
        }

        lastStatus = resp.status;
        console.error('[SUPABASE_STORAGE_READ_ERROR]', {
          storagePath,
          attempt,
          status: lastStatus,
        });
        if (!isTransientStorageStatus(lastStatus) || attempt === STORAGE_MAX_ATTEMPTS) {
          break;
        }
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof Error && err.message === 'File not found in storage') {
          throw err;
        }
        console.error('[SUPABASE_STORAGE_READ_EXCEPTION]', {
          storagePath,
          attempt,
          error: err instanceof Error ? err.message : String(err),
        });
        if (attempt === STORAGE_MAX_ATTEMPTS) {
          break;
        }
      }
      await sleepWithBackoff(attempt);
    }

    throw new AppError(
      502,
      'STORAGE_READ_FAILED',
      'Unable to download the document from private storage right now. Please try again.'
    );
  }

  async delete(storagePath: string): Promise<void> {
    const resp = await fetch(this.objectUrl(storagePath), {
      method: 'DELETE',
      headers: this.authHeaders(),
    });
    if (!resp.ok && resp.status !== 404) {
      throw new AppError(
        502,
        'STORAGE_DELETE_FAILED',
        `Supabase Storage delete failed (HTTP ${resp.status})`
      );
    }
  }
}

class UnconfiguredStorageProvider implements StorageProvider {
  readonly name = 'none';

  async save(): Promise<void> {
    throw new StorageNotConfiguredError();
  }

  async read(): Promise<{ buffer: Buffer; contentType: string }> {
    throw new StorageNotConfiguredError();
  }

  async delete(): Promise<void> {
    // No-op when no external storage provider is configured
  }
}

export function getStorageProvider(): StorageProvider {
  if (process.env.NODE_ENV === 'test') {
    return new TestMemoryStorageProvider();
  }
  if (isStorageConfigured() && env.storageProvider === 'supabase') {
    return new SupabaseStorageProvider();
  }
  return new UnconfiguredStorageProvider();
}

export function getStorageStatus() {
  const configured = isStorageConfigured();
  const scannerConfigured =
    process.env.NODE_ENV === 'test' ? true : isMalwareScannerConfigured();
  const uploadsEnabled = configured;

  let message: string;
  if (!configured) {
    message =
      'File uploads and persistent storage are disabled because no external storage provider is configured. Generated PDFs can still be downloaded directly.';
  } else if (!scannerConfigured) {
    message =
      'Restricted JPEG-only document uploads are active (decoded, metadata-stripped, and re-encoded via Sharp as IMAGE_SANITIZED). PDF and other file uploads remain disabled (fail-closed) until MALWARE_SCANNER_URL is configured.';
  } else {
    message = `External object storage and malware scanner are active (${process.env.NODE_ENV === 'test' ? 'test-memory' : env.storageProvider}).`;
  }

  return {
    configured,
    provider: process.env.NODE_ENV === 'test' ? 'test-memory' : env.storageProvider,
    uploadsEnabled,
    imageSanitizationEnabled: configured,
    malwareScannerConfigured: scannerConfigured,
    message,
  };
}

export function assertStorageConfigured(): void {
  if (!isStorageConfigured()) {
    throw new StorageNotConfiguredError();
  }
}

export function sanitizeFileName(original: string): string {
  const base = path.basename(original).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'document';
}

export function detectMimeTypeFromMagicBytes(buffer: Buffer): string | null {
  if (buffer.length < 4) return null;

  // PDF: %PDF-
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    return 'application/pdf';
  }

  // PNG: 89 50 4E 47
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  return null;
}

/**
 * Production-grade malware scan integration (fail-closed in production).
 * Checks EICAR & executable headers locally, then forwards to configured private ClamAV/scanner service.
 */
export async function scanFileBuffer(
  buffer: Buffer
): Promise<{ clean: boolean; scanner: string; reason?: string }> {
  const eicar = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
  if (buffer.toString('utf8', 0, Math.min(buffer.length, 256)).includes(eicar)) {
    return { clean: false, scanner: 'builtin-signature', reason: 'Malware test signature detected (EICAR)' };
  }

  // Reject Windows PE (MZ) or ELF executables
  if ((buffer[0] === 0x4d && buffer[1] === 0x5a) || (buffer[0] === 0x7f && buffer[1] === 0x45)) {
    return { clean: false, scanner: 'builtin-signature', reason: 'Executable binary content is not permitted' };
  }

  // If external private scanner (e.g. ClamAV HTTP bridge) is configured, scan via POST
  if (env.malwareScannerUrl) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/octet-stream',
      };
      if (env.malwareScannerSecret) {
        headers['x-scanner-token'] = env.malwareScannerSecret;
      }
      const resp = await fetch(env.malwareScannerUrl, {
        method: 'POST',
        headers,
        body: new Uint8Array(buffer),
        signal: AbortSignal.timeout(15_000),
      });
      if (!resp.ok) {
        return {
          clean: false,
          scanner: 'external-scanner',
          reason: `Scanner returned HTTP ${resp.status} (fail-closed)`,
        };
      }
      const json = (await resp.json()) as { clean?: boolean; reason?: string };
      if (!json.clean) {
        return {
          clean: false,
          scanner: 'external-scanner',
          reason: json.reason || 'File flagged by malware scanner',
        };
      }
      return { clean: true, scanner: 'external-scanner' };
    } catch (err) {
      // Fail closed: scanner errors must NEVER be treated as clean scans
      return {
        clean: false,
        scanner: 'external-scanner',
        reason: `Malware scanner unreachable: ${err instanceof Error ? err.message : 'Network error'}`,
      };
    }
  }

  // Fail closed in production if no external scanner is configured
  if (env.isProduction && !env.allowBuiltinScannerOnly) {
    return {
      clean: false,
      scanner: 'unconfigured',
      reason: 'Production malware scanner is not configured (fail-closed).',
    };
  }

  return { clean: true, scanner: 'builtin-dev-signature' };
}

const MAX_SANITIZED_INPUT_PIXELS = 4_000_000; // 4 MP cap to block decompression bombs
const MAX_SANITIZED_DIMENSION = 2000;
const TARGET_SANITIZED_DIMENSION = 1400;

export interface SanitizedImageResult {
  buffer: Buffer;
  width: number;
  height: number;
  sha256: string;
  scanStatus: 'IMAGE_SANITIZED' | 'CLEAN';
}

/**
 * Strict backend JPEG sanitization pipeline:
 * 1. Verifies JPEG magic bytes and rejects executable/EICAR markers
 * 2. Decodes the full image with Sharp using strict pixel limits (decompression bomb protection)
 *    and failOn: 'error' (rejects truncated/corrupted JPEGs)
 * 3. Strips all EXIF/XMP/IPTC/ICC metadata and re-encodes as a fresh JPEG within maxBytes
 * 4. Marks output as IMAGE_SANITIZED (or CLEAN only if external AV scanner also scanned it)
 */
export async function sanitizeJpegUploadBuffer(
  inputBuffer: Buffer,
  maxBytes = 50 * 1024
): Promise<SanitizedImageResult> {
  if (inputBuffer.length === 0 || inputBuffer.length > maxBytes) {
    throw new AppError(
      400,
      'INVALID_IMAGE_SIZE',
      `Image size exceeds maximum allowed (${Math.round(maxBytes / 1024)} KB).`
    );
  }

  const detected = detectMimeTypeFromMagicBytes(inputBuffer);
  if (detected !== 'image/jpeg') {
    throw new AppError(
      400,
      'UNSUPPORTED_IMAGE_FORMAT',
      'Only valid JPEG images are accepted. PDF and other formats are currently disabled.'
    );
  }

  const eicar = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
  if (inputBuffer.toString('utf8', 0, Math.min(inputBuffer.length, 512)).includes(eicar)) {
    throw new AppError(400, 'SECURITY_SCAN_FAILED', 'Malware test signature detected (EICAR).');
  }

  let meta: Metadata;
  try {
    meta = await sharp(inputBuffer, {
      limitInputPixels: MAX_SANITIZED_INPUT_PIXELS,
      failOn: 'error',
    }).metadata();
  } catch (err) {
    throw new AppError(
      400,
      'CORRUPTED_IMAGE',
      `Image could not be safely decoded: ${err instanceof Error ? err.message : 'Malformed or oversized pixel dimensions'}`
    );
  }

  if (
    meta.format !== 'jpeg' ||
    !meta.width ||
    !meta.height ||
    meta.width > MAX_SANITIZED_DIMENSION ||
    meta.height > MAX_SANITIZED_DIMENSION
  ) {
    throw new AppError(
      400,
      'INVALID_IMAGE_DIMENSIONS',
      `Invalid JPEG or dimensions exceed ${MAX_SANITIZED_DIMENSION}x${MAX_SANITIZED_DIMENSION} pixels.`
    );
  }

  // Decode full image, auto-rotate from EXIF orientation, strip all metadata, and re-encode fresh JPEG
  const qualities = [82, 72, 62];
  let sanitizedBuffer: Buffer | null = null;
  let outWidth = meta.width;
  let outHeight = meta.height;

  for (const quality of qualities) {
    try {
      const pipeline = sharp(inputBuffer, {
        limitInputPixels: MAX_SANITIZED_INPUT_PIXELS,
        failOn: 'error',
      })
        .rotate()
        .resize({
          width: TARGET_SANITIZED_DIMENSION,
          height: TARGET_SANITIZED_DIMENSION,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .jpeg({ quality, progressive: false, mozjpeg: false });

      const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
      if (data.length <= maxBytes) {
        sanitizedBuffer = data;
        outWidth = info.width;
        outHeight = info.height;
        break;
      }
    } catch (err) {
      throw new AppError(
        400,
        'CORRUPTED_IMAGE',
        `Image decoding failed: ${err instanceof Error ? err.message : 'Corrupted JPEG stream'}`
      );
    }
  }

  if (!sanitizedBuffer) {
    throw new AppError(
      400,
      'IMAGE_TOO_LARGE_AFTER_SANITIZATION',
      `Sanitized JPEG exceeds the ${Math.round(maxBytes / 1024)} KB limit. Please compress or crop closer before uploading.`
    );
  }

  // If external private AV scanner is explicitly configured, also scan the sanitized JPEG
  let scanStatus: 'IMAGE_SANITIZED' | 'CLEAN' = 'IMAGE_SANITIZED';
  if (env.malwareScannerUrl) {
    const extScan = await scanFileBuffer(sanitizedBuffer);
    if (!extScan.clean) {
      throw new AppError(400, 'SECURITY_SCAN_FAILED', `Security scan failed: ${extScan.reason}`);
    }
    scanStatus = 'CLEAN';
  }

  return {
    buffer: sanitizedBuffer,
    width: outWidth,
    height: outHeight,
    sha256: computeBufferSha256(sanitizedBuffer),
    scanStatus,
  };
}

function computeBufferSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function buildUniqueOfferPdfPath(
  candidateUid: string,
  offerId: string,
  version: number,
  prefix = 'offer'
): string {
  const uniqueSuffix = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  return `candidates/${candidateUid}/offers/${offerId}/v${version}/${prefix}-${uniqueSuffix}.pdf`;
}

export async function savePrivateFile(
  storagePath: string,
  buffer: Buffer,
  contentType: string
): Promise<{ storagePath: string; sha256: string }> {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'EMPTY_FILE', 'Cannot upload an empty file.');
  }
  if (contentType === 'application/pdf' && detectMimeTypeFromMagicBytes(buffer) !== 'application/pdf') {
    throw new AppError(400, 'INVALID_PDF', 'Generated or uploaded file is not a valid PDF.');
  }
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  await getStorageProvider().save(storagePath, buffer, contentType);
  return { storagePath, sha256 };
}

export async function readPrivateFile(
  storagePath: string
): Promise<{ buffer: Buffer; contentType: string }> {
  return getStorageProvider().read(storagePath);
}

export async function deletePrivateFile(storagePath: string): Promise<void> {
  await getStorageProvider().delete(storagePath);
}
