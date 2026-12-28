import type {
  AcademicTermResponse,
  AcademicTermStatus,
  LecturerStatus,
  SectionStatus,
  StudentAcademicStatus,
  SurveyCampaignStatus,
} from '@/shared/lib/types';
import type { BadgeTone } from '@/shared/ui/StatusBadge';
import type { LetterGrade, ScheduleSlotRequest } from './operationsApi';

export const WEEKS_MASK_PRESETS = {
  WEEKS_1_15: '1'.repeat(15) + '0'.repeat(5),
  WEEKS_1_20: '1'.repeat(20),
  WEEKS_ODD: '10'.repeat(10),
  WEEKS_EVEN: '01'.repeat(10),
  WEEKS_NONE: '0'.repeat(20),
} as const;

export const LETTER_GRADES: readonly LetterGrade[] = [
  'A+',
  'A',
  'B+',
  'B',
  'C+',
  'C',
  'D+',
  'D',
  'F',
];

export const STUDENT_STATUSES: readonly StudentAcademicStatus[] = [
  'ACTIVE',
  'ON_LEAVE',
  'SUSPENDED',
  'LOCKED',
  'GRADUATED',
  'EXPELLED',
];

export const LECTURER_STATUSES: readonly LecturerStatus[] = [
  'ACTIVE',
  'ON_LEAVE',
  'LOCKED',
  'RESIGNED',
];

export const SECTION_STATUSES: readonly SectionStatus[] = [
  'DRAFT',
  'OPEN',
  'FROZEN',
  'CLOSED',
  'CANCELLED',
];

export const DAY_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 1, label: 'Thứ 2' },
  { value: 2, label: 'Thứ 3' },
  { value: 3, label: 'Thứ 4' },
  { value: 4, label: 'Thứ 5' },
  { value: 5, label: 'Thứ 6' },
  { value: 6, label: 'Thứ 7' },
  { value: 7, label: 'Chủ nhật' },
];

export function createDefaultScheduleSlot(): ScheduleSlotRequest {
  return {
    dayOfWeek: 1,
    startPeriod: 1,
    periodCount: 3,
    weeksMask: WEEKS_MASK_PRESETS.WEEKS_1_15,
    roomCode: '',
  };
}

export function selectDefaultTermId(terms: readonly AcademicTermResponse[]): string {
  if (terms.length === 0) {
    return '';
  }
  const priorityOrder: readonly AcademicTermStatus[] = [
    'REGISTRATION_OPEN',
    'SECTION_FINALIZED',
    'SURVEY_OPEN',
    'PLANNING',
    'REGISTRATION_CLOSED',
  ];
  for (const status of priorityOrder) {
    const match = terms.find((term) => term.status === status);
    if (match) {
      return match.id;
    }
  }
  return terms[0].id;
}

export function getTermStatusTone(status: AcademicTermStatus | string): BadgeTone {
  switch (status) {
    case 'REGISTRATION_OPEN':
    case 'SURVEY_OPEN':
      return 'confirmed';
    case 'SECTION_FINALIZED':
    case 'PLANNING':
      return 'accent';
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
    case 'DRAFT':
      return 'accent';
    case 'CLOSED':
    default:
      return 'neutral';
  }
}

export function getStudentStatusTone(status: StudentAcademicStatus | string): BadgeTone {
  switch (status) {
    case 'ACTIVE':
      return 'confirmed';
    case 'ON_LEAVE':
      return 'reserved';
    case 'SUSPENDED':
    case 'LOCKED':
    case 'EXPELLED':
      return 'danger';
    case 'GRADUATED':
    default:
      return 'neutral';
  }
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

export function getSurveyStatusTone(status: SurveyCampaignStatus | string): BadgeTone {
  switch (status) {
    case 'OPEN':
      return 'confirmed';
    case 'DRAFT':
      return 'accent';
    case 'CLOSED':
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

export function toggleWeekInMask(weeksMask: string, weekIndex0Based: number): string {
  const padded = weeksMask.padEnd(20, '0').slice(0, 20);
  const chars = padded.split('');
  chars[weekIndex0Based] = chars[weekIndex0Based] === '1' ? '0' : '1';
  return chars.join('');
}

export function countActiveWeeks(weeksMask: string): number {
  let count = 0;
  for (let i = 0; i < weeksMask.length; i += 1) {
    if (weeksMask.charAt(i) === '1') {
      count += 1;
    }
  }
  return count;
}

export function toIsoTimestamp(localDateTime: string): string {
  const trimmed = localDateTime.trim();
  if (!trimmed) {
    return '';
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }
  return parsed.toISOString();
}

export function parseCohortsCsv(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item, idx, arr) => item.length > 0 && arr.indexOf(item) === idx);
}
