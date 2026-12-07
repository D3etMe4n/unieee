import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  buildLogoutUrl,
  clearPkceStorage,
  computeRefreshDelayMs,
  decodeJwtUser,
  exchangeCodeForToken,
  getJwtExpMs,
  refreshAccessToken,
  startPkceLogin,
  type OidcTokenResponse,
} from '@/shared/auth/oidcPkce';
import type { AuthSession, UserRole } from '@/shared/auth/types';

export const SESSION_STORAGE_KEY = 'unieee_auth_session';
const TOKEN_EXPIRY_BUFFER_MS = 10_000;
const SESSION_EXPIRED_NOTICE = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';

export interface AuthContextValue {
  session: AuthSession | null;
  isAuthenticated: boolean;
  isRefreshing: boolean;
  authNotice: string | null;
  hasRole: (role: UserRole) => boolean;
  login: () => Promise<void>;
  completeLogin: (code: string, state: string | null) => Promise<AuthSession>;
  refreshSession: () => Promise<AuthSession | null>;
  getValidAccessToken: (forceRefresh?: boolean) => Promise<string | null>;
  switchDemoAccount: (username: string) => Promise<void>;
  clearAuthNotice: () => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredSession(): AuthSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed?.accessToken || parsed.expiresAtMs <= Date.now()) {
      if (!parsed?.refreshToken) {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function toAuthSession(
  token: OidcTokenResponse,
  previous?: AuthSession | null,
): AuthSession {
  const jwtExpMs = getJwtExpMs(token.access_token);
  const expiresAtMs = jwtExpMs ?? Date.now() + token.expires_in * 1000;
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? previous?.refreshToken ?? null,
    idToken: token.id_token ?? previous?.idToken ?? null,
    expiresAtMs,
    user: decodeJwtUser(token.access_token),
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() => readStoredSession());
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const sessionRef = useRef<AuthSession | null>(session);
  sessionRef.current = session;

  const inFlightRefreshRef = useRef<Promise<AuthSession | null> | null>(null);

  const persistSession = useCallback((next: AuthSession | null) => {
    sessionRef.current = next;
    if (next) {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
    } else {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
    setSession(next);
  }, []);

  const refreshSession = useCallback(async (): Promise<AuthSession | null> => {
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }

    const current = sessionRef.current;
    if (!current?.refreshToken) {
      return null;
    }

    const task = (async () => {
      setIsRefreshing(true);
      try {
        const token = await refreshAccessToken(current.refreshToken as string);
        const nextSession = toAuthSession(token, current);
        persistSession(nextSession);
        setAuthNotice(null);
        return nextSession;
      } catch {
        persistSession(null);
        setAuthNotice(SESSION_EXPIRED_NOTICE);
        return null;
      } finally {
        setIsRefreshing(false);
        inFlightRefreshRef.current = null;
      }
    })();

    inFlightRefreshRef.current = task;
    return task;
  }, [persistSession]);

  useEffect(() => {
    if (!session?.refreshToken) {
      return undefined;
    }
    const remainingSec = Math.max(0, (session.expiresAtMs - Date.now()) / 1000);
    const delayMs = computeRefreshDelayMs(remainingSec);

    const timerId = window.setTimeout(() => {
      void refreshSession();
    }, delayMs);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [session, refreshSession]);

  const login = useCallback(async () => {
    setAuthNotice(null);
    await startPkceLogin();
  }, []);

  const completeLogin = useCallback(
    async (code: string, state: string | null) => {
      const token = await exchangeCodeForToken(code, state);
      const nextSession = toAuthSession(token);
      persistSession(nextSession);
      setAuthNotice(null);
      return nextSession;
    },
    [persistSession],
  );

  const getValidAccessToken = useCallback(
    async (forceRefresh = false): Promise<string | null> => {
      const current = sessionRef.current;
      if (!current) {
        return null;
      }
      if (!forceRefresh && current.expiresAtMs - Date.now() > TOKEN_EXPIRY_BUFFER_MS) {
        return current.accessToken;
      }
      if (!current.refreshToken) {
        return current.expiresAtMs > Date.now() ? current.accessToken : null;
      }
      const refreshed = await refreshSession();
      return refreshed?.accessToken ?? null;
    },
    [refreshSession],
  );

  const switchDemoAccount = useCallback(
    async (username: string) => {
      clearPkceStorage();
      persistSession(null);
      setAuthNotice(null);
      await startPkceLogin({ prompt: 'login', loginHint: username });
    },
    [persistSession],
  );

  const clearAuthNotice = useCallback(() => {
    setAuthNotice(null);
  }, []);

  const logout = useCallback(() => {
    const idToken = sessionRef.current?.idToken ?? null;
    clearPkceStorage();
    persistSession(null);
    setAuthNotice(null);
    window.location.assign(buildLogoutUrl(idToken));
  }, [persistSession]);

  const hasRole = useCallback(
    (role: UserRole) => session?.user.roles.includes(role) ?? false,
    [session],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      isAuthenticated: session !== null,
      isRefreshing,
      authNotice,
      hasRole,
      login,
      completeLogin,
      refreshSession,
      getValidAccessToken,
      switchDemoAccount,
      clearAuthNotice,
      logout,
    }),
    [
      session,
      isRefreshing,
      authNotice,
      hasRole,
      login,
      completeLogin,
      refreshSession,
      getValidAccessToken,
      switchDemoAccount,
      clearAuthNotice,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
