import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminEnrollmentPage from '@/features/admin/enrollment/AdminEnrollmentPage';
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
  instance = '/api/v1/admin/enrollments',
): Response {
  return new Response(
    JSON.stringify({
      type: `urn:unieee:error:${errorCode}`,
      title: 'Error',
      status,
      detail,
      instance,
      errorCode,
      timestamp: '2026-09-01T08:00:00Z',
    }),
    {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );
}

const BASE_TERMS = [
  {
    id: 'term-1',
    code: '2026-1',
    name: 'Học kỳ 1 năm 2026–2027',
    startDate: '2026-09-01',
    endDate: '2026-12-31',
    status: 'SECTION_FINALIZED',
  },
  {
    id: 'term-2',
    code: '2026-2',
    name: 'Học kỳ 2 năm 2026–2027',
    startDate: '2027-01-15',
    endDate: '2027-05-30',
    status: 'PLANNING',
  },
];

const STUDENTS = [
  {
    id: 'stu-1',
    studentCode: '20240001',
    keycloakSub: 'sub-sv-1',
    fullName: 'Nguyễn Văn An',
    email: 'an@unieee.edu.vn',
    cohortCode: 'K26',
    facultyCode: 'FIT',
    majorCode: 'SE',
    academicStatus: 'ACTIVE',
    tuitionDebt: 0,
    tuitionExempt: false,
    enrollmentBlocked: false,
    cumulativeGpa: 3.45,
    earnedCredits: 64,
    eligibleForRegistration: true,
  },
  {
    id: 'stu-2',
    studentCode: '20240002',
    keycloakSub: 'sub-sv-2',
    fullName: 'Trần Thị Bình',
    email: 'binh@unieee.edu.vn',
    cohortCode: 'K26',
    facultyCode: 'FIT',
    majorCode: 'CS',
    academicStatus: 'ACTIVE',
    tuitionDebt: 1500000,
    tuitionExempt: false,
    enrollmentBlocked: false,
    cumulativeGpa: 2.8,
    earnedCredits: 48,
    eligibleForRegistration: true,
  },
];

const SECTIONS = [
  {
    id: 101,
    termId: 'term-1',
    courseId: 'course-1',
    courseCode: 'CS201',
    courseName: 'Cấu trúc dữ liệu',
    credits: 4,
    lecturerId: 'lec-1',
    sectionCode: 'CS201-01',
    minCapacity: 15,
    maxCapacity: 50,
    enrolledCount: 20,
    availableSeats: 30,
    status: 'OPEN',
  },
  {
    id: 102,
    termId: 'term-1',
    courseId: 'course-1',
    courseCode: 'CS201',
    courseName: 'Cấu trúc dữ liệu',
    credits: 4,
    lecturerId: 'lec-2',
    sectionCode: 'CS201-02',
    minCapacity: 15,
    maxCapacity: 50,
    enrolledCount: 10,
    availableSeats: 40,
    status: 'OPEN',
  },
];

const BASE_POLICY = {
  id: 'pol-1',
  termId: 'term-1',
  policyCode: 'POL_2026_1',
  name: 'Quy chế chính quy 2026',
  minCredits: 12,
  maxCredits: 24,
  gpaBonusThreshold: 3.2,
  maxCreditsWithBonus: 28,
  enforceCreditLimit: true,
  blockOnTuitionDebt: true,
  maxAllowedDebt: 0,
  enforcePrerequisite: true,
  minPassingGrade: 'D',
  allowConcurrentForRetake: true,
  allowImprovePassedCourse: true,
  maxGradeToImprove: 'B',
  maxImproveAttempts: 2,
  countRetakeInCreditLimit: true,
  strictNoOverlap: true,
  allowBufferGapPeriods: 0,
  extendedRules: { exemptTuitionCohorts: ['K26'] },
  active: false,
  version: 1,
};

const BASE_WINDOW = {
  id: 'win-1',
  termId: 'term-1',
  name: 'Đợt 1 - Khóa K26',
  allowedCohorts: ['K26'],
  allowedFaculties: ['FIT'],
  allowedActions: ['REGISTER', 'DROP'],
  startAt: '2026-09-02T01:00:00Z',
  endAt: '2026-09-05T16:59:00Z',
  status: 'SCHEDULED',
};

function renderPage(initialEntry = '/admin/enrollment') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <AdminEnrollmentPage />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('AdminEnrollmentPage', () => {
  beforeEach(() => {
    sessionStorage.clear();
    seedAdminSession();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('supports Gate Control transitions with confirmation prompt, Redis warm-cache, and graceful 503 Hot Path seats check', async () => {
    const user = userEvent.setup();
    let currentTerm = { ...BASE_TERMS[0] };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/v1/academic/terms') return jsonResponse([currentTerm, BASE_TERMS[1]]);
      if (url === '/api/v1/admin/students') return jsonResponse(STUDENTS);
      if (url === '/api/v1/sections?termId=term-1') return jsonResponse(SECTIONS);
      if (url === '/api/v1/admin/policies?termId=term-1') return jsonResponse([BASE_POLICY]);
      if (url === '/api/v1/admin/policies/terms/term-1/snapshot') {
        return problemResponse(404, 'POLICY_SNAPSHOT_NOT_FOUND', 'Snapshot chưa được tạo');
      }
      if (url === '/api/v1/admin/windows?termId=term-1') return jsonResponse([BASE_WINDOW]);
      if (url === '/api/v1/admin/enrollments/terms/term-1/warm-cache' && method === 'POST') {
        return jsonResponse({
          termId: 'term-1',
          warmedSections: 42,
          redisEnabled: true,
          warmedAt: '2026-09-01T07:55:00Z',
        });
      }
      if (url === '/api/v1/enrollments/seats?termId=term-1') {
        return problemResponse(503, 'ENGINE_NOT_READY', 'Hot path offline');
      }
      if (url === '/api/v1/academic/terms/term-1/status' && method === 'PATCH') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { targetStatus: string };
        currentTerm = { ...currentTerm, status: body.targetStatus };
        return jsonResponse(currentTerm);
      }
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    const gateBar = await screen.findByLabelText('Thanh điều khiển Single-Writer Gate');
    expect(
      within(gateBar).getByText(
        /Cổng đăng ký đang ĐÓNG — Phòng Đào tạo được phép can thiệp ghi danh và đối soát/i,
      ),
    ).toBeInTheDocument();

    // Warm Redis cache
    await user.click(within(gateBar).getByRole('button', { name: /Làm ấm bộ đệm Redis/i }));
    await within(gateBar).findByText(/42/);
    expect(within(gateBar).getByText('Redis đang bật')).toBeInTheDocument();

    // Check live seats when Hot Path is 503 offline
    await user.click(within(gateBar).getByRole('button', { name: /Kiểm tra chỗ trống Hot Path/i }));
    await within(gateBar).findByText(
      /Cụm Rust Hot Path hiện đang ngoại tuyến hoặc chưa sẵn sàng \(503\)/i,
    );

    // Transition SECTION_FINALIZED -> REGISTRATION_OPEN requires confirmation prompt
    await user.click(
      within(gateBar).getByRole('button', { name: /Chuyển sang: Đang mở đăng ký/i }),
    );
    const confirmRegion = within(gateBar).getByRole('region', {
      name: /Xác nhận chuyển cổng đăng ký/i,
    });
    expect(
      within(confirmRegion).getByText(/Xác nhận mở cổng đăng ký cho học kỳ 2026-1/i),
    ).toBeInTheDocument();

    await user.click(
      within(confirmRegion).getByRole('button', { name: /Xác nhận chuyển trạng thái/i }),
    );

    await within(gateBar).findByText(
      /Cổng đăng ký ĐANG MỞ — Cụm Rust Hot Path nắm quyền ghi duy nhất; thao tác can thiệp Admin bị khóa \(409 REGISTRATION_GATE_OPEN\)/i,
    );
    expect(
      within(gateBar).getByRole('button', { name: /Chuyển sang: Đã đóng đăng ký/i }),
    ).toBeInTheDocument();
  });

  it('locks override buttons when REGISTRATION_OPEN and surfaces 409 REGISTRATION_GATE_OPEN ProblemAlert on race condition', async () => {
    const user = userEvent.setup();
    const openTerm = { ...BASE_TERMS[0], status: 'REGISTRATION_OPEN' };
    let termForFetch = openTerm;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';
      if (url === '/api/v1/academic/terms') return jsonResponse([termForFetch]);
      if (url === '/api/v1/admin/students') return jsonResponse(STUDENTS);
      if (url === '/api/v1/sections?termId=term-1') return jsonResponse(SECTIONS);
      if (url === '/api/v1/admin/policies?termId=term-1') return jsonResponse([BASE_POLICY]);
      if (url === '/api/v1/admin/policies/terms/term-1/snapshot') {
        return problemResponse(404, 'POLICY_SNAPSHOT_NOT_FOUND', 'No snapshot');
      }
      if (url === '/api/v1/admin/windows?termId=term-1') return jsonResponse([BASE_WINDOW]);
      if (url === '/api/v1/admin/enrollments/add' && method === 'POST') {
        return problemResponse(
          409,
          'REGISTRATION_GATE_OPEN',
          'Cannot override while registration gate is open',
          '/api/v1/admin/enrollments/add',
        );
      }
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1. When REGISTRATION_OPEN: lock banner is shown and submit button is disabled
    const { unmount } = renderPage('/admin/enrollment?tab=overrides');
    await screen.findByText(/Khóa can thiệp theo Single-Writer Gate \(REGISTRATION_GATE_OPEN\)/i);
    expect(screen.getByRole('button', { name: 'Thực hiện ADMIN_ADD' })).toBeDisabled();
    unmount();

    // 2. Simulate backend race condition (UI thinks closed, backend returns 409 REGISTRATION_GATE_OPEN)
    termForFetch = { ...BASE_TERMS[0], status: 'SECTION_FINALIZED' };
    renderPage('/admin/enrollment?tab=overrides');
    await screen.findByRole('button', { name: 'Thực hiện ADMIN_ADD' });
    await user.type(
      screen.getByLabelText(/Lý do can thiệp/i),
      'Bổ sung lớp theo đơn xin học ghép',
    );
    await user.click(screen.getByRole('button', { name: 'Thực hiện ADMIN_ADD' }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('REGISTRATION_GATE_OPEN')).toBeInTheDocument();
  });

  it('handles Policy CRUD, JSON validation, activate, snapshot 404/export, and simulate', async () => {
    const user = userEvent.setup();
    let policies = [{ ...BASE_POLICY }];
    let snapshot: Record<string, unknown> | null = null;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/v1/academic/terms') return jsonResponse([BASE_TERMS[0]]);
      if (url === '/api/v1/admin/students') return jsonResponse(STUDENTS);
      if (url === '/api/v1/sections?termId=term-1') return jsonResponse(SECTIONS);
      if (url === '/api/v1/admin/policies?termId=term-1') return jsonResponse(policies);
      if (url === '/api/v1/admin/windows?termId=term-1') return jsonResponse([]);
      if (url === '/api/v1/admin/policies/terms/term-1/snapshot') {
        if (!snapshot) {
          return problemResponse(404, 'POLICY_SNAPSHOT_NOT_FOUND', 'Chưa có snapshot');
        }
        return jsonResponse(snapshot);
      }
      if (url === '/api/v1/admin/policies' && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        const created = {
          ...BASE_POLICY,
          ...body,
          id: 'pol-2',
          active: false,
          version: 1,
        };
        policies = [...policies, created];
        return jsonResponse(created, 201);
      }
      if (url === '/api/v1/admin/policies/pol-1' && method === 'PUT') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        const updated = { ...policies[0], ...body, version: 2 };
        policies = [updated, ...policies.slice(1)];
        return jsonResponse(updated);
      }
      if (url === '/api/v1/admin/policies/pol-2/activate' && method === 'POST') {
        policies = policies.map((p) => ({ ...p, active: p.id === 'pol-2' }));
        return jsonResponse(policies.find((p) => p.id === 'pol-2'));
      }
      if (url === '/api/v1/admin/policies/terms/term-1/export-snapshot' && method === 'POST') {
        snapshot = {
          snapshotId: 'snap-99',
          termId: 'term-1',
          policyId: 'pol-2',
          snapshotVersion: 3,
          checksumSha256: 'abc123deadbeef',
          payload: { schemaVersion: 1, policyCode: 'POL_NEW' },
          exportedBy: 'admin01',
          exportedAt: '2026-09-01T09:00:00Z',
        };
        return jsonResponse(snapshot);
      }
      if (url === '/api/v1/admin/policies/simulate' && method === 'POST') {
        return jsonResponse({
          allowed: false,
          policyId: 'pol-2',
          policyCode: 'POL_NEW',
          currentConfirmedCredits: 22,
          projectedCredits: 26,
          effectiveMaxCredits: 24,
          violations: [
            {
              ruleCode: 'CREDIT_LIMIT',
              reasonCode: 'CREDIT_LIMIT_EXCEEDED',
              message: 'Vượt quá 24 tín chỉ tối đa',
            },
          ],
        });
      }
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    // 404 POLICY_SNAPSHOT_NOT_FOUND gracefully shows empty state
    await screen.findByText('POL_2026_1');
    expect(
      screen.getByText('Chưa có bản snapshot quy chế nào được xuất cho học kỳ này.'),
    ).toBeInTheDocument();

    // Client JSON validation check
    await user.type(screen.getByLabelText('Mã quy chế'), 'POL_NEW');
    await user.type(screen.getByLabelText('Tên quy chế'), 'Quy chế mới');
    const jsonTextarea = screen.getByLabelText(/Quy tắc mở rộng/i);
    fireEvent.change(jsonTextarea, { target: { value: '{invalid-json' } });
    await user.click(screen.getByRole('button', { name: 'Tạo quy chế mới' }));
    expect(
      screen.getByText(/Quy tắc mở rộng \(extendedRules\) không đúng cú pháp JSON/i),
    ).toBeInTheDocument();

    // Fix JSON and create policy
    fireEvent.change(jsonTextarea, { target: { value: '{"exemptTuitionCohorts": ["K26"]}' } });
    await user.click(screen.getByRole('button', { name: 'Tạo quy chế mới' }));
    await screen.findByText('POL_NEW');

    // Edit POL_2026_1
    const editButtons = screen.getAllByRole('button', { name: 'Chỉnh sửa' });
    await user.click(editButtons[0]);
    const nameInput = screen.getByLabelText('Tên quy chế');
    await user.clear(nameInput);
    await user.type(nameInput, 'Quy chế chính quy 2026 (Đã cập nhật)');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi quy chế' }));
    await screen.findByText('Quy chế chính quy 2026 (Đã cập nhật)');

    // Activate POL_NEW
    const rowPolNew = screen.getByText('POL_NEW').closest('tr');
    expect(rowPolNew).not.toBeNull();
    await user.click(within(rowPolNew!).getByRole('button', { name: 'Kích hoạt' }));
    await screen.findByText('Đang kích hoạt');

    // Export snapshot & toggle payload
    await user.click(screen.getByRole('button', { name: 'Xuất Snapshot quy chế' }));
    await screen.findByText('abc123deadbeef');
    expect(screen.getByText('v3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xem JSON Snapshot' }));
    expect(screen.getByText(/"schemaVersion": 1/)).toBeInTheDocument();

    // Simulate policy
    await user.click(screen.getByRole('button', { name: 'Chạy mô phỏng quy chế' }));
    await screen.findByText('Không đủ điều kiện');
    expect(screen.getByText('CREDIT_LIMIT_EXCEEDED')).toBeInTheDocument();
    expect(screen.getByText('22 → 26 TC')).toBeInTheDocument();
  });

  it('handles Registration Window CRUD, lifecycle transitions, and eligibility checker', async () => {
    const user = userEvent.setup();
    let windows = [{ ...BASE_WINDOW }];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/v1/academic/terms') return jsonResponse([BASE_TERMS[0]]);
      if (url === '/api/v1/admin/students') return jsonResponse(STUDENTS);
      if (url === '/api/v1/sections?termId=term-1') return jsonResponse(SECTIONS);
      if (url === '/api/v1/admin/policies?termId=term-1') return jsonResponse([BASE_POLICY]);
      if (url === '/api/v1/admin/policies/terms/term-1/snapshot') {
        return problemResponse(404, 'POLICY_SNAPSHOT_NOT_FOUND', 'No snapshot');
      }
      if (url === '/api/v1/admin/windows?termId=term-1') return jsonResponse(windows);
      if (url === '/api/v1/admin/windows' && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        const created = { ...BASE_WINDOW, ...body, id: 'win-2', status: 'SCHEDULED' };
        windows = [...windows, created];
        return jsonResponse(created, 201);
      }
      if (url === '/api/v1/admin/windows/win-1' && method === 'PUT') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        const updated = { ...windows[0], ...body };
        windows = [updated, ...windows.slice(1)];
        return jsonResponse(updated);
      }
      if (url === '/api/v1/admin/windows/win-1/activate' && method === 'POST') {
        windows = windows.map((w) => (w.id === 'win-1' ? { ...w, status: 'ACTIVE' } : w));
        return jsonResponse(windows[0]);
      }
      if (url === '/api/v1/admin/windows/win-1/pause' && method === 'POST') {
        windows = windows.map((w) => (w.id === 'win-1' ? { ...w, status: 'PAUSED' } : w));
        return jsonResponse(windows[0]);
      }
      if (url === '/api/v1/admin/windows/win-1/close' && method === 'POST') {
        windows = windows.map((w) => (w.id === 'win-1' ? { ...w, status: 'CLOSED' } : w));
        return jsonResponse(windows[0]);
      }
      if (url === '/api/v1/admin/windows/check-eligibility' && method === 'POST') {
        return jsonResponse({
          eligible: true,
          matchedWindowId: 'win-1',
          matchedWindowName: 'Đợt 1 - Khóa K26',
          reasonCode: null,
          message: 'Sinh viên đủ điều kiện đăng ký trong đợt hiện tại.',
        });
      }
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage('/admin/enrollment?tab=windows');

    await screen.findByText('Đợt 1 - Khóa K26');

    // Edit existing window
    await user.click(screen.getByRole('button', { name: 'Chỉnh sửa' }));
    const nameField = screen.getByLabelText('Tên đợt đăng ký');
    await user.clear(nameField);
    await user.type(nameField, 'Đợt 1 - Khóa K26 (Mở rộng)');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi đợt đăng ký' }));
    await screen.findByText('Đợt 1 - Khóa K26 (Mở rộng)');

    // Create new window
    await user.click(screen.getByRole('button', { name: 'Tạo đợt mới' }));
    await user.type(screen.getByLabelText('Tên đợt đăng ký'), 'Đợt 2 - Toàn trường');
    await user.type(screen.getByLabelText(/Khóa được phép/i), 'K27, K28');
    fireEvent.change(screen.getByLabelText('Thời điểm bắt đầu'), {
      target: { value: '2026-09-06T08:00' },
    });
    fireEvent.change(screen.getByLabelText('Thời điểm kết thúc'), {
      target: { value: '2026-09-09T17:00' },
    });
    await user.click(screen.getByRole('button', { name: 'Tạo đợt đăng ký' }));
    await screen.findByText('Đợt 2 - Toàn trường');

    // Lifecycle transitions on win-1: activate -> pause -> close
    const win1Row = screen.getByText('Đợt 1 - Khóa K26 (Mở rộng)').closest('tr')!;
    await user.click(within(win1Row).getByRole('button', { name: 'Kích hoạt' }));
    await within(win1Row).findByText('Đang mở');

    await user.click(within(win1Row).getByRole('button', { name: 'Tạm dừng' }));
    await within(win1Row).findByText('Tạm dừng', { selector: 'span.badge' });

    await user.click(within(win1Row).getByRole('button', { name: 'Đóng đợt' }));
    await within(win1Row).findByText('Đã đóng');
    expect(within(win1Row).getByRole('button', { name: 'Chỉnh sửa' })).toBeDisabled();

    // Check eligibility
    await user.click(screen.getByRole('button', { name: 'Kiểm tra tính hợp lệ' }));
    await screen.findByText('Hợp lệ tham gia đợt');
    expect(
      screen.getByText('Sinh viên đủ điều kiện đăng ký trong đợt hiện tại.'),
    ).toBeInTheDocument();
  });

  it('supports Admin ADD, DROP, TRANSFER, student events audit log, and Hot Path event lookup', async () => {
    const user = userEvent.setup();
    const events: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/v1/academic/terms') return jsonResponse([BASE_TERMS[0]]);
      if (url === '/api/v1/admin/students') return jsonResponse(STUDENTS);
      if (url === '/api/v1/sections?termId=term-1') return jsonResponse(SECTIONS);
      if (url === '/api/v1/admin/policies?termId=term-1') return jsonResponse([BASE_POLICY]);
      if (url === '/api/v1/admin/policies/terms/term-1/snapshot') {
        return problemResponse(404, 'POLICY_SNAPSHOT_NOT_FOUND', 'No snapshot');
      }
      if (url === '/api/v1/admin/windows?termId=term-1') return jsonResponse([]);

      if (url === '/api/v1/admin/enrollments/add' && method === 'POST') {
        events.push({
          seq: 10,
          eventId: 'evt-add-1',
          termId: 'term-1',
          studentId: 'stu-1',
          sectionId: 101,
          eventType: 'ADMIN_ADD',
          status: 'CONFIRMED',
          reasonCode: null,
          auditNote: 'Bổ sung lớp',
          actedBy: 'admin01',
          createdAt: '2026-09-01T10:00:00Z',
        });
        return jsonResponse(
          {
            id: 'enr-1',
            termId: 'term-1',
            studentId: 'stu-1',
            studentCode: '20240001',
            sectionId: 101,
            sectionCode: 'CS201-01',
            courseId: 'course-1',
            courseCode: 'CS201',
            courseName: 'Cấu trúc dữ liệu',
            credits: 4,
            actionType: 'ADMIN_ADD',
            status: 'CONFIRMED',
            overrideReason: 'Bổ sung lớp',
            actedBy: 'admin01',
            createdAt: '2026-09-01T10:00:00Z',
          },
          201,
        );
      }

      if (url === '/api/v1/admin/enrollments/drop' && method === 'POST') {
        events.push({
          seq: 11,
          eventId: 'evt-drop-1',
          termId: 'term-1',
          studentId: 'stu-1',
          sectionId: 101,
          eventType: 'ADMIN_DROP',
          status: 'DROPPED',
          reasonCode: null,
          auditNote: 'Hủy theo đơn',
          actedBy: 'admin01',
          createdAt: '2026-09-01T10:05:00Z',
        });
        return jsonResponse({
          id: 'enr-1',
          termId: 'term-1',
          studentId: 'stu-1',
          studentCode: '20240001',
          sectionId: 101,
          sectionCode: 'CS201-01',
          courseId: 'course-1',
          courseCode: 'CS201',
          courseName: 'Cấu trúc dữ liệu',
          credits: 4,
          actionType: 'ADMIN_DROP',
          status: 'DROPPED',
          overrideReason: 'Hủy theo đơn',
          actedBy: 'admin01',
          createdAt: '2026-09-01T10:05:00Z',
        });
      }

      if (url === '/api/v1/admin/enrollments/transfer' && method === 'POST') {
        events.push({
          seq: 12,
          eventId: 'evt-xfer-1',
          termId: 'term-1',
          studentId: 'stu-1',
          sectionId: 102,
          eventType: 'ADMIN_TRANSFER',
          status: 'CONFIRMED',
          reasonCode: null,
          auditNote: 'Chuyển ca học',
          actedBy: 'admin01',
          createdAt: '2026-09-01T10:10:00Z',
        });
        return jsonResponse({
          id: 'enr-2',
          termId: 'term-1',
          studentId: 'stu-1',
          studentCode: '20240001',
          sectionId: 102,
          sectionCode: 'CS201-02',
          courseId: 'course-1',
          courseCode: 'CS201',
          courseName: 'Cấu trúc dữ liệu',
          credits: 4,
          actionType: 'ADMIN_TRANSFER',
          status: 'CONFIRMED',
          overrideReason: 'Chuyển ca học',
          actedBy: 'admin01',
          createdAt: '2026-09-01T10:10:00Z',
        });
      }

      if (url === '/api/v1/admin/enrollments/students/stu-1/events') {
        return jsonResponse(events);
      }

      if (url === '/api/v1/enrollments/status/evt-xfer-1') {
        return jsonResponse({
          eventId: 'evt-xfer-1',
          termId: 'term-1',
          studentId: 'stu-1',
          sectionId: 102,
          courseId: 'course-1',
          action: 'REGISTER',
          status: 'CONFIRMED',
          reasonCode: null,
          engineEpoch: 4,
          updatedAt: '2026-09-01T10:10:02Z',
        });
      }

      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage('/admin/enrollment?tab=overrides');

    // ADMIN_ADD
    await screen.findByRole('button', { name: 'Thực hiện ADMIN_ADD' });
    await user.type(screen.getByLabelText(/Lý do can thiệp/i), 'Bổ sung lớp');
    await user.click(screen.getByRole('button', { name: 'Thực hiện ADMIN_ADD' }));
    await screen.findByText('evt-add-1');

    // ADMIN_DROP
    await user.click(screen.getByRole('button', { name: 'Hủy sinh viên khỏi lớp (ADMIN_DROP)' }));
    await user.type(screen.getByLabelText(/Lý do can thiệp/i), 'Hủy theo đơn');
    await user.click(screen.getByRole('button', { name: 'Thực hiện ADMIN_DROP' }));
    await screen.findByText('evt-drop-1');

    // ADMIN_TRANSFER
    await user.click(screen.getByRole('button', { name: 'Chuyển lớp (ADMIN_TRANSFER)' }));
    await user.type(screen.getByLabelText(/Lý do can thiệp/i), 'Chuyển ca học');
    await user.click(screen.getByRole('button', { name: 'Thực hiện ADMIN_TRANSFER' }));
    await screen.findByText('evt-xfer-1');

    // Lookup Hot Path event status directly from audit row
    const xferRow = screen.getByText('evt-xfer-1').closest('tr')!;
    await user.click(within(xferRow).getByRole('button', { name: 'Tra cứu' }));
    await screen.findByText('Engine Epoch');
    expect(screen.getByText('#102')).toBeInTheDocument();
  });

  it('renders Reconciliation report for both 0 mismatches and mismatch table', async () => {
    const user = userEvent.setup();
    let reconcileCall = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/v1/academic/terms') return jsonResponse([BASE_TERMS[0]]);
      if (url === '/api/v1/admin/students') return jsonResponse(STUDENTS);
      if (url === '/api/v1/sections?termId=term-1') return jsonResponse(SECTIONS);
      if (url === '/api/v1/admin/policies?termId=term-1') return jsonResponse([]);
      if (url === '/api/v1/admin/policies/terms/term-1/snapshot') {
        return problemResponse(404, 'POLICY_SNAPSHOT_NOT_FOUND', 'No snapshot');
      }
      if (url === '/api/v1/admin/windows?termId=term-1') return jsonResponse([]);
      if (url === '/api/v1/admin/enrollments/terms/term-1/reconcile') {
        reconcileCall += 1;
        if (reconcileCall === 1) {
          return jsonResponse({
            termId: 'term-1',
            totalSectionsChecked: 18,
            mismatchCount: 0,
            mismatches: [],
          });
        }
        return jsonResponse({
          termId: 'term-1',
          totalSectionsChecked: 18,
          mismatchCount: 1,
          mismatches: [
            {
              sectionId: 101,
              sectionCode: 'CS201-01',
              recordedEnrolledCount: 22,
              actualConfirmedCount: 20,
              drift: 2,
            },
          ],
        });
      }
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage('/admin/enrollment?tab=reconcile');

    const runBtn = await screen.findByRole('button', { name: /Chạy đối soát học kỳ/i });
    await user.click(runBtn);

    await screen.findByText('Khớp 100% (0 sai lệch)');
    expect(screen.getByText('18')).toBeInTheDocument();

    // Run again to verify mismatch table
    await user.click(runBtn);
    await screen.findByText('Phát hiện 1 sai lệch');
    expect(screen.getByText('CS201-01')).toBeInTheDocument();
    expect(screen.getByText('+2')).toBeInTheDocument();
  });
});
