import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../src/config/env.js';
import {
  buildUniqueOfferPdfPath,
  getStorageProvider,
  savePrivateFile,
} from '../src/services/storageService.js';

describe('Offer Letter Storage Resilience & Supabase Retry', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalStorageProvider = env.storageProvider;
  const originalSupabaseUrl = env.supabaseUrl;
  const originalSupabaseKey = env.supabaseServiceRoleKey;
  const originalBucket = env.supabaseStorageBucket;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    env.storageProvider = originalStorageProvider;
    env.supabaseUrl = originalSupabaseUrl;
    env.supabaseServiceRoleKey = originalSupabaseKey;
    env.supabaseStorageBucket = originalBucket;
  });

  it('generates unique versioned offer PDF storage paths', () => {
    const p1 = buildUniqueOfferPdfPath('u1', 'ofr1', 1);
    const p2 = buildUniqueOfferPdfPath('u1', 'ofr1', 1);
    expect(p1).toMatch(/^candidates\/u1\/offers\/ofr1\/v1\/offer-\d+-[a-f0-9-]+\.pdf$/);
    expect(p2).toMatch(/^candidates\/u1\/offers\/ofr1\/v1\/offer-\d+-[a-f0-9-]+\.pdf$/);
    expect(p1).not.toBe(p2);
  });

  it('rejects empty buffers and invalid PDF magic bytes in savePrivateFile', async () => {
    await expect(savePrivateFile('candidates/u1/offers/o1/v1/empty.pdf', Buffer.alloc(0), 'application/pdf')).rejects.toThrow(
      'Cannot upload an empty file.'
    );
    await expect(
      savePrivateFile('candidates/u1/offers/o1/v1/bad.pdf', Buffer.from('NOT_A_PDF'), 'application/pdf')
    ).rejects.toThrow('Generated or uploaded file is not a valid PDF.');
  });

  it('retries transient Supabase HTTP 500 InternalError and succeeds when upstream recovers', async () => {
    process.env.NODE_ENV = 'test';
    // Temporarily force Supabase provider behavior by instantiating via production branch
    process.env.NODE_ENV = 'production';
    env.storageProvider = 'supabase';
    env.supabaseUrl = 'https://mock.supabase.co';
    env.supabaseServiceRoleKey = 'mock-service-role-key';
    env.supabaseStorageBucket = 'workdesk-private';

    const provider = getStorageProvider();
    expect(provider.name).toBe('supabase');

    // Switch back to test so sleepWithBackoff is instantaneous during unit test
    process.env.NODE_ENV = 'test';

    let attempts = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      attempts += 1;
      if (attempts < 3) {
        return {
          ok: false,
          status: 500,
          statusText: 'Internal Server Error',
          text: async () =>
            '{"statusCode":"500","error":"Internal","message":"Internal Server Error","code":"InternalError"}',
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        text: async () => '{"Key":"workdesk-private/test.pdf"}',
      } as Response;
    });

    const validPdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
    await expect(
      provider.save('candidates/u1/offers/o1/v1/offer-1.pdf', validPdf, 'application/pdf')
    ).resolves.toBeUndefined();
    expect(attempts).toBe(3);
  });

  it('returns clean user-friendly STORAGE_UPLOAD_FAILED without raw upstream JSON after exhausting retries', async () => {
    process.env.NODE_ENV = 'production';
    env.storageProvider = 'supabase';
    env.supabaseUrl = 'https://mock.supabase.co';
    env.supabaseServiceRoleKey = 'mock-service-role-key';
    env.supabaseStorageBucket = 'workdesk-private';

    const provider = getStorageProvider();
    process.env.NODE_ENV = 'test';

    let attempts = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      attempts += 1;
      return {
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        text: async () =>
          '{"statusCode":"500","error":"Internal","message":"Internal Server Error","code":"InternalError"}',
      } as Response;
    });

    const validPdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
    await expect(
      provider.save('candidates/u1/offers/o1/v1/offer-fail.pdf', validPdf, 'application/pdf')
    ).rejects.toThrow(
      'Unable to save the document to private storage right now. Please try again in a moment.'
    );
    expect(attempts).toBe(3);
  });
});
