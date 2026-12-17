import type {
  AcademicTermStatus,
  EnrollmentAction,
  GateState,
  HotPathEnrollmentState,
  LecturerStatus,
  PrerequisiteRelationType,
  SectionStatus,
  StudentAcademicStatus,
  SurveyCampaignStatus,
  WindowStatus,
} from '@/shared/lib/types';

const VND_FORMATTER = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

const DATE_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const DATETIME_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export function formatCurrencyVnd(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') {
    return '0 ₫';
  }
  const numeric = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(numeric)) {
    return String(amount);
  }
  return VND_FORMATTER.format(numeric);
}

export function formatDateVi(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) {
    return '—';
  }
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoOrDate;
  }
  return DATE_FORMATTER.format(parsed);
}

export function formatDateTimeVi(iso: string | null | undefined): string {
  if (!iso) {
    return '—';
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return DATETIME_FORMATTER.format(parsed);
}

const TERM_STATUS_LABELS: Record<AcademicTermStatus, string> = {
  PLANNING: 'Đang lập kế hoạch',
  SURVEY_OPEN: 'Mở khảo sát nguyện vọng',
  SURVEY_CLOSED: 'Đã đóng khảo sát',
  SECTION_FINALIZED: 'Đã chốt lớp học phần',
  REGISTRATION_OPEN: 'Đang mở đăng ký',
  REGISTRATION_CLOSED: 'Đã đóng đăng ký',
  COMPLETED: 'Đã kết thúc',
};

export function translateTermStatus(status: AcademicTermStatus | string): string {
  return TERM_STATUS_LABELS[status as AcademicTermStatus] ?? status;
}

const SECTION_STATUS_LABELS: Record<SectionStatus, string> = {
  DRAFT: 'Bản nháp',
  OPEN: 'Đang mở',
  FROZEN: 'Tạm khóa',
  CLOSED: 'Đã đóng',
  CANCELLED: 'Đã hủy',
};

export function translateSectionStatus(status: SectionStatus | string): string {
  return SECTION_STATUS_LABELS[status as SectionStatus] ?? status;
}

const GATE_STATE_LABELS: Record<GateState, string> = {
  PRELOADING: 'Đang nạp dữ liệu trước giờ mở cổng',
  READY_PRELOADED: 'Sẵn sàng mở cổng',
  OPEN: 'Đang mở cổng đăng ký',
  PAUSED: 'Tạm dừng cổng đăng ký',
  DRAINING: 'Đang xử lý nốt hàng đợi',
  CLOSED: 'Đã đóng cổng đăng ký',
};

export function translateGateState(state: GateState | string): string {
  return GATE_STATE_LABELS[state as GateState] ?? state;
}

const ENROLLMENT_STATE_LABELS: Record<HotPathEnrollmentState | 'ADMIN_OVERRIDE', string> = {
  RESERVED: 'Đang giữ chỗ',
  CONFIRMED: 'Đã xác nhận',
  REVERTED: 'Đã hoàn tác',
  DROP_PENDING: 'Đang chờ hủy lớp',
  DROPPED: 'Đã hủy lớp',
  ADMIN_OVERRIDE: 'Phòng Đào tạo ghi danh',
};

export function translateEnrollmentState(state: string): string {
  return (
    ENROLLMENT_STATE_LABELS[state as HotPathEnrollmentState | 'ADMIN_OVERRIDE'] ?? state
  );
}

const ACTION_TYPE_LABELS: Record<EnrollmentAction | 'ADMIN_ADD' | 'ADMIN_DROP' | 'ADMIN_TRANSFER', string> = {
  REGISTER: 'Đăng ký mới',
  DROP: 'Hủy lớp',
  RETAKE: 'Học lại',
  IMPROVE: 'Học cải thiện',
  ADMIN_ADD: 'Admin thêm vào lớp',
  ADMIN_DROP: 'Admin hủy khỏi lớp',
  ADMIN_TRANSFER: 'Admin chuyển lớp',
};

export function translateActionType(action: string): string {
  return (
    ACTION_TYPE_LABELS[action as keyof typeof ACTION_TYPE_LABELS] ?? action
  );
}

const STUDENT_STATUS_LABELS: Record<StudentAcademicStatus, string> = {
  ACTIVE: 'Đang học',
  ON_LEAVE: 'Bảo lưu',
  SUSPENDED: 'Tạm đình chỉ',
  LOCKED: 'Đã khóa tài khoản',
  GRADUATED: 'Đã tốt nghiệp',
  EXPELLED: 'Buộc thôi học',
};

export function translateStudentStatus(status: StudentAcademicStatus | string): string {
  return STUDENT_STATUS_LABELS[status as StudentAcademicStatus] ?? status;
}

const LECTURER_STATUS_LABELS: Record<LecturerStatus, string> = {
  ACTIVE: 'Đang công tác',
  ON_LEAVE: 'Nghỉ phép',
  LOCKED: 'Đã khóa tài khoản',
  RESIGNED: 'Đã nghỉ việc',
};

export function translateLecturerStatus(status: LecturerStatus | string): string {
  return LECTURER_STATUS_LABELS[status as LecturerStatus] ?? status;
}

const WINDOW_STATUS_LABELS: Record<WindowStatus, string> = {
  SCHEDULED: 'Đã lên lịch',
  ACTIVE: 'Đang mở',
  PAUSED: 'Tạm dừng',
  CLOSED: 'Đã đóng',
};

export function translateWindowStatus(status: WindowStatus | string): string {
  return WINDOW_STATUS_LABELS[status as WindowStatus] ?? status;
}

const SURVEY_STATUS_LABELS: Record<SurveyCampaignStatus, string> = {
  DRAFT: 'Bản nháp',
  OPEN: 'Đang mở khảo sát',
  CLOSED: 'Đã đóng khảo sát',
};

export function translateSurveyStatus(status: SurveyCampaignStatus | string): string {
  return SURVEY_STATUS_LABELS[status as SurveyCampaignStatus] ?? status;
}

const PREREQUISITE_RELATION_LABELS: Record<PrerequisiteRelationType, string> = {
  PREREQUISITE: 'Tiên quyết',
  PRIOR_STUDY: 'Học trước',
  COREQUISITE: 'Song hành',
};

export function translatePrerequisiteRelation(relation: PrerequisiteRelationType | string): string {
  return PREREQUISITE_RELATION_LABELS[relation as PrerequisiteRelationType] ?? relation;
}
