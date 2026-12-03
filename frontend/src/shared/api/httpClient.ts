import { ApiProblemError, isProblemDetail, type ProblemDetail } from '@/shared/api/problemDetail';
import { env } from '@/shared/lib/env';

export interface HttpRequestOptions extends Omit<RequestInit, 'body' | 'headers'> {
  body?: unknown;
  headers?: Record<string, string>;
  token?: string | null;
  idempotencyKey?: string;
  onUnauthorizedRefresh?: () => Promise<string | null>;
}

function buildHeaders(options: HttpRequestOptions, overrideToken?: string | null): Headers {
  const headers = new Headers(options.headers);
  const activeToken = overrideToken !== undefined ? overrideToken : options.token;
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`);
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
    detail: `Yêu cầu thất bại với mã HTTP ${response.status}`,
    instance: path,
    errorCode: `HTTP_${response.status}`,
  };
  return new ApiProblemError(fallback, retryAfterSeconds);
}

async function executeFetch(
  url: string,
  options: HttpRequestOptions,
  overrideToken?: string | null,
): Promise<Response> {
  const { body: rawBody, token: _t, idempotencyKey: _ik, onUnauthorizedRefresh: _r, ...rest } = options;
  return fetch(url, {
    ...rest,
    headers: buildHeaders(options, overrideToken),
    body: rawBody !== undefined ? JSON.stringify(rawBody) : undefined,
  });
}

export async function apiRequest<T>(path: string, options: HttpRequestOptions = {}): Promise<T> {
  const url = `${env.apiBaseUrl}${path}`;
  let response = await executeFetch(url, options);

  if (response.status === 401 && options.onUnauthorizedRefresh) {
    const refreshedToken = await options.onUnauthorizedRefresh();
    if (refreshedToken) {
      response = await executeFetch(url, options, refreshedToken);
    }
  }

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
