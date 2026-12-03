import React, { StrictMode } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AuthCallbackPage from '@/features/auth/AuthCallbackPage';
import StudentEnrollmentPage from '@/features/student/StudentEnrollmentPage';
import { useApiClient } from '@/shared/api/useApiClient';
import {
  createManagedSseStream,
  parseSseFrame,
  streamSse,
  type SseFrame,
} from '@/shared/api/sseClient';
import { AuthProvider, SESSION_STORAGE_KEY, useAuth } from '@/shared/auth/AuthContext';
import {
  clearPkceExchangeCache,
  computeRefreshDelayMs,
  decodeJwtUser,
  PKCE_STATE_STORAGE_KEY,
  PKCE_VERIFIER_STORAGE_KEY,
} from '@/shared/auth/oidcPkce';
import type { AuthSession } from '@/shared/auth/types';
import { getDemoMode } from '@/shared/lib/env';
import {
  decodeScheduleBitmaskHex,
  encodeScheduleSlotsToHex,
  hasBitmaskConflict,
  SCHEDULE_HEX_LENGTH,
  slotsConflict,
} from '@/shared/lib/scheduleBitmask';
import { WeeklyTimetableGrid } from '@/shared/ui/WeeklyTimetableGrid';

function encodeBase64UrlUtf8Json(obj: Record<string, unknown>): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function makeFakeJwt(claims: Record<string, unknown>): string {
  return `${encodeBase64UrlUtf8Json({ alg: 'RS256', typ: 'JWT' })}.${encodeBase64UrlUtf8Json(claims)}.sig`;
}

function makeStudentSession(overrides: Partial<AuthSession> = {}): AuthSession {
  const nowSec = Math.floor(Date.now() / 1000);
  const accessToken = makeFakeJwt({
    sub: 'sub-student-1',
    preferred_username: 'sv.demo01',
    name: 'Nguyễn Văn An',
    email: 'sv.demo01@unieee.edu.vn',
    realm_access: { roles: ['STUDENT'] },
    student_id: 'stu-1',
    exp: nowSec + 300,
  });
  return {
    accessToken,
    refreshToken: 'rt-initial',
    idToken: 'id-initial',
    expiresAtMs: Date.now() + 300_000,
    user: {
      subject: 'sub-student-1',
      username: 'sv.demo01',
      email: 'sv.demo01@unieee.edu.vn',
      roles: ['STUDENT'],
      studentId: 'stu-1',
      lecturerId: null,
    },
    ...overrides,
  };
}

function createByteChunkedStream(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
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
  extra: Record<string, unknown> = {},
): Response {
  return new Response(
    JSON.stringify({
      type: `urn:unieee:error:${errorCode}`,
      title: errorCode,
      status,
      detail,
      instance: '/api/v1/enrollments/register',
      errorCode,
      ...extra,
    }),
    {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );
}

describe('Gate 2 Empirical Challenger Probes', () => {
  beforeEach(() => {
    sessionStorage.clear();
    clearPkceExchangeCache();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    delete window.__UNIEEE_CONFIG__;
    clearPkceExchangeCache();
    sessionStorage.clear();
  });

  describe('1. OIDC PKCE & Concurrency Edge Cases', () => {
    it('deduplicates concurrent refreshSession() and multiple 401 retries into a single token request', async () => {
      const initialSession = makeStudentSession();
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(initialSession));

      const refreshedJwt = makeFakeJwt({
        sub: 'sub-student-1',
        preferred_username: 'sv.demo01',
        realm_access: { roles: ['STUDENT'] },
        student_id: 'stu-1',
        exp: Math.floor(Date.now() / 1000) + 600,
      });

      let tokenCalls = 0;
      let resolveToken!: (res: Response) => void;
      const tokenPromise = new Promise<Response>((resolve) => {
        resolveToken = resolve;
      });

      const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/protocol/openid-connect/token')) {
          tokenCalls += 1;
          return tokenPromise;
        }
        const headers = init?.headers as Headers | undefined;
        const auth = headers?.get('Authorization');
        if (auth === `Bearer ${refreshedJwt}`) {
          return jsonResponse({ ok: true, path: url });
        }
        return problemResponse(401, 'TOKEN_EXPIRED', 'Token expired');
      });
      vi.stubGlobal('fetch', fetchMock);

      let latestApi!: ReturnType<typeof useApiClient>;
      let latestAuth!: ReturnType<typeof useAuth>;

      function Probe() {
        latestApi = useApiClient();
        latestAuth = useAuth();
        return null;
      }

      render(
        React.createElement(AuthProvider, null, React.createElement(Probe)),
      );

      let r1!: Promise<{ ok: boolean; path: string }>;
      let r2!: Promise<{ ok: boolean; path: string }>;
      let r3!: Promise<AuthSession | null>;

      await act(async () => {
        r1 = latestApi.request('/api/v1/one');
        r2 = latestApi.request('/api/v1/two');
        r3 = latestAuth.refreshSession();
      });

      await waitFor(() => {
        expect(tokenCalls).toBe(1);
      });

      resolveToken(
        jsonResponse({
          access_token: refreshedJwt,
          refresh_token: 'rt-rotated',
          expires_in: 600,
          token_type: 'Bearer',
        }),
      );

      const [res1, res2, res3] = await Promise.all([r1, r2, r3]);
      expect(tokenCalls).toBe(1);
      expect(res1.ok).toBe(true);
      expect(res2.ok).toBe(true);
      expect(res3?.accessToken).toBe(refreshedJwt);
    });

    it('handles React 19 <StrictMode> double mount on /oidc/callback with a single token exchange', async () => {
      sessionStorage.setItem(PKCE_STATE_STORAGE_KEY, 'strict-state');
      sessionStorage.setItem(PKCE_VERIFIER_STORAGE_KEY, 'strict-verifier');

      const studentJwt = makeFakeJwt({
        sub: 'sub-1',
        preferred_username: 'sv.demo01',
        name: 'Nguyễn Văn An',
        realm_access: { roles: ['STUDENT'] },
        student_id: 'stu-1',
        exp: Math.floor(Date.now() / 1000) + 300,
      });

      const fetchMock = vi.fn().mockResolvedValue(
        jsonResponse({
          access_token: studentJwt,
          refresh_token: 'rt-1',
          id_token: 'id-1',
          expires_in: 300,
          token_type: 'Bearer',
        }),
      );
      vi.stubGlobal('fetch', fetchMock);

      render(
        React.createElement(
          StrictMode,
          null,
          React.createElement(
            MemoryRouter,
            { initialEntries: ['/oidc/callback?code=strict-code&state=strict-state'] },
            React.createElement(
              AuthProvider,
              null,
              React.createElement(
                Routes,
                null,
                React.createElement(Route, {
                  path: '/oidc/callback',
                  element: React.createElement(AuthCallbackPage),
                }),
                React.createElement(Route, {
                  path: '/student',
                  element: React.createElement('div', { 'data-testid': 'student-home' }, 'Student Home'),
                }),
              ),
            ),
          ),
        ),
      );

      await waitFor(() => {
        expect(screen.getByTestId('student-home')).toBeInTheDocument();
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem(PKCE_STATE_STORAGE_KEY)).toBeNull();
      expect(sessionStorage.getItem(PKCE_VERIFIER_STORAGE_KEY)).toBeNull();
    });

    it('handles ?error=access_denied, missing code, and empty error_description on /oidc/callback', async () => {
      const renderCallback = (url: string) =>
        render(
          React.createElement(
            MemoryRouter,
            { initialEntries: [url] },
            React.createElement(
              AuthProvider,
              null,
              React.createElement(
                Routes,
                null,
                React.createElement(Route, {
                  path: '/oidc/callback',
                  element: React.createElement(AuthCallbackPage),
                }),
                React.createElement(Route, {
                  path: '/login',
                  element: React.createElement('div', null, 'Login'),
                }),
              ),
            ),
          ),
        );

      const view1 = renderCallback('/oidc/callback?error=access_denied');
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent('access_denied');
      });
      view1.unmount();

      const view2 = renderCallback('/oidc/callback?state=only-state');
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent('Thiếu mã xác thực');
      });
      view2.unmount();

      // Empty error_description alongside error=access_denied should still surface access_denied!
      renderCallback('/oidc/callback?error=access_denied&error_description=');
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent('access_denied');
      });
    });

    it('enforces computeRefreshDelayMs boundaries (0, negative, <5s, random 0 & 0.999999, NaN)', () => {
      expect(computeRefreshDelayMs(0, () => 0)).toBe(5_000);
      expect(computeRefreshDelayMs(-120, () => 0.5)).toBe(5_000);
      expect(computeRefreshDelayMs(4, () => 0.999999)).toBe(5_000);
      expect(computeRefreshDelayMs(100, () => 0)).toBe(70_000);
      expect(computeRefreshDelayMs(100, () => 0.999999)).toBe(84_999);
      const nanDelay = computeRefreshDelayMs(Number.NaN, () => 0.5);
      expect(Number.isFinite(nanDelay)).toBe(true);
      expect(nanDelay).toBe(5_000);
    });

    it('decodes multi-byte UTF-8 Vietnamese claims in JWT payload without mojibake', () => {
      const vietnameseName = 'Nguyễn Minh Tuấn — Trần Thị Bình — Đặng Quốc Bảo';
      const jwt = makeFakeJwt({
        sub: 'kc-sub-vi',
        preferred_username: 'sv.nguyễn',
        name: vietnameseName,
        email: 'sv.demo01@unieee.edu.vn',
        realm_access: { roles: ['STUDENT'] },
        student_id: 'stu-vi-1',
      });

      const user = decodeJwtUser(jwt);
      expect(user.username).toBe('sv.nguyễn');
      expect(user.roles).toEqual(['STUDENT']);
      expect(user.studentId).toBe('stu-vi-1');
    });
  });

  describe('2. Schedule Bitmask Differential Check vs ScheduleBitmask.java', () => {
    it('matches Java ScheduleBitmask bit-for-bit at Sunday Period 16, Day 4/5 hi-lo boundary, and Week 20', () => {
      // Day 7 (Chủ nhật), Period 16 -> bit = (7-1)*16 + (16-1) = 111 -> hi = 1n << 47n = 0x0000800000000000, lo = 0
      const sunP16W20 = encodeScheduleSlotsToHex([
        { dayOfWeek: 7, startPeriod: 16, periodCount: 1, weeksMask: '0'.repeat(19) + '1' },
      ]);
      expect(sunP16W20).toHaveLength(SCHEDULE_HEX_LENGTH);
      expect(sunP16W20.slice(0, 19 * 32)).toBe('0'.repeat(19 * 32));
      expect(sunP16W20.slice(19 * 32)).toBe('0000800000000000' + '0000000000000000');

      const decodedSun = decodeScheduleBitmaskHex(sunP16W20);
      expect(decodedSun[19]).toBe(1n << 111n);

      // Day 4 (Thứ 5), Period 16 -> bit = 3*16 + 15 = 63 -> lo = 0x8000000000000000, hi = 0
      // Day 5 (Thứ 6), Period 1 -> bit = 4*16 + 0 = 64 -> hi = 0x0000000000000001, lo = 0
      const boundaryHex = encodeScheduleSlotsToHex([
        { dayOfWeek: 4, startPeriod: 16, periodCount: 1, weeksMask: '1' + '0'.repeat(19) },
        { dayOfWeek: 5, startPeriod: 1, periodCount: 1, weeksMask: '1' + '0'.repeat(19) },
      ]);
      expect(boundaryHex.slice(0, 32)).toBe('0000000000000001' + '8000000000000000');
      expect(hasBitmaskConflict(sunP16W20, boundaryHex)).toBe(false);

      // Same slot on Week 20 conflicts
      const sunP16All = encodeScheduleSlotsToHex([
        { dayOfWeek: 7, startPeriod: 16, periodCount: 1, weeksMask: '1'.repeat(20) },
      ]);
      expect(hasBitmaskConflict(sunP16W20, sunP16All)).toBe(true);
      expect(
        slotsConflict(
          [{ dayOfWeek: 7, startPeriod: 16, periodCount: 1, weeksMask: '0'.repeat(19) + '1' }],
          [{ dayOfWeek: 7, startPeriod: 16, periodCount: 1, weeksMask: '1'.repeat(20) }],
          20,
        ),
      ).toBe(true);
      expect(
        slotsConflict(
          [{ dayOfWeek: 7, startPeriod: 16, periodCount: 1, weeksMask: '0'.repeat(19) + '1' }],
          [{ dayOfWeek: 7, startPeriod: 16, periodCount: 1, weeksMask: '1'.repeat(20) }],
          19,
        ),
      ).toBe(false);
    });

    it('renders consistent table cells in WeeklyTimetableGrid when one entry has two slots at same day/period in different weeks', () => {
      const { container } = render(
        React.createElement(WeeklyTimetableGrid, {
          entries: [
            {
              id: 'sec-multi-room',
              courseCode: 'CS201',
              courseName: 'Cấu trúc dữ liệu',
              sectionCode: 'CS201-01',
              slots: [
                {
                  dayOfWeek: 1,
                  startPeriod: 1,
                  periodCount: 3,
                  weeksMask: '10101010101010101010',
                  roomCode: 'A101',
                },
                {
                  dayOfWeek: 1,
                  startPeriod: 1,
                  periodCount: 3,
                  weeksMask: '01010101010101010101',
                  roomCode: 'B202',
                },
              ],
            },
          ],
        }),
      );

      // Every row in tbody must have 8 columns (1 period label + 7 day cells or spanned cells)
      const rows = Array.from(container.querySelectorAll('tbody tr'));
      expect(rows).toHaveLength(16);
      // Period 1..3 should all be visually covered (either by rowSpan=3 or by separate cells per row)
      const row1Cells = rows[0].querySelectorAll('td');
      const row2Cells = rows[1].querySelectorAll('td');
      const row1MondayCell = row1Cells[1];
      const row1Span = Number.parseInt(row1MondayCell.getAttribute('rowspan') ?? '1', 10);
      // If row 1 has rowSpan=1, row 2 must have 8 cells (including Monday Tiết 2); if rowSpan=3, row 2 has 7 cells.
      if (row1Span === 1) {
        expect(row2Cells).toHaveLength(8);
      } else {
        expect(row1Span).toBe(3);
        expect(row2Cells).toHaveLength(7);
      }
    });
  });

  describe('3. SSE Stream & Hot Path Edge Cases', () => {
    it('decodes multi-byte UTF-8 JSON split mid-codepoint across ReadableStream chunks and supports CRLF + multiline data + comments', async () => {
      const rawText = [
        ': keep-alive\r\n\r\n',
        'event: enrollment_reverted\r\n',
        'id: ev-utf8-1\r\n',
        'retry: 2500\r\n',
        'data: {"eventId":"ev-utf8-1","termId":"t1","sectionId":101,"courseId":"c1",\r\n',
        'data: "studentId":"s1","action":"REGISTER","status":"REVERTED",\r\n',
        'data: "reasonCode":"TUITION_DEBT_EXCEEDED",\r\n',
        'data: "reasonDetail":"Sinh viên Nguyễn Văn An — Đặng Thị Bình chưa hoàn tất học phí",\r\n',
        'data: "revertedAt":"2026-09-01T08:00:00Z"}\r\n\r\n',
      ].join('');

      const allBytes = new TextEncoder().encode(rawText);
      // Slice into 5-byte chunks so multi-byte Vietnamese UTF-8 characters are split across chunk boundaries
      const byteChunks: Uint8Array[] = [];
      for (let i = 0; i < allBytes.length; i += 5) {
        byteChunks.push(allBytes.slice(i, i + 5));
      }

      const fetchMock = vi.fn().mockResolvedValue(
        new Response(createByteChunkedStream(byteChunks), { status: 200 }),
      );
      vi.stubGlobal('fetch', fetchMock);

      const frames: SseFrame[] = [];
      const controller = new AbortController();
      await streamSse({
        path: '/api/v1/sse/me?termId=t1',
        token: 'tok',
        signal: controller.signal,
        onEvent: (f) => frames.push(f),
      });

      expect(frames).toHaveLength(1);
      const parsed = parseSseFrame(frames[0]);
      expect(parsed?.event).toBe('enrollment_reverted');
      expect(parsed?.retry).toBe(2500);
      expect(parsed?.payload).toMatchObject({
        reasonCode: 'TUITION_DEBT_EXCEEDED',
        reasonDetail: 'Sinh viên Nguyễn Văn An — Đặng Thị Bình chưa hoàn tất học phí',
      });
    });

    it('cleans up all timers and stops reconnect loops immediately on close()', async () => {
      vi.useFakeTimers();

      const fetchMock = vi.fn().mockRejectedValue(new TypeError('network down'));
      vi.stubGlobal('fetch', fetchMock);

      const statuses: string[] = [];
      const stream = createManagedSseStream({
        buildPath: () => '/api/v1/sse/sections?termId=t1',
        getToken: async () => 'tok-1',
        baseBackoffMs: 5_000,
        maxBackoffMs: 30_000,
        randomFn: () => 0.5,
        onFrame: () => {},
        onStatusChange: (s) => statuses.push(s),
        onResyncNeeded: () => {},
      });

      stream.start();
      // Let first fetch fail and enter sleepWithAbort backoff timer
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(statuses).toContain('reconnecting');
      expect(vi.getTimerCount()).toBe(1);

      stream.close();
      expect(stream.getStatus()).toBe('closed');
      expect(vi.getTimerCount()).toBe(0);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('does not overwrite CONFIRMED/REVERTED SSE outcome with stale 202 RESERVED response when SSE arrives before HTTP resolves', async () => {
      const session = makeStudentSession();
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));

      let meStreamController!: ReadableStreamDefaultController<Uint8Array>;
      const sseControllers: ReadableStreamDefaultController<Uint8Array>[] = [];
      const makeSseResponse = (kind: 'sections' | 'personal') => {
        const stream = new ReadableStream<Uint8Array>({
          start(c) {
            sseControllers.push(c);
            if (kind === 'personal') {
              meStreamController = c;
            }
            c.enqueue(
              new TextEncoder().encode(
                `event: connected\ndata: {"connectionId":"c-${sseControllers.length}","streamKind":"${kind}","retryMs":1000,"maxAgeSecs":300,"serverTime":"2026-09-01T08:00:00Z"}\n\n`,
              ),
            );
          },
        });
        return new Response(stream, { status: 200 });
      };

      let resolveRegister!: (res: Response) => void;
      const pendingRegister = new Promise<Response>((resolve) => {
        resolveRegister = resolve;
      });

      let enrollmentStateOnServer: 'EMPTY' | 'CONFIRMED' = 'EMPTY';

      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/v1/students/me') {
          return jsonResponse({
            id: 'stu-1',
            studentCode: '2024001',
            keycloakSub: 'sub-student-1',
            fullName: 'Nguyễn Văn An',
            email: 'sv.demo01@unieee.edu.vn',
            cohortCode: 'K65',
            facultyCode: 'FIT',
            majorCode: 'SE',
            curriculumCode: 'SE-K65',
            cumulativeGpa: 3.5,
            earnedCredits: 60,
            academicStatus: 'ACTIVE',
            tuitionDebt: 0,
            tuitionExempt: false,
            enrollmentBlocked: false,
            eligibleForRegistration: true,
          });
        }
        if (url === '/api/v1/academic/terms') {
          return jsonResponse([
            {
              id: 'term-1',
              code: '2026-1',
              name: 'HK1 2026',
              startDate: '2026-09-01',
              endDate: '2026-12-31',
              status: 'REGISTRATION_OPEN',
            },
          ]);
        }
        if (url === '/api/v1/students/me/results') {
          return jsonResponse([]);
        }
        if (url.startsWith('/api/v1/policies/terms/')) {
          return problemResponse(404, 'ACTIVE_POLICY_NOT_FOUND', 'No active policy');
        }
        if (url.startsWith('/api/v1/sections?')) {
          return jsonResponse([
            {
              id: 101,
              termId: 'term-1',
              courseId: 'course-1',
              courseCode: 'CS201',
              courseName: 'Cấu trúc dữ liệu',
              credits: 3,
              lecturerId: null,
              sectionCode: 'CS201-01',
              minCapacity: 10,
              maxCapacity: 50,
              enrolledCount: 10,
              availableSeats: 40,
              status: 'OPEN',
            },
          ]);
        }
        if (url.startsWith('/api/v1/enrollments/seats')) {
          return jsonResponse([
            { sectionId: 101, availableSeats: 40, maxCapacity: 50, status: 'OPEN' },
          ]);
        }
        if (url.startsWith('/api/v1/enrollments/me')) {
          return jsonResponse({
            termId: 'term-1',
            studentId: 'stu-1',
            currentCredits: enrollmentStateOnServer === 'CONFIRMED' ? 3 : 0,
            items:
              enrollmentStateOnServer === 'CONFIRMED'
                ? [
                    {
                      sectionId: 101,
                      courseId: 'course-1',
                      action: 'REGISTER',
                      status: 'CONFIRMED',
                      lastEventId: 'ev-race-1',
                    },
                  ]
                : [],
          });
        }
        if (url.startsWith('/api/v1/sections/101')) {
          return jsonResponse({
            id: 101,
            termId: 'term-1',
            courseId: 'course-1',
            courseCode: 'CS201',
            courseName: 'Cấu trúc dữ liệu',
            credits: 3,
            lecturerId: null,
            sectionCode: 'CS201-01',
            minCapacity: 10,
            maxCapacity: 50,
            enrolledCount: 10,
            availableSeats: 40,
            status: 'OPEN',
            cancelReason: null,
            scheduleBitmaskHex: '0'.repeat(640),
            schedules: [],
          });
        }
        if (url.startsWith('/api/v1/sse/sections')) {
          return makeSseResponse('sections');
        }
        if (url.startsWith('/api/v1/sse/me')) {
          return makeSseResponse('personal');
        }
        if (url === '/api/v1/enrollments/register') {
          return pendingRegister;
        }
        return jsonResponse({});
      });
      vi.stubGlobal('fetch', fetchMock);

      const user = userEvent.setup();
      render(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(AuthProvider, null, React.createElement(StudentEnrollmentPage)),
        ),
      );

      const registerBtn = await screen.findByRole('button', { name: 'Đăng ký' });
      await user.click(registerBtn);

      // SSE enrollment_confirmed arrives BEFORE POST /register 202 response returns
      enrollmentStateOnServer = 'CONFIRMED';
      await act(async () => {
        meStreamController.enqueue(
          new TextEncoder().encode(
            'event: enrollment_confirmed\ndata: {"eventId":"ev-race-1","termId":"term-1","sectionId":101,"studentId":"stu-1","status":"CONFIRMED","availableSeats":39,"maxCapacity":50,"confirmedAt":"2026-09-01T08:00:01Z"}\n\n',
          ),
        );
      });

      await waitFor(() => {
        expect(screen.getByText('Đã xác nhận')).toBeInTheDocument();
      });

      // Now POST /register 202 RESERVED resolves late
      await act(async () => {
        resolveRegister(
          jsonResponse(
            {
              eventId: 'ev-race-1',
              termId: 'term-1',
              studentId: 'stu-1',
              sectionId: 101,
              courseId: 'course-1',
              action: 'REGISTER',
              status: 'RESERVED',
              availableSeats: 39,
              maxCapacity: 50,
              engineEpoch: 1,
              acceptedAt: '2026-09-01T08:00:00Z',
            },
            202,
          ),
        );
      });

      // Must remain CONFIRMED ('Đã xác nhận'), NOT revert to RESERVED ('Đang giữ chỗ')!
      expect(screen.getByText('Đã xác nhận')).toBeInTheDocument();
      expect(screen.queryByText('Đang giữ chỗ')).not.toBeInTheDocument();

      for (const c of sseControllers) {
        try {
          c.close();
        } catch {
          // ignore
        }
      }
    });

    it('opens sections and personal SSE streams only once after Stage 2 sections load (no premature empty-sectionIds churn)', async () => {
      const session = makeStudentSession();
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));

      const ssePaths: string[] = [];
      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/v1/students/me') {
          return jsonResponse({
            id: 'stu-1',
            studentCode: '2024001',
            keycloakSub: 'sub-student-1',
            fullName: 'Nguyễn Văn An',
            email: 'sv.demo01@unieee.edu.vn',
            cohortCode: 'K65',
            facultyCode: 'FIT',
            majorCode: 'SE',
            curriculumCode: 'SE-K65',
            cumulativeGpa: 3.5,
            earnedCredits: 60,
            academicStatus: 'ACTIVE',
            tuitionDebt: 0,
            tuitionExempt: false,
            enrollmentBlocked: false,
            eligibleForRegistration: true,
          });
        }
        if (url === '/api/v1/academic/terms') {
          return jsonResponse([
            {
              id: 'term-1',
              code: '2026-1',
              name: 'HK1 2026',
              startDate: '2026-09-01',
              endDate: '2026-12-31',
              status: 'REGISTRATION_OPEN',
            },
          ]);
        }
        if (url === '/api/v1/students/me/results') {
          return jsonResponse([]);
        }
        if (url.startsWith('/api/v1/policies/terms/')) {
          return problemResponse(404, 'ACTIVE_POLICY_NOT_FOUND', 'No policy');
        }
        if (url.startsWith('/api/v1/sections?')) {
          return jsonResponse([
            {
              id: 101,
              termId: 'term-1',
              courseId: 'course-1',
              courseCode: 'CS201',
              courseName: 'Cấu trúc dữ liệu',
              credits: 3,
              lecturerId: null,
              sectionCode: 'CS201-01',
              minCapacity: 10,
              maxCapacity: 50,
              enrolledCount: 10,
              availableSeats: 40,
              status: 'OPEN',
            },
          ]);
        }
        if (url.startsWith('/api/v1/enrollments/seats')) {
          return jsonResponse([
            { sectionId: 101, availableSeats: 40, maxCapacity: 50, status: 'OPEN' },
          ]);
        }
        if (url.startsWith('/api/v1/enrollments/me')) {
          return jsonResponse({ termId: 'term-1', studentId: 'stu-1', currentCredits: 0, items: [] });
        }
        if (url.startsWith('/api/v1/sse/')) {
          ssePaths.push(url);
          const streamKind = url.includes('/sse/me') ? 'personal' : 'sections';
          return new Response(
            new ReadableStream<Uint8Array>({
              start(c) {
                c.enqueue(
                  new TextEncoder().encode(
                    `event: connected\ndata: {"connectionId":"c-1","streamKind":"${streamKind}","retryMs":1000,"maxAgeSecs":300,"serverTime":"2026-09-01T08:00:00Z"}\n\n`,
                  ),
                );
              },
            }),
            { status: 200 },
          );
        }
        return jsonResponse({});
      });
      vi.stubGlobal('fetch', fetchMock);

      render(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(AuthProvider, null, React.createElement(StudentEnrollmentPage)),
        ),
      );

      await screen.findByText('CS201-01');
      await waitFor(() => {
        expect(screen.getAllByText('Trực tiếp (SSE)')).toHaveLength(2);
      });

      expect(ssePaths).toHaveLength(2);
      expect(ssePaths.some((p) => p.includes('sectionIds=101'))).toBe(true);
    });

    it('handles 409, 422, 503 GATE_CLOSED (non-degraded), and 503 ENGINE_NOT_READY (degraded) on register', async () => {
      const session = makeStudentSession();
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));

      const registerResponses = [
        problemResponse(409, 'SECTION_FULL', 'Section full'),
        problemResponse(422, 'TUITION_DEBT_EXCEEDED', 'Debt exceeded'),
        problemResponse(503, 'GATE_CLOSED', 'Gate closed'),
      ];

      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/v1/students/me') {
          return jsonResponse({
            id: 'stu-1',
            studentCode: '2024001',
            keycloakSub: 'sub-student-1',
            fullName: 'Nguyễn Văn An',
            email: 'sv.demo01@unieee.edu.vn',
            cohortCode: 'K65',
            facultyCode: 'FIT',
            majorCode: 'SE',
            curriculumCode: 'SE-K65',
            cumulativeGpa: 3.5,
            earnedCredits: 60,
            academicStatus: 'ACTIVE',
            tuitionDebt: 0,
            tuitionExempt: false,
            enrollmentBlocked: false,
            eligibleForRegistration: true,
          });
        }
        if (url === '/api/v1/academic/terms') {
          return jsonResponse([
            {
              id: 'term-1',
              code: '2026-1',
              name: 'HK1 2026',
              startDate: '2026-09-01',
              endDate: '2026-12-31',
              status: 'REGISTRATION_OPEN',
            },
          ]);
        }
        if (url === '/api/v1/students/me/results') {
          return jsonResponse([]);
        }
        if (url.startsWith('/api/v1/policies/terms/')) {
          return problemResponse(404, 'ACTIVE_POLICY_NOT_FOUND', 'No policy');
        }
        if (url.startsWith('/api/v1/sections?')) {
          return jsonResponse([
            {
              id: 101,
              termId: 'term-1',
              courseId: 'course-1',
              courseCode: 'CS201',
              courseName: 'Cấu trúc dữ liệu',
              credits: 3,
              lecturerId: null,
              sectionCode: 'CS201-01',
              minCapacity: 10,
              maxCapacity: 50,
              enrolledCount: 10,
              availableSeats: 40,
              status: 'OPEN',
            },
          ]);
        }
        if (url.startsWith('/api/v1/enrollments/seats')) {
          return jsonResponse([
            { sectionId: 101, availableSeats: 40, maxCapacity: 50, status: 'OPEN' },
          ]);
        }
        if (url.startsWith('/api/v1/enrollments/me')) {
          return jsonResponse({ termId: 'term-1', studentId: 'stu-1', currentCredits: 0, items: [] });
        }
        if (url.startsWith('/api/v1/sse/')) {
          return new Response(new ReadableStream({ start() {} }), { status: 200 });
        }
        if (url === '/api/v1/enrollments/register') {
          return registerResponses.shift() ?? problemResponse(503, 'ENGINE_NOT_READY', 'Not ready');
        }
        return jsonResponse({});
      });
      vi.stubGlobal('fetch', fetchMock);

      const user = userEvent.setup();
      render(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(AuthProvider, null, React.createElement(StudentEnrollmentPage)),
        ),
      );

      const registerBtn = await screen.findByRole('button', { name: 'Đăng ký' });
      await user.click(registerBtn);
      await waitFor(() => {
        expect(screen.getByText('Lớp học phần đã đủ sĩ số.')).toBeInTheDocument();
      });

      await user.click(registerBtn);
      await waitFor(() => {
        expect(
          screen.getByText('Công nợ học phí vượt quá ngưỡng cho phép của quy chế hiện hành.'),
        ).toBeInTheDocument();
      });

      await user.click(registerBtn);
      await waitFor(() => {
        expect(
          screen.getByText('Cổng đăng ký trực tuyến hiện đang đóng hoặc tạm dừng.'),
        ).toBeInTheDocument();
      });
      // GATE_CLOSED should NOT mark Hot Path as crashed/degraded
      expect(screen.queryByText(/tạm thời gián đoạn \(502\/503\)/)).not.toBeInTheDocument();
      expect(registerBtn).toBeDisabled();
    });
  });

  describe('4. Demo Mode & Runtime Config Edge Cases', () => {
    it('resolves getDemoMode() across window.__UNIEEE_CONFIG__ and VITE_DEMO_MODE combinations', () => {
      vi.stubEnv('VITE_DEMO_MODE', '');
      window.__UNIEEE_CONFIG__ = { demoMode: false };
      expect(getDemoMode()).toBe(false);

      window.__UNIEEE_CONFIG__ = { demoMode: true };
      expect(getDemoMode()).toBe(true);

      vi.stubEnv('VITE_DEMO_MODE', 'false');
      expect(getDemoMode()).toBe(false);

      vi.stubEnv('VITE_DEMO_MODE', 'true');
      window.__UNIEEE_CONFIG__ = { demoMode: false };
      expect(getDemoMode()).toBe(true);
    });
  });
});
