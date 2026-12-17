import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminAcademicPage from '@/features/admin/academic/AdminAcademicPage';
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
  instance = '/api/v1/academic',
): Response {
  return new Response(
    JSON.stringify({
      type: `urn:unieee:error:${errorCode}`,
      title: 'Conflict',
      status,
      detail,
      instance,
      errorCode,
      timestamp: '2026-12-03T14:00:00Z',
    }),
    {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );
}

const INITIAL_TERMS = [
  {
    id: 'term-1',
    code: '2026-1',
    name: 'Học kỳ 1 năm 2026–2027',
    startDate: '2026-09-01',
    endDate: '2026-12-31',
    status: 'PLANNING',
  },
  {
    id: 'term-2',
    code: '2025-2',
    name: 'Học kỳ 2 năm 2025–2026',
    startDate: '2026-01-15',
    endDate: '2026-05-30',
    status: 'COMPLETED',
  },
];

const INITIAL_FACULTIES = [
  { id: 'fac-1', code: 'FIT', name: 'Khoa Công nghệ Thông tin', active: true },
  { id: 'fac-2', code: 'FEE', name: 'Khoa Điện - Điện tử', active: true },
];

const INITIAL_MAJORS = [
  {
    id: 'maj-1',
    facultyId: 'fac-1',
    facultyCode: 'FIT',
    code: 'SE',
    name: 'Kỹ thuật Phần mềm',
    totalRequiredCredits: 130,
    active: true,
  },
  {
    id: 'maj-2',
    facultyId: 'fac-2',
    facultyCode: 'FEE',
    code: 'EE',
    name: 'Kỹ thuật Điện',
    totalRequiredCredits: 135,
    active: true,
  },
];

const INITIAL_COURSES = [
  {
    id: 'crs-1',
    code: 'CS101',
    name: 'Nhập môn Lập trình',
    credits: 3,
    departmentCode: 'FIT',
    active: true,
  },
  {
    id: 'crs-2',
    code: 'CS201',
    name: 'Cấu trúc dữ liệu & Giải thuật',
    credits: 4,
    departmentCode: 'FIT',
    active: true,
  },
  {
    id: 'crs-3',
    code: 'CS301',
    name: 'Hệ điều hành',
    credits: 3,
    departmentCode: 'FIT',
    active: true,
  },
];

describe('AdminAcademicPage', () => {
  beforeEach(() => {
    sessionStorage.clear();
    seedAdminSession();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('validates dates, creates a term, and transitions term status', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/v1/academic/terms' && method === 'GET') {
        return jsonResponse(INITIAL_TERMS);
      }
      if (url === '/api/v1/academic/faculties' && method === 'GET') {
        return jsonResponse(INITIAL_FACULTIES);
      }
      if (url === '/api/v1/academic/majors' && method === 'GET') {
        return jsonResponse(INITIAL_MAJORS);
      }
      if (url === '/api/v1/courses' && method === 'GET') {
        return jsonResponse(INITIAL_COURSES);
      }
      if (url === '/api/v1/academic/terms' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as {
          code: string;
          name: string;
          startDate: string;
          endDate: string;
        };
        return jsonResponse(
          {
            id: 'term-3',
            ...body,
            status: 'PLANNING',
          },
          201,
        );
      }
      if (url === '/api/v1/academic/terms/term-1/status' && method === 'PATCH') {
        const body = JSON.parse(String(init?.body)) as { targetStatus: string };
        return jsonResponse({
          ...INITIAL_TERMS[0],
          status: body.targetStatus,
        });
      }

      return problemResponse(404, 'RESOURCE_NOT_FOUND', url, url);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/admin/academic']}>
        <AuthProvider>
          <AdminAcademicPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Học kỳ 1 năm 2026–2027');
    expect(screen.getByText('Đã hoàn tất vòng đời')).toBeInTheDocument();

    // Open create term form & trigger client-side date validation
    await user.click(screen.getByRole('button', { name: 'Tạo học kỳ mới' }));
    await user.type(screen.getByLabelText('Mã học kỳ'), '2026-2');
    await user.type(screen.getByLabelText('Tên học kỳ'), 'Học kỳ 2 năm 2026–2027');
    await user.type(screen.getByLabelText('Ngày bắt đầu'), '2027-05-01');
    await user.type(screen.getByLabelText('Ngày kết thúc'), '2027-01-10');
    await user.click(screen.getByRole('button', { name: 'Lưu học kỳ' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Ngày kết thúc phải sau ngày bắt đầu.');

    // Fix endDate and submit
    await user.clear(screen.getByLabelText('Ngày kết thúc'));
    await user.type(screen.getByLabelText('Ngày kết thúc'), '2027-06-30');
    await user.click(screen.getByRole('button', { name: 'Lưu học kỳ' }));

    await screen.findByText('2026-2');
    expect(screen.getByText('Học kỳ 2 năm 2026–2027')).toBeInTheDocument();

    // Transition term-1 PLANNING -> SURVEY_OPEN
    const term1Row = screen.getByText('2026-1').closest('tr');
    expect(term1Row).not.toBeNull();
    await user.click(within(term1Row!).getByRole('button', { name: 'Mở khảo sát' }));

    await within(term1Row!).findByRole('button', { name: 'Đóng khảo sát' });
    expect(within(term1Row!).getByText('Mở khảo sát nguyện vọng')).toBeInTheDocument();
  });

  it('manages faculties, majors filtering, curriculum lookup/creation, and sorted courses', async () => {
    const user = userEvent.setup();
    const curriculumState = {
      id: 'curr-1',
      majorId: 'maj-1',
      majorCode: 'SE',
      cohortCode: 'K2024',
      name: 'Khung đào tạo KTPM K2024',
      active: true,
      courses: [
        {
          id: 'cc-2',
          courseId: 'crs-2',
          courseCode: 'CS201',
          courseName: 'Cấu trúc dữ liệu & Giải thuật',
          credits: 4,
          recommendedSemester: 3,
          mandatory: true,
        },
        {
          id: 'cc-1',
          courseId: 'crs-1',
          courseCode: 'CS101',
          courseName: 'Nhập môn Lập trình',
          credits: 3,
          recommendedSemester: 1,
          mandatory: true,
        },
      ],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/v1/academic/terms' && method === 'GET') {
        return jsonResponse(INITIAL_TERMS);
      }
      if (url === '/api/v1/academic/faculties' && method === 'GET') {
        return jsonResponse(INITIAL_FACULTIES);
      }
      if (url === '/api/v1/academic/majors' && method === 'GET') {
        return jsonResponse(INITIAL_MAJORS);
      }
      if (url === '/api/v1/courses' && method === 'GET') {
        return jsonResponse(INITIAL_COURSES);
      }
      if (url === '/api/v1/academic/faculties' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as { code: string; name: string };
        return jsonResponse({ id: 'fac-3', ...body, active: true }, 201);
      }
      if (url === '/api/v1/academic/majors' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as {
          facultyId: string;
          code: string;
          name: string;
          totalRequiredCredits: number;
        };
        return jsonResponse(
          {
            id: 'maj-3',
            ...body,
            facultyCode: 'FIT',
            active: true,
          },
          201,
        );
      }
      if (url === '/api/v1/academic/curricula?majorId=maj-1&cohortCode=K2024' && method === 'GET') {
        return jsonResponse(curriculumState);
      }
      if (url === '/api/v1/academic/curricula/curr-1/courses' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as {
          courseId: string;
          recommendedSemester: number;
          mandatory: boolean;
        };
        const matched = INITIAL_COURSES.find((c) => c.id === body.courseId)!;
        return jsonResponse(
          {
            ...curriculumState,
            courses: [
              ...curriculumState.courses,
              {
                id: 'cc-3',
                courseId: matched.id,
                courseCode: matched.code,
                courseName: matched.name,
                credits: matched.credits,
                recommendedSemester: body.recommendedSemester,
                mandatory: body.mandatory,
              },
            ],
          },
          201,
        );
      }
      if (url === '/api/v1/academic/curricula' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as {
          majorId: string;
          cohortCode: string;
          name: string;
        };
        return jsonResponse(
          {
            id: 'curr-2',
            majorId: body.majorId,
            majorCode: 'SE',
            cohortCode: body.cohortCode,
            name: body.name,
            active: true,
            courses: [],
          },
          201,
        );
      }

      return problemResponse(404, 'RESOURCE_NOT_FOUND', url, url);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/admin/academic?tab=structure']}>
        <AuthProvider>
          <AdminAcademicPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: 'Khoa đào tạo' });

    // Create faculty
    await user.type(screen.getByLabelText('Mã khoa'), 'FBA');
    await user.type(screen.getByLabelText('Tên khoa'), 'Khoa Quản trị Kinh doanh');
    await user.click(screen.getByRole('button', { name: 'Thêm khoa' }));
    await screen.findByText('Khoa Quản trị Kinh doanh');

    // Filter majors by faculty
    await user.selectOptions(screen.getByLabelText('Lọc ngành theo khoa'), 'fac-1');
    expect(screen.getByText('Kỹ thuật Phần mềm')).toBeInTheDocument();
    expect(screen.queryByText('Kỹ thuật Điện')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Lọc ngành theo khoa'), 'ALL');

    // Create major
    await user.selectOptions(screen.getByLabelText('Thuộc khoa'), 'fac-1');
    await user.type(screen.getByLabelText('Mã ngành'), 'CS');
    await user.type(screen.getByLabelText('Tên ngành'), 'Khoa học Máy tính');
    await user.click(screen.getByRole('button', { name: 'Thêm ngành' }));
    await screen.findByText('Khoa học Máy tính');

    // Lookup curriculum and verify courses sorted by recommendedSemester ascending
    await user.selectOptions(screen.getByLabelText('Ngành đào tạo (tra cứu)'), 'maj-1');
    await user.type(screen.getByLabelText('Mã khóa (tra cứu)'), 'K2024');
    await user.click(screen.getByRole('button', { name: 'Tra cứu chương trình khung' }));

    await screen.findByText('Khung đào tạo KTPM K2024');
    const curriculaPanel = screen.getByRole('heading', {
      name: /Chương trình khung theo ngành/i,
    }).closest('section')!;
    const rowsBeforeAdd = within(curriculaPanel).getAllByRole('row');
    expect(rowsBeforeAdd[1]).toHaveTextContent('Học kỳ 1');
    expect(rowsBeforeAdd[1]).toHaveTextContent('CS101');
    expect(rowsBeforeAdd[2]).toHaveTextContent('Học kỳ 3');
    expect(rowsBeforeAdd[2]).toHaveTextContent('CS201');

    // Add course to curriculum at semester 2, optional (mandatory=false)
    await user.selectOptions(screen.getByLabelText('Học phần'), 'crs-3');
    await user.clear(screen.getByLabelText('Học kỳ gợi ý (1–16)'));
    await user.type(screen.getByLabelText('Học kỳ gợi ý (1–16)'), '2');
    await user.click(screen.getByLabelText('Học phần bắt buộc'));
    await user.click(screen.getByRole('button', { name: 'Thêm vào chương trình khung' }));

    await within(curriculaPanel).findByText('CS301');
    const rowsAfterAdd = within(curriculaPanel).getAllByRole('row');
    expect(rowsAfterAdd[1]).toHaveTextContent('Học kỳ 1');
    expect(rowsAfterAdd[2]).toHaveTextContent('Học kỳ 2');
    expect(rowsAfterAdd[2]).toHaveTextContent('CS301');
    expect(rowsAfterAdd[2]).toHaveTextContent('Tự chọn');
    expect(rowsAfterAdd[3]).toHaveTextContent('Học kỳ 3');

    // Create a new curriculum
    await user.click(screen.getByRole('button', { name: 'Tạo chương trình khung' }));
    await user.selectOptions(screen.getByLabelText('Ngành đào tạo (tạo mới)'), 'maj-1');
    await user.type(screen.getByLabelText('Mã khóa đào tạo'), 'K2026');
    await user.type(screen.getByLabelText('Tên chương trình khung'), 'Khung đào tạo KTPM K2026');
    await user.click(screen.getByRole('button', { name: 'Lưu chương trình khung' }));

    await screen.findByText('Khung đào tạo KTPM K2026');
  });

  it('creates courses, manages prerequisites, and displays RFC 9457 ProblemAlert for PREREQUISITE_CYCLE_DETECTED', async () => {
    const user = userEvent.setup();
    let prereqsForCs201 = [
      {
        id: 'pre-1',
        courseId: 'crs-2',
        requiredCourseId: 'crs-1',
        requiredCourseCode: 'CS101',
        requiredCourseName: 'Nhập môn Lập trình',
        relationType: 'PREREQUISITE',
        minGrade: 'D',
      },
    ];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/v1/academic/terms' && method === 'GET') {
        return jsonResponse(INITIAL_TERMS);
      }
      if (url === '/api/v1/academic/faculties' && method === 'GET') {
        return jsonResponse(INITIAL_FACULTIES);
      }
      if (url === '/api/v1/academic/majors' && method === 'GET') {
        return jsonResponse(INITIAL_MAJORS);
      }
      if (url === '/api/v1/courses' && method === 'GET') {
        return jsonResponse(INITIAL_COURSES);
      }
      if (url === '/api/v1/courses' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as {
          code: string;
          name: string;
          credits: number;
          departmentCode: string;
        };
        return jsonResponse({ id: 'crs-4', ...body, active: true }, 201);
      }
      if (url === '/api/v1/courses/crs-2/prerequisites' && method === 'GET') {
        return jsonResponse(prereqsForCs201);
      }
      if (url === '/api/v1/courses/crs-2/prerequisites' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as {
          requiredCourseId: string;
          relationType: string;
          minGrade: string;
        };
        if (body.requiredCourseId === 'crs-3') {
          return problemResponse(
            409,
            'PREREQUISITE_CYCLE_DETECTED',
            'Prerequisite relationship creates a cycle between CS201 and CS301',
            '/api/v1/courses/crs-2/prerequisites',
          );
        }
        const added = {
          id: 'pre-2',
          courseId: 'crs-2',
          requiredCourseId: body.requiredCourseId,
          requiredCourseCode: 'CS401',
          requiredCourseName: 'Trí tuệ nhân tạo',
          relationType: body.relationType,
          minGrade: body.minGrade,
        };
        prereqsForCs201 = [...prereqsForCs201, added];
        return jsonResponse(added, 201);
      }
      if (url === '/api/v1/courses/crs-2/prerequisites/pre-1' && method === 'DELETE') {
        prereqsForCs201 = prereqsForCs201.filter((item) => item.id !== 'pre-1');
        return new Response(null, { status: 204 });
      }

      return problemResponse(404, 'RESOURCE_NOT_FOUND', url, url);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/admin/academic']}>
        <AuthProvider>
          <AdminAcademicPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Học kỳ 1 năm 2026–2027');

    // Switch to Courses tab via accessible tab control
    await user.click(screen.getByRole('tab', { name: /Môn học & Tiên quyết/i }));
    await screen.findByRole('heading', { name: 'Danh mục học phần' });

    // Create a new course
    await user.click(screen.getByRole('button', { name: 'Tạo học phần mới' }));
    await user.type(screen.getByLabelText('Mã học phần'), 'CS401');
    await user.type(screen.getByLabelText('Tên học phần'), 'Trí tuệ nhân tạo');
    await user.clear(screen.getByLabelText('Số tín chỉ (1–20)'));
    await user.type(screen.getByLabelText('Số tín chỉ (1–20)'), '3');
    await user.type(screen.getByLabelText('Mã bộ môn / khoa'), 'FIT');
    await user.click(screen.getByRole('button', { name: 'Lưu học phần' }));
    await screen.findByText('CS401');

    // Open prerequisite drawer for CS201
    const cs201Row = screen.getByText('CS201').closest('tr')!;
    await user.click(within(cs201Row).getByRole('button', { name: 'Quản lý tiên quyết' }));

    const drawer = await screen.findByRole('complementary');
    await within(drawer).findByText('Nhập môn Lập trình');

    // Attempt to add cyclic prerequisite -> surfaces PREREQUISITE_CYCLE_DETECTED via ProblemAlert
    await user.selectOptions(within(drawer).getByLabelText('Học phần yêu cầu'), 'crs-3');
    await user.selectOptions(within(drawer).getByLabelText('Loại ràng buộc'), 'PREREQUISITE');
    await user.selectOptions(within(drawer).getByLabelText('Điểm tối thiểu'), 'C');
    await user.click(within(drawer).getByRole('button', { name: 'Thêm điều kiện' }));

    const alert = await within(drawer).findByRole('alert');
    expect(within(alert).getByText('PREREQUISITE_CYCLE_DETECTED')).toBeInTheDocument();
    expect(
      within(alert).getByText('Phát hiện vòng lặp môn học tiên quyết'),
    ).toBeInTheDocument();
    expect(
      within(alert).getByText('Phát hiện vòng lặp phụ thuộc tiên quyết giữa các học phần.'),
    ).toBeInTheDocument();

    // Add valid prerequisite CS401
    await user.selectOptions(within(drawer).getByLabelText('Học phần yêu cầu'), 'crs-4');
    await user.selectOptions(within(drawer).getByLabelText('Loại ràng buộc'), 'COREQUISITE');
    await user.selectOptions(within(drawer).getByLabelText('Điểm tối thiểu'), 'B+');
    await user.click(within(drawer).getByRole('button', { name: 'Thêm điều kiện' }));

    await within(drawer).findByText('CS401');
    const cs401PrereqRow = within(drawer).getByText('CS401').closest('tr')!;
    expect(within(cs401PrereqRow).getByText('B+')).toBeInTheDocument();

    // Remove existing prerequisite CS101
    const pre1Row = within(drawer).getByText('CS101').closest('tr')!;
    await user.click(within(pre1Row).getByRole('button', { name: 'Gỡ điều kiện' }));

    await vi.waitFor(() => {
      expect(within(drawer).queryByText('Nhập môn Lập trình')).not.toBeInTheDocument();
    });
  });

  it('displays RFC 9457 ProblemAlert if initial parallel load fails', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      return problemResponse(503, 'INTERNAL_ERROR', 'Catalog service temporarily unavailable', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/admin/academic']}>
        <AuthProvider>
          <AdminAcademicPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('INTERNAL_ERROR')).toBeInTheDocument();
    expect(within(alert).getByText('Không thể tải danh mục đào tạo')).toBeInTheDocument();
  });
});
