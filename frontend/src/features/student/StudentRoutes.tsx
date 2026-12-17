import { Navigate, Route, Routes } from 'react-router-dom';
import StudentAdvisorPage from '@/features/student/StudentAdvisorPage';
import StudentEnrollmentPage from '@/features/student/StudentEnrollmentPage';
import StudentGradesPage from '@/features/student/StudentGradesPage';
import StudentSurveyPage from '@/features/student/StudentSurveyPage';
import StudentTimetablePage from '@/features/student/StudentTimetablePage';

export default function StudentRoutes() {
  return (
    <Routes>
      <Route index element={<StudentEnrollmentPage />} />
      <Route path="timetable" element={<StudentTimetablePage />} />
      <Route path="grades" element={<StudentGradesPage />} />
      <Route path="survey" element={<StudentSurveyPage />} />
      <Route path="advisor" element={<StudentAdvisorPage />} />
      <Route path="*" element={<Navigate to="/student" replace />} />
    </Routes>
  );
}
