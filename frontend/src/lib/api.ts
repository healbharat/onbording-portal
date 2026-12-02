import type { ApiResponse } from '@workdesk/shared';
import { auth } from './firebase';

const rawApiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '/api/v1').trim().replace(/\/+$/, '');
export const API_BASE_URL =
  import.meta.env.PROD && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(rawApiBaseUrl)
    ? 'https://heal-bharat-workdesk-backend.onrender.com/api/v1'
    : rawApiBaseUrl;

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function getAuthToken(forceRefresh = false): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken(forceRefresh);
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  { forceRefreshToken = false }: { forceRefreshToken?: boolean } = {}
): Promise<{ data: T; meta?: ApiResponse['meta'] }> {
  const token = await getAuthToken(forceRefreshToken);
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const json = (await response.json().catch(() => ({}))) as ApiResponse<T>;

  if (!response.ok || !json.success) {
    throw new ApiClientError(
      response.status,
      json.error?.code || 'REQUEST_FAILED',
      json.error?.message || `Request failed with status ${response.status}`,
      json.error?.details
    );
  }

  return {
    data: json.data as T,
    meta: json.meta,
  };
}

export async function fetchAuthorizedBlob(path: string): Promise<{ url: string; contentType: string }> {
  const token = await getAuthToken(false);
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${API_BASE_URL}${path}`, { headers });
  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      'DOWNLOAD_FAILED',
      `Failed to load document (status ${response.status})`
    );
  }
  const blob = await response.blob();
  return {
    url: URL.createObjectURL(blob),
    contentType: response.headers.get('Content-Type') || blob.type,
  };
}
