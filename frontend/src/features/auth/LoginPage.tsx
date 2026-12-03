import { useAuth } from '@/shared/auth/AuthContext';

export default function LoginPage() {
  const { login } = useAuth();

  return (
    <main style={{ maxWidth: '28rem', margin: '4rem auto', fontFamily: 'system-ui, sans-serif' }}>
      <h1>unieee Portal</h1>
      <p>Sign in with your university Keycloak account (OIDC PKCE).</p>
      <button type="button" onClick={() => void login()}>
        Sign in with Keycloak
      </button>
    </main>
  );
}
