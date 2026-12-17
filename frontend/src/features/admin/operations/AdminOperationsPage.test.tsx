import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminOperationsPage from '@/features/admin/operations/AdminOperationsPage';
import { AuthProvider, SESSION_STORAGE_KEY } from '@/shared/auth/AuthContext';
import type { AuthSession } from '@/shared/auth/types';

function seedAdminSession() {
  const session: AuthSession = {
    accessToken: 'admin-jwt-token',
    refreshToken: null,
    idToken: null,
    expiresAtMs: Date.now() + 600_000,
    user: {
      subject: 'sub-admin-1',
      username: 'admin01',
      email: 'admin01@unieee.edu.vn',
      roles: ['ACADEMIC_ADMIN'],
      studentId: null,
      lecturerId: null,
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

function problemResponse(
  status: number,
  errorCode: string,
  detail: string,
  errors?: Record<string, string>,
): Response {
  return new Response(
    JSON.stringify({
      type: `urn:unieee:error:${errorCode}`,
      title: 'Conflict',
      status,
      detail,
      instance: '/api/v1/sections',
      errorCode,
      errors,
    }),
    {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );
}

const TERMS = [
  {
    id: 'term-open',
    code: '2026-1',
    name: 'Học kỳ 1 năm 2026–2027',
    startDate: '2026-09-01',
    endDate: '2026-12-31',
    status: 'REGISTRATION_OPEN',
  },
  {
    id: 'term-plan',
    code: '2026-2',
    name: 'Học kỳ 2 năm 2026–2027',
    startDate: '2027-01-15',
    endDate: '2027-05-30',
    status: 'PLANNING',
  },
];

const COURSES = [
  {
    id: 'course-1',
    code: 'CS201',
    name: 'Cấu trúc dữ liệu & Giải thuật',
    credits: 4,
    departmentCode: 'FIT',
    active: true,
  },
  {
    id: 'course-2',
    code: 'CS305',
    name: 'Hệ phân tán',
    credits: 3,
    departmentCode: 'FIT',
    active: true,
  },
];

const LECTURERS = [
  {
    id: 'lec-1',
    lecturerCode: 'GV001',
    keycloakSub: 'sub-gv-1',
    fullName: 'Nguyễn Minh Tuấn',
    email: 'gv001@unieee.edu.vn',
    departmentCode: 'FIT',
    academicTitle: 'TS.',
    status: 'ACTIVE',
  },
];

const STUDENTS = [
  {
    id: 'stu-1',
    studentCode: '20240001',
    keycloakSub: 'sub-sv-1',
    fullName: 'Nguyễn Văn An',
    email: 'sv01@unieee.edu.vn',
    cohortCode: 'K2024',
    facultyCode: 'FIT',
    majorCode: 'SE',
    academicStatus: 'ACTIVE',
    tuitionDebt: 0,
    tuitionExempt: false,
    enrollmentBlocked: false,
    cumulativeGpa: 3.45,
    earnedCredits: 48,
    eligibleForRegistration: true,
  },
];

const INITIAL_SECTIONS = [
  {
    id: 101,
    termId: 'term-open',
    courseId: 'course-1',
    courseCode: 'CS201',
    courseName: 'Cấu trúc dữ liệu & Giải thuật',
    credits: 4,
    lecturerId: 'lec-1',
    sectionCode: 'CS201-01',
    minCapacity: 15,
    maxCapacity: 50,
    enrolledCount: 25,
    availableSeats: 25,
    status: 'DRAFT',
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
];

const ROSTER = [
  {
    enrollmentId: 'enr-1',
    studentId: 'stu-1',
    studentCode: '20240001',
    fullName: 'Nguyễn Văn An',
    email: 'sv01@unieee.edu.vn',
    cohortCode: 'K2024',
    status: 'CONFIRMED',
    actionType: 'REGISTER',
  },
];

const INITIAL_SURVEYS = [
  {
    id: 'camp-1',
    termId: 'term-open',
    title: 'Khảo sát nhu cầu HK1 2026–2027',
    description: 'Dự báo mở lớp môn chuyên ngành',
    allowedCohorts: ['K2024'],
    openAt: '2026-07-01T00:00:00Z',
    closeAt: '2026-07-15T23:59:00Z',
    status: 'DRAFT',
  },
];

function renderPage(initialPath = '/admin/operations') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <Routes>
          <Route path="/admin/operations" element={<AdminOperationsPage />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('AdminOperationsPage', () => {
  beforeEach(() => {
    sessionStorage.clear();
    seedAdminSession();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('supports section create, edit, publish, cancel (with required reason), and roster + WeeklyTimetableGrid inspection', async () => {
    const user = userEvent.setup();
    const sectionsStore = INITIAL_SECTIONS.map((s) => ({ ...s, schedules: [...s.schedules] }));

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/v1/academic/terms' && method === 'GET') return jsonResponse(TERMS);
      if (url === '/api/v1/courses' && method === 'GET') return jsonResponse(COURSES);
      if (url === '/api/v1/admin/lecturers' && method === 'GET') return jsonResponse(LECTURERS);
      if (url === '/api/v1/admin/students' && method === 'GET') return jsonResponse(STUDENTS);
      if (url === '/api/v1/sections?termId=term-open' && method === 'GET') {
        return jsonResponse(sectionsStore);
      }
      if (url === '/api/v1/admin/surveys?termId=term-open' && method === 'GET') {
        return jsonResponse(INITIAL_SURVEYS);
      }

      if (url === '/api/v1/sections' && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        const created = {
          id: 102,
          termId: body.termId,
          courseId: body.courseId,
          courseCode: 'CS201',
          courseName: 'Cấu trúc dữ liệu & Giải thuật',
          credits: 4,
          lecturerId: body.lecturerId,
          sectionCode: body.sectionCode,
          minCapacity: body.minCapacity,
          maxCapacity: body.maxCapacity,
          enrolledCount: 0,
          availableSeats: body.maxCapacity,
          status: 'DRAFT',
          scheduleBitmaskHex: '0'.repeat(640),
          cancelReason: null,
          schedules: body.scheduleSlots,
        };
        sectionsStore.push(created);
        return jsonResponse(created, 201);
      }

      if (url === '/api/v1/sections/101' && method === 'GET') {
        return jsonResponse(sectionsStore.find((s) => s.id === 101));
      }
      if (url === '/api/v1/sections/102' && method === 'GET') {
        return jsonResponse(sectionsStore.find((s) => s.id === 102));
      }
      if (url === '/api/v1/lecturers/me/sections/101/roster' && method === 'GET') {
        return jsonResponse(ROSTER);
      }
      if (url === '/api/v1/lecturers/me/sections/102/roster' && method === 'GET') {
        return jsonResponse([]);
      }

      if (url === '/api/v1/sections/102' && method === 'PUT') {
        const body = JSON.parse(String(init?.body));
        const target = sectionsStore.find((s) => s.id === 102)!;
        target.minCapacity = body.minCapacity;
        target.maxCapacity = body.maxCapacity;
        target.availableSeats = body.maxCapacity;
        target.lecturerId = body.lecturerId;
        target.schedules = body.scheduleSlots;
        return jsonResponse(target);
      }

      if (url === '/api/v1/sections/102/publish' && method === 'POST') {
        const target = sectionsStore.find((s) => s.id === 102)!;
        target.status = 'OPEN';
        return jsonResponse(target);
      }

      if (url === '/api/v1/sections/102/cancel' && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        const target = sectionsStore.find((s) => s.id === 102)!;
        target.status = 'CANCELLED';
        target.cancelReason = body.reason;
        return jsonResponse(target);
      }

      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    // Hot Delta notice for REGISTRATION_OPEN term
    await screen.findByText(/Cổng đăng ký đang mở \(REGISTRATION_OPEN\)/i);
    await screen.findByText('CS201-01');

    // Inspect CS201-01 roster + schedule + WeeklyTimetableGrid
    await user.click(screen.getByRole('button', { name: /Chi tiết & DS SV/i }));
    const inspector = await screen.findByRole('region', { name: 'Chi tiết lớp học phần' });
    expect(within(inspector).getByText(/Thứ 2 \(Tiết 1–3, phòng H1-301\)/)).toBeInTheDocument();
    expect(within(inspector).getByText('20240001')).toBeInTheDocument();
    expect(within(inspector).getByText('Lịch học lớp CS201-01')).toBeInTheDocument();
    expect(within(inspector).getAllByRole('table').length).toBe(2);

    // Create new section with interactive ScheduleSlot builder
    await user.click(screen.getByRole('button', { name: 'Mở lớp học phần mới' }));
    const createForm = screen.getByRole('form', { name: 'Biểu mẫu tạo lớp học phần' });

    await user.type(within(createForm).getByLabelText('Mã lớp học phần'), 'CS201-02');
    await user.type(within(createForm).getByLabelText('Phòng học khung giờ 1'), 'B1-202');

    // Toggle week 16 chip on, then apply preset Tuần 1–20
    const week16Chip = within(createForm).getByRole('button', { name: 'T16' });
    expect(week16Chip).toHaveAttribute('aria-pressed', 'false');
    await user.click(week16Chip);
    expect(week16Chip).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(createForm).getByRole('button', { name: 'Tuần 1–20' }));
    expect(within(createForm).getByRole('button', { name: 'T20' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Add second slot then remove it
    await user.click(within(createForm).getByRole('button', { name: '+ Thêm khung giờ' }));
    expect(within(createForm).getByLabelText('Phòng học khung giờ 2')).toBeInTheDocument();
    const removeButtons = within(createForm).getAllByRole('button', { name: 'Xóa khung giờ' });
    await user.click(removeButtons[1]);
    expect(within(createForm).queryByLabelText('Phòng học khung giờ 2')).not.toBeInTheDocument();

    await user.click(within(createForm).getByRole('button', { name: 'Lưu lớp học phần' }));
    await screen.findByText('Đã tạo lớp học phần CS201-02 thành công.');

    const getSectionRow = (code: string) => {
      const cell = screen
        .getAllByText(code)
        .find((el) => el.tagName === 'TD');
      if (!cell) {
        throw new Error(`Section row for ${code} not found`);
      }
      return cell.closest('tr')!;
    };

    // Edit CS201-02 maxCapacity
    const row102 = getSectionRow('CS201-02');
    await user.click(within(row102).getByRole('button', { name: 'Sửa' }));
    const editForm = await screen.findByRole('form', {
      name: 'Biểu mẫu chỉnh sửa lớp CS201-02',
    });
    const maxCapInput = within(editForm).getByLabelText('Sĩ số tối đa');
    await user.clear(maxCapInput);
    await user.type(maxCapInput, '65');
    await user.click(within(editForm).getByRole('button', { name: 'Cập nhật lớp học phần' }));
    await screen.findByText('Đã cập nhật lớp học phần CS201-02.');

    // Publish CS201-02 (DRAFT -> OPEN)
    const row102AfterEdit = getSectionRow('CS201-02');
    await user.click(within(row102AfterEdit).getByRole('button', { name: 'Mở lớp' }));
    await screen.findByText('Đã mở lớp học phần CS201-02 (DRAFT → OPEN).');

    // Cancel CS201-02 with required reason validation
    const row102Open = getSectionRow('CS201-02');
    await user.click(within(row102Open).getByRole('button', { name: 'Hủy lớp' }));
    const cancelForm = screen.getByRole('form', { name: 'Xác nhận hủy lớp CS201-02' });
    await user.click(within(cancelForm).getByRole('button', { name: 'Xác nhận hủy lớp' }));
    expect(
      within(cancelForm).getByText('Vui lòng nhập lý do hủy lớp học phần.'),
    ).toBeInTheDocument();

    await user.type(
      within(cancelForm).getByLabelText('Lý do hủy lớp (bắt buộc)'),
      'Điều chỉnh kế hoạch mở lớp',
    );
    await user.click(within(cancelForm).getByRole('button', { name: 'Xác nhận hủy lớp' }));
    await screen.findByText('Đã hủy lớp học phần CS201-02.');
  });

  it('supports student and lecturer provisioning, financial/status updates, and course result recording', async () => {
    const user = userEvent.setup();
    const studentsStore = STUDENTS.map((s) => ({ ...s }));
    const lecturersStore = LECTURERS.map((l) => ({ ...l }));
    const resultsStore = [
      {
        id: 'res-1',
        studentId: 'stu-1',
        courseId: 'course-1',
        courseCode: 'CS201',
        courseName: 'Cấu trúc dữ liệu & Giải thuật',
        credits: 4,
        termId: 'term-open',
        numericScore: 8.5,
        letterGrade: 'A',
        gradePoint: 4.0,
        passed: true,
        attemptNumber: 1,
      },
    ];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/v1/academic/terms') return jsonResponse(TERMS);
      if (url === '/api/v1/courses') return jsonResponse(COURSES);
      if (url === '/api/v1/admin/lecturers' && method === 'GET') return jsonResponse(lecturersStore);
      if (url === '/api/v1/admin/students' && method === 'GET') return jsonResponse(studentsStore);
      if (url === '/api/v1/sections?termId=term-open') return jsonResponse(INITIAL_SECTIONS);
      if (url === '/api/v1/admin/surveys?termId=term-open') return jsonResponse(INITIAL_SURVEYS);

      if (url === '/api/v1/admin/students' && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        const created = {
          id: 'stu-2',
          studentCode: body.studentCode,
          keycloakSub: 'sub-sv-2',
          fullName: body.fullName,
          email: body.email,
          cohortCode: body.cohortCode,
          facultyCode: body.facultyCode,
          majorCode: body.majorCode,
          academicStatus: 'ACTIVE',
          tuitionDebt: body.initialTuitionDebt ?? 0,
          tuitionExempt: body.tuitionExempt,
          enrollmentBlocked: false,
          cumulativeGpa: 0,
          earnedCredits: 0,
          eligibleForRegistration: true,
        };
        studentsStore.push(created);
        return jsonResponse(created, 201);
      }

      if (url.startsWith('/api/v1/admin/students/') && url.endsWith('/results') && method === 'GET') {
        return jsonResponse(resultsStore);
      }

      if (url.startsWith('/api/v1/admin/students/') && url.endsWith('/results') && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        const createdResult = {
          id: 'res-2',
          studentId: 'stu-2',
          courseId: body.courseId,
          courseCode: 'CS305',
          courseName: 'Hệ phân tán',
          credits: 3,
          termId: body.termId,
          numericScore: body.numericScore,
          letterGrade: body.letterGrade,
          gradePoint: 3.5,
          passed: true,
          attemptNumber: 1,
        };
        resultsStore.push(createdResult);
        const stu2 = studentsStore.find((s) => s.id === 'stu-2');
        if (stu2) {
          stu2.cumulativeGpa = 3.5;
          stu2.earnedCredits = 3;
        }
        return jsonResponse(createdResult, 201);
      }

      if (url.startsWith('/api/v1/admin/students/') && url.endsWith('/financial') && method === 'PATCH') {
        const id = url.split('/')[5];
        const body = JSON.parse(String(init?.body));
        const target = studentsStore.find((s) => s.id === id)!;
        target.tuitionDebt = body.tuitionDebt;
        target.tuitionExempt = body.tuitionExempt;
        target.enrollmentBlocked = body.enrollmentBlocked;
        target.eligibleForRegistration = !body.enrollmentBlocked;
        return jsonResponse(target);
      }

      if (url.startsWith('/api/v1/admin/students/') && url.endsWith('/status') && method === 'PATCH') {
        const id = url.split('/')[5];
        const body = JSON.parse(String(init?.body));
        const target = studentsStore.find((s) => s.id === id)!;
        target.academicStatus = body.academicStatus;
        return jsonResponse(target);
      }

      if (url.startsWith('/api/v1/admin/students/') && method === 'GET') {
        const id = url.split('/')[5];
        return jsonResponse(studentsStore.find((s) => s.id === id));
      }

      if (url === '/api/v1/admin/lecturers' && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        const created = {
          id: 'lec-2',
          lecturerCode: body.lecturerCode,
          keycloakSub: 'sub-gv-2',
          fullName: body.fullName,
          email: body.email,
          departmentCode: body.departmentCode,
          academicTitle: body.academicTitle ?? null,
          status: 'ACTIVE',
        };
        lecturersStore.push(created);
        return jsonResponse(created, 201);
      }

      if (url === '/api/v1/admin/lecturers/lec-2' && method === 'GET') {
        return jsonResponse(lecturersStore.find((l) => l.id === 'lec-2'));
      }

      if (url === '/api/v1/admin/lecturers/lec-2/status' && method === 'PATCH') {
        const body = JSON.parse(String(init?.body));
        const target = lecturersStore.find((l) => l.id === 'lec-2')!;
        target.status = body.status;
        return jsonResponse(target);
      }

      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage('/admin/operations?tab=accounts');

    await screen.findByText(/Phòng Đào tạo cấp phát tài khoản, không có tự đăng ký/i);

    // Create student
    await user.click(screen.getByRole('button', { name: 'Cấp tài khoản sinh viên' }));
    const stuForm = screen.getByRole('form', { name: 'Biểu mẫu cấp tài khoản sinh viên' });
    await user.type(within(stuForm).getByLabelText('Mã sinh viên'), '20260009');
    await user.type(within(stuForm).getByLabelText('Họ và tên sinh viên'), 'Lê Thị Hoa');
    await user.type(within(stuForm).getByLabelText('Email sinh viên'), 'sv09@unieee.edu.vn');
    await user.type(
      within(stuForm).getByLabelText('Mật khẩu khởi tạo (tối thiểu 8 ký tự)'),
      'MatKhau@123',
    );
    await user.click(within(stuForm).getByRole('button', { name: 'Tạo tài khoản sinh viên' }));

    await screen.findByText('Đã cấp tài khoản sinh viên 20260009 (Lê Thị Hoa).');

    // Financial standing update (note Hot Delta when REGISTRATION_OPEN)
    const finForm = await screen.findByRole('form', {
      name: 'Cập nhật tình trạng tài chính sinh viên',
    });
    expect(screen.getByText(/tự động phát sự kiện/i)).toBeInTheDocument();
    const debtInput = within(finForm).getByLabelText('Công nợ học phí (VND)');
    await user.clear(debtInput);
    await user.type(debtInput, '1500000');
    await user.click(within(finForm).getByLabelText('Khóa quyền đăng ký tín chỉ (enrollmentBlocked)'));
    await user.click(within(finForm).getByRole('button', { name: 'Lưu thông tin tài chính' }));
    await screen.findByText('Đã cập nhật tình trạng tài chính cho sinh viên 20260009.');

    // Academic status update
    const statusForm = screen.getByRole('form', { name: 'Cập nhật trạng thái học vụ sinh viên' });
    await user.selectOptions(within(statusForm).getByLabelText('Trạng thái học vụ sinh viên'), 'ON_LEAVE');
    await user.click(within(statusForm).getByRole('button', { name: 'Cập nhật trạng thái học vụ' }));
    await screen.findByText(/Đã chuyển trạng thái học vụ của 20260009/i);

    // Record course result
    const resultForm = screen.getByRole('form', {
      name: 'Ghi nhận kết quả học phần cho sinh viên',
    });
    await user.selectOptions(within(resultForm).getByLabelText('Chọn học phần nhập điểm'), 'course-2');
    await user.type(within(resultForm).getByLabelText('Điểm số (thang 10, tùy chọn)'), '8.2');
    await user.selectOptions(within(resultForm).getByLabelText('Điểm chữ học phần'), 'B+');
    await user.click(within(resultForm).getByRole('button', { name: 'Ghi nhận kết quả' }));
    await screen.findByText('Đã ghi nhận kết quả học phần cho sinh viên 20260009.');

    // Switch to Lecturers sub-tab
    await user.click(screen.getByRole('tab', { name: /Giảng viên/i }));
    await user.click(screen.getByRole('button', { name: 'Cấp tài khoản giảng viên' }));
    const lecForm = screen.getByRole('form', { name: 'Biểu mẫu cấp tài khoản giảng viên' });
    await user.type(within(lecForm).getByLabelText('Mã giảng viên'), 'GV002');
    await user.type(within(lecForm).getByLabelText('Họ và tên giảng viên'), 'Trần Văn Bình');
    await user.type(within(lecForm).getByLabelText('Email công vụ'), 'gv002@unieee.edu.vn');
    await user.type(
      within(lecForm).getByLabelText('Mật khẩu khởi tạo (tối thiểu 8 ký tự)'),
      'MatKhau@123',
    );
    await user.click(within(lecForm).getByRole('button', { name: 'Tạo tài khoản giảng viên' }));
    await screen.findByText('Đã cấp tài khoản giảng viên GV002 (Trần Văn Bình).');

    const lecStatusForm = await screen.findByRole('form', {
      name: 'Cập nhật trạng thái giảng viên',
    });
    await user.selectOptions(
      within(lecStatusForm).getByLabelText('Trạng thái công tác giảng viên'),
      'ON_LEAVE',
    );
    await user.click(within(lecStatusForm).getByRole('button', { name: 'Lưu trạng thái giảng viên' }));
    await screen.findByText(/Đã cập nhật trạng thái giảng viên GV002/i);
  });

  it('supports survey campaign create, open, close, and demand report with capacityGap danger badge', async () => {
    const user = userEvent.setup();
    const surveysStore = INITIAL_SURVEYS.map((s) => ({ ...s }));

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/v1/academic/terms') return jsonResponse(TERMS);
      if (url === '/api/v1/courses') return jsonResponse(COURSES);
      if (url === '/api/v1/admin/lecturers') return jsonResponse(LECTURERS);
      if (url === '/api/v1/admin/students') return jsonResponse(STUDENTS);
      if (url === '/api/v1/sections?termId=term-open') return jsonResponse(INITIAL_SECTIONS);
      if (url === '/api/v1/admin/surveys?termId=term-open' && method === 'GET') {
        return jsonResponse(surveysStore);
      }

      if (url === '/api/v1/admin/surveys' && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        expect(body.openAt).toMatch(/Z$/);
        expect(body.closeAt).toMatch(/Z$/);
        const created = {
          id: 'camp-2',
          termId: body.termId,
          title: body.title,
          description: body.description ?? null,
          allowedCohorts: body.allowedCohorts ?? [],
          openAt: body.openAt,
          closeAt: body.closeAt,
          status: 'DRAFT',
        };
        surveysStore.push(created);
        return jsonResponse(created, 201);
      }

      if (url === '/api/v1/admin/surveys/camp-2/open' && method === 'POST') {
        const target = surveysStore.find((c) => c.id === 'camp-2')!;
        target.status = 'OPEN';
        return jsonResponse(target);
      }

      if (url === '/api/v1/admin/surveys/camp-2/close' && method === 'POST') {
        const target = surveysStore.find((c) => c.id === 'camp-2')!;
        target.status = 'CLOSED';
        return jsonResponse(target);
      }

      if (url === '/api/v1/admin/surveys/camp-2/report' && method === 'GET') {
        return jsonResponse({
          campaignId: 'camp-2',
          termId: 'term-open',
          title: 'Khảo sát bổ sung K2025',
          status: 'CLOSED',
          totalParticipatingStudents: 142,
          totalWishEntries: 410,
          courses: [
            {
              courseId: 'course-1',
              courseCode: 'CS201',
              courseName: 'Cấu trúc dữ liệu & Giải thuật',
              credits: 4,
              wishCount: 120,
              averagePriority: 1.45,
              plannedSections: 2,
              totalPlannedCapacity: 100,
              capacityGap: 20,
            },
            {
              courseId: 'course-2',
              courseCode: 'CS305',
              courseName: 'Hệ phân tán',
              credits: 3,
              wishCount: 40,
              averagePriority: 2.3,
              plannedSections: 1,
              totalPlannedCapacity: 50,
              capacityGap: -10,
            },
          ],
        });
      }

      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    // Switch to Surveys tab via UI click
    await screen.findByRole('tab', { name: 'Khảo sát nguyện vọng' });
    await user.click(screen.getByRole('tab', { name: 'Khảo sát nguyện vọng' }));

    await screen.findByText(/KHÔNG giữ chỗ/i);

    await user.click(screen.getByRole('button', { name: 'Tạo đợt khảo sát mới' }));
    const surveyForm = screen.getByRole('form', {
      name: 'Biểu mẫu tạo đợt khảo sát nguyện vọng',
    });
    await user.type(within(surveyForm).getByLabelText('Tiêu đề đợt khảo sát'), 'Khảo sát bổ sung K2025');
    await user.type(
      within(surveyForm).getByLabelText('Khóa được tham gia (phân cách bằng dấu phẩy)'),
      'K2025, K2026',
    );
    await user.type(within(surveyForm).getByLabelText('Thời điểm mở khảo sát'), '2026-08-01T08:00');
    await user.type(within(surveyForm).getByLabelText('Thời điểm đóng khảo sát'), '2026-08-07T17:00');
    await user.click(within(surveyForm).getByRole('button', { name: 'Lưu đợt khảo sát' }));

    await screen.findByText('Đã tạo đợt khảo sát "Khảo sát bổ sung K2025".');

    const camp2Row = screen.getByText('Khảo sát bổ sung K2025').closest('tr')!;
    await user.click(within(camp2Row).getByRole('button', { name: 'Mở khảo sát' }));
    await screen.findByText('Đã mở đợt khảo sát "Khảo sát bổ sung K2025".');

    const camp2RowOpen = screen.getByText('Khảo sát bổ sung K2025').closest('tr')!;
    await user.click(within(camp2RowOpen).getByRole('button', { name: 'Đóng khảo sát' }));
    await screen.findByText('Đã đóng đợt khảo sát "Khảo sát bổ sung K2025".');

    const camp2RowClosed = screen.getByText('Khảo sát bổ sung K2025').closest('tr')!;
    await user.click(within(camp2RowClosed).getByRole('button', { name: 'Xem báo cáo nhu cầu' }));

    const reportSection = await screen.findByRole('region', { name: 'Báo cáo nhu cầu mở lớp' });
    expect(within(reportSection).getByText('142')).toBeInTheDocument();
    expect(within(reportSection).getByText('410')).toBeInTheDocument();

    const gapBadge = within(reportSection).getByText('Thiếu 20 chỗ');
    expect(gapBadge).toHaveClass('badge-danger');
    expect(within(reportSection).getByText('Dư 10 chỗ')).toBeInTheDocument();
  });

  it('renders RFC 9457 ProblemDetail errors via ProblemAlert', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/v1/academic/terms') return jsonResponse(TERMS);
      if (url === '/api/v1/courses') return jsonResponse(COURSES);
      if (url === '/api/v1/admin/lecturers') return jsonResponse(LECTURERS);
      if (url === '/api/v1/admin/students') return jsonResponse(STUDENTS);
      if (url === '/api/v1/sections?termId=term-open') return jsonResponse(INITIAL_SECTIONS);
      if (url === '/api/v1/admin/surveys?termId=term-open') return jsonResponse(INITIAL_SURVEYS);

      if (url === '/api/v1/sections' && method === 'POST') {
        return problemResponse(
          409,
          'LECTURER_SCHEDULE_CONFLICT',
          'Lecturer already assigned at this slot',
          { scheduleSlots: 'Trùng lịch giảng dạy với lớp CS201-01' },
        );
      }

      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    await screen.findByText('CS201-01');
    await user.click(screen.getByRole('button', { name: 'Mở lớp học phần mới' }));
    const createForm = screen.getByRole('form', { name: 'Biểu mẫu tạo lớp học phần' });
    await user.type(within(createForm).getByLabelText('Mã lớp học phần'), 'CS201-99');
    await user.type(within(createForm).getByLabelText('Phòng học khung giờ 1'), 'H1-301');
    await user.click(within(createForm).getByRole('button', { name: 'Lưu lớp học phần' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(screen.getByText('LECTURER_SCHEDULE_CONFLICT')).toBeInTheDocument();
    expect(screen.getByText(/Trùng lịch giảng dạy với lớp CS201-01/)).toBeInTheDocument();
  });
});
