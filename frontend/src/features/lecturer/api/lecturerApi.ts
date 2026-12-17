import { ApiProblemError } from '@/shared/api/problemDetail';
import type { ApiClient } from '@/shared/api/useApiClient';
import type {
  AcademicTermResponse,
  CourseSectionDetailResponse,
  EnrollmentActionType,
  EnrollmentPolicyResponse,
  LecturerStatus,
  SectionStatus,
} from '@/shared/lib/types';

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

export interface SectionSeatResponse {
  sectionId: number;
  availableSeats: number;
  maxCapacity: number;
  status: SectionStatus;
}

export interface OptionalTermSeatsResult {
  available: boolean;
  seats: SectionSeatResponse[];
}

export async function fetchMyLecturerProfile(api: ApiClient): Promise<LecturerProfileResponse> {
  return api.request<LecturerProfileResponse>('/api/v1/lecturers/me');
}

export async function fetchAcademicTerms(api: ApiClient): Promise<AcademicTermResponse[]> {
  return api.request<AcademicTermResponse[]>('/api/v1/academic/terms');
}

export async function fetchMyTeachingSections(
  api: ApiClient,
  termId: string,
): Promise<CourseSectionDetailResponse[]> {
  return api.request<CourseSectionDetailResponse[]>(
    `/api/v1/lecturers/me/sections?termId=${encodeURIComponent(termId)}`,
  );
}

export async function fetchActiveTermPolicy(
  api: ApiClient,
  termId: string,
): Promise<EnrollmentPolicyResponse | null> {
  try {
    return await api.request<EnrollmentPolicyResponse>(
      `/api/v1/policies/terms/${encodeURIComponent(termId)}/active`,
    );
  } catch (error) {
    if (
      error instanceof ApiProblemError &&
      (error.problem.status === 404 || error.problem.errorCode === 'ACTIVE_POLICY_NOT_FOUND')
    ) {
      return null;
    }
    throw error;
  }
}

export async function fetchTermSeatsOptional(
  api: ApiClient,
  termId: string,
): Promise<OptionalTermSeatsResult> {
  try {
    const seats = await api.request<SectionSeatResponse[]>(
      `/api/v1/enrollments/seats?termId=${encodeURIComponent(termId)}`,
    );
    return { available: true, seats };
  } catch (error) {
    if (
      error instanceof ApiProblemError &&
      (error.problem.status === 502 ||
        error.problem.status === 503 ||
        error.problem.status === 504 ||
        error.problem.status === 404)
    ) {
      return { available: false, seats: [] };
    }
    if (error instanceof TypeError) {
      return { available: false, seats: [] };
    }
    throw error;
  }
}

export async function fetchSectionDetail(
  api: ApiClient,
  sectionId: number,
): Promise<CourseSectionDetailResponse> {
  return api.request<CourseSectionDetailResponse>(`/api/v1/sections/${sectionId}`);
}

export async function fetchSectionRoster(
  api: ApiClient,
  sectionId: number,
): Promise<SectionRosterEntryResponse[]> {
  return api.request<SectionRosterEntryResponse[]>(
    `/api/v1/lecturers/me/sections/${sectionId}/roster`,
  );
}
