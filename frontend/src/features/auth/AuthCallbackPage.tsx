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
    const rawError = searchParams.get('error')?.trim();
    const rawErrorDescription = searchParams.get('error_description')?.trim();
    const authError =
      rawErrorDescription && rawError && rawErrorDescription !== rawError
        ? `${rawError} — ${rawErrorDescription}`
        : rawErrorDescription || rawError || null;

    if (authError) {
      setError(`Đăng nhập thất bại: ${authError}`);
      return;
    }
    if (!code) {
      setError('Thiếu mã xác thực (authorization code) từ Keycloak.');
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
          setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams, completeLogin, navigate]);

  if (error) {
    return (
      <main className="auth-page">
        <div className="auth-container" style={{ maxWidth: '34rem' }}>
          <section className="auth-card" role="alert">
            <h1>Đăng nhập thất bại</h1>
            <p className="text-muted">{error}</p>
            <div>
              <Link to="/login" className="btn btn-primary">
                Quay lại trang đăng nhập
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <div className="auth-container" style={{ maxWidth: '34rem' }}>
        <section className="auth-card" role="status" aria-live="polite">
          <h1>Đang hoàn tất xác thực OIDC</h1>
          <p className="text-muted">
            Hệ thống đang trao đổi mã xác thực PKCE với Keycloak. Vui lòng chờ trong giây lát...
          </p>
        </section>
      </div>
    </main>
  );
}
