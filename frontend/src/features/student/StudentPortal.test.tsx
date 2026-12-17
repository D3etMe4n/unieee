import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StudentAdvisorPage from '@/features/student/StudentAdvisorPage';
import StudentEnrollmentPage from '@/features/student/StudentEnrollmentPage';
import StudentSurveyPage from '@/features/student/StudentSurveyPage';
import StudentTimetablePage from '@/features/student/StudentTimetablePage';
import { AuthProvider, SESSION_STORAGE_KEY } from '@/shared/auth/AuthContext';
import type { AuthSession } from '@/shared/auth/types';

function seedStudentSession() {
  const session: AuthSession = {
    accessToken: 'student-jwt-token',
    refreshToken: null,
    idToken: null,
    expiresAtMs: Date.now() + 600_000,
    user: {
      subject: 'sub-sv-1',
      username: 'sv.demo01',
      email: 'sv.demo01@unieee.edu.vn',
      roles: ['STUDENT'],
      studentId: 'stu-1',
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

function problemResponse(status: number, errorCode: string, detail: string): Response {
  return new Response(
    JSON.stringify({
      type: `urn:unieee:error:${errorCode}`,
      title: 'Error',
      status,
      detail,
      instance: '/api/v1/test',
      errorCode,
    }),
    {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );
}

interface ControlledSseChannel {
  response: Response;
  pushEvent: (event: string, data: unknown) => void;
  close: () => void;
}

function createControlledSseChannel(): ControlledSseChannel {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      controller = ctrl;
    },
    cancel() {
      closed = true;
    },
  });

  return {
    response: new Response(stream, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    }),
    pushEvent(event: string, data: unknown) {
      if (closed) {
        return;
      }
      const chunk = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
      controller.enqueue(encoder.encode(chunk));
    },
    close() {
      if (!closed) {
        closed = true;
        try {
          controller.close();
        } catch {
          // ignore if already closed
        }
      }
    },
  };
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
];

const STUDENT_PROFILE = {
  id: 'stu-1',
  studentCode: '20240001',
  keycloakSub: 'sub-sv-1',
  fullName: 'Nguyễn Văn An',
  email: 'sv.demo01@unieee.edu.vn',
  cohortCode: 'K2024',
  facultyCode: 'FIT',
  majorCode: 'SE',
  academicStatus: 'ACTIVE',
  tuitionDebt: 0,
  tuitionExempt: false,
  enrollmentBlocked: false,
  cumulativeGpa: 3.45,
  earnedCredits: 60,
  eligibleForRegistration: true,
};

const POLICY = {
  id: 'pol-1',
  termId: 'term-open',
  policyCode: 'POL-2026-1',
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
  maxGradeToImprove: 'C+',
  maxImproveAttempts: 1,
  countRetakeInCreditLimit: true,
  strictNoOverlap: true,
  allowBufferGapPeriods: 0,
  extendedRules: {},
  active: true,
  version: 1,
};

const SECTIONS = [
  {
    id: 100,
    termId: 'term-open',
    courseId: 'c-101',
    courseCode: 'CS101',
    courseName: 'Nhập môn Lập trình',
    credits: 3,
    lecturerId: 'lec-1',
    sectionCode: 'CS101-01',
    minCapacity: 10,
    maxCapacity: 50,
    enrolledCount: 20,
    availableSeats: 30,
    status: 'OPEN',
  },
  {
    id: 101,
    termId: 'term-open',
    courseId: 'c-201',
    courseCode: 'CS201',
    courseName: 'Cấu trúc dữ liệu & Giải thuật',
    credits: 4,
    lecturerId: 'lec-1',
    sectionCode: 'CS201-01',
    minCapacity: 10,
    maxCapacity: 40,
    enrolledCount: 30,
    availableSeats: 10,
    status: 'OPEN',
  },
  {
    id: 102,
    termId: 'term-open',
    courseId: 'c-202',
    courseCode: 'CS202',
    courseName: 'Hệ điều hành',
    credits: 3,
    lecturerId: 'lec-1',
    sectionCode: 'CS202-01',
    minCapacity: 10,
    maxCapacity: 40,
    enrolledCount: 40,
    availableSeats: 0,
    status: 'FROZEN',
  },
  {
    id: 103,
    termId: 'term-open',
    courseId: 'c-203',
    courseCode: 'CS203',
    courseName: 'Mạng máy tính (Nháp)',
    credits: 3,
    lecturerId: 'lec-1',
    sectionCode: 'CS203-DRAFT',
    minCapacity: 10,
    maxCapacity: 40,
    enrolledCount: 0,
    availableSeats: 40,
    status: 'DRAFT',
  },
];

describe('Student Portal', () => {
  const openChannels: ControlledSseChannel[] = [];

  beforeEach(() => {
    sessionStorage.clear();
    seedStudentSession();
  });

  afterEach(() => {
    while (openChannels.length > 0) {
      openChannels.pop()?.close();
    }
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('StudentEnrollmentPage loads Stages 1-3, filters DRAFT, disables non-OPEN, and handles 202 RESERVED -> SSE seat & confirmed updates', async () => {
    const user = userEvent.setup();
    let sectionsSseChannel!: ControlledSseChannel;
    let meSseChannel!: ControlledSseChannel;
    const preloadedSectionIds: number[] = [];
    let section101Status: 'NONE' | 'RESERVED' | 'CONFIRMED' = 'NONE';

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url === '/api/v1/students/me') {
        return jsonResponse(STUDENT_PROFILE);
      }
      if (url === '/api/v1/academic/terms') {
        return jsonResponse(TERMS);
      }
      if (url === '/api/v1/students/me/results') {
        return jsonResponse([]);
      }
      if (url === '/api/v1/policies/terms/term-open/active') {
        return jsonResponse(POLICY);
      }
      if (url === '/api/v1/sections?termId=term-open') {
        return jsonResponse(SECTIONS);
      }
      if (url === '/api/v1/enrollments/seats?termId=term-open') {
        return jsonResponse([
          { sectionId: 100, availableSeats: 30, maxCapacity: 50, status: 'OPEN' },
          {
            sectionId: 101,
            availableSeats: section101Status === 'NONE' ? 10 : 7,
            maxCapacity: 40,
            status: 'OPEN',
          },
          { sectionId: 102, availableSeats: 0, maxCapacity: 40, status: 'FROZEN' },
        ]);
      }
      if (url === '/api/v1/enrollments/me?termId=term-open') {
        const items = [
          {
            sectionId: 100,
            courseId: 'c-101',
            action: 'REGISTER',
            status: 'CONFIRMED',
            lastEventId: 'ev-100',
          },
        ];
        if (section101Status !== 'NONE') {
          items.push({
            sectionId: 101,
            courseId: 'c-201',
            action: 'REGISTER',
            status: section101Status,
            lastEventId: 'ev-101',
          });
        }
        return jsonResponse({
          termId: 'term-open',
          studentId: 'stu-1',
          currentCredits: section101Status === 'NONE' ? 3 : 7,
          items,
        });
      }
      if (url === '/api/v1/sections/100' || url === '/api/v1/sections/101') {
        const id = url.endsWith('/100') ? 100 : 101;
        preloadedSectionIds.push(id);
        return jsonResponse({
          ...SECTIONS.find((s) => s.id === id),
          scheduleBitmaskHex: '0'.repeat(640),
          cancelReason: null,
          schedules: [],
        });
      }
      if (url.startsWith('/api/v1/sse/sections')) {
        sectionsSseChannel = createControlledSseChannel();
        openChannels.push(sectionsSseChannel);
        return sectionsSseChannel.response;
      }
      if (url.startsWith('/api/v1/sse/me')) {
        meSseChannel = createControlledSseChannel();
        openChannels.push(meSseChannel);
        return meSseChannel.response;
      }
      if (url === '/api/v1/enrollments/register' && init?.method === 'POST') {
        const headers = init.headers as Headers;
        expect(headers.get('Idempotency-Key')).toBeTruthy();
        section101Status = 'RESERVED';
        return jsonResponse(
          {
            eventId: 'ev-101',
            termId: 'term-open',
            studentId: 'stu-1',
            sectionId: 101,
            courseId: 'c-201',
            action: 'REGISTER',
            status: 'RESERVED',
            availableSeats: 9,
            maxCapacity: 40,
            engineEpoch: 1,
            acceptedAt: '2026-09-01T08:05:00Z',
          },
          202,
        );
      }

      return problemResponse(404, 'RESOURCE_NOT_FOUND', `Unexpected ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AuthProvider>
          <StudentEnrollmentPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    // Wait for Stage 1-3 + SSE streams to initialize
    await screen.findByText('CS201-01');
    await waitFor(() => {
      expect(preloadedSectionIds).toContain(100);
      expect(sectionsSseChannel).toBeDefined();
      expect(meSseChannel).toBeDefined();
    });

    // DRAFT filtered out, FROZEN disabled
    expect(screen.queryByText('CS203-DRAFT')).not.toBeInTheDocument();
    const frozenRow = screen.getByText('CS202-01').closest('tr') as HTMLTableRowElement;
    expect(within(frozenRow).getByText('Tạm khóa')).toBeInTheDocument();
    expect(within(frozenRow).getByRole('button', { name: 'Đăng ký' })).toBeDisabled();

    // Register CS201-01 -> 202 RESERVED
    const targetRow = screen.getByText('CS201-01').closest('tr') as HTMLTableRowElement;
    await user.click(within(targetRow).getByRole('button', { name: 'Đăng ký' }));

    await waitFor(() => {
      expect(within(targetRow).getByText('9')).toBeInTheDocument();
    });
    const enrolledPanel = screen.getByRole('region', {
      name: 'Danh sách lớp đang giữ chỗ và đã xác nhận',
    });
    expect(within(enrolledPanel).getByText('Đang giữ chỗ')).toBeInTheDocument();

    // Push SSE connected + section_seat_changed
    act(() => {
      sectionsSseChannel.pushEvent('connected', {
        connectionId: 'conn-sec',
        streamKind: 'sections',
        retryMs: 2000,
        maxAgeSecs: 300,
        serverTime: '2026-09-01T08:05:01Z',
      });
      sectionsSseChannel.pushEvent('section_seat_changed', {
        termId: 'term-open',
        sectionId: 101,
        availableSeats: 7,
        maxCapacity: 40,
        source: 'TENTATIVE',
        ts: '2026-09-01T08:05:02Z',
      });
    });

    await waitFor(() => {
      expect(within(targetRow).getByText('7')).toBeInTheDocument();
    });

    // Push SSE enrollment_confirmed
    section101Status = 'CONFIRMED';
    act(() => {
      meSseChannel.pushEvent('connected', {
        connectionId: 'conn-me',
        streamKind: 'personal',
        retryMs: 2000,
        maxAgeSecs: 300,
        serverTime: '2026-09-01T08:05:01Z',
      });
      meSseChannel.pushEvent('enrollment_confirmed', {
        eventId: 'ev-101',
        termId: 'term-open',
        sectionId: 101,
        studentId: 'stu-1',
        status: 'CONFIRMED',
        availableSeats: 7,
        maxCapacity: 40,
        confirmedAt: '2026-09-01T08:05:03Z',
      });
    });

    await waitFor(() => {
      const confirmedBadges = within(enrolledPanel).getAllByText('Đã xác nhận');
      expect(confirmedBadges.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('StudentEnrollmentPage reverts row and shows Vietnamese ProblemAlert on SSE enrollment_reverted', async () => {
    const user = userEvent.setup();
    let meSseChannel!: ControlledSseChannel;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url === '/api/v1/students/me') return jsonResponse(STUDENT_PROFILE);
      if (url === '/api/v1/academic/terms') return jsonResponse(TERMS);
      if (url === '/api/v1/students/me/results') return jsonResponse([]);
      if (url === '/api/v1/policies/terms/term-open/active') return jsonResponse(POLICY);
      if (url === '/api/v1/sections?termId=term-open') return jsonResponse([SECTIONS[1]]);
      if (url === '/api/v1/enrollments/seats?termId=term-open') {
        return jsonResponse([{ sectionId: 101, availableSeats: 10, maxCapacity: 40, status: 'OPEN' }]);
      }
      if (url === '/api/v1/enrollments/me?termId=term-open') {
        return jsonResponse({ termId: 'term-open', studentId: 'stu-1', currentCredits: 0, items: [] });
      }
      if (url === '/api/v1/sections/101') {
        return jsonResponse({
          ...SECTIONS[1],
          scheduleBitmaskHex: '0'.repeat(640),
          cancelReason: null,
          schedules: [],
        });
      }
      if (url.startsWith('/api/v1/sse/sections')) {
        const ch = createControlledSseChannel();
        openChannels.push(ch);
        return ch.response;
      }
      if (url.startsWith('/api/v1/sse/me')) {
        meSseChannel = createControlledSseChannel();
        openChannels.push(meSseChannel);
        return meSseChannel.response;
      }
      if (url === '/api/v1/enrollments/register' && init?.method === 'POST') {
        return jsonResponse(
          {
            eventId: 'ev-rev-1',
            termId: 'term-open',
            studentId: 'stu-1',
            sectionId: 101,
            courseId: 'c-201',
            action: 'REGISTER',
            status: 'RESERVED',
            availableSeats: 9,
            maxCapacity: 40,
            engineEpoch: 1,
            acceptedAt: '2026-09-01T08:06:00Z',
          },
          202,
        );
      }
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AuthProvider>
          <StudentEnrollmentPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByText('CS201-01');
    await waitFor(() => expect(meSseChannel).toBeDefined());

    const row = screen.getByText('CS201-01').closest('tr') as HTMLTableRowElement;
    await user.click(within(row).getByRole('button', { name: 'Đăng ký' }));

    const enrolledPanel = screen.getByRole('region', {
      name: 'Danh sách lớp đang giữ chỗ và đã xác nhận',
    });
    await within(enrolledPanel).findByText('Đang giữ chỗ');

    act(() => {
      meSseChannel.pushEvent('enrollment_reverted', {
        eventId: 'ev-rev-1',
        termId: 'term-open',
        sectionId: 101,
        courseId: 'c-201',
        studentId: 'stu-1',
        action: 'REGISTER',
        status: 'REVERTED',
        reasonCode: 'TUITION_DEBT_EXCEEDED',
        reasonDetail: 'Debt 4.5M > 0',
        revertedAt: '2026-09-01T08:06:02Z',
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(
        screen.getByText('Công nợ học phí vượt quá ngưỡng cho phép của quy chế hiện hành.'),
      ).toBeInTheDocument();
    });
  });

  it('StudentEnrollmentPage falls back gracefully to warm timetable on Hot Path 503', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/v1/students/me') return jsonResponse(STUDENT_PROFILE);
      if (url === '/api/v1/academic/terms') return jsonResponse(TERMS);
      if (url === '/api/v1/students/me/results') return jsonResponse([]);
      if (url === '/api/v1/policies/terms/term-open/active') return jsonResponse(POLICY);
      if (url === '/api/v1/sections?termId=term-open') return jsonResponse([SECTIONS[1]]);
      if (url === '/api/v1/enrollments/seats?termId=term-open') {
        return problemResponse(503, 'ENGINE_NOT_READY', 'Preloading');
      }
      if (url === '/api/v1/enrollments/me?termId=term-open') {
        return problemResponse(503, 'ENGINE_NOT_READY', 'Preloading');
      }
      if (url === '/api/v1/students/me/timetable?termId=term-open') {
        return jsonResponse([
          {
            id: 'enr-1',
            termId: 'term-open',
            studentId: 'stu-1',
            studentCode: '20240001',
            sectionId: 101,
            sectionCode: 'CS201-01',
            courseId: 'c-201',
            courseCode: 'CS201',
            courseName: 'Cấu trúc dữ liệu & Giải thuật',
            credits: 4,
            actionType: 'REGISTER',
            status: 'CONFIRMED',
            overrideReason: null,
            actedBy: null,
            createdAt: '2026-09-01T07:00:00Z',
          },
        ]);
      }
      if (url === '/api/v1/sections/101') {
        return jsonResponse({
          ...SECTIONS[1],
          scheduleBitmaskHex: '0'.repeat(640),
          cancelReason: null,
          schedules: [],
        });
      }
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AuthProvider>
          <StudentEnrollmentPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByText(
      /Cụm xử lý đăng ký trực tuyến \(Hot Path\) tạm thời gián đoạn \(502\/503\)/i,
    );
    const enrolledPanel = screen.getByRole('region', {
      name: 'Danh sách lớp đang giữ chỗ và đã xác nhận',
    });
    expect(within(enrolledPanel).getByText('CS201-01')).toBeInTheDocument();
    expect(within(enrolledPanel).getByRole('button', { name: 'Hủy lớp' })).toBeDisabled();
  });

  it('StudentSurveyPage renders non-reservation notice, handles 404 on my-wishes, and submits PUT wishes', async () => {
    const user = userEvent.setup();
    let submittedPayload: unknown = null;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/v1/academic/terms') return jsonResponse(TERMS);
      if (url === '/api/v1/courses') {
        return jsonResponse([
          {
            id: 'c-201',
            code: 'CS201',
            name: 'Cấu trúc dữ liệu',
            credits: 4,
            departmentCode: 'FIT',
            active: true,
          },
        ]);
      }
      if (url === '/api/v1/surveys?termId=term-open') {
        return jsonResponse([
          {
            id: 'camp-1',
            termId: 'term-open',
            title: 'Khảo sát HK1 2026',
            description: 'Thu thập nhu cầu mở lớp',
            allowedCohorts: ['K2024'],
            openAt: '2026-08-01T00:00:00Z',
            closeAt: '2026-08-20T23:59:59Z',
            status: 'OPEN',
          },
        ]);
      }
      if (url === '/api/v1/surveys/camp-1/my-wishes' && (!init?.method || init.method === 'GET')) {
        return problemResponse(404, 'SURVEY_WISHES_NOT_FOUND', 'No wishes yet');
      }
      if (url === '/api/v1/surveys/camp-1/my-wishes' && init?.method === 'PUT') {
        submittedPayload = JSON.parse(init.body as string);
        return jsonResponse({
          campaignId: 'camp-1',
          termId: 'term-open',
          campaignTitle: 'Khảo sát HK1 2026',
          campaignStatus: 'OPEN',
          studentId: 'stu-1',
          studentCode: '20240001',
          totalDesiredCredits: 4,
          reservesSeats: false,
          entries: [
            {
              id: 'w-1',
              courseId: 'c-201',
              courseCode: 'CS201',
              courseName: 'Cấu trúc dữ liệu',
              credits: 4,
              priority: 5,
              note: 'Ưu tiên ca sáng',
            },
          ],
        });
      }
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AuthProvider>
          <StudentSurveyPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText(/KHÔNG giữ chỗ đăng ký/i)).toBeInTheDocument();
    await screen.findByText('Bạn chưa thêm học phần nào vào danh sách nguyện vọng.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Chọn học phần để thêm vào nguyện vọng' }),
      'c-201',
    );
    await user.click(screen.getByRole('button', { name: 'Thêm môn' }));
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Mức ưu tiên cho CS201' }),
      '5',
    );
    await user.type(
      screen.getByRole('textbox', { name: 'Ghi chú cho CS201' }),
      'Ưu tiên ca sáng',
    );
    await user.click(screen.getByRole('button', { name: 'Lưu nguyện vọng khảo sát' }));

    await screen.findByText('Đã lưu danh sách nguyện vọng khảo sát của bạn.');
    expect(submittedPayload).toEqual({
      wishes: [{ courseId: 'c-201', priority: 5, note: 'Ưu tiên ca sáng' }],
    });
  });

  it('StudentAdvisorPage submits chat request and renders bitmaskVerified, policyCompliant, disclaimer, and guardrailWarnings', async () => {
    const user = userEvent.setup();
    let advisorPayload: unknown = null;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/v1/academic/terms') return jsonResponse(TERMS);
      if (url === '/api/v1/courses') return jsonResponse([]);
      if (url === '/api/v1/ai/advisor/chat' && init?.method === 'POST') {
        advisorPayload = JSON.parse(init.body as string);
        return jsonResponse({
          termId: 'term-open',
          summary: 'Đề xuất 1 phương án tối ưu 15 tín chỉ không trùng tiết.',
          recommendedCourseCodes: ['CS201'],
          filteredOutOptionCount: 1,
          fallbackUsed: false,
          guardrailWarnings: ['Không tự động giữ chỗ qua AI.'],
          disclaimer: 'Phương án chỉ mang tính tham khảo.',
          generatedAt: '2026-09-01T08:10:00Z',
          scheduleOptions: [
            {
              optionLabel: 'Phương án A',
              rationale: 'Không trùng lịch buổi sáng.',
              candidateCredits: 4,
              projectedTotalCredits: 15,
              bitmaskVerified: true,
              policyCompliant: true,
              policyNotes: ['Đủ điều kiện tín chỉ tối thiểu'],
              sections: [
                {
                  sectionId: 101,
                  sectionCode: 'CS201-01',
                  courseId: 'c-201',
                  courseCode: 'CS201',
                  courseName: 'Cấu trúc dữ liệu',
                  credits: 4,
                  lecturerId: 'lec-1',
                  estimatedAvailableSeats: 10,
                  maxCapacity: 40,
                  schedules: [
                    {
                      dayOfWeek: 2,
                      startPeriod: 1,
                      periodCount: 3,
                      weeksMask: '1'.repeat(20),
                      roomCode: 'H1-201',
                    },
                  ],
                },
              ],
            },
          ],
        });
      }
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AuthProvider>
          <StudentAdvisorPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Nhờ Trợ lý AI gợi ý lịch/i })).toBeEnabled(),
    );

    await user.click(screen.getByRole('button', { name: /Nhờ Trợ lý AI gợi ý lịch/i }));

    await screen.findByText('Đề xuất 1 phương án tối ưu 15 tín chỉ không trùng tiết.');
    expect(advisorPayload).toMatchObject({ termId: 'term-open', targetCredits: 15 });
    expect(screen.getByText('Đã kiểm chứng Bitmask')).toBeInTheDocument();
    expect(screen.getByText('Đạt quy chế học kỳ')).toBeInTheDocument();
    expect(screen.getByText('Phương án chỉ mang tính tham khảo.')).toBeInTheDocument();
    expect(screen.getByText('Không tự động giữ chỗ qua AI.')).toBeInTheDocument();
    expect(screen.getByText('CS201-01')).toBeInTheDocument();
  });

  it('StudentTimetablePage treats /enrollments/me as authoritative during REGISTRATION_OPEN and excludes stale cached dropped sections', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/v1/academic/terms') return jsonResponse(TERMS);
      if (url === '/api/v1/students/me/timetable?termId=term-open') {
        // Simulates 45s stale Redis cache containing both section 100 (active) and 101 (dropped)
        return jsonResponse([
          {
            id: 'enr-100',
            termId: 'term-open',
            studentId: 'stu-1',
            studentCode: '20240001',
            sectionId: 100,
            sectionCode: 'CS101-01',
            courseId: 'c-101',
            courseCode: 'CS101',
            courseName: 'Nhập môn Lập trình',
            credits: 3,
            actionType: 'REGISTER',
            status: 'CONFIRMED',
            overrideReason: null,
            actedBy: null,
            createdAt: '2026-09-01T07:00:00Z',
          },
          {
            id: 'enr-101',
            termId: 'term-open',
            studentId: 'stu-1',
            studentCode: '20240001',
            sectionId: 101,
            sectionCode: 'CS201-01',
            courseId: 'c-201',
            courseCode: 'CS201',
            courseName: 'Cấu trúc dữ liệu & Giải thuật',
            credits: 4,
            actionType: 'REGISTER',
            status: 'CONFIRMED',
            overrideReason: null,
            actedBy: null,
            createdAt: '2026-09-01T07:05:00Z',
          },
        ]);
      }
      if (url === '/api/v1/enrollments/me?termId=term-open') {
        // Authoritative Hot Path only has section 100 (section 101 was dropped)
        return jsonResponse({
          termId: 'term-open',
          studentId: 'stu-1',
          currentCredits: 3,
          items: [
            {
              sectionId: 100,
              courseId: 'c-101',
              action: 'REGISTER',
              status: 'CONFIRMED',
              lastEventId: 'ev-100',
            },
          ],
        });
      }
      if (url === '/api/v1/sections/100') {
        return jsonResponse({
          ...SECTIONS[0],
          scheduleBitmaskHex: '0'.repeat(640),
          cancelReason: null,
          schedules: [
            {
              dayOfWeek: 1,
              startPeriod: 1,
              periodCount: 2,
              weeksMask: '1'.repeat(20),
              roomCode: 'A101',
            },
          ],
        });
      }
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AuthProvider>
          <StudentTimetablePage />
        </AuthProvider>
      </MemoryRouter>,
    );

    const summaryRegion = await screen.findByRole('region', {
      name: 'Danh sách học phần trong thời khóa biểu',
    });
    await within(summaryRegion).findByText('CS101-01');

    // Dropped section 101 must NOT appear in timetable summary or grid, nor count toward totalCredits
    expect(screen.queryByText('CS201-01')).not.toBeInTheDocument();
    expect(within(summaryRegion).getByText('Số lớp: 1 | Tổng tín chỉ: 3 TC')).toBeInTheDocument();
    expect(within(summaryRegion).getByText('3 TC')).toBeInTheDocument();
  });

  it('StudentTimetablePage falls back to /students/me/timetable when /enrollments/me returns 404 TERM_NOT_FOUND', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/v1/academic/terms') return jsonResponse(TERMS);
      if (url === '/api/v1/enrollments/me?termId=term-open') {
        return problemResponse(404, 'TERM_NOT_FOUND', 'Term not preloaded in hot path');
      }
      if (url === '/api/v1/students/me/timetable?termId=term-open') {
        return jsonResponse([
          {
            id: 'enr-100',
            termId: 'term-open',
            studentId: 'stu-1',
            studentCode: '20240001',
            sectionId: 100,
            sectionCode: 'CS101-01',
            courseId: 'c-101',
            courseCode: 'CS101',
            courseName: 'Nhập môn Lập trình',
            credits: 3,
            actionType: 'REGISTER',
            status: 'CONFIRMED',
            overrideReason: null,
            actedBy: null,
            createdAt: '2026-09-01T07:00:00Z',
          },
        ]);
      }
      if (url === '/api/v1/sections/100') {
        return jsonResponse({
          ...SECTIONS[0],
          scheduleBitmaskHex: '0'.repeat(640),
          cancelReason: null,
          schedules: [
            {
              dayOfWeek: 2,
              startPeriod: 3,
              periodCount: 2,
              weeksMask: '1'.repeat(20),
              roomCode: 'B202',
            },
          ],
        });
      }
      return problemResponse(404, 'RESOURCE_NOT_FOUND', url);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AuthProvider>
          <StudentTimetablePage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByText(/Đang hiển thị thời khóa biểu đã xác nhận từ hệ thống học vụ/i);
    const summaryRegion = screen.getByRole('region', {
      name: 'Danh sách học phần trong thời khóa biểu',
    });
    await within(summaryRegion).findByText('CS101-01');
    expect(within(summaryRegion).getByText('Số lớp: 1 | Tổng tín chỉ: 3 TC')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
