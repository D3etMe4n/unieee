import type { SseConnectionStatus } from '@/shared/api/sseTypes';
import type {
  AcademicTermResponse,
  AcademicTermStatus,
  LecturerStatus,
  SectionStatus,
} from '@/shared/lib/types';
import type { BadgeTone } from '@/shared/ui/StatusBadge';

export function selectDefaultTermId(terms: readonly AcademicTermResponse[]): string {
  if (terms.length === 0) {
    return '';
  }
  const priorityOrder: readonly AcademicTermStatus[] = [
    'REGISTRATION_OPEN',
    'SECTION_FINALIZED',
    'SURVEY_OPEN',
    'REGISTRATION_CLOSED',
    'PLANNING',
  ];
  for (const status of priorityOrder) {
    const match = terms.find((term) => term.status === status);
    if (match) {
      return match.id;
    }
  }
  return terms[0].id;
}

export function getLecturerStatusTone(status: LecturerStatus | string): BadgeTone {
  switch (status) {
    case 'ACTIVE':
      return 'confirmed';
    case 'ON_LEAVE':
      return 'reserved';
    case 'LOCKED':
    case 'RESIGNED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function getSectionStatusTone(status: SectionStatus | string): BadgeTone {
  switch (status) {
    case 'OPEN':
      return 'confirmed';
    case 'FROZEN':
      return 'reserved';
    case 'CANCELLED':
      return 'danger';
    case 'CLOSED':
    case 'DRAFT':
    default:
      return 'neutral';
  }
}

export function getTermStatusTone(status: AcademicTermStatus | string): BadgeTone {
  switch (status) {
    case 'REGISTRATION_OPEN':
    case 'SURVEY_OPEN':
      return 'confirmed';
    case 'SECTION_FINALIZED':
    case 'PLANNING':
      return 'accent';
    case 'REGISTRATION_CLOSED':
    case 'SURVEY_CLOSED':
    case 'COMPLETED':
    default:
      return 'neutral';
  }
}

export function getEnrollmentStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'CONFIRMED':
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

export function getSseStatusBadge(
  status: SseConnectionStatus,
  degraded: boolean,
): { label: string; tone: BadgeTone } {
  if (degraded) {
    return { label: 'Kênh trực tiếp tạm ngưng', tone: 'neutral' };
  }
  switch (status) {
    case 'connected':
      return { label: 'Trực tiếp (SSE)', tone: 'confirmed' };
    case 'connecting':
    case 'reconnecting':
      return { label: 'Đang kết nối trực tiếp...', tone: 'reserved' };
    case 'error':
      return { label: 'Không thể kết nối SSE', tone: 'danger' };
    case 'idle':
    case 'closed':
    default:
      return { label: 'Ngoài giờ mở cổng', tone: 'neutral' };
  }
}

export function formatLecturerDisplayName(
  fullName: string,
  academicTitle: string | null | undefined,
): string {
  const title = academicTitle?.trim();
  return title ? `${title} ${fullName}` : fullName;
}
