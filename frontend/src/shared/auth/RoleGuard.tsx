import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '@/shared/auth/AuthContext';
import type { UserRole } from '@/shared/auth/types';

interface RoleGuardProps {
  allowedRoles: readonly UserRole[];
}

export function RoleGuard({ allowedRoles }: RoleGuardProps) {
  const { isAuthenticated, session } = useAuth();

  if (!isAuthenticated || !session) {
    return <Navigate to="/login" replace />;
  }

  const permitted = allowedRoles.some((role) => session.user.roles.includes(role));
  if (!permitted) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
