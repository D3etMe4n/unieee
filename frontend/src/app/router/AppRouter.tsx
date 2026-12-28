import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { BaseLayout } from '@/app/layouts/BaseLayout';
import { useAuth } from '@/shared/auth/AuthContext';
import { RoleGuard } from '@/shared/auth/RoleGuard';
import { LoadingFallback } from '@/shared/ui/LoadingFallback';

const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
const AuthCallbackPage = lazy(() => import('@/features/auth/AuthCallbackPage'));
const StudentRoutes = lazy(() => import('@/features/student/StudentRoutes'));
const LecturerRoutes = lazy(() => import('@/features/lecturer/LecturerRoutes'));
const AdminRoutes = lazy(() => import('@/features/admin/AdminRoutes'));

function RootRedirect() {
  const { session } = useAuth();
  if (!session) {
    return <Navigate to="/login" replace />;
  }
  if (session.user.roles.includes('ACADEMIC_ADMIN')) {
    return <Navigate to="/admin/academic" replace />;
  }
  if (session.user.roles.includes('LECTURER')) {
    return <Navigate to="/lecturer" replace />;
  }
  if (session.user.roles.includes('STUDENT')) {
    return <Navigate to="/student" replace />;
  }
  return <Navigate to="/login" replace />;
}

export function AppRouter() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/oidc/callback" element={<AuthCallbackPage />} />

        <Route element={<BaseLayout />}>
          <Route element={<RoleGuard allowedRoles={['STUDENT']} />}>
            <Route path="/student/*" element={<StudentRoutes />} />
          </Route>

          <Route element={<RoleGuard allowedRoles={['LECTURER']} />}>
            <Route path="/lecturer/*" element={<LecturerRoutes />} />
          </Route>

          <Route element={<RoleGuard allowedRoles={['ACADEMIC_ADMIN']} />}>
            <Route path="/admin/*" element={<AdminRoutes />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
