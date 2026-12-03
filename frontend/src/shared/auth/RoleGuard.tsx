import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/shared/auth/AuthContext';
import { ROLE_LABELS_VI } from '@/shared/auth/demoAccounts';
import type { UserRole } from '@/shared/auth/types';

interface RoleGuardProps {
  allowedRoles: readonly UserRole[];
}

export function RoleGuard({ allowedRoles }: RoleGuardProps) {
  const { isAuthenticated, session } = useAuth();
  const location = useLocation();

  if (!isAuthenticated || !session) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const permitted = allowedRoles.some((role) => session.user.roles.includes(role));
  if (!permitted) {
    const requiredLabels = allowedRoles.map((r) => ROLE_LABELS_VI[r] ?? r).join(', ');
    const currentLabels =
      session.user.roles.length > 0
        ? session.user.roles.map((r) => ROLE_LABELS_VI[r] ?? r).join(', ')
        : 'Không xác định';

    return (
      <section className="ledger-panel" role="alert" aria-live="polite">
        <div className="ledger-panel-header">
          <div>
            <h1>403 — Không có quyền truy cập</h1>
            <p className="page-subtitle">
              Tài khoản hiện tại không thuộc nhóm vai trò được phép mở trang này.
            </p>
          </div>
          <span className="badge badge-danger mono">FORBIDDEN</span>
        </div>
        <p>
          Vai trò yêu cầu: <strong>{requiredLabels}</strong>. Vai trò hiện tại của tài khoản{' '}
          <span className="mono">{session.user.username}</span>: <strong>{currentLabels}</strong>.
        </p>
        <div>
          <Link to="/" className="btn btn-primary">
            Quay về cổng mặc định của bạn
          </Link>
        </div>
      </section>
    );
  }

  return <Outlet />;
}
