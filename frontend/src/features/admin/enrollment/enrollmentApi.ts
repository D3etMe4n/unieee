import { ApiProblemError } from '@/shared/api/problemDetail';
import type { ApiClient } from '@/shared/api/useApiClient';
import type {
  AcademicTermResponse,
  AcademicTermStatus,
  CourseSectionSummaryResponse,
  EnrollmentAction,
  EnrollmentPolicyResponse,
  HotPathEnrollmentState,
  SectionStatus,
  WindowStatus,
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

export interface TransitionAcademicTermStatusRequest {
  targetStatus: AcademicTermStatus;
}

export interface SectionSeatResponse {
  sectionId: number;
  availableSeats: number;
  maxCapacity: number;
  status: SectionStatus;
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

export interface RegistrationCacheWarmupResponse {
  termId: string;
  warmedSections: number;
  redisEnabled: boolean;
  warmedAt: string;
}

export interface CreateEnrollmentPolicyRequest {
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
}

export type UpdateEnrollmentPolicyRequest = Omit<
  CreateEnrollmentPolicyRequest,
  'termId' | 'policyCode'
>;

export interface PolicySnapshotResponse {
  snapshotId: string;
  termId: string;
  policyId: string;
  snapshotVersion: number;
  checksumSha256: string;
  payload: Record<string, unknown>;
  exportedBy: string;
  exportedAt: string;
}

export type SimulationAction = 'REGISTER' | 'RETAKE' | 'IMPROVE';

export interface EvaluatePolicyRequest {
  termId: string;
  studentId: string;
  candidateSectionId: number;
  action: SimulationAction;
  failFast: boolean;
  evaluatedAt?: string | null;
}

export interface PolicyRuleViolationResponse {
  ruleCode: string;
  reasonCode: string;
  message: string;
}

export interface PolicyEvaluationResponse {
  allowed: boolean;
  policyId: string;
  policyCode: string;
  currentConfirmedCredits: number;
  projectedCredits: number;
  effectiveMaxCredits: number;
  violations: PolicyRuleViolationResponse[];
}

export interface RegistrationWindowResponse {
  id: string;
  termId: string;
  name: string;
  allowedCohorts: string[];
  allowedFaculties: string[];
  allowedActions: EnrollmentAction[];
  startAt: string;
  endAt: string;
  status: WindowStatus;
}

export interface CreateRegistrationWindowRequest {
  termId: string;
  name: string;
  allowedCohorts: string[];
  allowedFaculties: string[];
  allowedActions: EnrollmentAction[];
  startAt: string;
  endAt: string;
}

export type UpdateRegistrationWindowRequest = Omit<CreateRegistrationWindowRequest, 'termId'>;

export interface WindowEligibilityRequest {
  termId: string;
  cohortCode: string;
  facultyCode: string;
  action: EnrollmentAction;
  evaluatedAt?: string | null;
}

export interface WindowEligibilityResponse {
  eligible: boolean;
  matchedWindowId: string | null;
  matchedWindowName: string | null;
  reasonCode: string | null;
  message: string;
}

export interface AdminEnrollmentAddRequest {
  studentId: string;
  sectionId: number;
  reason: string;
  bypassCapacity: boolean;
  bypassScheduleConflict: boolean;
}

export interface AdminEnrollmentDropRequest {
  studentId: string;
  sectionId: number;
  reason: string;
}

export interface AdminEnrollmentTransferRequest {
  studentId: string;
  fromSectionId: number;
  toSectionId: number;
  reason: string;
  bypassCapacity: boolean;
  bypassScheduleConflict: boolean;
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
  actionType: string;
  status: string;
  overrideReason: string | null;
  actedBy: string | null;
  createdAt: string;
}

export interface EnrollmentEventResponse {
  seq: number;
  eventId: string;
  termId: string;
  studentId: string;
  sectionId: number;
  eventType: string;
  status: string;
  reasonCode: string | null;
  auditNote: string | null;
  actedBy: string | null;
  createdAt: string;
}

export interface ReconciliationItemResponse {
  sectionId: number;
  sectionCode: string;
  recordedEnrolledCount: number;
  actualConfirmedCount: number;
  drift: number;
}

export interface ReconciliationReportResponse {
  termId: string;
  totalSectionsChecked: number;
  mismatchCount: number;
  mismatches: ReconciliationItemResponse[];
}

export interface AdminEnrollmentApi {
  getAcademicTerms: () => Promise<AcademicTermResponse[]>;
  transitionTermStatus: (
    termId: string,
    payload: TransitionAcademicTermStatusRequest,
  ) => Promise<AcademicTermResponse>;
  getSectionsByTerm: (termId: string) => Promise<CourseSectionSummaryResponse[]>;
  getAdminStudents: () => Promise<StudentProfileResponse[]>;
  getHotPathSeats: (termId: string) => Promise<SectionSeatResponse[]>;
  getHotPathEventStatus: (eventId: string) => Promise<EnrollmentStatusResponse>;
  warmRegistrationCache: (termId: string) => Promise<RegistrationCacheWarmupResponse>;

  listPolicies: (termId: string) => Promise<EnrollmentPolicyResponse[]>;
  createPolicy: (payload: CreateEnrollmentPolicyRequest) => Promise<EnrollmentPolicyResponse>;
  updatePolicy: (
    policyId: string,
    payload: UpdateEnrollmentPolicyRequest,
  ) => Promise<EnrollmentPolicyResponse>;
  activatePolicy: (policyId: string) => Promise<EnrollmentPolicyResponse>;
  getLatestPolicySnapshot: (termId: string) => Promise<PolicySnapshotResponse | null>;
  exportPolicySnapshot: (termId: string) => Promise<PolicySnapshotResponse>;
  simulatePolicy: (payload: EvaluatePolicyRequest) => Promise<PolicyEvaluationResponse>;

  listWindows: (termId: string) => Promise<RegistrationWindowResponse[]>;
  createWindow: (payload: CreateRegistrationWindowRequest) => Promise<RegistrationWindowResponse>;
  updateWindow: (
    windowId: string,
    payload: UpdateRegistrationWindowRequest,
  ) => Promise<RegistrationWindowResponse>;
  activateWindow: (windowId: string) => Promise<RegistrationWindowResponse>;
  pauseWindow: (windowId: string) => Promise<RegistrationWindowResponse>;
  closeWindow: (windowId: string) => Promise<RegistrationWindowResponse>;
  checkWindowEligibility: (payload: WindowEligibilityRequest) => Promise<WindowEligibilityResponse>;

  adminAddEnrollment: (payload: AdminEnrollmentAddRequest) => Promise<EnrollmentResponse>;
  adminDropEnrollment: (payload: AdminEnrollmentDropRequest) => Promise<EnrollmentResponse>;
  adminTransferEnrollment: (payload: AdminEnrollmentTransferRequest) => Promise<EnrollmentResponse>;
  listStudentEnrollmentEvents: (studentId: string) => Promise<EnrollmentEventResponse[]>;
  reconcileTerm: (termId: string) => Promise<ReconciliationReportResponse>;
}

export function createAdminEnrollmentApi(client: ApiClient): AdminEnrollmentApi {
  return {
    getAcademicTerms() {
      return client.request<AcademicTermResponse[]>('/api/v1/academic/terms');
    },

    transitionTermStatus(termId: string, payload: TransitionAcademicTermStatusRequest) {
      return client.request<AcademicTermResponse>(
        `/api/v1/academic/terms/${encodeURIComponent(termId)}/status`,
        {
          method: 'PATCH',
          body: payload,
        },
      );
    },

    getSectionsByTerm(termId: string) {
      return client.request<CourseSectionSummaryResponse[]>(
        `/api/v1/sections?termId=${encodeURIComponent(termId)}`,
      );
    },

    getAdminStudents() {
      return client.request<StudentProfileResponse[]>('/api/v1/admin/students');
    },

    getHotPathSeats(termId: string) {
      return client.request<SectionSeatResponse[]>(
        `/api/v1/enrollments/seats?termId=${encodeURIComponent(termId)}`,
      );
    },

    getHotPathEventStatus(eventId: string) {
      return client.request<EnrollmentStatusResponse>(
        `/api/v1/enrollments/status/${encodeURIComponent(eventId)}`,
      );
    },

    warmRegistrationCache(termId: string) {
      return client.request<RegistrationCacheWarmupResponse>(
        `/api/v1/admin/enrollments/terms/${encodeURIComponent(termId)}/warm-cache`,
        { method: 'POST' },
      );
    },

    listPolicies(termId: string) {
      return client.request<EnrollmentPolicyResponse[]>(
        `/api/v1/admin/policies?termId=${encodeURIComponent(termId)}`,
      );
    },

    createPolicy(payload: CreateEnrollmentPolicyRequest) {
      return client.request<EnrollmentPolicyResponse>('/api/v1/admin/policies', {
        method: 'POST',
        body: payload,
      });
    },

    updatePolicy(policyId: string, payload: UpdateEnrollmentPolicyRequest) {
      return client.request<EnrollmentPolicyResponse>(
        `/api/v1/admin/policies/${encodeURIComponent(policyId)}`,
        {
          method: 'PUT',
          body: payload,
        },
      );
    },

    activatePolicy(policyId: string) {
      return client.request<EnrollmentPolicyResponse>(
        `/api/v1/admin/policies/${encodeURIComponent(policyId)}/activate`,
        { method: 'POST' },
      );
    },

    async getLatestPolicySnapshot(termId: string) {
      try {
        return await client.request<PolicySnapshotResponse>(
          `/api/v1/admin/policies/terms/${encodeURIComponent(termId)}/snapshot`,
        );
      } catch (err) {
        if (
          err instanceof ApiProblemError &&
          err.problem.status === 404 &&
          (err.problem.errorCode === 'POLICY_SNAPSHOT_NOT_FOUND' ||
            err.problem.errorCode === 'RESOURCE_NOT_FOUND')
        ) {
          return null;
        }
        throw err;
      }
    },

    exportPolicySnapshot(termId: string) {
      return client.request<PolicySnapshotResponse>(
        `/api/v1/admin/policies/terms/${encodeURIComponent(termId)}/export-snapshot`,
        { method: 'POST' },
      );
    },

    simulatePolicy(payload: EvaluatePolicyRequest) {
      return client.request<PolicyEvaluationResponse>('/api/v1/admin/policies/simulate', {
        method: 'POST',
        body: payload,
      });
    },

    listWindows(termId: string) {
      return client.request<RegistrationWindowResponse[]>(
        `/api/v1/admin/windows?termId=${encodeURIComponent(termId)}`,
      );
    },

    createWindow(payload: CreateRegistrationWindowRequest) {
      return client.request<RegistrationWindowResponse>('/api/v1/admin/windows', {
        method: 'POST',
        body: payload,
      });
    },

    updateWindow(windowId: string, payload: UpdateRegistrationWindowRequest) {
      return client.request<RegistrationWindowResponse>(
        `/api/v1/admin/windows/${encodeURIComponent(windowId)}`,
        {
          method: 'PUT',
          body: payload,
        },
      );
    },

    activateWindow(windowId: string) {
      return client.request<RegistrationWindowResponse>(
        `/api/v1/admin/windows/${encodeURIComponent(windowId)}/activate`,
        { method: 'POST' },
      );
    },

    pauseWindow(windowId: string) {
      return client.request<RegistrationWindowResponse>(
        `/api/v1/admin/windows/${encodeURIComponent(windowId)}/pause`,
        { method: 'POST' },
      );
    },

    closeWindow(windowId: string) {
      return client.request<RegistrationWindowResponse>(
        `/api/v1/admin/windows/${encodeURIComponent(windowId)}/close`,
        { method: 'POST' },
      );
    },

    checkWindowEligibility(payload: WindowEligibilityRequest) {
      return client.request<WindowEligibilityResponse>('/api/v1/admin/windows/check-eligibility', {
        method: 'POST',
        body: payload,
      });
    },

    adminAddEnrollment(payload: AdminEnrollmentAddRequest) {
      return client.request<EnrollmentResponse>('/api/v1/admin/enrollments/add', {
        method: 'POST',
        body: payload,
      });
    },

    adminDropEnrollment(payload: AdminEnrollmentDropRequest) {
      return client.request<EnrollmentResponse>('/api/v1/admin/enrollments/drop', {
        method: 'POST',
        body: payload,
      });
    },

    adminTransferEnrollment(payload: AdminEnrollmentTransferRequest) {
      return client.request<EnrollmentResponse>('/api/v1/admin/enrollments/transfer', {
        method: 'POST',
        body: payload,
      });
    },

    listStudentEnrollmentEvents(studentId: string) {
      return client.request<EnrollmentEventResponse[]>(
        `/api/v1/admin/enrollments/students/${encodeURIComponent(studentId)}/events`,
      );
    },

    reconcileTerm(termId: string) {
      return client.request<ReconciliationReportResponse>(
        `/api/v1/admin/enrollments/terms/${encodeURIComponent(termId)}/reconcile`,
      );
    },
  };
}
