import { Navigate, Route, Routes } from 'react-router-dom';
import LecturerPortalPage from '@/features/lecturer/pages/LecturerPortalPage';
import LecturerRosterPage from '@/features/lecturer/pages/LecturerRosterPage';

export default function LecturerRoutes() {
  return (
    <Routes>
      <Route index element={<LecturerPortalPage />} />
      <Route path="sections/:sectionId" element={<LecturerRosterPage />} />
      <Route path="*" element={<Navigate to="/lecturer" replace />} />
    </Routes>
  );
}
