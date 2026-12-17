import type {
  EnrollmentAction,
  EnrollmentActionType,
  HotPathEnrollmentState,
  ScheduleSlotResponse,
  SectionStatus,
  SurveyCampaignStatus,
} from '@/shared/lib/types';

export interface StudentProfileResponse {
  id: string;
  studentCode: string;
  keycloakSub: string;
  fullName: string;
  email: string;
  cohortCode: string;
  facultyCode: string;
  majorCode: string;
  academicStatus: string;
  tuitionDebt: number;
  tuitionExempt: boolean;
  enrollmentBlocked: boolean;
  cumulativeGpa: number;
  earnedCredits: number;
  eligibleForRegistration: boolean;
}

export interface StudentCourseResultResponse {
  id: string;
  studentId: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  credits: number;
  termId: string;
  numericScore: number | null;
  letterGrade: string;
  gradePoint: number;
  passed: boolean;
  attemptNumber: number;
}

export interface EnrollmentResponse {
  id: string;
  termId: string;
  studentId: string;
  studentCode: string;
  sectionId: number;
  sectionCode: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  credits: number;
  actionType: EnrollmentActionType;
  status: string;
  overrideReason: string | null;
  actedBy: string | null;
  createdAt: string;
}

export type RegisterActionChoice = 'REGISTER' | 'RETAKE' | 'IMPROVE';

export interface RegisterSectionRequest {
  sectionId: number;
  action: RegisterActionChoice;
}

export interface DropSectionRequest {
  sectionId: number;
}

export interface EnrollmentAcceptedResponse {
  eventId: string;
  termId: string;
  studentId: string;
  sectionId: number;
  courseId: string;
  action: EnrollmentAction;
  status: HotPathEnrollmentState;
  availableSeats: number;
  maxCapacity: number;
  engineEpoch: number;
  acceptedAt: string;
}

export interface EnrollmentStatusResponse {
  eventId: string;
  termId: string;
  studentId: string;
  sectionId: number;
  courseId: string;
  action: EnrollmentAction;
  status: HotPathEnrollmentState;
  reasonCode: string | null;
  engineEpoch: number;
  updatedAt: string;
}

export interface SectionSeatResponse {
  sectionId: number;
  availableSeats: number;
  maxCapacity: number;
  status: SectionStatus;
}

export interface MyEnrollmentItemResponse {
  sectionId: number;
  courseId: string;
  action: EnrollmentAction;
  status: HotPathEnrollmentState;
  lastEventId: string;
}

export interface MyEnrollmentsResponse {
  termId: string;
  studentId: string;
  currentCredits: number;
  items: MyEnrollmentItemResponse[];
}

export interface WishSurveyCampaignResponse {
  id: string;
  termId: string;
  title: string;
  description: string | null;
  allowedCohorts: string[];
  openAt: string;
  closeAt: string;
  status: SurveyCampaignStatus;
}

export interface WishSurveyEntryItemRequest {
  courseId: string;
  priority: number;
  note?: string | null;
}

export interface SubmitWishSurveyRequest {
  wishes: WishSurveyEntryItemRequest[];
}

export interface WishSurveyEntryResponse {
  id: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  credits: number;
  priority: number;
  note: string | null;
}

export interface StudentWishSurveyResponse {
  campaignId: string;
  termId: string;
  campaignTitle: string;
  campaignStatus: SurveyCampaignStatus;
  studentId: string;
  studentCode: string;
  totalDesiredCredits: number;
  reservesSeats: boolean;
  entries: WishSurveyEntryResponse[];
}

export interface AiAdvisorChatRequest {
  termId: string;
  message: string;
  targetCredits?: number | null;
  preferredCourseCodes?: string[];
  avoidDaysOfWeek?: number[];
  avoidMorningPeriods?: boolean;
  avoidEveningPeriods?: boolean;
}

export interface SuggestedSectionResponse {
  sectionId: number;
  sectionCode: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  credits: number;
  lecturerId: string | null;
  estimatedAvailableSeats: number;
  maxCapacity: number;
  schedules: ScheduleSlotResponse[];
}

export interface ScheduleOptionResponse {
  optionLabel: string;
  rationale: string;
  candidateCredits: number;
  projectedTotalCredits: number;
  bitmaskVerified: boolean;
  policyCompliant: boolean;
  policyNotes: string[];
  sections: SuggestedSectionResponse[];
}

export interface AiAdvisorScheduleSuggestionResponse {
  termId: string;
  summary: string;
  recommendedCourseCodes: string[];
  scheduleOptions: ScheduleOptionResponse[];
  filteredOutOptionCount: number;
  fallbackUsed: boolean;
  guardrailWarnings: string[];
  disclaimer: string;
  generatedAt: string;
}

export interface LiveSeatState {
  availableSeats: number;
  maxCapacity: number;
  source?: 'TENTATIVE' | 'CONFIRMED' | 'INITIAL';
  updatedAt?: string;
}

export interface LiveEnrollmentRecord {
  sectionId: number;
  courseId: string;
  action: EnrollmentAction | EnrollmentActionType;
  status: HotPathEnrollmentState | string;
  lastEventId: string | null;
  reasonCode?: string | null;
  reasonDetail?: string | null;
  updatedAt?: string;
}
