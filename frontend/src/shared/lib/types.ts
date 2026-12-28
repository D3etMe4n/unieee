export type AcademicTermStatus =
  | 'PLANNING'
  | 'SURVEY_OPEN'
  | 'SURVEY_CLOSED'
  | 'SECTION_FINALIZED'
  | 'REGISTRATION_OPEN'
  | 'REGISTRATION_CLOSED'
  | 'COMPLETED';

export type SectionStatus = 'DRAFT' | 'OPEN' | 'FROZEN' | 'CLOSED' | 'CANCELLED';

export type PrerequisiteRelationType = 'PREREQUISITE' | 'PRIOR_STUDY' | 'COREQUISITE';

export type LecturerStatus = 'ACTIVE' | 'ON_LEAVE' | 'LOCKED' | 'RESIGNED';

export type StudentAcademicStatus =
  | 'ACTIVE'
  | 'ON_LEAVE'
  | 'SUSPENDED'
  | 'LOCKED'
  | 'GRADUATED'
  | 'EXPELLED';

export type EnrollmentAction = 'REGISTER' | 'DROP' | 'RETAKE' | 'IMPROVE';

export type EnrollmentActionType = 'REGISTER' | 'RETAKE' | 'IMPROVE' | 'ADMIN_ADD';

export type HotPathEnrollmentState =
  | 'RESERVED'
  | 'CONFIRMED'
  | 'REVERTED'
  | 'DROP_PENDING'
  | 'DROPPED';

export type GateState =
  | 'PRELOADING'
  | 'READY_PRELOADED'
  | 'OPEN'
  | 'PAUSED'
  | 'DRAINING'
  | 'CLOSED';

export type WindowStatus = 'SCHEDULED' | 'ACTIVE' | 'PAUSED' | 'CLOSED';

export type SurveyCampaignStatus = 'DRAFT' | 'OPEN' | 'CLOSED';

export interface ScheduleSlotResponse {
  id?: string;
  dayOfWeek: number;
  startPeriod: number;
  periodCount: number;
  weeksMask: string;
  roomCode: string;
}

export interface AcademicTermResponse {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  status: AcademicTermStatus;
}

export interface CourseResponse {
  id: string;
  code: string;
  name: string;
  credits: number;
  departmentCode: string;
  active: boolean;
}

export interface CoursePrerequisiteResponse {
  id: string;
  courseId: string;
  requiredCourseId: string;
  requiredCourseCode: string;
  requiredCourseName: string;
  relationType: PrerequisiteRelationType;
  minGrade: string;
}

export interface CourseSectionSummaryResponse {
  id: number;
  termId: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  credits: number;
  lecturerId: string | null;
  sectionCode: string;
  minCapacity: number;
  maxCapacity: number;
  enrolledCount: number;
  availableSeats: number;
  status: SectionStatus;
}

export interface CourseSectionDetailResponse extends CourseSectionSummaryResponse {
  scheduleBitmaskHex: string;
  cancelReason: string | null;
  schedules: ScheduleSlotResponse[];
}

export interface EnrollmentPolicyResponse {
  id: string;
  termId: string;
  policyCode: string;
  name: string;
  minCredits: number;
  maxCredits: number;
  gpaBonusThreshold: number | null;
  maxCreditsWithBonus: number | null;
  enforceCreditLimit: boolean;
  blockOnTuitionDebt: boolean;
  maxAllowedDebt: number;
  enforcePrerequisite: boolean;
  minPassingGrade: string;
  allowConcurrentForRetake: boolean;
  allowImprovePassedCourse: boolean;
  maxGradeToImprove: string;
  maxImproveAttempts: number;
  countRetakeInCreditLimit: boolean;
  strictNoOverlap: boolean;
  allowBufferGapPeriods: number;
  extendedRules: Record<string, unknown>;
  active: boolean;
  version: number;
}
