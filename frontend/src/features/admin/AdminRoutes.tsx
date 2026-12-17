import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { LoadingFallback } from '@/shared/ui/LoadingFallback';

const AdminAcademicPage = lazy(() => import('@/features/admin/academic/AdminAcademicPage'));
const AdminOperationsPage = lazy(() => import('@/features/admin/operations/AdminOperationsPage'));
const AdminEnrollmentPage = lazy(() => import('@/features/admin/enrollment/AdminEnrollmentPage'));

export default function AdminRoutes() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <Routes>
        <Route path="academic" element={<AdminAcademicPage />} />
        <Route path="operations" element={<AdminOperationsPage />} />
        <Route path="enrollment" element={<AdminEnrollmentPage />} />
        <Route path="*" element={<Navigate to="/admin/academic" replace />} />
      </Routes>
    </Suspense>
  );
}
