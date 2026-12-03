import type { ApiClient } from '@/shared/api/useApiClient';
import type {
  AcademicTermResponse,
  AcademicTermStatus,
  CoursePrerequisiteResponse,
  CourseResponse,
  PrerequisiteRelationType,
} from '@/shared/lib/types';

export type MinGradeCode = 'D' | 'D+' | 'C' | 'C+' | 'B' | 'B+' | 'A' | 'A+';

export const MIN_GRADE_OPTIONS: readonly MinGradeCode[] = [
  'D',
  'D+',
  'C',
  'C+',
  'B',
  'B+',
  'A',
  'A+',
];

export const PREREQUISITE_RELATION_OPTIONS: readonly PrerequisiteRelationType[] = [
  'PREREQUISITE',
  'PRIOR_STUDY',
  'COREQUISITE',
];

export interface CreateAcademicTermRequest {
  code: string;
  name: string;
  startDate: string;
  endDate: string;
}

export interface TransitionAcademicTermStatusRequest {
  targetStatus: AcademicTermStatus;
}

export interface FacultyResponse {
  id: string;
  code: string;
  name: string;
  active: boolean;
}

export interface CreateFacultyRequest {
  code: string;
  name: string;
}

export interface MajorResponse {
  id: string;
  facultyId: string;
  facultyCode: string;
  code: string;
  name: string;
  totalRequiredCredits: number;
  active: boolean;
}

export interface CreateMajorRequest {
  facultyId: string;
  code: string;
  name: string;
  totalRequiredCredits: number;
}

export interface CurriculumCourseResponse {
  id: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  credits: number;
  recommendedSemester: number;
  mandatory: boolean;
}

export interface CurriculumResponse {
  id: string;
  majorId: string;
  majorCode: string;
  cohortCode: string;
  name: string;
  active: boolean;
  courses: CurriculumCourseResponse[];
}

export interface CreateCurriculumRequest {
  majorId: string;
  cohortCode: string;
  name: string;
}

export interface AddCurriculumCourseRequest {
  courseId: string;
  recommendedSemester: number;
  mandatory: boolean;
}

export interface CreateCourseRequest {
  code: string;
  name: string;
  credits: number;
  departmentCode: string;
}

export interface AddCoursePrerequisiteRequest {
  requiredCourseId: string;
  relationType: PrerequisiteRelationType;
  minGrade: MinGradeCode | string;
}

export async function fetchAcademicTerms(api: ApiClient): Promise<AcademicTermResponse[]> {
  return api.request<AcademicTermResponse[]>('/api/v1/academic/terms');
}

export async function fetchAcademicTermById(
  api: ApiClient,
  termId: string,
): Promise<AcademicTermResponse> {
  return api.request<AcademicTermResponse>(
    `/api/v1/academic/terms/${encodeURIComponent(termId)}`,
  );
}

export async function createAcademicTerm(
  api: ApiClient,
  payload: CreateAcademicTermRequest,
): Promise<AcademicTermResponse> {
  return api.request<AcademicTermResponse>('/api/v1/academic/terms', {
    method: 'POST',
    body: payload,
  });
}

export async function transitionAcademicTermStatus(
  api: ApiClient,
  termId: string,
  payload: TransitionAcademicTermStatusRequest,
): Promise<AcademicTermResponse> {
  return api.request<AcademicTermResponse>(
    `/api/v1/academic/terms/${encodeURIComponent(termId)}/status`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
}

export async function fetchFaculties(api: ApiClient): Promise<FacultyResponse[]> {
  return api.request<FacultyResponse[]>('/api/v1/academic/faculties');
}

export async function createFaculty(
  api: ApiClient,
  payload: CreateFacultyRequest,
): Promise<FacultyResponse> {
  return api.request<FacultyResponse>('/api/v1/academic/faculties', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchMajors(api: ApiClient): Promise<MajorResponse[]> {
  return api.request<MajorResponse[]>('/api/v1/academic/majors');
}

export async function createMajor(
  api: ApiClient,
  payload: CreateMajorRequest,
): Promise<MajorResponse> {
  return api.request<MajorResponse>('/api/v1/academic/majors', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchCurriculum(
  api: ApiClient,
  majorId: string,
  cohortCode: string,
): Promise<CurriculumResponse> {
  const params = new URLSearchParams({
    majorId,
    cohortCode,
  });
  return api.request<CurriculumResponse>(`/api/v1/academic/curricula?${params.toString()}`);
}

export async function createCurriculum(
  api: ApiClient,
  payload: CreateCurriculumRequest,
): Promise<CurriculumResponse> {
  return api.request<CurriculumResponse>('/api/v1/academic/curricula', {
    method: 'POST',
    body: payload,
  });
}

export async function addCurriculumCourse(
  api: ApiClient,
  curriculumId: string,
  payload: AddCurriculumCourseRequest,
): Promise<CurriculumResponse> {
  return api.request<CurriculumResponse>(
    `/api/v1/academic/curricula/${encodeURIComponent(curriculumId)}/courses`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export async function fetchCourses(api: ApiClient): Promise<CourseResponse[]> {
  return api.request<CourseResponse[]>('/api/v1/courses');
}

export async function fetchCourseById(
  api: ApiClient,
  courseId: string,
): Promise<CourseResponse> {
  return api.request<CourseResponse>(`/api/v1/courses/${encodeURIComponent(courseId)}`);
}

export async function createCourse(
  api: ApiClient,
  payload: CreateCourseRequest,
): Promise<CourseResponse> {
  return api.request<CourseResponse>('/api/v1/courses', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchCoursePrerequisites(
  api: ApiClient,
  courseId: string,
): Promise<CoursePrerequisiteResponse[]> {
  return api.request<CoursePrerequisiteResponse[]>(
    `/api/v1/courses/${encodeURIComponent(courseId)}/prerequisites`,
  );
}

export async function addCoursePrerequisite(
  api: ApiClient,
  courseId: string,
  payload: AddCoursePrerequisiteRequest,
): Promise<CoursePrerequisiteResponse> {
  return api.request<CoursePrerequisiteResponse>(
    `/api/v1/courses/${encodeURIComponent(courseId)}/prerequisites`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export async function removeCoursePrerequisite(
  api: ApiClient,
  courseId: string,
  prerequisiteId: string,
): Promise<void> {
  await api.request<void>(
    `/api/v1/courses/${encodeURIComponent(courseId)}/prerequisites/${encodeURIComponent(prerequisiteId)}`,
    {
      method: 'DELETE',
    },
  );
}
