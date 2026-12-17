import { Link } from 'react-router-dom';
import { DemoAccountsPanel } from '@/features/auth/DemoAccountsPanel';
import { useAuth } from '@/shared/auth/AuthContext';
import { getDemoMode } from '@/shared/lib/env';

export default function LoginPage() {
  const { isAuthenticated, session, authNotice, clearAuthNotice, login, switchDemoAccount, logout } =
    useAuth();
  const demoMode = getDemoMode();

  return (
    <main className="auth-page">
      <div className="auth-container">
        <section className="auth-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h1 style={{ marginBottom: '0.25rem' }}>unieee — Cổng Đăng ký Tín chỉ Đại học</h1>
              <p className="page-subtitle">
                Đăng nhập bằng tài khoản Keycloak của trường — Chuẩn OIDC PKCE
              </p>
            </div>
            <span className="badge badge-accent mono">OIDC PKCE S256</span>
          </div>

          {authNotice ? (
            <div className="notice-banner notice-banner-warn" role="status" aria-live="polite">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
                <span>{authNotice}</span>
                <button type="button" className="btn btn-sm" onClick={clearAuthNotice}>
                  Đóng
                </button>
              </div>
            </div>
          ) : null}

          {isAuthenticated && session ? (
            <div className="notice-banner">
              <p style={{ marginBottom: '0.75rem' }}>
                Bạn đang đăng nhập với tài khoản{' '}
                <strong className="mono">{session.user.username}</strong>.
              </p>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <Link to="/" className="btn btn-primary">
                  Vào cổng làm việc của bạn
                </Link>
                <button type="button" className="btn" onClick={logout}>
                  Đăng xuất
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" className="btn btn-primary" onClick={() => void login()}>
                Đăng nhập qua Keycloak
              </button>
              <span className="text-muted" style={{ fontSize: '0.86rem' }}>
                Tài khoản do Phòng Đào tạo cấp phát, không hỗ trợ tự đăng ký.
              </span>
            </div>
          )}
        </section>

        {demoMode ? (
          <DemoAccountsPanel
            onSelectAccount={(username) => {
              void switchDemoAccount(username);
            }}
          />
        ) : null}
      </div>
    </main>
  );
}
