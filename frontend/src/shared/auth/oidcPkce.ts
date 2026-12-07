import type { AuthUser, UserRole } from '@/shared/auth/types';
import { env } from '@/shared/lib/env';

export const PKCE_VERIFIER_STORAGE_KEY = 'unieee_pkce_verifier';
export const PKCE_STATE_STORAGE_KEY = 'unieee_pkce_state';

const KNOWN_ROLES: ReadonlySet<UserRole> = new Set([
  'STUDENT',
  'LECTURER',
  'ACADEMIC_ADMIN',
]);

export interface OidcTokenResponse {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in: number;
  token_type: string;
}

export interface StartPkceLoginOptions {
  prompt?: 'login';
  loginHint?: string;
}

export class OidcError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'OidcError';
    this.status = status;
  }
}

const inFlightCodeExchanges = new Map<string, Promise<OidcTokenResponse>>();

export function clearPkceStorage(): void {
  sessionStorage.removeItem(PKCE_STATE_STORAGE_KEY);
  sessionStorage.removeItem(PKCE_VERIFIER_STORAGE_KEY);
}

export function clearPkceExchangeCache(): void {
  inFlightCodeExchanges.clear();
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateRandomString(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function computeS256Challenge(verifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return base64UrlEncode(new Uint8Array(digest));
}

export function getRedirectUri(): string {
  return `${window.location.origin}/oidc/callback`;
}

export async function startPkceLogin(options: StartPkceLoginOptions = {}): Promise<void> {
  const verifier = generateRandomString(48);
  const state = generateRandomString(24);
  const challenge = await computeS256Challenge(verifier);

  inFlightCodeExchanges.clear();
  sessionStorage.setItem(PKCE_VERIFIER_STORAGE_KEY, verifier);
  sessionStorage.setItem(PKCE_STATE_STORAGE_KEY, state);

  const params = new URLSearchParams({
    client_id: env.oidcClientId,
    redirect_uri: getRedirectUri(),
    response_type: 'code',
    scope: 'openid profile email',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  });

  if (options.prompt) {
    params.set('prompt', options.prompt);
  }
  if (options.loginHint) {
    params.set('login_hint', options.loginHint);
  }

  window.location.assign(`${env.oidcIssuerBase}/protocol/openid-connect/auth?${params.toString()}`);
}

/**
 * Exchanges authorization code for OIDC tokens.
 * Uses module-level singleflight deduplication keyed by `code` so React 19
 * `<StrictMode>` double-invocation never sends duplicate requests or prematurely
 * invalidates PKCE sessionStorage state.
 */
export function exchangeCodeForToken(
  code: string,
  returnedState: string | null,
): Promise<OidcTokenResponse> {
  const existing = inFlightCodeExchanges.get(code);
  if (existing) {
    return existing;
  }

  const expectedState = sessionStorage.getItem(PKCE_STATE_STORAGE_KEY);
  const verifier = sessionStorage.getItem(PKCE_VERIFIER_STORAGE_KEY);

  if (!expectedState || expectedState !== returnedState || !verifier) {
    clearPkceStorage();
    return Promise.reject(
      new OidcError('Trạng thái xác thực OIDC không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.'),
    );
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: env.oidcClientId,
    code,
    redirect_uri: getRedirectUri(),
    code_verifier: verifier,
  });

  const promise = (async () => {
    const response = await fetch(`${env.oidcIssuerBase}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });

    if (!response.ok) {
      throw new OidcError(`Trao đổi mã xác thực Keycloak thất bại (HTTP ${response.status}).`, response.status);
    }

    return (await response.json()) as OidcTokenResponse;
  })().finally(() => {
    clearPkceStorage();
  });

  inFlightCodeExchanges.set(code, promise);
  return promise;
}

export async function refreshAccessToken(refreshToken: string): Promise<OidcTokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: env.oidcClientId,
    refresh_token: refreshToken,
  });

  const response = await fetch(`${env.oidcIssuerBase}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!response.ok) {
    throw new OidcError(`Làm mới phiên đăng nhập thất bại (HTTP ${response.status}).`, response.status);
  }

  return (await response.json()) as OidcTokenResponse;
}

function decodeJwtPayloadJson(accessToken: string): Record<string, unknown> {
  const parts = accessToken.split('.');
  if (parts.length < 2) {
    throw new OidcError('JWT access token không đúng định dạng.');
  }
  const payloadBase64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = payloadBase64.padEnd(Math.ceil(payloadBase64.length / 4) * 4, '=');
  const json = decodeURIComponent(
    Array.from(atob(padded), (ch) => `%${ch.charCodeAt(0).toString(16).padStart(2, '0')}`).join(
      '',
    ),
  );
  return JSON.parse(json) as Record<string, unknown>;
}

export function getJwtExpMs(accessToken: string): number | null {
  try {
    const claims = decodeJwtPayloadJson(accessToken);
    return typeof claims.exp === 'number' && Number.isFinite(claims.exp)
      ? claims.exp * 1000
      : null;
  } catch {
    return null;
  }
}

export function decodeJwtUser(accessToken: string): AuthUser {
  const claims = decodeJwtPayloadJson(accessToken) as {
    sub?: string;
    preferred_username?: string;
    email?: string;
    realm_access?: { roles?: string[] };
    student_id?: string;
    lecturer_id?: string;
  };

  const roles = (claims.realm_access?.roles ?? []).filter((role): role is UserRole =>
    KNOWN_ROLES.has(role as UserRole),
  );

  return {
    subject: claims.sub ?? '',
    username: claims.preferred_username ?? '',
    email: claims.email ?? null,
    roles,
    studentId: claims.student_id ?? null,
    lecturerId: claims.lecturer_id ?? null,
  };
}

/**
 * Applies randomized refresh jitter in [0.70, 0.85] of token lifespan to prevent login herds.
 */
export function computeRefreshDelayMs(
  expiresInSeconds: number,
  randomFn: () => number = Math.random,
  minDelayMs = 5_000,
): number {
  const safeMinDelayMs = Number.isFinite(minDelayMs) && minDelayMs > 0 ? minDelayMs : 5_000;
  if (!Number.isFinite(expiresInSeconds) || expiresInSeconds <= 0) {
    return safeMinDelayMs;
  }
  const rawRandom = randomFn();
  const clampedRandom = Number.isFinite(rawRandom) ? Math.min(1, Math.max(0, rawRandom)) : 0.5;
  const factor = 0.7 + clampedRandom * 0.15;
  return Math.max(safeMinDelayMs, Math.floor(expiresInSeconds * 1000 * factor));
}

export function buildLogoutUrl(idToken: string | null): string {
  const params = new URLSearchParams({
    client_id: env.oidcClientId,
    post_logout_redirect_uri: `${window.location.origin}/login`,
  });
  if (idToken) {
    params.set('id_token_hint', idToken);
  }
  return `${env.oidcIssuerBase}/protocol/openid-connect/logout?${params.toString()}`;
}
