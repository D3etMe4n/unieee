import type { ApiClient } from '@/shared/api/useApiClient';
import type {
  AcademicTermResponse,
  CourseResponse,
  CourseSectionDetailResponse,
  CourseSectionSummaryResponse,
  EnrollmentActionType,
  LecturerStatus,
  StudentAcademicStatus,
  SurveyCampaignStatus,
} from '@/shared/lib/types';

export type LetterGrade = 'A+' | 'A' | 'B+' | 'B' | 'C+' | 'C' | 'D+' | 'D' | 'F';

export interface ScheduleSlotRequest {
  dayOfWeek: number;
  startPeriod: number;
  periodCount: number;
  weeksMask: string;
  roomCode: string;
}

export interface CreateCourseSectionRequest {
  termId: string;
  courseId: string;
  lecturerId: string | null;
  sectionCode: string;
  minCapacity: number;
  maxCapacity: number;
  scheduleSlots: ScheduleSlotRequest[];
}

export interface UpdateCourseSectionRequest {
  lecturerId: string | null;
  minCapacity: number;
  maxCapacity: number;
  scheduleSlots?: ScheduleSlotRequest[];
}

export interface CancelCourseSectionRequest {
  reason: string;
}

export interface SectionRosterEntryResponse {
  enrollmentId: string;
  studentId: string;
  studentCode: string;
  fullName: string;
  email: string;
  cohortCode: string;
  status: string;
  actionType: EnrollmentActionType | string;
}

export interface LecturerProfileResponse {
  id: string;
  lecturerCode: string;
  keycloakSub: string;
  fullName: string;
  email: string;
  departmentCode: string;
  academicTitle: string | null;
  status: LecturerStatus;
}

export interface CreateLecturerRequest {
  lecturerCode: string;
  fullName: string;
  email: string;
  departmentCode: string;
  academicTitle?: string | null;
  initialPassword: string;
}

export interface UpdateLecturerStatusRequest {
  status: LecturerStatus;
}

export interface StudentProfileResponse {
  id: string;
  studentCode: string;
  keycloakSub: string;
  fullName: string;
  email: string;
  cohortCode: string;
  facultyCode: string;
  majorCode: string;
  academicStatus: StudentAcademicStatus;
  tuitionDebt: number;
  tuitionExempt: boolean;
  enrollmentBlocked: boolean;
  cumulativeGpa: number;
  earnedCredits: number;
  eligibleForRegistration: boolean;
}

export interface CreateStudentRequest {
  studentCode: string;
  fullName: string;
  email: string;
  cohortCode: string;
  facultyCode: string;
  majorCode: string;
  initialTuitionDebt?: number;
  tuitionExempt: boolean;
  initialPassword: string;
}

export interface UpdateStudentFinancialRequest {
  tuitionDebt: number;
  tuitionExempt: boolean;
  enrollmentBlocked: boolean;
}

export interface UpdateStudentAcademicStatusRequest {
  academicStatus: StudentAcademicStatus;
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
  letterGrade: LetterGrade | string;
  gradePoint: number;
  passed: boolean;
  attemptNumber: number;
}

export interface RecordStudentCourseResultRequest {
  courseId: string;
  termId: string;
  numericScore?: number | null;
  letterGrade: LetterGrade;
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

export interface CreateWishSurveyCampaignRequest {
  termId: string;
  title: string;
  description?: string | null;
  allowedCohorts?: string[];
  openAt: string;
  closeAt: string;
}

export interface WishSurveyCourseDemandResponse {
  courseId: string;
  courseCode: string;
  courseName: string;
  credits: number;
  wishCount: number;
  averagePriority: number;
  plannedSections: number;
  totalPlannedCapacity: number;
  capacityGap: number;
}

export interface WishSurveyDemandReportResponse {
  campaignId: string;
  termId: string;
  title: string;
  status: SurveyCampaignStatus;
  totalParticipatingStudents: number;
  totalWishEntries: number;
  courses: WishSurveyCourseDemandResponse[];
}

export async function fetchAcademicTerms(api: ApiClient): Promise<AcademicTermResponse[]> {
  return api.request<AcademicTermResponse[]>('/api/v1/academic/terms');
}

export async function fetchCourses(api: ApiClient): Promise<CourseResponse[]> {
  return api.request<CourseResponse[]>('/api/v1/courses');
}

export async function fetchSectionsByTerm(
  api: ApiClient,
  termId: string,
): Promise<CourseSectionSummaryResponse[]> {
  return api.request<CourseSectionSummaryResponse[]>(
    `/api/v1/sections?termId=${encodeURIComponent(termId)}`,
  );
}

export async function fetchSectionDetail(
  api: ApiClient,
  sectionId: number,
): Promise<CourseSectionDetailResponse> {
  return api.request<CourseSectionDetailResponse>(`/api/v1/sections/${sectionId}`);
}

export async function createCourseSection(
  api: ApiClient,
  payload: CreateCourseSectionRequest,
): Promise<CourseSectionDetailResponse> {
  return api.request<CourseSectionDetailResponse>('/api/v1/sections', {
    method: 'POST',
    body: payload,
  });
}

export async function updateCourseSection(
  api: ApiClient,
  sectionId: number,
  payload: UpdateCourseSectionRequest,
): Promise<CourseSectionDetailResponse> {
  return api.request<CourseSectionDetailResponse>(`/api/v1/sections/${sectionId}`, {
    method: 'PUT',
    body: payload,
  });
}

export async function publishCourseSection(
  api: ApiClient,
  sectionId: number,
): Promise<CourseSectionDetailResponse> {
  return api.request<CourseSectionDetailResponse>(`/api/v1/sections/${sectionId}/publish`, {
    method: 'POST',
  });
}

export async function cancelCourseSection(
  api: ApiClient,
  sectionId: number,
  payload: CancelCourseSectionRequest,
): Promise<CourseSectionDetailResponse> {
  return api.request<CourseSectionDetailResponse>(`/api/v1/sections/${sectionId}/cancel`, {
    method: 'POST',
    body: payload,
  });
}

export async function fetchSectionRoster(
  api: ApiClient,
  sectionId: number,
): Promise<SectionRosterEntryResponse[]> {
  return api.request<SectionRosterEntryResponse[]>(
    `/api/v1/lecturers/me/sections/${sectionId}/roster`,
  );
}

export async function fetchAdminLecturers(api: ApiClient): Promise<LecturerProfileResponse[]> {
  return api.request<LecturerProfileResponse[]>('/api/v1/admin/lecturers');
}

export async function fetchAdminLecturerDetail(
  api: ApiClient,
  lecturerId: string,
): Promise<LecturerProfileResponse> {
  return api.request<LecturerProfileResponse>(
    `/api/v1/admin/lecturers/${encodeURIComponent(lecturerId)}`,
  );
}

export async function createAdminLecturer(
  api: ApiClient,
  payload: CreateLecturerRequest,
): Promise<LecturerProfileResponse> {
  return api.request<LecturerProfileResponse>('/api/v1/admin/lecturers', {
    method: 'POST',
    body: payload,
  });
}

export async function updateAdminLecturerStatus(
  api: ApiClient,
  lecturerId: string,
  payload: UpdateLecturerStatusRequest,
): Promise<LecturerProfileResponse> {
  return api.request<LecturerProfileResponse>(
    `/api/v1/admin/lecturers/${encodeURIComponent(lecturerId)}/status`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
}

export async function fetchAdminStudents(api: ApiClient): Promise<StudentProfileResponse[]> {
  return api.request<StudentProfileResponse[]>('/api/v1/admin/students');
}

export async function fetchAdminStudentDetail(
  api: ApiClient,
  studentId: string,
): Promise<StudentProfileResponse> {
  return api.request<StudentProfileResponse>(
    `/api/v1/admin/students/${encodeURIComponent(studentId)}`,
  );
}

export async function createAdminStudent(
  api: ApiClient,
  payload: CreateStudentRequest,
): Promise<StudentProfileResponse> {
  return api.request<StudentProfileResponse>('/api/v1/admin/students', {
    method: 'POST',
    body: payload,
  });
}

export async function updateAdminStudentFinancial(
  api: ApiClient,
  studentId: string,
  payload: UpdateStudentFinancialRequest,
): Promise<StudentProfileResponse> {
  return api.request<StudentProfileResponse>(
    `/api/v1/admin/students/${encodeURIComponent(studentId)}/financial`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
}

export async function updateAdminStudentStatus(
  api: ApiClient,
  studentId: string,
  payload: UpdateStudentAcademicStatusRequest,
): Promise<StudentProfileResponse> {
  return api.request<StudentProfileResponse>(
    `/api/v1/admin/students/${encodeURIComponent(studentId)}/status`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
}

export async function fetchAdminStudentResults(
  api: ApiClient,
  studentId: string,
): Promise<StudentCourseResultResponse[]> {
  return api.request<StudentCourseResultResponse[]>(
    `/api/v1/admin/students/${encodeURIComponent(studentId)}/results`,
  );
}

export async function recordAdminStudentResult(
  api: ApiClient,
  studentId: string,
  payload: RecordStudentCourseResultRequest,
): Promise<StudentCourseResultResponse> {
  return api.request<StudentCourseResultResponse>(
    `/api/v1/admin/students/${encodeURIComponent(studentId)}/results`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export async function fetchAdminSurveysByTerm(
  api: ApiClient,
  termId: string,
): Promise<WishSurveyCampaignResponse[]> {
  return api.request<WishSurveyCampaignResponse[]>(
    `/api/v1/admin/surveys?termId=${encodeURIComponent(termId)}`,
  );
}

export async function fetchAdminSurveyDetail(
  api: ApiClient,
  campaignId: string,
): Promise<WishSurveyCampaignResponse> {
  return api.request<WishSurveyCampaignResponse>(
    `/api/v1/admin/surveys/${encodeURIComponent(campaignId)}`,
  );
}

export async function createAdminSurvey(
  api: ApiClient,
  payload: CreateWishSurveyCampaignRequest,
): Promise<WishSurveyCampaignResponse> {
  return api.request<WishSurveyCampaignResponse>('/api/v1/admin/surveys', {
    method: 'POST',
    body: payload,
  });
}

export async function openAdminSurvey(
  api: ApiClient,
  campaignId: string,
): Promise<WishSurveyCampaignResponse> {
  return api.request<WishSurveyCampaignResponse>(
    `/api/v1/admin/surveys/${encodeURIComponent(campaignId)}/open`,
    {
      method: 'POST',
    },
  );
}

export async function closeAdminSurvey(
  api: ApiClient,
  campaignId: string,
): Promise<WishSurveyCampaignResponse> {
  return api.request<WishSurveyCampaignResponse>(
    `/api/v1/admin/surveys/${encodeURIComponent(campaignId)}/close`,
    {
      method: 'POST',
    },
  );
}

export async function fetchAdminSurveyReport(
  api: ApiClient,
  campaignId: string,
): Promise<WishSurveyDemandReportResponse> {
  return api.request<WishSurveyDemandReportResponse>(
    `/api/v1/admin/surveys/${encodeURIComponent(campaignId)}/report`,
  );
}
