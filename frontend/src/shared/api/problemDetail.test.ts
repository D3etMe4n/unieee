import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '@/shared/api/httpClient';
import {
  ApiProblemError,
  formatProblemMessage,
  isProblemDetail,
  PROBLEM_ERROR_MESSAGES_VI,
  type ProblemDetail,
} from '@/shared/api/problemDetail';

describe('problemDetail & httpClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('formatProblemMessage', () => {
    it('maps Hot Path, Auth, and Warm Path error codes to Vietnamese messages', () => {
      const codes = [
        'SECTION_FULL',
        'TUITION_DEBT_EXCEEDED',
        'SCHEDULE_CONFLICT',
        'GATE_CLOSED',
        'TOKEN_EXPIRED',
        'SECTION_ROSTER_FORBIDDEN',
        'SURVEY_CAMPAIGN_CLOSED',
        'REGISTRATION_GATE_OPEN',
        'ACADEMIC_TERM_ALREADY_EXISTS',
        'INVALID_TERM_STATUS_TRANSITION',
        'FACULTY_NOT_FOUND',
        'FACULTY_ALREADY_EXISTS',
        'MAJOR_NOT_FOUND',
        'MAJOR_ALREADY_EXISTS',
        'CURRICULUM_NOT_FOUND',
        'CURRICULUM_ALREADY_EXISTS',
        'CURRICULUM_COURSE_DUPLICATE',
        'COURSE_CODE_EXISTS',
        'PREREQUISITE_NOT_FOUND',
        'PREREQUISITE_ALREADY_EXISTS',
        'PREREQUISITE_CYCLE_DETECTED',
        'SECTION_CODE_EXISTS',
        'LECTURER_SCHEDULE_CONFLICT',
        'CAPACITY_BELOW_ENROLLED',
        'INVALID_SECTION_TRANSITION',
        'ALREADY_CANCELLED',
        'SECTION_HAS_ENROLLED_STUDENTS',
        'SECTION_NOT_READY_TO_PUBLISH',
        'LECTURER_CODE_EXISTS',
        'LECTURER_EMAIL_EXISTS',
        'STUDENT_CODE_EXISTS',
        'STUDENT_EMAIL_EXISTS',
        'KEYCLOAK_USER_ALREADY_EXISTS',
        'KEYCLOAK_USER_NOT_FOUND',
        'KEYCLOAK_PROVISIONING_FAILED',
        'ENROLLMENT_POLICY_NOT_FOUND',
        'POLICY_CODE_EXISTS',
        'POLICY_SNAPSHOT_NOT_FOUND',
        'REGISTRATION_WINDOW_NOT_FOUND',
        'INVALID_WINDOW_STATE',
        'CROSS_TERM_TRANSFER',
        'SAME_SECTION_TRANSFER',
        'SECTION_TERM_MISMATCH',
        'INVALID_TERM_DATES',
        'EMPTY_SCHEDULES',
        'SELF_OVERLAPPING_SCHEDULES',
        'CANCEL_REASON_REQUIRED',
        'NEGATIVE_TUITION_DEBT',
        'TERMINAL_STUDENT_STATUS',
        'LECTURER_RESIGNED',
      ] as const;

      for (const code of codes) {
        const err = new ApiProblemError({
          type: `urn:unieee:error:${code}`,
          title: 'Error',
          status: 422,
          detail: 'raw detail',
          instance: '/api/v1/test',
          errorCode: code,
        });
        const formatted = formatProblemMessage(err);
        expect(formatted.errorCode).toBe(code);
        expect(formatted.message).toBe(PROBLEM_ERROR_MESSAGES_VI[code]);
      }
    });

    it('appends Retry-After seconds for RATE_LIMIT_EXCEEDED and AI_ADVISOR_RATE_LIMITED', () => {
      const rateLimitErr = new ApiProblemError(
        {
          type: 'urn:unieee:error:RATE_LIMIT_EXCEEDED',
          title: 'Too Many Requests',
          status: 429,
          detail: 'Slow down',
          instance: '/api/v1/enrollments/register',
          errorCode: 'RATE_LIMIT_EXCEEDED',
        },
        12,
      );
      const formatted = formatProblemMessage(rateLimitErr);
      expect(formatted.retryAfterSeconds).toBe(12);
      expect(formatted.message).toContain('Vui lòng thử lại sau 12 giây.');

      const aiLimitErr = new ApiProblemError(
        {
          type: 'urn:unieee:error:AI_ADVISOR_RATE_LIMITED',
          title: 'Too Many Requests',
          status: 429,
          detail: 'AI quota',
          instance: '/api/v1/ai/advisor/chat',
          errorCode: 'AI_ADVISOR_RATE_LIMITED',
        },
        30,
      );
      expect(formatProblemMessage(aiLimitErr).message).toContain('Vui lòng thử lại sau 30 giây.');
    });

    it('falls back cleanly for unknown error codes and network TypeErrors', () => {
      const unknownProblem: ProblemDetail = {
        type: 'urn:unieee:error:SOMETHING_NEW',
        title: 'Conflict',
        status: 409,
        detail: 'Seat version mismatch',
        instance: '/api/v1/sections',
        errorCode: 'SOMETHING_NEW',
      };
      expect(isProblemDetail(unknownProblem)).toBe(true);
      expect(isProblemDetail({ foo: 'bar' })).toBe(false);

      const formattedUnknown = formatProblemMessage(unknownProblem);
      expect(formattedUnknown.title).toBe('Xung đột trạng thái');
      expect(formattedUnknown.message).toContain('Seat version mismatch');

      const networkFormatted = formatProblemMessage(new TypeError('Failed to fetch'));
      expect(networkFormatted.errorCode).toBe('NETWORK_ERROR');
      expect(networkFormatted.message).toBe(
        'Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng và thử lại.',
      );
    });
  });

  describe('apiRequest', () => {
    it('parses application/problem+json and extracts Retry-After header', async () => {
      const problemBody: ProblemDetail = {
        type: 'urn:unieee:error:RATE_LIMIT_EXCEEDED',
        title: 'Too Many Requests',
        status: 429,
        detail: 'Too many requests',
        instance: '/api/v1/enrollments/register',
        errorCode: 'RATE_LIMIT_EXCEEDED',
      };

      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify(problemBody), {
          status: 429,
          headers: {
            'Content-Type': 'application/problem+json',
            'Retry-After': '15',
          },
        }),
      );
      vi.stubGlobal('fetch', fetchMock);

      let caught: unknown;
      try {
        await apiRequest('/api/v1/enrollments/register', {
          method: 'POST',
          token: 'tok-1',
          idempotencyKey: 'idem-1',
          body: { sectionId: 10 },
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(ApiProblemError);
      const apiErr = caught as ApiProblemError;
      expect(apiErr.problem.errorCode).toBe('RATE_LIMIT_EXCEEDED');
      expect(apiErr.retryAfterSeconds).toBe(15);

      const headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Headers;
      expect(headers.get('Authorization')).toBe('Bearer tok-1');
      expect(headers.get('Idempotency-Key')).toBe('idem-1');
      expect(headers.get('Content-Type')).toBe('application/json');
      expect(headers.get('Accept')).toBe('application/json, application/problem+json');
    });

    it('refreshes token once on 401 and retries the request', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              type: 'urn:unieee:error:TOKEN_EXPIRED',
              title: 'Unauthorized',
              status: 401,
              detail: 'Token expired',
              instance: '/api/v1/students/me',
              errorCode: 'TOKEN_EXPIRED',
            }),
            { status: 401, headers: { 'Content-Type': 'application/problem+json' } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ studentCode: 'SV001' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      vi.stubGlobal('fetch', fetchMock);

      const onUnauthorizedRefresh = vi.fn().mockResolvedValue('fresh-token');
      const result = await apiRequest<{ studentCode: string }>('/api/v1/students/me', {
        token: 'stale-token',
        onUnauthorizedRefresh,
      });

      expect(result).toEqual({ studentCode: 'SV001' });
      expect(onUnauthorizedRefresh).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      const firstHeaders = (fetchMock.mock.calls[0][1] as RequestInit).headers as Headers;
      const retryHeaders = (fetchMock.mock.calls[1][1] as RequestInit).headers as Headers;
      expect(firstHeaders.get('Authorization')).toBe('Bearer stale-token');
      expect(retryHeaders.get('Authorization')).toBe('Bearer fresh-token');
    });

    it('handles 204 No Content and throws synthetic ProblemDetail on non-JSON error', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 204 }))
        .mockResolvedValueOnce(new Response('Bad Gateway', { status: 502, statusText: 'Bad Gateway' }));
      vi.stubGlobal('fetch', fetchMock);

      const empty = await apiRequest<void>('/api/v1/ok');
      expect(empty).toBeUndefined();

      await expect(apiRequest('/api/v1/down')).rejects.toMatchObject({
        name: 'ApiProblemError',
        problem: {
          status: 502,
          errorCode: 'HTTP_502',
        },
      });
    });
  });
});
