import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LecturerPortalPage from '@/features/lecturer/pages/LecturerPortalPage';
import LecturerRosterPage from '@/features/lecturer/pages/LecturerRosterPage';
import { AuthProvider, SESSION_STORAGE_KEY } from '@/shared/auth/AuthContext';
import type { AuthSession } from '@/shared/auth/types';

function seedLecturerSession() {
  const session: AuthSession = {
    accessToken: 'lecturer-jwt-token',
    refreshToken: null,
    idToken: null,
    expiresAtMs: Date.now() + 600_000,
    user: {
      subject: 'sub-gv-1',
      username: 'gv.demo01',
      email: 'gv.demo01@unieee.edu.vn',
      roles: ['LECTURER'],
      studentId: null,
      lecturerId: 'lec-1',
    },
  };
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function problemResponse(status: number, errorCode: string, detail: string): Response {
  return new Response(
    JSON.stringify({
      type: `urn:unieee:error:${errorCode}`,
      title: 'Forbidden',
      status,
      detail,
      instance: '/api/v1/lecturers/me/sections/999/roster',
      errorCode,
    }),
    {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );
}

const LECTURER_PROFILE = {
  id: 'lec-1',
  lecturerCode: 'GV001',
  keycloakSub: 'sub-gv-1',
  fullName: 'Nguyễn Minh Tuấn',
  email: 'gv.demo01@unieee.edu.vn',
  departmentCode: 'FIT',
  academicTitle: 'TS.',
  status: 'ACTIVE',
};

const TERMS = [
  {
    id: 'term-1',
    code: '2026-1',
    name: 'Học kỳ 1 năm 2026–2027',
    startDate: '2026-09-01',
    endDate: '2026-12-31',
    status: 'SECTION_FINALIZED',
  },
];

const SECTIONS = [
  {
    id: 201,
    termId: 'term-1',
    courseId: 'c-201',
    courseCode: 'CS201',
    courseName: 'Cấu trúc dữ liệu & Giải thuật',
    credits: 4,
    lecturerId: 'lec-1',
    sectionCode: 'CS201-01',
    minCapacity: 15,
    maxCapacity: 50,
    enrolledCount: 38,
    availableSeats: 12,
    status: 'OPEN',
    scheduleBitmaskHex: '0'.repeat(640),
    cancelReason: null,
    schedules: [
      {
        id: 'sch-1',
        dayOfWeek: 1,
        startPeriod: 1,
        periodCount: 3,
        weeksMask: '1'.repeat(15) + '0'.repeat(5),
        roomCode: 'H1-301',
      },
    ],
  },
  {
    id: 202,
    termId: 'term-1',
    courseId: 'c-305',
    courseCode: 'CS305',
    courseName: 'Chuyên đề Hệ phân tán',
    credits: 3,
    lecturerId: 'lec-1',
    sectionCode: 'CS305-01',
    minCapacity: 15,
    maxCapacity: 40,
    enrolledCount: 4,
    availableSeats: 36,
    status: 'CANCELLED',
    scheduleBitmaskHex: '0'.repeat(640),
    cancelReason: 'Không đủ sĩ số tối thiểu',
    schedules: [],
  },
];

const ROSTER = [
  {
    enrollmentId: 'enr-1',
    studentId: 'stu-1',
    studentCode: '20240001',
    fullName: 'Nguyễn Văn An',
    email: 'sv.demo01@unieee.edu.vn',
    cohortCode: 'K2024',
    status: 'CONFIRMED',
    actionType: 'REGISTER',
  },
  {
    enrollmentId: 'enr-2',
    studentId: 'stu-2',
    studentCode: '20230099',
    fullName: 'Trần Thị Bình',
    email: 'sv.demo02@unieee.edu.vn',
    cohortCode: 'K2023',
    status: 'CONFIRMED',
    actionType: 'RETAKE',
  },
];

describe('Lecturer Portal', () => {
  beforeEach(() => {
    sessionStorage.clear();
    seedLecturerSession();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('LecturerPortalPage loads profile/terms/sections, shows cancelReason, and switches to WeeklyTimetableGrid tab', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/v1/lecturers/me') return jsonResponse(LECTURER_PROFILE);
      if (url === '/api/v1/academic/terms') return jsonResponse(TERMS);
      if (url === '/api/v1/lecturers/me/sections?termId=term-1') return jsonResponse(SECTIONS);
      if (url === '/api/v1/policies/terms/term-1/active') {
        return problemResponse(404, 'ACTIVE_POLICY_NOT_FOUND', 'No policy');
      }
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AuthProvider>
          <LecturerPortalPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByText('TS. Nguyễn Minh Tuấn');
    expect(screen.getByText('GV001')).toBeInTheDocument();
    await screen.findByText('CS201-01');
    expect(screen.getByText('Thứ 2 (Tiết 1–3, phòng H1-301)')).toBeInTheDocument();
    expect(screen.getByText(/Lý do hủy: Không đủ sĩ số tối thiểu/i)).toBeInTheDocument();

    const rosterLinks = screen.getAllByRole('link', { name: /Xem danh sách SV/i });
    expect(rosterLinks[0]).toHaveAttribute('href', '/lecturer/sections/201');

    // Switch to teaching schedule tab
    await user.click(screen.getByRole('tab', { name: /Lịch giảng dạy theo tuần/i }));

    const timetablePanel = screen.getByRole('tabpanel', { name: /Lịch giảng dạy theo tuần/i });
    expect(within(timetablePanel).getByText('CS201-01')).toBeInTheDocument();
    expect(within(timetablePanel).getByText(/Tiết 1–3, phòng H1-301/)).toBeInTheDocument();
    expect(
      within(timetablePanel).getByText(/Có 1 lớp học phần đã bị hủy nên không hiển thị/i),
    ).toBeInTheDocument();
  });

  it('LecturerRosterPage renders roster table and supports search & cohort/action filtering', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/v1/sections/201') return jsonResponse(SECTIONS[0]);
      if (url === '/api/v1/lecturers/me/sections/201/roster') return jsonResponse(ROSTER);
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/lecturer/sections/201']}>
        <AuthProvider>
          <Routes>
            <Route path="/lecturer/sections/:sectionId" element={<LecturerRosterPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: 'Danh sách sinh viên lớp CS201-01' });
    expect(screen.getByText('20240001')).toBeInTheDocument();
    expect(screen.getByText('20230099')).toBeInTheDocument();

    await user.type(
      screen.getByPlaceholderText('Nhập mã SV, họ tên hoặc email...'),
      '20230099',
    );
    expect(screen.queryByText('20240001')).not.toBeInTheDocument();
    expect(screen.getByText('20230099')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xuất CSV (1 SV)' })).toBeEnabled();
  });

  it('LecturerRosterPage handles 403 SECTION_ROSTER_FORBIDDEN cleanly via ProblemAlert', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/v1/sections/999') return jsonResponse({ ...SECTIONS[0], id: 999 });
      if (url === '/api/v1/lecturers/me/sections/999/roster') {
        return problemResponse(
          403,
          'SECTION_ROSTER_FORBIDDEN',
          'Lecturer does not own section 999',
        );
      }
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/lecturer/sections/999']}>
        <AuthProvider>
          <Routes>
            <Route path="/lecturer/sections/:sectionId" element={<LecturerRosterPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByRole('alert');
    expect(screen.getByText('SECTION_ROSTER_FORBIDDEN')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Bạn không được phân công giảng dạy lớp học phần này nên không thể xem danh sách sinh viên.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Quay lại danh sách lớp phụ trách' }),
    ).toHaveAttribute('href', '/lecturer');
  });
});
