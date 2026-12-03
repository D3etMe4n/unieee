import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  buildLogoutUrl,
  decodeJwtUser,
  exchangeCodeForToken,
  startPkceLogin,
  type OidcTokenResponse,
} from '@/shared/auth/oidcPkce';
import type { AuthSession, UserRole } from '@/shared/auth/types';

interface AuthContextValue {
  session: AuthSession | null;
  isAuthenticated: boolean;
  hasRole: (role: UserRole) => boolean;
  login: () => Promise<void>;
  completeLogin: (code: string, state: string | null) => Promise<AuthSession>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const SESSION_STORAGE_KEY = 'unieee_auth_session';

function readStoredSession(): AuthSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as AuthSession;
    if (parsed.expiresAtMs <= Date.now()) {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function toAuthSession(token: OidcTokenResponse): AuthSession {
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? null,
    idToken: token.id_token ?? null,
    expiresAtMs: Date.now() + token.expires_in * 1000,
    user: decodeJwtUser(token.access_token),
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() => readStoredSession());

  const login = useCallback(async () => {
    await startPkceLogin();
  }, []);

  const completeLogin = useCallback(async (code: string, state: string | null) => {
    const token = await exchangeCodeForToken(code, state);
    const nextSession = toAuthSession(token);
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
    setSession(nextSession);
    return nextSession;
  }, []);

  const logout = useCallback(() => {
    const idToken = session?.idToken ?? null;
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    setSession(null);
    window.location.assign(buildLogoutUrl(idToken));
  }, [session?.idToken]);

  const hasRole = useCallback(
    (role: UserRole) => session?.user.roles.includes(role) ?? false,
    [session],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      isAuthenticated: session !== null,
      hasRole,
      login,
      completeLogin,
      logout,
    }),
    [session, hasRole, login, completeLogin, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
