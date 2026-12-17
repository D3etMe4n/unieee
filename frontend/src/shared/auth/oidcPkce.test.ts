import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildLogoutUrl,
  clearPkceExchangeCache,
  clearPkceStorage,
  computeRefreshDelayMs,
  decodeJwtUser,
  exchangeCodeForToken,
  getJwtExpMs,
  getRedirectUri,
  OidcError,
  PKCE_STATE_STORAGE_KEY,
  PKCE_VERIFIER_STORAGE_KEY,
  refreshAccessToken,
  startPkceLogin,
} from '@/shared/auth/oidcPkce';

function encodeBase64UrlJson(obj: Record<string, unknown>): string {
  const json = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function makeFakeJwt(claims: Record<string, unknown>): string {
  const header = encodeBase64UrlJson({ alg: 'RS256', typ: 'JWT' });
  const payload = encodeBase64UrlJson(claims);
  return `${header}.${payload}.signature`;
}

async function expectedS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  let binary = '';
  for (const byte of new Uint8Array(digest)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('oidcPkce', () => {
  const originalLocation = window.location;
  let assignMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sessionStorage.clear();
    clearPkceExchangeCache();
    assignMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        ...originalLocation,
        origin: 'https://localhost:8443',
        assign: assignMock,
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    vi.unstubAllGlobals();
    clearPkceExchangeCache();
    sessionStorage.clear();
  });

  describe('computeRefreshDelayMs', () => {
    it('keeps refresh jitter within [0.70, 0.85] of token lifespan', () => {
      expect(computeRefreshDelayMs(300, () => 0)).toBe(210_000);
      const mid = computeRefreshDelayMs(300, () => 0.5);
      expect(mid).toBeGreaterThanOrEqual(232_000);
      expect(mid).toBeLessThanOrEqual(233_000);
      expect(computeRefreshDelayMs(300, () => 1)).toBe(255_000);
    });

    it('clamps out-of-range random values and enforces minimum delay', () => {
      expect(computeRefreshDelayMs(100, () => -2)).toBe(70_000);
      expect(computeRefreshDelayMs(100, () => 5)).toBe(85_000);
      expect(computeRefreshDelayMs(2, () => 0.5)).toBe(5_000);
      const customMin = computeRefreshDelayMs(2, () => 0.5, 1_000);
      expect(customMin).toBeGreaterThanOrEqual(1_400);
      expect(customMin).toBeLessThanOrEqual(1_700);
    });
  });

  describe('startPkceLogin', () => {
    it('generates S256 challenge, stores PKCE state/verifier, and redirects with prompt=login & login_hint without password grant', async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      await startPkceLogin({ prompt: 'login', loginHint: 'sv.demo01' });

      expect(fetchMock).not.toHaveBeenCalled();
      expect(assignMock).toHaveBeenCalledTimes(1);

      const redirectUrl = new URL(assignMock.mock.calls[0][0] as string, 'https://localhost:8443');
      expect(redirectUrl.pathname).toBe('/auth/realms/unieee/protocol/openid-connect/auth');
      expect(redirectUrl.searchParams.get('client_id')).toBe('unieee-web');
      expect(redirectUrl.searchParams.get('redirect_uri')).toBe(getRedirectUri());
      expect(redirectUrl.searchParams.get('redirect_uri')).toBe('https://localhost:8443/oidc/callback');
      expect(redirectUrl.searchParams.get('response_type')).toBe('code');
      expect(redirectUrl.searchParams.get('scope')).toBe('openid profile email');
      expect(redirectUrl.searchParams.get('code_challenge_method')).toBe('S256');
      expect(redirectUrl.searchParams.get('prompt')).toBe('login');
      expect(redirectUrl.searchParams.get('login_hint')).toBe('sv.demo01');
      expect(redirectUrl.searchParams.get('grant_type')).toBeNull();
      expect(redirectUrl.searchParams.get('password')).toBeNull();

      const storedVerifier = sessionStorage.getItem(PKCE_VERIFIER_STORAGE_KEY);
      const storedState = sessionStorage.getItem(PKCE_STATE_STORAGE_KEY);
      expect(storedVerifier).toBeTruthy();
      expect(storedState).toBeTruthy();
      expect(redirectUrl.searchParams.get('state')).toBe(storedState);
      expect(redirectUrl.searchParams.get('code_challenge')).toBe(
        await expectedS256(storedVerifier as string),
      );
    });
  });

  describe('exchangeCodeForToken', () => {
    it('deduplicates concurrent StrictMode exchanges for the same authorization code and clears storage after settling', async () => {
      sessionStorage.setItem(PKCE_STATE_STORAGE_KEY, 'state-xyz');
      sessionStorage.setItem(PKCE_VERIFIER_STORAGE_KEY, 'verifier-abc');

      let resolveFetch!: (value: Response) => void;
      const pendingResponse = new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
      const fetchMock = vi.fn().mockReturnValue(pendingResponse);
      vi.stubGlobal('fetch', fetchMock);

      const firstPromise = exchangeCodeForToken('code-123', 'state-xyz');
      const secondPromise = exchangeCodeForToken('code-123', 'state-xyz');

      expect(firstPromise).toBe(secondPromise);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      // Storage remains intact until the HTTP exchange settles.
      expect(sessionStorage.getItem(PKCE_STATE_STORAGE_KEY)).toBe('state-xyz');

      const [requestUrl, requestInit] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(requestUrl).toBe('/auth/realms/unieee/protocol/openid-connect/token');
      expect(requestInit.method).toBe('POST');
      const bodyParams = requestInit.body as URLSearchParams;
      expect(bodyParams.get('grant_type')).toBe('authorization_code');
      expect(bodyParams.get('code')).toBe('code-123');
      expect(bodyParams.get('code_verifier')).toBe('verifier-abc');
      expect(bodyParams.get('redirect_uri')).toBe('https://localhost:8443/oidc/callback');

      const tokenPayload = {
        access_token: makeFakeJwt({ sub: 'u1', preferred_username: 'sv.demo01', exp: 2_000_000_000 }),
        refresh_token: 'rt-1',
        id_token: 'id-1',
        expires_in: 300,
        token_type: 'Bearer',
      };
      resolveFetch(
        new Response(JSON.stringify(tokenPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      const [res1, res2] = await Promise.all([firstPromise, secondPromise]);
      expect(res1).toEqual(tokenPayload);
      expect(res2).toEqual(tokenPayload);
      expect(sessionStorage.getItem(PKCE_STATE_STORAGE_KEY)).toBeNull();
      expect(sessionStorage.getItem(PKCE_VERIFIER_STORAGE_KEY)).toBeNull();
    });

    it('rejects and clears PKCE storage when returned state does not match', async () => {
      sessionStorage.setItem(PKCE_STATE_STORAGE_KEY, 'expected-state');
      sessionStorage.setItem(PKCE_VERIFIER_STORAGE_KEY, 'verifier-abc');

      await expect(exchangeCodeForToken('code-bad', 'wrong-state')).rejects.toBeInstanceOf(OidcError);
      expect(sessionStorage.getItem(PKCE_STATE_STORAGE_KEY)).toBeNull();
      expect(sessionStorage.getItem(PKCE_VERIFIER_STORAGE_KEY)).toBeNull();
    });
  });

  describe('refreshAccessToken & helpers', () => {
    it('posts grant_type=refresh_token and throws OidcError on failure', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              access_token: 'new-at',
              refresh_token: 'new-rt',
              expires_in: 300,
              token_type: 'Bearer',
            }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(new Response('invalid_grant', { status: 400 }));
      vi.stubGlobal('fetch', fetchMock);

      const ok = await refreshAccessToken('rt-old');
      expect(ok.access_token).toBe('new-at');
      const body = (fetchMock.mock.calls[0][1] as RequestInit).body as URLSearchParams;
      expect(body.get('grant_type')).toBe('refresh_token');
      expect(body.get('refresh_token')).toBe('rt-old');

      await expect(refreshAccessToken('rt-expired')).rejects.toMatchObject({
        name: 'OidcError',
        status: 400,
      });
    });

    it('decodes JWT user claims, filters known roles, extracts exp, and builds logout URL', () => {
      const jwt = makeFakeJwt({
        sub: 'kc-sub-1',
        preferred_username: 'sv.demo01',
        email: 'sv.demo01@unieee.edu.vn',
        realm_access: { roles: ['offline_access', 'STUDENT', 'unknown_role'] },
        student_id: 'stu-uuid-1',
        exp: 1_800_000_000,
      });

      expect(getJwtExpMs(jwt)).toBe(1_800_000_000_000);
      expect(getJwtExpMs('not-a-jwt')).toBeNull();
      expect(decodeJwtUser(jwt)).toEqual({
        subject: 'kc-sub-1',
        username: 'sv.demo01',
        email: 'sv.demo01@unieee.edu.vn',
        roles: ['STUDENT'],
        studentId: 'stu-uuid-1',
        lecturerId: null,
      });

      clearPkceStorage();
      const logoutUrl = new URL(buildLogoutUrl('id-tok-123'), 'https://localhost:8443');
      expect(logoutUrl.pathname).toBe('/auth/realms/unieee/protocol/openid-connect/logout');
      expect(logoutUrl.searchParams.get('post_logout_redirect_uri')).toBe(
        'https://localhost:8443/login',
      );
      expect(logoutUrl.searchParams.get('id_token_hint')).toBe('id-tok-123');
    });
  });
});
