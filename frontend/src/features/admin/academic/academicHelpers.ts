import { ApiProblemError } from '@/shared/api/problemDetail';
import type { AcademicTermStatus } from '@/shared/lib/types';
import type { BadgeTone } from '@/shared/ui/StatusBadge';

export const ALLOWED_TERM_TRANSITIONS: Record<AcademicTermStatus, readonly AcademicTermStatus[]> = {
  PLANNING: ['SURVEY_OPEN', 'SECTION_FINALIZED'],
  SURVEY_OPEN: ['SURVEY_CLOSED'],
  SURVEY_CLOSED: ['SECTION_FINALIZED'],
  SECTION_FINALIZED: ['REGISTRATION_OPEN'],
  REGISTRATION_OPEN: ['REGISTRATION_CLOSED'],
  REGISTRATION_CLOSED: ['REGISTRATION_OPEN', 'COMPLETED'],
  COMPLETED: [],
};

const TERM_TRANSITION_ACTION_LABELS: Record<AcademicTermStatus, string> = {
  PLANNING: 'Đưa về lập kế hoạch',
  SURVEY_OPEN: 'Mở khảo sát',
  SURVEY_CLOSED: 'Đóng khảo sát',
  SECTION_FINALIZED: 'Chốt lớp học phần',
  REGISTRATION_OPEN: 'Mở cổng đăng ký',
  REGISTRATION_CLOSED: 'Đóng cổng đăng ký',
  COMPLETED: 'Kết thúc học kỳ',
};

export function getTermTransitionActionLabel(targetStatus: AcademicTermStatus): string {
  return TERM_TRANSITION_ACTION_LABELS[targetStatus] ?? targetStatus;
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

const ACADEMIC_PROBLEM_TITLES_VI: Record<string, string> = {
  PREREQUISITE_CYCLE_DETECTED: 'Phát hiện vòng lặp môn học tiên quyết',
  PREREQUISITE_ALREADY_EXISTS: 'Điều kiện tiên quyết đã tồn tại',
  ACADEMIC_TERM_ALREADY_EXISTS: 'Mã học kỳ đã tồn tại',
  INVALID_TERM_STATUS_TRANSITION: 'Chuyển trạng thái học kỳ không hợp lệ',
  INVALID_TERM_DATES: 'Khoảng thời gian học kỳ không hợp lệ',
  FACULTY_ALREADY_EXISTS: 'Mã khoa đã tồn tại',
  MAJOR_ALREADY_EXISTS: 'Mã ngành đào tạo đã tồn tại',
  CURRICULUM_ALREADY_EXISTS: 'Chương trình khung đã tồn tại',
  CURRICULUM_NOT_FOUND: 'Không tìm thấy chương trình khung',
  CURRICULUM_COURSE_DUPLICATE: 'Học phần đã có trong chương trình khung',
  COURSE_CODE_EXISTS: 'Mã học phần đã tồn tại',
};

export function getAcademicProblemTitle(error: unknown): string | undefined {
  if (error instanceof ApiProblemError) {
    return ACADEMIC_PROBLEM_TITLES_VI[error.problem.errorCode];
  }
  return undefined;
}
