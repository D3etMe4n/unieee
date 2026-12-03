import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/shared/auth/AuthContext';

export default function AuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { completeLogin } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const authError = searchParams.get('error_description') ?? searchParams.get('error');

    if (authError) {
      setError(authError);
      return;
    }
    if (!code) {
      setError('Missing authorization code in OIDC callback.');
      return;
    }

    let cancelled = false;
    void completeLogin(code, state)
      .then((session) => {
        if (cancelled) {
          return;
        }
        if (session.user.roles.includes('ACADEMIC_ADMIN')) {
          navigate('/admin/academic', { replace: true });
        } else if (session.user.roles.includes('LECTURER')) {
          navigate('/lecturer', { replace: true });
        } else {
          navigate('/student', { replace: true });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Sign-in failed');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams, completeLogin, navigate]);

  if (error) {
    return (
      <main style={{ maxWidth: '28rem', margin: '4rem auto', fontFamily: 'system-ui, sans-serif' }}>
        <h1>Authentication Error</h1>
        <p>{error}</p>
        <Link to="/login">Back to Sign In</Link>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: '28rem', margin: '4rem auto', fontFamily: 'system-ui, sans-serif' }}>
      <p>Completing OIDC PKCE sign-in...</p>
    </main>
  );
}
