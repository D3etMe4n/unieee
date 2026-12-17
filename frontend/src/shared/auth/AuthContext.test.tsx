import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, SESSION_STORAGE_KEY, useAuth } from '@/shared/auth/AuthContext';
import {
  clearPkceExchangeCache,
  PKCE_STATE_STORAGE_KEY,
  PKCE_VERIFIER_STORAGE_KEY,
} from '@/shared/auth/oidcPkce';
import type { AuthSession } from '@/shared/auth/types';

function makeFakeJwt(claims: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) => {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let binary = '';
    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(claims)}.sig`;
}

function makeStoredSession(overrides: Partial<AuthSession> = {}): AuthSession {
  const nowSec = Math.floor(Date.now() / 1000);
  const accessToken = makeFakeJwt({
    sub: 'sub-1',
    preferred_username: 'sv.demo01',
    email: 'sv.demo01@unieee.edu.vn',
    realm_access: { roles: ['STUDENT'] },
    student_id: 'stu-1',
    exp: nowSec + 100,
  });
  return {
    accessToken,
    refreshToken: 'rt-initial',
    idToken: 'id-initial',
    expiresAtMs: Date.now() + 100_000,
    user: {
      subject: 'sub-1',
      username: 'sv.demo01',
      email: 'sv.demo01@unieee.edu.vn',
      roles: ['STUDENT'],
      studentId: 'stu-1',
      lecturerId: null,
    },
    ...overrides,
  };
}

function AuthProbe({
  onContext,
}: {
  onContext: (ctx: ReturnType<typeof useAuth>) => void;
}) {
  const auth = useAuth();
  onContext(auth);
  return (
    <div>
      <span data-testid="username">{auth.session?.user.username ?? 'anon'}</span>
      <span data-testid="notice">{auth.authNotice ?? ''}</span>
      <span data-testid="authed">{String(auth.isAuthenticated)}</span>
    </div>
  );
}

describe('AuthContext', () => {
  const originalLocation = window.location;
  let assignMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-01T08:00:00Z'));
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
    vi.useRealTimers();
    vi.unstubAllGlobals();
    clearPkceExchangeCache();
    sessionStorage.clear();
  });

  it('schedules proactive token refresh within [0.70, 0.85] TTL and updates session', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // 0.775 -> 77_500ms for 100s TTL
    const initialSession = makeStoredSession();
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(initialSession));

    const refreshedAccess = makeFakeJwt({
      sub: 'sub-1',
      preferred_username: 'sv.demo01',
      realm_access: { roles: ['STUDENT'] },
      student_id: 'stu-1',
      exp: Math.floor(Date.now() / 1000) + 300,
    });

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: refreshedAccess,
          refresh_token: 'rt-rotated',
          expires_in: 300,
          token_type: 'Bearer',
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    let latestCtx!: ReturnType<typeof useAuth>;
    render(
      <AuthProvider>
        <AuthProbe
          onContext={(ctx) => {
            latestCtx = ctx;
          }}
        />
      </AuthProvider>,
    );

    expect(screen.getByTestId('username')).toHaveTextContent('sv.demo01');

    // Before 0.70 * 100_000 = 70_000ms, no refresh call yet
    await act(async () => {
      await vi.advanceTimersByTimeAsync(69_000);
    });
    expect(fetchMock).not.toHaveBeenCalled();

    // Advance past 77_500ms
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(latestCtx.session?.refreshToken).toBe('rt-rotated');
    expect(latestCtx.session?.accessToken).toBe(refreshedAccess);
    expect(JSON.parse(sessionStorage.getItem(SESSION_STORAGE_KEY) as string).refreshToken).toBe(
      'rt-rotated',
    );
  });

  it('deduplicates concurrent refreshSession calls (singleflight)', async () => {
    const initialSession = makeStoredSession();
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(initialSession));

    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    let latestCtx!: ReturnType<typeof useAuth>;
    render(
      <AuthProvider>
        <AuthProbe
          onContext={(ctx) => {
            latestCtx = ctx;
          }}
        />
      </AuthProvider>,
    );

    const newJwt = makeFakeJwt({
      sub: 'sub-1',
      preferred_username: 'sv.demo01',
      realm_access: { roles: ['STUDENT'] },
      exp: Math.floor(Date.now() / 1000) + 300,
    });

    let p1!: Promise<AuthSession | null>;
    let p2!: Promise<string | null>;
    await act(async () => {
      p1 = latestCtx.refreshSession();
      p2 = latestCtx.getValidAccessToken(true);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFetch(
        new Response(
          JSON.stringify({
            access_token: newJwt,
            refresh_token: 'rt-2',
            expires_in: 300,
            token_type: 'Bearer',
          }),
          { status: 200 },
        ),
      );
      const [s1, tok2] = await Promise.all([p1, p2]);
      expect(s1?.accessToken).toBe(newJwt);
      expect(tok2).toBe(newJwt);
    });
  });

  it('clears session and sets Vietnamese authNotice when refresh fails', async () => {
    const initialSession = makeStoredSession();
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(initialSession));

    const fetchMock = vi.fn().mockResolvedValue(new Response('expired', { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);

    let latestCtx!: ReturnType<typeof useAuth>;
    render(
      <AuthProvider>
        <AuthProbe
          onContext={(ctx) => {
            latestCtx = ctx;
          }}
        />
      </AuthProvider>,
    );

    await act(async () => {
      const result = await latestCtx.refreshSession();
      expect(result).toBeNull();
    });

    expect(screen.getByTestId('authed')).toHaveTextContent('false');
    expect(screen.getByTestId('notice')).toHaveTextContent(
      'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    );
    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('switchDemoAccount clears sessionStorage and redirects with prompt=login & login_hint', async () => {
    const initialSession = makeStoredSession();
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(initialSession));
    sessionStorage.setItem(PKCE_STATE_STORAGE_KEY, 'old-state');
    sessionStorage.setItem(PKCE_VERIFIER_STORAGE_KEY, 'old-verifier');

    let latestCtx!: ReturnType<typeof useAuth>;
    render(
      <AuthProvider>
        <AuthProbe
          onContext={(ctx) => {
            latestCtx = ctx;
          }}
        />
      </AuthProvider>,
    );

    await act(async () => {
      await latestCtx.switchDemoAccount('gv.demo01');
    });

    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId('authed')).toHaveTextContent('false');
    expect(assignMock).toHaveBeenCalledTimes(1);

    const url = new URL(assignMock.mock.calls[0][0] as string, 'https://localhost:8443');
    expect(url.searchParams.get('prompt')).toBe('login');
    expect(url.searchParams.get('login_hint')).toBe('gv.demo01');
  });
});
