import { ApiProblemError, isProblemDetail, type ProblemDetail } from '@/shared/api/problemDetail';
import { env } from '@/shared/lib/env';

export interface HttpRequestOptions extends Omit<RequestInit, 'body' | 'headers'> {
  body?: unknown;
  headers?: Record<string, string>;
  token?: string | null;
  idempotencyKey?: string;
}

function buildHeaders(options: HttpRequestOptions): Headers {
  const headers = new Headers(options.headers);
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }
  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }
  if (options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json, application/problem+json');
  }
  return headers;
}

async function parseErrorResponse(response: Response, path: string): Promise<ApiProblemError> {
  const retryAfterRaw = response.headers.get('Retry-After');
  const retryAfterParsed = retryAfterRaw ? Number.parseInt(retryAfterRaw, 10) : Number.NaN;
  const retryAfterSeconds = Number.isFinite(retryAfterParsed) ? retryAfterParsed : null;

  try {
    const payload: unknown = await response.json();
    if (isProblemDetail(payload)) {
      return new ApiProblemError(payload, retryAfterSeconds);
    }
  } catch {
    // Non-JSON error body falls back to synthetic ProblemDetail below.
  }

  const fallback: ProblemDetail = {
    type: 'urn:unieee:error:HTTP_ERROR',
    title: response.statusText || 'HTTP Error',
    status: response.status,
    detail: `Request failed with HTTP ${response.status}`,
    instance: path,
    errorCode: `HTTP_${response.status}`,
  };
  return new ApiProblemError(fallback, retryAfterSeconds);
}

export async function apiRequest<T>(path: string, options: HttpRequestOptions = {}): Promise<T> {
  const url = `${env.apiBaseUrl}${path}`;
  const response = await fetch(url, {
    ...options,
    headers: buildHeaders(options),
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    throw await parseErrorResponse(response, path);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}
