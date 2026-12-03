import { Navigate, Route, Routes } from 'react-router-dom';
import AdminAcademicPage from '@/features/admin/academic/AdminAcademicPage';
import AdminEnrollmentPage from '@/features/admin/enrollment/AdminEnrollmentPage';
import AdminOperationsPage from '@/features/admin/operations/AdminOperationsPage';

export default function AdminRoutes() {
  return (
    <Routes>
      <Route path="academic" element={<AdminAcademicPage />} />
      <Route path="operations" element={<AdminOperationsPage />} />
      <Route path="enrollment" element={<AdminEnrollmentPage />} />
      <Route path="*" element={<Navigate to="/admin/academic" replace />} />
    </Routes>
  );
}
