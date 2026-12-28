import { ApiProblemError } from '@/shared/api/problemDetail';
import type { ApiClient } from '@/shared/api/useApiClient';
import type {
  AcademicTermResponse,
  CoursePrerequisiteResponse,
  CourseResponse,
  CourseSectionDetailResponse,
  CourseSectionSummaryResponse,
  EnrollmentPolicyResponse,
} from '@/shared/lib/types';
import type {
  AiAdvisorChatRequest,
  AiAdvisorScheduleSuggestionResponse,
  DropSectionRequest,
  EnrollmentAcceptedResponse,
  EnrollmentResponse,
  EnrollmentStatusResponse,
  MyEnrollmentsResponse,
  RegisterSectionRequest,
  SectionSeatResponse,
  StudentCourseResultResponse,
  StudentProfileResponse,
  StudentWishSurveyResponse,
  SubmitWishSurveyRequest,
  WishSurveyCampaignResponse,
} from '@/features/student/types';

export interface StudentApi {
  getMyProfile: () => Promise<StudentProfileResponse>;
  getAcademicTerms: () => Promise<AcademicTermResponse[]>;
  getMyResults: () => Promise<StudentCourseResultResponse[]>;
  getActivePolicy: (termId: string) => Promise<EnrollmentPolicyResponse | null>;
  getSectionsByTerm: (termId: string) => Promise<CourseSectionSummaryResponse[]>;
  getSectionDetail: (sectionId: number) => Promise<CourseSectionDetailResponse>;
  getCoursePrerequisites: (courseId: string) => Promise<CoursePrerequisiteResponse[]>;
  getCourses: () => Promise<CourseResponse[]>;
  getMyTimetable: (termId: string) => Promise<EnrollmentResponse[]>;
  getHotPathSeats: (termId: string) => Promise<SectionSeatResponse[]>;
  getHotPathMyEnrollments: (termId: string) => Promise<MyEnrollmentsResponse>;
  registerSection: (
    payload: RegisterSectionRequest,
    idempotencyKey: string,
  ) => Promise<EnrollmentAcceptedResponse>;
  dropSection: (
    payload: DropSectionRequest,
    idempotencyKey: string,
  ) => Promise<EnrollmentAcceptedResponse>;
  getEnrollmentStatus: (eventId: string) => Promise<EnrollmentStatusResponse>;
  getSurveysByTerm: (termId: string) => Promise<WishSurveyCampaignResponse[]>;
  getMySurveyWishes: (campaignId: string) => Promise<StudentWishSurveyResponse | null>;
  submitMySurveyWishes: (
    campaignId: string,
    payload: SubmitWishSurveyRequest,
  ) => Promise<StudentWishSurveyResponse>;
  askAiAdvisor: (payload: AiAdvisorChatRequest) => Promise<AiAdvisorScheduleSuggestionResponse>;
}

export function createStudentApi(client: ApiClient): StudentApi {
  return {
    getMyProfile() {
      return client.request<StudentProfileResponse>('/api/v1/students/me');
    },

    getAcademicTerms() {
      return client.request<AcademicTermResponse[]>('/api/v1/academic/terms');
    },

    getMyResults() {
      return client.request<StudentCourseResultResponse[]>('/api/v1/students/me/results');
    },

    async getActivePolicy(termId: string) {
      try {
        return await client.request<EnrollmentPolicyResponse>(
          `/api/v1/policies/terms/${encodeURIComponent(termId)}/active`,
        );
      } catch (err) {
        if (
          err instanceof ApiProblemError &&
          err.problem.status === 404 &&
          err.problem.errorCode === 'ACTIVE_POLICY_NOT_FOUND'
        ) {
          return null;
        }
        throw err;
      }
    },

    getSectionsByTerm(termId: string) {
      return client.request<CourseSectionSummaryResponse[]>(
        `/api/v1/sections?termId=${encodeURIComponent(termId)}`,
      );
    },

    getSectionDetail(sectionId: number) {
      return client.request<CourseSectionDetailResponse>(`/api/v1/sections/${sectionId}`);
    },

    getCoursePrerequisites(courseId: string) {
      return client.request<CoursePrerequisiteResponse[]>(
        `/api/v1/courses/${encodeURIComponent(courseId)}/prerequisites`,
      );
    },

    getCourses() {
      return client.request<CourseResponse[]>('/api/v1/courses');
    },

    getMyTimetable(termId: string) {
      return client.request<EnrollmentResponse[]>(
        `/api/v1/students/me/timetable?termId=${encodeURIComponent(termId)}`,
      );
    },

    getHotPathSeats(termId: string) {
      return client.request<SectionSeatResponse[]>(
        `/api/v1/enrollments/seats?termId=${encodeURIComponent(termId)}`,
      );
    },

    getHotPathMyEnrollments(termId: string) {
      return client.request<MyEnrollmentsResponse>(
        `/api/v1/enrollments/me?termId=${encodeURIComponent(termId)}`,
      );
    },

    registerSection(payload: RegisterSectionRequest, idempotencyKey: string) {
      return client.request<EnrollmentAcceptedResponse>('/api/v1/enrollments/register', {
        method: 'POST',
        body: payload,
        idempotencyKey,
      });
    },

    dropSection(payload: DropSectionRequest, idempotencyKey: string) {
      return client.request<EnrollmentAcceptedResponse>('/api/v1/enrollments/drop', {
        method: 'POST',
        body: payload,
        idempotencyKey,
      });
    },

    getEnrollmentStatus(eventId: string) {
      return client.request<EnrollmentStatusResponse>(
        `/api/v1/enrollments/status/${encodeURIComponent(eventId)}`,
      );
    },

    getSurveysByTerm(termId: string) {
      return client.request<WishSurveyCampaignResponse[]>(
        `/api/v1/surveys?termId=${encodeURIComponent(termId)}`,
      );
    },

    async getMySurveyWishes(campaignId: string) {
      try {
        return await client.request<StudentWishSurveyResponse>(
          `/api/v1/surveys/${encodeURIComponent(campaignId)}/my-wishes`,
        );
      } catch (err) {
        if (err instanceof ApiProblemError && err.problem.status === 404) {
          return null;
        }
        throw err;
      }
    },

    submitMySurveyWishes(campaignId: string, payload: SubmitWishSurveyRequest) {
      return client.request<StudentWishSurveyResponse>(
        `/api/v1/surveys/${encodeURIComponent(campaignId)}/my-wishes`,
        {
          method: 'PUT',
          body: payload,
        },
      );
    },

    askAiAdvisor(payload: AiAdvisorChatRequest) {
      return client.request<AiAdvisorScheduleSuggestionResponse>('/api/v1/ai/advisor/chat', {
        method: 'POST',
        body: payload,
      });
    },
  };
}
