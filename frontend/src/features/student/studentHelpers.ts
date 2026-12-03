import { ApiProblemError } from '@/shared/api/problemDetail';
import type { SseConnectionStatus } from '@/shared/api/sseTypes';
import { hasBitmaskConflict, slotsConflict } from '@/shared/lib/scheduleBitmask';
import type {
  AcademicTermResponse,
  CourseSectionDetailResponse,
  GateState,
  SectionStatus,
} from '@/shared/lib/types';
import type { BadgeTone } from '@/shared/ui/StatusBadge';
import type { RegisterActionChoice, StudentCourseResultResponse } from '@/features/student/types';

export function pickDefaultTermId(
  terms: readonly AcademicTermResponse[],
  priorityStatuses: readonly AcademicTermResponse['status'][] = ['REGISTRATION_OPEN', 'SURVEY_OPEN'],
): string {
  for (const status of priorityStatuses) {
    const match = terms.find((t) => t.status === status);
    if (match) {
      return match.id;
    }
  }
  return terms[0]?.id ?? '';
}

export function suggestRegisterAction(
  courseId: string,
  results: readonly StudentCourseResultResponse[],
): RegisterActionChoice {
  const attempts = results.filter((r) => r.courseId === courseId);
  if (attempts.length === 0) {
    return 'REGISTER';
  }
  if (attempts.some((r) => r.passed)) {
    return 'IMPROVE';
  }
  return 'RETAKE';
}

export function isHotPathServiceUnavailable(error: unknown): boolean {
  if (error instanceof ApiProblemError) {
    if (error.problem.status === 502 || error.problem.status === 504) {
      return true;
    }
    if (error.problem.status === 503) {
      // GATE_CLOSED is a valid business gate state rather than a crashed/unreachable engine.
      return error.problem.errorCode !== 'GATE_CLOSED';
    }
    return false;
  }
  return error instanceof TypeError;
}

export function findConflictingSections(
  candidate: CourseSectionDetailResponse,
  enrolledDetails: readonly CourseSectionDetailResponse[],
): CourseSectionDetailResponse[] {
  const conflicts: CourseSectionDetailResponse[] = [];
  for (const enrolled of enrolledDetails) {
    if (enrolled.id === candidate.id) {
      continue;
    }
    let hasConflict = false;
    if (candidate.scheduleBitmaskHex && enrolled.scheduleBitmaskHex) {
      try {
        hasConflict = hasBitmaskConflict(candidate.scheduleBitmaskHex, enrolled.scheduleBitmaskHex);
      } catch {
        hasConflict = slotsConflict(candidate.schedules, enrolled.schedules);
      }
    } else {
      hasConflict = slotsConflict(candidate.schedules, enrolled.schedules);
    }
    if (hasConflict) {
      conflicts.push(enrolled);
    }
  }
  return conflicts;
}

export function buildSseSectionsPath(termId: string, sectionIds: readonly number[]): string {
  const params = new URLSearchParams({ termId });
  const validIds = sectionIds.filter((id) => Number.isInteger(id) && id > 0).slice(0, 500);
  if (validIds.length > 0) {
    params.set('sectionIds', validIds.join(','));
  }
  return `/api/v1/sse/sections?${params.toString()}`;
}

export function buildSseMePath(termId: string): string {
  const params = new URLSearchParams({ termId });
  return `/api/v1/sse/me?${params.toString()}`;
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `unieee-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function getSectionStatusTone(status: SectionStatus | string): BadgeTone {
  switch (status) {
    case 'OPEN':
      return 'confirmed';
    case 'FROZEN':
      return 'reserved';
    case 'CLOSED':
      return 'neutral';
    case 'CANCELLED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function getGateStateTone(state: GateState | string): BadgeTone {
  switch (state) {
    case 'OPEN':
      return 'confirmed';
    case 'PRELOADING':
    case 'READY_PRELOADED':
    case 'PAUSED':
    case 'DRAINING':
      return 'reserved';
    case 'CLOSED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function getEnrollmentStateTone(status: string): BadgeTone {
  switch (status) {
    case 'CONFIRMED':
    case 'ADMIN_OVERRIDE':
      return 'confirmed';
    case 'RESERVED':
    case 'DROP_PENDING':
      return 'reserved';
    case 'REVERTED':
    case 'DROPPED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function translateSseStatusVi(status: SseConnectionStatus, active: boolean): string {
  if (!active) {
    return 'Ngoài giờ mở cổng';
  }
  switch (status) {
    case 'connected':
      return 'Trực tiếp (SSE)';
    case 'connecting':
      return 'Đang kết nối SSE...';
    case 'reconnecting':
      return 'Đang kết nối lại...';
    case 'error':
      return 'Mất kết nối SSE';
    case 'closed':
      return 'Đã ngắt kết nối SSE';
    default:
      return 'Chờ kết nối SSE';
  }
}

export function getSseStatusTone(status: SseConnectionStatus, active: boolean): BadgeTone {
  if (!active) {
    return 'neutral';
  }
  switch (status) {
    case 'connected':
      return 'confirmed';
    case 'connecting':
    case 'reconnecting':
      return 'reserved';
    case 'error':
      return 'danger';
    default:
      return 'neutral';
  }
}
