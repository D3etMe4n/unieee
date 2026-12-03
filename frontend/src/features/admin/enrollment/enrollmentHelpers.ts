import { ApiProblemError } from '@/shared/api/problemDetail';
import type {
  AcademicTermResponse,
  AcademicTermStatus,
  EnrollmentAction,
  WindowStatus,
} from '@/shared/lib/types';
import type { BadgeTone } from '@/shared/ui/StatusBadge';

export type AdminEnrollmentTab = 'policies' | 'windows' | 'overrides' | 'reconcile';

export const ADMIN_ENROLLMENT_TABS: readonly { id: AdminEnrollmentTab; label: string }[] = [
  { id: 'policies', label: 'Quy chế & Snapshot' },
  { id: 'windows', label: 'Đợt đăng ký' },
  { id: 'overrides', label: 'Can thiệp ghi danh' },
  { id: 'reconcile', label: 'Đối soát học kỳ' },
];

export const PASSING_LETTER_GRADES: readonly string[] = [
  'D',
  'D+',
  'C',
  'C+',
  'B',
  'B+',
  'A',
  'A+',
];

export const ALL_ENROLLMENT_ACTIONS: readonly EnrollmentAction[] = [
  'REGISTER',
  'DROP',
  'RETAKE',
  'IMPROVE',
];

export const TERM_STATUS_TRANSITIONS: Record<AcademicTermStatus, readonly AcademicTermStatus[]> = {
  PLANNING: ['SURVEY_OPEN', 'SECTION_FINALIZED'],
  SURVEY_OPEN: ['SURVEY_CLOSED'],
  SURVEY_CLOSED: ['SECTION_FINALIZED'],
  SECTION_FINALIZED: ['REGISTRATION_OPEN'],
  REGISTRATION_OPEN: ['REGISTRATION_CLOSED'],
  REGISTRATION_CLOSED: ['REGISTRATION_OPEN', 'COMPLETED'],
  COMPLETED: [],
};

export function isGateConfirmationRequired(targetStatus: AcademicTermStatus): boolean {
  return targetStatus === 'REGISTRATION_OPEN' || targetStatus === 'REGISTRATION_CLOSED';
}

export function getTermStatusTone(status: AcademicTermStatus): BadgeTone {
  switch (status) {
    case 'REGISTRATION_OPEN':
      return 'reserved';
    case 'SECTION_FINALIZED':
    case 'COMPLETED':
      return 'confirmed';
    case 'SURVEY_OPEN':
      return 'accent';
    case 'SURVEY_CLOSED':
    case 'REGISTRATION_CLOSED':
    case 'PLANNING':
    default:
      return 'neutral';
  }
}

export function getWindowStatusTone(status: WindowStatus | string): BadgeTone {
  switch (status) {
    case 'ACTIVE':
      return 'confirmed';
    case 'SCHEDULED':
      return 'accent';
    case 'PAUSED':
      return 'reserved';
    case 'CLOSED':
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
    case 'REJECTED':
    case 'DROPPED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function selectDefaultTermId(terms: AcademicTermResponse[]): string {
  const priorityOrder: AcademicTermStatus[] = [
    'REGISTRATION_OPEN',
    'SECTION_FINALIZED',
    'REGISTRATION_CLOSED',
    'SURVEY_OPEN',
    'SURVEY_CLOSED',
    'PLANNING',
    'COMPLETED',
  ];
  for (const status of priorityOrder) {
    const match = terms.find((term) => term.status === status);
    if (match) {
      return match.id;
    }
  }
  return terms[0]?.id ?? '';
}

export function isHotPathOfflineError(error: unknown): boolean {
  if (!(error instanceof ApiProblemError)) {
    return false;
  }
  return (
    error.problem.status === 502 ||
    error.problem.status === 503 ||
    error.problem.status === 504 ||
    error.problem.errorCode === 'ENGINE_NOT_READY' ||
    error.problem.errorCode === 'GATE_CLOSED' ||
    error.problem.errorCode === 'NODE_STANDBY'
  );
}

export function parseCsvScopeList(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((item) => item.trim().toUpperCase())
        .filter((item) => item.length > 0),
    ),
  );
}

export function toDatetimeLocalInput(iso: string | null | undefined): string {
  if (!iso) {
    return '';
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

export function toIsoStringOrNull(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString();
}

export function parseAdminEnrollmentTab(param: string | null): AdminEnrollmentTab {
  if (param === 'policies' || param === 'windows' || param === 'overrides' || param === 'reconcile') {
    return param;
  }
  return 'policies';
}
