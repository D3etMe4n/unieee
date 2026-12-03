import type { AuthUser, UserRole } from '@/shared/auth/types';
import { env } from '@/shared/lib/env';

const PKCE_VERIFIER_STORAGE_KEY = 'unieee_pkce_verifier';
const PKCE_STATE_STORAGE_KEY = 'unieee_pkce_state';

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
  return `${window.location.origin}/auth/callback`;
}

export async function startPkceLogin(): Promise<void> {
  const verifier = generateRandomString(48);
  const state = generateRandomString(24);
  const challenge = await computeS256Challenge(verifier);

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

  window.location.assign(`${env.oidcIssuerBase}/protocol/openid-connect/auth?${params.toString()}`);
}

export async function exchangeCodeForToken(
  code: string,
  returnedState: string | null,
): Promise<OidcTokenResponse> {
  const expectedState = sessionStorage.getItem(PKCE_STATE_STORAGE_KEY);
  const verifier = sessionStorage.getItem(PKCE_VERIFIER_STORAGE_KEY);
  sessionStorage.removeItem(PKCE_STATE_STORAGE_KEY);
  sessionStorage.removeItem(PKCE_VERIFIER_STORAGE_KEY);

  if (!expectedState || expectedState !== returnedState || !verifier) {
    throw new Error('Invalid or expired OIDC login state. Please try signing in again.');
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: env.oidcClientId,
    code,
    redirect_uri: getRedirectUri(),
    code_verifier: verifier,
  });

  const response = await fetch(`${env.oidcIssuerBase}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!response.ok) {
    throw new Error(`Token exchange failed (HTTP ${response.status})`);
  }

  return (await response.json()) as OidcTokenResponse;
}

export function decodeJwtUser(accessToken: string): AuthUser {
  const parts = accessToken.split('.');
  if (parts.length < 2) {
    throw new Error('Malformed JWT access token');
  }
  const payloadBase64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = payloadBase64.padEnd(Math.ceil(payloadBase64.length / 4) * 4, '=');
  const json = decodeURIComponent(
    Array.from(atob(padded), (ch) => `%${ch.charCodeAt(0).toString(16).padStart(2, '0')}`).join(
      '',
    ),
  );
  const claims = JSON.parse(json) as {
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
export function computeRefreshDelayMs(expiresInSeconds: number): number {
  const factor = 0.7 + Math.random() * 0.15;
  return Math.max(5_000, Math.floor(expiresInSeconds * 1000 * factor));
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
