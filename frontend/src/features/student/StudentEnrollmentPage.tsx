import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApiClient } from '@/shared/api/useApiClient';
import { ApiProblemError, type ProblemDetail } from '@/shared/api/problemDetail';
import { createManagedSseStream } from '@/shared/api/sseClient';
import type {
  SseConnectionStatus,
  SseEnrollmentConfirmedPayload,
  SseEnrollmentRevertedPayload,
  SseGateStateChangedPayload,
  SseSectionSeatChangedPayload,
} from '@/shared/api/sseTypes';
import { useAuth } from '@/shared/auth/AuthContext';
import {
  translateActionType,
  translateEnrollmentState,
  translateGateState,
  translateSectionStatus,
  translateTermStatus,
} from '@/shared/lib/formatters';
import type {
  AcademicTermResponse,
  CoursePrerequisiteResponse,
  CourseSectionDetailResponse,
  CourseSectionSummaryResponse,
  EnrollmentPolicyResponse,
  GateState,
} from '@/shared/lib/types';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { RefreshCwIcon } from '@/shared/ui/icons';
import { SectionDetailInspector } from '@/features/student/components/SectionDetailInspector';
import { StudentStandingStrip } from '@/features/student/components/StudentStandingStrip';
import { createStudentApi } from '@/features/student/studentApi';
import {
  buildSseMePath,
  buildSseSectionsPath,
  createIdempotencyKey,
  findConflictingSections,
  getEnrollmentStateTone,
  getGateStateTone,
  getSectionStatusTone,
  getSseStatusTone,
  isHotPathServiceUnavailable,
  pickDefaultTermId,
  suggestRegisterAction,
  translateSseStatusVi,
} from '@/features/student/studentHelpers';
import type {
  LiveEnrollmentRecord,
  LiveSeatState,
  MyEnrollmentsResponse,
  RegisterActionChoice,
  SectionSeatResponse,
  StudentCourseResultResponse,
  StudentProfileResponse,
} from '@/features/student/types';
import '@/features/student/student.css';

type SectionFilterMode = 'ALL' | 'OPEN' | 'ENROLLED';

const ACTION_CHOICES: readonly { value: RegisterActionChoice; label: string }[] = [
  { value: 'REGISTER', label: 'Đăng ký mới' },
  { value: 'RETAKE', label: 'Học lại' },
  { value: 'IMPROVE', label: 'Cải thiện' },
];

export default function StudentEnrollmentPage() {
  const apiClient = useApiClient();
  const studentApi = useMemo(() => createStudentApi(apiClient), [apiClient]);
  const { getValidAccessToken } = useAuth();

  // Stage 1 state
  const [profile, setProfile] = useState<StudentProfileResponse | null>(null);
  const [terms, setTerms] = useState<AcademicTermResponse[]>([]);
  const [results, setResults] = useState<StudentCourseResultResponse[]>([]);
  const [selectedTermId, setSelectedTermId] = useState<string>('');
  const [stage1Loading, setStage1Loading] = useState(true);
  const [stage1Error, setStage1Error] = useState<unknown>(null);

  // Stage 2 state
  const [policy, setPolicy] = useState<EnrollmentPolicyResponse | null>(null);
  const [sections, setSections] = useState<CourseSectionSummaryResponse[]>([]);
  const [seatMap, setSeatMap] = useState<Record<number, LiveSeatState>>({});
  const [enrollmentsMap, setEnrollmentsMap] = useState<Record<number, LiveEnrollmentRecord>>({});
  const [hotPathCurrentCredits, setHotPathCurrentCredits] = useState<number | null>(null);
  const [hotPathDegraded, setHotPathDegraded] = useState(false);
  const [gateState, setGateState] = useState<GateState>('CLOSED');
  const [stage2Loading, setStage2Loading] = useState(false);
  const [stage2LoadedTermId, setStage2LoadedTermId] = useState<string>('');
  const [stage2Error, setStage2Error] = useState<unknown>(null);

  const activeTermIdRef = useRef<string>(selectedTermId);
  activeTermIdRef.current = selectedTermId;
  const termGenerationRef = useRef(0);
  const settledEventOutcomesRef = useRef<Map<string, 'CONFIRMED' | 'REVERTED'>>(new Map());

  // Stage 3 & on-demand detail/prerequisite cache
  const [sectionDetails, setSectionDetails] = useState<Record<number, CourseSectionDetailResponse>>({});
  const [coursePrereqs, setCoursePrereqs] = useState<Record<string, CoursePrerequisiteResponse[]>>({});
  const sectionDetailsRef = useRef<Record<number, CourseSectionDetailResponse>>({});
  sectionDetailsRef.current = sectionDetails;
  const coursePrereqsRef = useRef<Record<string, CoursePrerequisiteResponse[]>>({});
  coursePrereqsRef.current = coursePrereqs;

  const [inspectedSectionId, setInspectedSectionId] = useState<number | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);

  // UI controls & live SSE status
  const [searchText, setSearchText] = useState('');
  const [filterMode, setFilterMode] = useState<SectionFilterMode>('ALL');
  const [actionChoices, setActionChoices] = useState<Record<number, RegisterActionChoice>>({});
  const [pendingSectionIds, setPendingSectionIds] = useState<Record<number, boolean>>({});
  const [probingEventIds, setProbingEventIds] = useState<Record<string, boolean>>({});
  const [actionError, setActionError] = useState<unknown>(null);
  const [sectionsSseStatus, setSectionsSseStatus] = useState<SseConnectionStatus>('idle');
  const [meSseStatus, setMeSseStatus] = useState<SseConnectionStatus>('idle');

  const selectedTerm = useMemo(
    () => terms.find((t) => t.id === selectedTermId) ?? null,
    [terms, selectedTermId],
  );

  const isRegistrationOpen = selectedTerm?.status === 'REGISTRATION_OPEN';

  // Stage 1: Mount parallel fetch
  useEffect(() => {
    let active = true;
    setStage1Loading(true);
    setStage1Error(null);

    Promise.all([
      studentApi.getMyProfile(),
      studentApi.getAcademicTerms(),
      studentApi.getMyResults(),
    ])
      .then(([profileRes, termsRes, resultsRes]) => {
        if (!active) {
          return;
        }
        setProfile(profileRes);
        setTerms(termsRes);
        setResults(resultsRes);
        setSelectedTermId((prev) => prev || pickDefaultTermId(termsRes, ['REGISTRATION_OPEN', 'SURVEY_OPEN']));
      })
      .catch((err) => {
        if (active) {
          setStage1Error(err);
        }
      })
      .finally(() => {
        if (active) {
          setStage1Loading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [studentApi]);

  const applyHotPathSnapshot = useCallback(
    (seats: SectionSeatResponse[], myEnrollments: MyEnrollmentsResponse) => {
      setSeatMap((prev) => {
        const next = { ...prev };
        for (const s of seats) {
          next[s.sectionId] = {
            availableSeats: s.availableSeats,
            maxCapacity: s.maxCapacity,
            source: 'CONFIRMED',
          };
        }
        return next;
      });
      const nextEnrollments: Record<number, LiveEnrollmentRecord> = {};
      for (const item of myEnrollments.items) {
        nextEnrollments[item.sectionId] = {
          sectionId: item.sectionId,
          courseId: item.courseId,
          action: item.action,
          status: item.status,
          lastEventId: item.lastEventId,
        };
      }
      setEnrollmentsMap(nextEnrollments);
      setHotPathCurrentCredits(myEnrollments.currentCredits);
    },
    [],
  );

  const resyncHotPath = useCallback(
    async (termId: string) => {
      if (!termId) {
        return;
      }
      const requestGen = termGenerationRef.current;
      try {
        const [seats, myEnrollments] = await Promise.all([
          studentApi.getHotPathSeats(termId),
          studentApi.getHotPathMyEnrollments(termId),
        ]);
        if (activeTermIdRef.current !== termId || termGenerationRef.current !== requestGen) {
          return;
        }
        applyHotPathSnapshot(seats, myEnrollments);
        setHotPathDegraded(false);
      } catch (err) {
        if (activeTermIdRef.current !== termId || termGenerationRef.current !== requestGen) {
          return;
        }
        if (isHotPathServiceUnavailable(err)) {
          setHotPathDegraded(true);
        }
      }
    },
    [applyHotPathSnapshot, studentApi],
  );

  // Stage 2: On termId change, parallel fetch policy + sections + hot path / timetable
  useEffect(() => {
    if (!selectedTermId || !selectedTerm) {
      return undefined;
    }

    let active = true;
    const termIsOpen = selectedTerm.status === 'REGISTRATION_OPEN';
    termGenerationRef.current += 1;
    settledEventOutcomesRef.current.clear();

    setStage2Loading(true);
    setStage2LoadedTermId('');
    setStage2Error(null);
    setActionError(null);
    setHotPathDegraded(false);
    setInspectedSectionId(null);
    setGateState(termIsOpen ? 'OPEN' : 'CLOSED');

    const loadStage2 = async () => {
      const hotOrWarmPromise = termIsOpen
        ? Promise.all([
            studentApi.getHotPathSeats(selectedTermId),
            studentApi.getHotPathMyEnrollments(selectedTermId),
          ])
            .then(([seats, myEnrollments]) => ({
              mode: 'hot' as const,
              seats,
              myEnrollments,
            }))
            .catch(async (hotErr) => {
              if (isHotPathServiceUnavailable(hotErr)) {
                const fallbackTimetable = await studentApi.getMyTimetable(selectedTermId);
                return {
                  mode: 'degraded' as const,
                  fallbackTimetable,
                };
              }
              throw hotErr;
            })
        : studentApi.getMyTimetable(selectedTermId).then((timetable) => ({
            mode: 'warm' as const,
            timetable,
          }));

      const [policyRes, sectionsRes, enrollmentOutcome] = await Promise.all([
        studentApi.getActivePolicy(selectedTermId),
        studentApi.getSectionsByTerm(selectedTermId),
        hotOrWarmPromise,
      ]);

      if (!active) {
        return;
      }

      setPolicy(policyRes);
      setSections(sectionsRes);

      const initialSeats: Record<number, LiveSeatState> = {};
      for (const sec of sectionsRes) {
        initialSeats[sec.id] = {
          availableSeats: sec.availableSeats,
          maxCapacity: sec.maxCapacity,
          source: 'INITIAL',
        };
      }

      if (enrollmentOutcome.mode === 'hot') {
        for (const s of enrollmentOutcome.seats) {
          initialSeats[s.sectionId] = {
            availableSeats: s.availableSeats,
            maxCapacity: s.maxCapacity,
            source: 'CONFIRMED',
          };
        }
        setSeatMap(initialSeats);
        const nextMap: Record<number, LiveEnrollmentRecord> = {};
        for (const item of enrollmentOutcome.myEnrollments.items) {
          nextMap[item.sectionId] = {
            sectionId: item.sectionId,
            courseId: item.courseId,
            action: item.action,
            status: item.status,
            lastEventId: item.lastEventId,
          };
        }
        setEnrollmentsMap(nextMap);
        setHotPathCurrentCredits(enrollmentOutcome.myEnrollments.currentCredits);
        setHotPathDegraded(false);
      } else {
        setSeatMap(initialSeats);
        const list =
          enrollmentOutcome.mode === 'degraded'
            ? enrollmentOutcome.fallbackTimetable
            : enrollmentOutcome.timetable;
        const nextMap: Record<number, LiveEnrollmentRecord> = {};
        for (const row of list) {
          nextMap[row.sectionId] = {
            sectionId: row.sectionId,
            courseId: row.courseId,
            action: row.actionType,
            status: row.status,
            lastEventId: null,
            updatedAt: row.createdAt,
          };
        }
        setEnrollmentsMap(nextMap);
        setHotPathCurrentCredits(null);
        setHotPathDegraded(enrollmentOutcome.mode === 'degraded');
      }
      setStage2LoadedTermId(selectedTermId);
    };

    loadStage2()
      .catch((err) => {
        if (active) {
          setStage2Error(err);
        }
      })
      .finally(() => {
        if (active) {
          setStage2Loading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedTerm, selectedTermId, studentApi]);

  // Stage 3: Preload enrolled sections' details in parallel for immediate Bitmask conflict preview
  const activeEnrolledSectionIds = useMemo(() => {
    return Object.values(enrollmentsMap)
      .filter(
        (item) =>
          item.status === 'RESERVED' ||
          item.status === 'CONFIRMED' ||
          item.status === 'DROP_PENDING' ||
          item.status === 'ADMIN_OVERRIDE',
      )
      .map((item) => item.sectionId)
      .sort((a, b) => a - b);
  }, [enrollmentsMap]);

  const activeEnrolledIdsKey = activeEnrolledSectionIds.join(',');

  useEffect(() => {
    if (!activeEnrolledIdsKey) {
      return undefined;
    }
    const idsToFetch = activeEnrolledIdsKey
      .split(',')
      .map((raw) => Number.parseInt(raw, 10))
      .filter((id) => Number.isFinite(id) && !sectionDetailsRef.current[id]);

    if (idsToFetch.length === 0) {
      return undefined;
    }

    let active = true;
    Promise.all(
      idsToFetch.map((id) =>
        studentApi.getSectionDetail(id).catch(() => null),
      ),
    ).then((fetched) => {
      if (!active) {
        return;
      }
      setSectionDetails((prev) => {
        const next = { ...prev };
        for (const detail of fetched) {
          if (detail) {
            next[detail.id] = detail;
          }
        }
        return next;
      });
    });

    return () => {
      active = false;
    };
  }, [activeEnrolledIdsKey, studentApi]);

  // Visible sections (filter out DRAFT)
  const visibleSections = useMemo(
    () => sections.filter((s) => s.status !== 'DRAFT'),
    [sections],
  );

  const visibleSectionIdsKey = useMemo(
    () =>
      visibleSections
        .map((s) => s.id)
        .sort((a, b) => a - b)
        .slice(0, 500)
        .join(','),
    [visibleSections],
  );

  // Live 2 SSE Streams during REGISTRATION_OPEN when Hot Path is reachable and Stage 2 completed
  useEffect(() => {
    if (
      !selectedTermId ||
      !isRegistrationOpen ||
      hotPathDegraded ||
      stage2Loading ||
      stage2LoadedTermId !== selectedTermId
    ) {
      setSectionsSseStatus('idle');
      setMeSseStatus('idle');
      return undefined;
    }

    const sectionIds = visibleSectionIdsKey
      ? visibleSectionIdsKey.split(',').map((raw) => Number.parseInt(raw, 10))
      : [];

    const sectionsStream = createManagedSseStream({
      buildPath: () => buildSseSectionsPath(selectedTermId, sectionIds),
      getToken: (forceRefresh) => getValidAccessToken(forceRefresh),
      onStatusChange: setSectionsSseStatus,
      onResyncNeeded: () => {
        void resyncHotPath(selectedTermId);
      },
      onFrame: (frame) => {
        if (frame.event === 'section_seat_changed') {
          const payload = frame.payload as SseSectionSeatChangedPayload;
          if (payload.termId !== selectedTermId) {
            return;
          }
          setSeatMap((prev) => ({
            ...prev,
            [payload.sectionId]: {
              availableSeats: payload.availableSeats,
              maxCapacity: payload.maxCapacity,
              source: payload.source,
              updatedAt: payload.ts,
            },
          }));
        } else if (frame.event === 'gate_state_changed') {
          const payload = frame.payload as SseGateStateChangedPayload;
          if (payload.termId === selectedTermId) {
            setGateState(payload.gateState);
          }
        }
      },
    });

    const meStream = createManagedSseStream({
      buildPath: () => buildSseMePath(selectedTermId),
      getToken: (forceRefresh) => getValidAccessToken(forceRefresh),
      onStatusChange: setMeSseStatus,
      onResyncNeeded: () => {
        void resyncHotPath(selectedTermId);
      },
      onAuthError: (status) => {
        if (status === 403) {
          const problem: ProblemDetail = {
            type: 'urn:unieee:error:MISSING_STUDENT_ID_CLAIM',
            title: 'Không thể mở luồng cập nhật cá nhân',
            status: 403,
            detail: 'Tài khoản chưa có mã hồ sơ sinh viên (student_id) trong JWT.',
            instance: '/api/v1/sse/me',
            errorCode: 'MISSING_STUDENT_ID_CLAIM',
          };
          setActionError(new ApiProblemError(problem));
        }
      },
      onFrame: (frame) => {
        if (frame.event === 'enrollment_confirmed') {
          const payload = frame.payload as SseEnrollmentConfirmedPayload;
          if (payload.termId !== selectedTermId) {
            return;
          }
          settledEventOutcomesRef.current.set(payload.eventId, 'CONFIRMED');
          setSeatMap((prev) => ({
            ...prev,
            [payload.sectionId]: {
              availableSeats: payload.availableSeats,
              maxCapacity: payload.maxCapacity,
              source: 'CONFIRMED',
              updatedAt: payload.confirmedAt,
            },
          }));
          setEnrollmentsMap((prev) => {
            const existing = prev[payload.sectionId];
            const next = { ...prev };
            if (payload.status === 'DROPPED' || existing?.status === 'DROP_PENDING') {
              delete next[payload.sectionId];
            } else if (existing) {
              next[payload.sectionId] = {
                ...existing,
                status: payload.status || 'CONFIRMED',
                lastEventId: payload.eventId,
                updatedAt: payload.confirmedAt,
              };
            } else {
              next[payload.sectionId] = {
                sectionId: payload.sectionId,
                courseId: '',
                action: 'REGISTER',
                status: payload.status || 'CONFIRMED',
                lastEventId: payload.eventId,
                updatedAt: payload.confirmedAt,
              };
            }
            return next;
          });
          const snapshotGen = termGenerationRef.current;
          void studentApi
            .getHotPathMyEnrollments(selectedTermId)
            .then((fresh) => {
              if (
                activeTermIdRef.current !== selectedTermId ||
                termGenerationRef.current !== snapshotGen
              ) {
                return;
              }
              const nextMap: Record<number, LiveEnrollmentRecord> = {};
              for (const item of fresh.items) {
                nextMap[item.sectionId] = {
                  sectionId: item.sectionId,
                  courseId: item.courseId,
                  action: item.action,
                  status: item.status,
                  lastEventId: item.lastEventId,
                };
              }
              setEnrollmentsMap(nextMap);
              setHotPathCurrentCredits(fresh.currentCredits);
            })
            .catch(() => {
              // Silent refresh failure is handled by SSE resync or manual refresh.
            });
        } else if (frame.event === 'enrollment_reverted') {
          const payload = frame.payload as SseEnrollmentRevertedPayload;
          if (payload.termId !== selectedTermId) {
            return;
          }
          settledEventOutcomesRef.current.set(payload.eventId, 'REVERTED');
          setEnrollmentsMap((prev) => ({
            ...prev,
            [payload.sectionId]: {
              sectionId: payload.sectionId,
              courseId: payload.courseId,
              action: payload.action,
              status: 'REVERTED',
              lastEventId: payload.eventId,
              reasonCode: payload.reasonCode,
              reasonDetail: payload.reasonDetail,
              updatedAt: payload.revertedAt,
            },
          }));
          const revertProblem: ProblemDetail = {
            type: `urn:unieee:error:${payload.reasonCode}`,
            title: 'Đăng ký bị hoàn tác (REVERTED)',
            status: 409,
            detail: payload.reasonDetail || 'Máy chủ dữ liệu từ chối yêu cầu giữ chỗ.',
            instance: '/api/v1/sse/me',
            errorCode: payload.reasonCode,
            timestamp: payload.revertedAt,
          };
          setActionError(new ApiProblemError(revertProblem));
          void resyncHotPath(selectedTermId);
        } else if (frame.event === 'gate_state_changed') {
          const payload = frame.payload as SseGateStateChangedPayload;
          if (payload.termId === selectedTermId) {
            setGateState(payload.gateState);
          }
        }
      },
    });

    sectionsStream.start();
    meStream.start();

    return () => {
      sectionsStream.close();
      meStream.close();
    };
  }, [
    getValidAccessToken,
    hotPathDegraded,
    isRegistrationOpen,
    resyncHotPath,
    selectedTermId,
    stage2LoadedTermId,
    stage2Loading,
    studentApi,
    visibleSectionIdsKey,
  ]);

  const handleInspectSection = useCallback(
    async (section: CourseSectionSummaryResponse) => {
      if (inspectedSectionId === section.id) {
        setInspectedSectionId(null);
        return;
      }
      setInspectedSectionId(section.id);
      setInspectError(null);

      const needDetail = !sectionDetailsRef.current[section.id];
      const needPrereq = !coursePrereqsRef.current[section.courseId];

      if (!needDetail && !needPrereq) {
        return;
      }

      setInspectLoading(true);
      try {
        const [detailRes, prereqRes] = await Promise.all([
          needDetail ? studentApi.getSectionDetail(section.id) : Promise.resolve(null),
          needPrereq ? studentApi.getCoursePrerequisites(section.courseId) : Promise.resolve(null),
        ]);
        if (detailRes) {
          setSectionDetails((prev) => ({ ...prev, [detailRes.id]: detailRes }));
        }
        if (prereqRes) {
          setCoursePrereqs((prev) => ({ ...prev, [section.courseId]: prereqRes }));
        }
      } catch (err) {
        setInspectError(
          err instanceof Error
            ? `Không thể tải chi tiết lớp học phần: ${err.message}`
            : 'Không thể tải chi tiết lớp học phần.',
        );
      } finally {
        setInspectLoading(false);
      }
    },
    [inspectedSectionId, studentApi],
  );

  const handleRegister = useCallback(
    async (section: CourseSectionSummaryResponse) => {
      const action =
        actionChoices[section.id] ?? suggestRegisterAction(section.courseId, results);
      const requestGen = termGenerationRef.current;
      setActionError(null);
      setPendingSectionIds((prev) => ({ ...prev, [section.id]: true }));

      try {
        const accepted = await studentApi.registerSection(
          { sectionId: section.id, action },
          createIdempotencyKey(),
        );

        if (activeTermIdRef.current !== accepted.termId || termGenerationRef.current !== requestGen) {
          return;
        }

        const alreadySettled = settledEventOutcomesRef.current.has(accepted.eventId);

        setEnrollmentsMap((prev) => {
          const existing = prev[section.id];
          if (
            alreadySettled ||
            (existing &&
              existing.lastEventId === accepted.eventId &&
              (existing.status === 'CONFIRMED' ||
                existing.status === 'REVERTED' ||
                existing.status === 'DROPPED'))
          ) {
            return prev;
          }
          return {
            ...prev,
            [section.id]: {
              sectionId: accepted.sectionId,
              courseId: accepted.courseId,
              action: accepted.action,
              status: accepted.status,
              lastEventId: accepted.eventId,
              updatedAt: accepted.acceptedAt,
            },
          };
        });
        setSeatMap((prev) => {
          const existing = prev[section.id];
          if (alreadySettled && existing?.source === 'CONFIRMED') {
            return prev;
          }
          return {
            ...prev,
            [section.id]: {
              availableSeats: accepted.availableSeats,
              maxCapacity: accepted.maxCapacity,
              source: 'TENTATIVE',
              updatedAt: accepted.acceptedAt,
            },
          };
        });

        if (!sectionDetailsRef.current[section.id]) {
          void studentApi
            .getSectionDetail(section.id)
            .then((detail) => {
              setSectionDetails((prev) => ({ ...prev, [detail.id]: detail }));
            })
            .catch(() => {});
        }
      } catch (err) {
        if (termGenerationRef.current !== requestGen) {
          return;
        }
        setActionError(err);
        if (err instanceof ApiProblemError && err.problem.errorCode === 'GATE_CLOSED') {
          setGateState('CLOSED');
        }
        if (isHotPathServiceUnavailable(err)) {
          setHotPathDegraded(true);
        }
      } finally {
        setPendingSectionIds((prev) => ({ ...prev, [section.id]: false }));
      }
    },
    [actionChoices, results, studentApi],
  );

  const handleDrop = useCallback(
    async (section: CourseSectionSummaryResponse) => {
      const requestGen = termGenerationRef.current;
      setActionError(null);
      setPendingSectionIds((prev) => ({ ...prev, [section.id]: true }));

      try {
        const accepted = await studentApi.dropSection(
          { sectionId: section.id },
          createIdempotencyKey(),
        );
        if (activeTermIdRef.current !== accepted.termId || termGenerationRef.current !== requestGen) {
          return;
        }
        const alreadySettled = settledEventOutcomesRef.current.has(accepted.eventId);

        setEnrollmentsMap((prev) => {
          const existing = prev[section.id];
          if (
            alreadySettled ||
            (existing &&
              existing.lastEventId === accepted.eventId &&
              (existing.status === 'CONFIRMED' ||
                existing.status === 'REVERTED' ||
                existing.status === 'DROPPED'))
          ) {
            return prev;
          }
          return {
            ...prev,
            [section.id]: {
              sectionId: accepted.sectionId,
              courseId: accepted.courseId,
              action: accepted.action,
              status: accepted.status,
              lastEventId: accepted.eventId,
              updatedAt: accepted.acceptedAt,
            },
          };
        });
        setSeatMap((prev) => {
          const existing = prev[section.id];
          if (alreadySettled && existing?.source === 'CONFIRMED') {
            return prev;
          }
          return {
            ...prev,
            [section.id]: {
              availableSeats: accepted.availableSeats,
              maxCapacity: accepted.maxCapacity,
              source: 'TENTATIVE',
              updatedAt: accepted.acceptedAt,
            },
          };
        });
      } catch (err) {
        if (termGenerationRef.current !== requestGen) {
          return;
        }
        setActionError(err);
        if (isHotPathServiceUnavailable(err)) {
          setHotPathDegraded(true);
        }
      } finally {
        setPendingSectionIds((prev) => ({ ...prev, [section.id]: false }));
      }
    },
    [studentApi],
  );

  const handleProbeStatus = useCallback(
    async (eventId: string) => {
      const requestGen = termGenerationRef.current;
      setActionError(null);
      setProbingEventIds((prev) => ({ ...prev, [eventId]: true }));
      try {
        const statusRes = await studentApi.getEnrollmentStatus(eventId);
        if (
          activeTermIdRef.current !== statusRes.termId ||
          termGenerationRef.current !== requestGen
        ) {
          return;
        }
        if (statusRes.status === 'CONFIRMED' || statusRes.status === 'REVERTED') {
          settledEventOutcomesRef.current.set(statusRes.eventId, statusRes.status);
        }
        setEnrollmentsMap((prev) => {
          const next = { ...prev };
          if (statusRes.status === 'DROPPED') {
            delete next[statusRes.sectionId];
          } else {
            next[statusRes.sectionId] = {
              sectionId: statusRes.sectionId,
              courseId: statusRes.courseId,
              action: statusRes.action,
              status: statusRes.status,
              lastEventId: statusRes.eventId,
              reasonCode: statusRes.reasonCode,
              updatedAt: statusRes.updatedAt,
            };
          }
          return next;
        });
        if (statusRes.status === 'REVERTED' && statusRes.reasonCode) {
          const problem: ProblemDetail = {
            type: `urn:unieee:error:${statusRes.reasonCode}`,
            title: 'Đăng ký bị hoàn tác (REVERTED)',
            status: 409,
            detail: `Trạng thái kiểm tra từ hệ thống: ${statusRes.reasonCode}`,
            instance: `/api/v1/enrollments/status/${eventId}`,
            errorCode: statusRes.reasonCode,
            timestamp: statusRes.updatedAt,
          };
          setActionError(new ApiProblemError(problem));
        }
        if (selectedTermId) {
          void resyncHotPath(selectedTermId);
        }
      } catch (err) {
        setActionError(err);
      } finally {
        setProbingEventIds((prev) => ({ ...prev, [eventId]: false }));
      }
    },
    [resyncHotPath, selectedTermId, studentApi],
  );

  const sectionById = useMemo(() => {
    const map = new Map<number, CourseSectionSummaryResponse>();
    for (const s of sections) {
      map.set(s.id, s);
    }
    return map;
  }, [sections]);

  const filteredSections = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    return visibleSections.filter((sec) => {
      if (filterMode === 'OPEN' && sec.status !== 'OPEN') {
        return false;
      }
      if (filterMode === 'ENROLLED' && !enrollmentsMap[sec.id]) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        sec.courseCode.toLowerCase().includes(query) ||
        sec.courseName.toLowerCase().includes(query) ||
        sec.sectionCode.toLowerCase().includes(query)
      );
    });
  }, [enrollmentsMap, filterMode, searchText, visibleSections]);

  const enrolledItemsList = useMemo(
    () => Object.values(enrollmentsMap).sort((a, b) => a.sectionId - b.sectionId),
    [enrollmentsMap],
  );

  const enrolledCreditsComputed = useMemo(() => {
    const activeItems = enrolledItemsList.filter(
      (item) =>
        item.status === 'RESERVED' ||
        item.status === 'CONFIRMED' ||
        item.status === 'DROP_PENDING' ||
        item.status === 'ADMIN_OVERRIDE',
    );
    if (sections.length > 0) {
      let knownAllCredits = true;
      const sum = activeItems.reduce((acc, item) => {
        const sec = sectionById.get(item.sectionId);
        if (!sec) {
          knownAllCredits = false;
          return acc;
        }
        return acc + sec.credits;
      }, 0);
      if (knownAllCredits || hotPathCurrentCredits === null) {
        return sum;
      }
    }
    return hotPathCurrentCredits ?? 0;
  }, [enrolledItemsList, hotPathCurrentCredits, sectionById, sections.length]);

  const inspectedSummary = useMemo(
    () =>
      inspectedSectionId !== null
        ? visibleSections.find((s) => s.id === inspectedSectionId) ?? null
        : null,
    [inspectedSectionId, visibleSections],
  );

  const inspectedDetail =
    inspectedSectionId !== null ? sectionDetails[inspectedSectionId] ?? null : null;

  const inspectedPrereqs =
    inspectedSummary !== null ? coursePrereqs[inspectedSummary.courseId] ?? null : null;

  const enrolledDetailsForBitmask = useMemo(
    () =>
      activeEnrolledSectionIds
        .map((id) => sectionDetails[id])
        .filter((d): d is CourseSectionDetailResponse => Boolean(d)),
    [activeEnrolledSectionIds, sectionDetails],
  );

  const conflictingSections = useMemo(() => {
    if (!inspectedDetail) {
      return [];
    }
    return findConflictingSections(inspectedDetail, enrolledDetailsForBitmask);
  }, [enrolledDetailsForBitmask, inspectedDetail]);

  const canMutateHotPath = isRegistrationOpen && !hotPathDegraded && gateState === 'OPEN';

  return (
    <div className="student-stack">
      <div className="page-header">
        <div>
          <h1>Đăng ký học phần & Theo dõi Trực tiếp</h1>
          <p className="page-subtitle">
            Tra cứu lớp học phần, kiểm tra trùng tiết Bitmask và đăng ký trực tiếp qua luồng thời gian thực.
          </p>
        </div>

        <div className="student-toolbar-controls">
          <label className="field-group">
            <span className="field-label">Học kỳ</span>
            <select
              className="select"
              value={selectedTermId}
              onChange={(e) => setSelectedTermId(e.target.value)}
              aria-label="Chọn học kỳ"
              disabled={stage1Loading || terms.length === 0}
            >
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} — {t.name} ({translateTermStatus(t.status)})
                </option>
              ))}
            </select>
          </label>

          {isRegistrationOpen ? (
            <button
              type="button"
              className="btn"
              onClick={() => void resyncHotPath(selectedTermId)}
              disabled={stage2Loading}
            >
              <RefreshCwIcon />
              Đồng bộ sĩ số
            </button>
          ) : null}
        </div>
      </div>

      <ProblemAlert error={stage1Error} />
      <ProblemAlert error={stage2Error} />
      <ProblemAlert error={actionError} onDismiss={() => setActionError(null)} />

      {profile ? <StudentStandingStrip profile={profile} /> : null}

      {selectedTerm ? (
        <section className="live-gate-bar" aria-label="Trạng thái cổng đăng ký và kênh trực tiếp">
          <div className="live-gate-items">
            <div className="live-gate-item">
              <span className="text-muted">Trạng thái học kỳ:</span>
              <StatusBadge
                label={translateTermStatus(selectedTerm.status)}
                tone={isRegistrationOpen ? 'confirmed' : 'neutral'}
              />
            </div>

            <div className="live-gate-item">
              <span className="text-muted">Cổng đăng ký:</span>
              <StatusBadge
                label={translateGateState(gateState)}
                tone={getGateStateTone(gateState)}
              />
            </div>

            <div className="live-gate-item">
              <span className="text-muted">Kênh sĩ số:</span>
              <StatusBadge
                label={translateSseStatusVi(sectionsSseStatus, isRegistrationOpen && !hotPathDegraded)}
                tone={getSseStatusTone(sectionsSseStatus, isRegistrationOpen && !hotPathDegraded)}
              />
            </div>

            <div className="live-gate-item">
              <span className="text-muted">Kênh cá nhân:</span>
              <StatusBadge
                label={translateSseStatusVi(meSseStatus, isRegistrationOpen && !hotPathDegraded)}
                tone={getSseStatusTone(meSseStatus, isRegistrationOpen && !hotPathDegraded)}
              />
            </div>
          </div>

          <div className="live-gate-item tabular-nums">
            <span className="text-muted">Tín chỉ đang đăng ký:</span>
            <strong>
              {enrolledCreditsComputed}
              {policy?.enforceCreditLimit ? ` / ${policy.maxCredits}` : ''} TC
            </strong>
          </div>
        </section>
      ) : null}

      {hotPathDegraded ? (
        <div className="notice-banner notice-banner-warn" role="status">
          <strong>Cụm xử lý đăng ký trực tuyến (Hot Path) tạm thời gián đoạn (502/503).</strong>{' '}
          Hệ thống đang hiển thị dữ liệu lớp học phần và thời khóa biểu đã xác nhận từ máy chủ học vụ. Thao tác giữ chỗ và hủy lớp tạm khóa cho tới khi dịch vụ khôi phục.
        </div>
      ) : null}

      {policy ? (
        <section className="policy-strip tabular-nums" aria-label="Quy chế đăng ký áp dụng">
          <span>
            <strong>Quy chế:</strong> <span className="mono">{policy.policyCode}</span> — {policy.name}
          </span>
          <span>
            Tín chỉ: {policy.minCredits}–{policy.maxCredits} TC
            {policy.gpaBonusThreshold !== null && policy.maxCreditsWithBonus !== null
              ? ` (GPA ≥ ${policy.gpaBonusThreshold.toFixed(2)} tối đa ${policy.maxCreditsWithBonus} TC)`
              : ''}
          </span>
          <span>
            Kiểm tra tiên quyết: {policy.enforcePrerequisite ? 'Bắt buộc' : 'Không'}
          </span>
          <span>
            Học cải thiện: {policy.allowImprovePassedCourse ? `Cho phép (tối đa ${policy.maxImproveAttempts} lần)` : 'Không cho phép'}
          </span>
        </section>
      ) : null}

      {/* Enrolled & Pending Live Status Panel */}
      <section className="ledger-panel" aria-label="Danh sách lớp đang giữ chỗ và đã xác nhận">
        <div className="ledger-panel-header">
          <div>
            <h2 style={{ margin: 0 }}>Lớp đã đăng ký & Trạng thái xử lý</h2>
            <p className="page-subtitle">
              Theo dõi trạng thái giữ chỗ tạm thời (<span className="mono">RESERVED</span>), xác nhận ghi đĩa (<span className="mono">CONFIRMED</span>) hoặc hoàn tác (<span className="mono">REVERTED</span>).
            </p>
          </div>
          <span className="badge badge-accent tabular-nums">{enrolledItemsList.length} mục</span>
        </div>

        {enrolledItemsList.length === 0 ? (
          <p className="text-muted" style={{ margin: 0 }}>
            Bạn chưa giữ chỗ hoặc đăng ký lớp học phần nào trong học kỳ này.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Mã lớp</th>
                  <th>Học phần</th>
                  <th>Tín chỉ</th>
                  <th>Hình thức</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {enrolledItemsList.map((item) => {
                  const sec = sectionById.get(item.sectionId);
                  const isPending = item.status === 'RESERVED' || item.status === 'DROP_PENDING';
                  const isDroppable =
                    sec?.status === 'OPEN' &&
                    canMutateHotPath &&
                    (item.status === 'RESERVED' || item.status === 'CONFIRMED');
                  const isMutating = Boolean(pendingSectionIds[item.sectionId]);
                  const isProbing = item.lastEventId ? Boolean(probingEventIds[item.lastEventId]) : false;

                  return (
                    <tr key={item.sectionId}>
                      <td className="mono">{sec?.sectionCode ?? `#${item.sectionId}`}</td>
                      <td>
                        {sec ? (
                          <>
                            <span className="mono">{sec.courseCode}</span> — {sec.courseName}
                          </>
                        ) : (
                          <span className="mono">{item.courseId}</span>
                        )}
                      </td>
                      <td className="tabular-nums">{sec?.credits ?? '—'}</td>
                      <td>{translateActionType(item.action)}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <StatusBadge
                            label={translateEnrollmentState(item.status)}
                            tone={getEnrollmentStateTone(item.status)}
                          />
                          {item.reasonCode ? (
                            <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--signal-danger-ink)' }}>
                              {item.reasonCode}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <div className="section-action-cell">
                          {isPending && item.lastEventId ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={isProbing}
                              onClick={() => void handleProbeStatus(item.lastEventId as string)}
                            >
                              {isProbing ? 'Đang kiểm tra...' : 'Kiểm tra trạng thái'}
                            </button>
                          ) : null}
                          {sec ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              disabled={!isDroppable || isMutating}
                              onClick={() => void handleDrop(sec)}
                            >
                              {isMutating ? 'Đang xử lý...' : 'Hủy lớp'}
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section Inspector Drawer / Panel */}
      {inspectedSummary ? (
        <SectionDetailInspector
          summary={inspectedSummary}
          detail={inspectedDetail}
          prerequisites={inspectedPrereqs}
          conflictingSections={conflictingSections}
          studentResults={results}
          isLoading={inspectLoading}
          errorMessage={inspectError}
          onClose={() => setInspectedSectionId(null)}
        />
      ) : null}

      {/* Candidate Sections Ledger */}
      <section className="ledger-panel" aria-label="Danh sách lớp học phần trong học kỳ">
        <div className="ledger-panel-header">
          <div>
            <h2 style={{ margin: 0 }}>Danh sách lớp học phần</h2>
            <p className="page-subtitle tabular-nums">
              Hiển thị {filteredSections.length} / {visibleSections.length} lớp học phần (đã ẩn lớp bản nháp).
            </p>
          </div>

          <div className="student-toolbar-controls">
            <label className="field-group">
              <span className="field-label">Tìm môn / mã lớp</span>
              <input
                type="search"
                className="input"
                placeholder="VD: CS201, Lập trình..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </label>

            <label className="field-group">
              <span className="field-label">Bộ lọc</span>
              <select
                className="select"
                value={filterMode}
                onChange={(e) => setFilterMode(e.target.value as SectionFilterMode)}
                aria-label="Lọc danh sách lớp học phần"
              >
                <option value="ALL">Tất cả lớp</option>
                <option value="OPEN">Chỉ lớp đang mở</option>
                <option value="ENROLLED">Lớp đã đăng ký</option>
              </select>
            </label>
          </div>
        </div>

        {stage2Loading ? (
          <p className="text-muted" style={{ margin: 0 }}>
            Đang tải danh sách lớp học phần...
          </p>
        ) : filteredSections.length === 0 ? (
          <p className="text-muted" style={{ margin: 0 }}>
            Không có lớp học phần nào phù hợp với bộ lọc hiện tại.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Mã lớp</th>
                  <th>Mã HP</th>
                  <th>Tên học phần</th>
                  <th>TC</th>
                  <th>Chỗ trống / Sĩ số</th>
                  <th>Trạng thái</th>
                  <th>Chế độ</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredSections.map((sec) => {
                  const liveSeat = seatMap[sec.id];
                  const availableSeats = liveSeat ? liveSeat.availableSeats : sec.availableSeats;
                  const maxCapacity = liveSeat ? liveSeat.maxCapacity : sec.maxCapacity;
                  const enrolledRecord = enrollmentsMap[sec.id];
                  const isActivelyEnrolled =
                    enrolledRecord &&
                    (enrolledRecord.status === 'RESERVED' ||
                      enrolledRecord.status === 'CONFIRMED' ||
                      enrolledRecord.status === 'DROP_PENDING' ||
                      enrolledRecord.status === 'ADMIN_OVERRIDE');

                  const chosenAction =
                    actionChoices[sec.id] ?? suggestRegisterAction(sec.courseId, results);
                  const isMutating = Boolean(pendingSectionIds[sec.id]);
                  const sectionIsOpen = sec.status === 'OPEN';
                  const disableRegister =
                    !sectionIsOpen || !canMutateHotPath || Boolean(isActivelyEnrolled) || isMutating || availableSeats <= 0;
                  const disableDrop =
                    !sectionIsOpen ||
                    !canMutateHotPath ||
                    !enrolledRecord ||
                    (enrolledRecord.status !== 'RESERVED' && enrolledRecord.status !== 'CONFIRMED') ||
                    isMutating;

                  return (
                    <tr key={sec.id}>
                      <td className="mono">{sec.sectionCode}</td>
                      <td className="mono">{sec.courseCode}</td>
                      <td>{sec.courseName}</td>
                      <td className="tabular-nums">{sec.credits}</td>
                      <td className="seat-cell tabular-nums">
                        <span className={availableSeats <= 0 ? 'seat-available-zero' : ''}>
                          {availableSeats}
                        </span>
                        {' / '}
                        {maxCapacity}
                        {liveSeat?.source === 'TENTATIVE' ? (
                          <span className="text-muted" style={{ fontSize: '0.75rem', marginLeft: '0.35rem' }}>
                            (tạm)
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <StatusBadge
                          label={translateSectionStatus(sec.status)}
                          tone={getSectionStatusTone(sec.status)}
                        />
                      </td>
                      <td>
                        <select
                          className="select"
                          style={{ padding: '0.25rem 0.45rem', fontSize: '0.82rem' }}
                          aria-label={`Chọn hình thức đăng ký cho ${sec.sectionCode}`}
                          value={chosenAction}
                          disabled={!sectionIsOpen || Boolean(isActivelyEnrolled)}
                          onChange={(e) =>
                            setActionChoices((prev) => ({
                              ...prev,
                              [sec.id]: e.target.value as RegisterActionChoice,
                            }))
                          }
                        >
                          {ACTION_CHOICES.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <div className="section-action-cell">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => void handleInspectSection(sec)}
                          >
                            {inspectedSectionId === sec.id ? 'Ẩn chi tiết' : 'Xem lịch & tiên quyết'}
                          </button>

                          {isActivelyEnrolled ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              disabled={disableDrop}
                              onClick={() => void handleDrop(sec)}
                            >
                              {isMutating ? 'Đang hủy...' : 'Hủy lớp'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={disableRegister}
                              onClick={() => void handleRegister(sec)}
                            >
                              {isMutating ? 'Đang gửi...' : 'Đăng ký'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
