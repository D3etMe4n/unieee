import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApiClient } from '@/shared/api/useApiClient';
import { formatDateVi, translateTermStatus } from '@/shared/lib/formatters';
import type {
  AcademicTermResponse,
  CourseResponse,
  CourseSectionSummaryResponse,
} from '@/shared/lib/types';
import { CalendarIcon, ClipboardListIcon, RefreshCwIcon, UsersIcon } from '@/shared/ui/icons';
import { LoadingFallback } from '@/shared/ui/LoadingFallback';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { AccountsTab } from './components/AccountsTab';
import { SectionsTab } from './components/SectionsTab';
import { SurveysTab } from './components/SurveysTab';
import './operations.css';
import {
  fetchAcademicTerms,
  fetchAdminLecturers,
  fetchAdminStudents,
  fetchAdminSurveysByTerm,
  fetchCourses,
  fetchSectionsByTerm,
  type LecturerProfileResponse,
  type StudentProfileResponse,
  type WishSurveyCampaignResponse,
} from './operationsApi';
import { getTermStatusTone, selectDefaultTermId } from './operationsHelpers';

type OperationsTab = 'sections' | 'accounts' | 'surveys';

function parseOperationsTab(raw: string | null): OperationsTab {
  if (raw === 'accounts' || raw === 'surveys' || raw === 'sections') {
    return raw;
  }
  return 'sections';
}

export default function AdminOperationsPage() {
  const api = useApiClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseOperationsTab(searchParams.get('tab'));

  const [terms, setTerms] = useState<AcademicTermResponse[]>([]);
  const [courses, setCourses] = useState<CourseResponse[]>([]);
  const [lecturers, setLecturers] = useState<LecturerProfileResponse[]>([]);
  const [students, setStudents] = useState<StudentProfileResponse[]>([]);
  const [selectedTermId, setSelectedTermId] = useState('');

  const [initialLoading, setInitialLoading] = useState(true);
  const [initialError, setInitialError] = useState<unknown>(null);

  const [sections, setSections] = useState<CourseSectionSummaryResponse[]>([]);
  const [surveys, setSurveys] = useState<WishSurveyCampaignResponse[]>([]);
  const [termLoading, setTermLoading] = useState(false);
  const [termError, setTermError] = useState<unknown>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const loadGlobalData = useCallback(async () => {
    setInitialLoading(true);
    setInitialError(null);
    try {
      const [termList, courseList, lecturerList, studentList] = await Promise.all([
        fetchAcademicTerms(api),
        fetchCourses(api),
        fetchAdminLecturers(api),
        fetchAdminStudents(api),
      ]);
      setTerms(termList);
      setCourses(courseList);
      setLecturers(lecturerList);
      setStudents(studentList);
      setSelectedTermId((prev) => {
        if (prev && termList.some((term) => term.id === prev)) {
          return prev;
        }
        return selectDefaultTermId(termList);
      });
    } catch (error) {
      setInitialError(error);
    } finally {
      setInitialLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadGlobalData();
  }, [loadGlobalData]);

  const loadTermScopedData = useCallback(
    async (termId: string) => {
      if (!termId) {
        setSections([]);
        setSurveys([]);
        return;
      }
      setTermLoading(true);
      setTermError(null);
      try {
        const [sectionList, surveyList] = await Promise.all([
          fetchSectionsByTerm(api, termId),
          fetchAdminSurveysByTerm(api, termId),
        ]);
        setSections(sectionList);
        setSurveys(surveyList);
      } catch (error) {
        setTermError(error);
      } finally {
        setTermLoading(false);
      }
    },
    [api],
  );

  useEffect(() => {
    if (!selectedTermId) {
      return;
    }
    void loadTermScopedData(selectedTermId);
  }, [selectedTermId, reloadNonce, loadTermScopedData]);

  const refreshStudents = useCallback(async () => {
    const studentList = await fetchAdminStudents(api);
    setStudents(studentList);
  }, [api]);

  const refreshLecturers = useCallback(async () => {
    const lecturerList = await fetchAdminLecturers(api);
    setLecturers(lecturerList);
  }, [api]);

  const refreshSections = useCallback(async () => {
    if (!selectedTermId) {
      return;
    }
    const sectionList = await fetchSectionsByTerm(api, selectedTermId);
    setSections(sectionList);
  }, [api, selectedTermId]);

  const refreshSurveys = useCallback(async () => {
    if (!selectedTermId) {
      return;
    }
    const surveyList = await fetchAdminSurveysByTerm(api, selectedTermId);
    setSurveys(surveyList);
  }, [api, selectedTermId]);

  const selectedTerm = useMemo(
    () => terms.find((term) => term.id === selectedTermId) ?? null,
    [terms, selectedTermId],
  );

  const summary = useMemo(() => {
    let openSections = 0;
    let totalEnrolled = 0;
    let totalCapacity = 0;

    for (const section of sections) {
      if (section.status === 'OPEN') {
        openSections += 1;
      }
      if (section.status !== 'CANCELLED') {
        totalEnrolled += section.enrolledCount;
        totalCapacity += section.maxCapacity;
      }
    }

    const activeLecturers = lecturers.filter((l) => l.status === 'ACTIVE').length;
    const eligibleStudents = students.filter((s) => s.eligibleForRegistration).length;
    const openSurveys = surveys.filter((s) => s.status === 'OPEN').length;

    return {
      totalSections: sections.length,
      openSections,
      totalEnrolled,
      totalCapacity,
      totalStudents: students.length,
      eligibleStudents,
      totalLecturers: lecturers.length,
      activeLecturers,
      totalSurveys: surveys.length,
      openSurveys,
    };
  }, [sections, lecturers, students, surveys]);

  const handleSelectTab = (tab: OperationsTab) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    });
  };

  if (initialLoading) {
    return <LoadingFallback label="Đang tải dữ liệu điều phối lớp học, tài khoản và khảo sát..." />;
  }

  return (
    <div className="admin-ops-stack">
      <header className="page-header">
        <div>
          <h1>Lớp học phần, Tài khoản & Khảo sát</h1>
          <p className="page-subtitle">
            Mở lớp học phần và lịch học bitmask, cấp phát tài khoản SV/GV và tổng hợp khảo sát nguyện vọng.
          </p>
        </div>

        <div className="admin-ops-toolbar">
          <label className="field-group">
            <span className="field-label">Học kỳ làm việc</span>
            <select
              className="select"
              aria-label="Chọn học kỳ làm việc"
              value={selectedTermId}
              disabled={terms.length === 0}
              onChange={(event) => setSelectedTermId(event.target.value)}
            >
              {terms.length === 0 ? (
                <option value="">Chưa có học kỳ</option>
              ) : (
                terms.map((term) => (
                  <option key={term.id} value={term.id}>
                    {term.code} — {term.name} ({translateTermStatus(term.status)})
                  </option>
                ))
              )}
            </select>
          </label>

          <button
            type="button"
            className="btn"
            disabled={termLoading}
            onClick={() => {
              void loadGlobalData();
              setReloadNonce((prev) => prev + 1);
            }}
          >
            <RefreshCwIcon />
            Tải lại dữ liệu
          </button>
        </div>
      </header>

      {initialError ? (
        <section className="ledger-panel">
          <ProblemAlert error={initialError} title="Không thể tải dữ liệu nền tảng vận hành" />
          <div style={{ marginTop: '0.75rem' }}>
            <button type="button" className="btn btn-primary" onClick={() => void loadGlobalData()}>
              Thử lại
            </button>
          </div>
        </section>
      ) : null}

      {selectedTerm ? (
        <div
          className="ledger-panel"
          style={{
            padding: 'var(--space-3) var(--space-4)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
            <strong>{selectedTerm.code}</strong>
            <span>{selectedTerm.name}</span>
            <span className="text-muted tabular-nums">
              ({formatDateVi(selectedTerm.startDate)} – {formatDateVi(selectedTerm.endDate)})
            </span>
          </div>
          <StatusBadge
            label={translateTermStatus(selectedTerm.status)}
            tone={getTermStatusTone(selectedTerm.status)}
          />
        </div>
      ) : null}

      <section className="admin-ops-summary-strip" aria-label="Tổng quan vận hành học kỳ">
        <div className="admin-ops-metric-cell">
          <span className="admin-ops-metric-label">Lớp học phần trong kỳ</span>
          <span className="admin-ops-metric-value tabular-nums">
            {summary.totalSections}{' '}
            <span className="text-muted" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
              ({summary.openSections} đang mở)
            </span>
          </span>
        </div>

        <div className="admin-ops-metric-cell">
          <span className="admin-ops-metric-label">Tổng sĩ số đã ghi danh</span>
          <span className="admin-ops-metric-value tabular-nums">
            {summary.totalEnrolled} / {summary.totalCapacity}
          </span>
        </div>

        <div className="admin-ops-metric-cell">
          <span className="admin-ops-metric-label">Tài khoản sinh viên</span>
          <span className="admin-ops-metric-value tabular-nums">
            {summary.totalStudents}{' '}
            <span className="text-muted" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
              ({summary.eligibleStudents} đủ ĐK)
            </span>
          </span>
        </div>

        <div className="admin-ops-metric-cell">
          <span className="admin-ops-metric-label">Tài khoản giảng viên</span>
          <span className="admin-ops-metric-value tabular-nums">
            {summary.totalLecturers}{' '}
            <span className="text-muted" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
              ({summary.activeLecturers} đang công tác)
            </span>
          </span>
        </div>

        <div className="admin-ops-metric-cell">
          <span className="admin-ops-metric-label">Đợt khảo sát nguyện vọng</span>
          <span className="admin-ops-metric-value tabular-nums">
            {summary.totalSurveys}{' '}
            <span className="text-muted" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
              ({summary.openSurveys} đang mở)
            </span>
          </span>
        </div>
      </section>

      {termError ? (
        <ProblemAlert
          error={termError}
          title="Không thể tải dữ liệu lớp học phần hoặc khảo sát"
          onDismiss={() => setTermError(null)}
        />
      ) : null}

      <section className="ledger-panel">
        <div className="admin-ops-tabs" role="tablist" aria-label="Phân hệ vận hành đào tạo">
          <button
            type="button"
            role="tab"
            id="ops-tab-sections"
            aria-selected={activeTab === 'sections'}
            aria-controls="ops-panel-sections"
            className={`admin-ops-tab ${activeTab === 'sections' ? 'active' : ''}`}
            onClick={() => handleSelectTab('sections')}
          >
            <CalendarIcon />
            Lớp học phần & Lịch học
          </button>

          <button
            type="button"
            role="tab"
            id="ops-tab-accounts"
            aria-selected={activeTab === 'accounts'}
            aria-controls="ops-panel-accounts"
            className={`admin-ops-tab ${activeTab === 'accounts' ? 'active' : ''}`}
            onClick={() => handleSelectTab('accounts')}
          >
            <UsersIcon />
            Tài khoản SV & GV
          </button>

          <button
            type="button"
            role="tab"
            id="ops-tab-surveys"
            aria-selected={activeTab === 'surveys'}
            aria-controls="ops-panel-surveys"
            className={`admin-ops-tab ${activeTab === 'surveys' ? 'active' : ''}`}
            onClick={() => handleSelectTab('surveys')}
          >
            <ClipboardListIcon />
            Khảo sát nguyện vọng
          </button>
        </div>

        <div style={{ marginTop: '1rem' }}>
          {activeTab === 'sections' ? (
            <div
              role="tabpanel"
              id="ops-panel-sections"
              aria-labelledby="ops-tab-sections"
            >
              <SectionsTab
                api={api}
                selectedTerm={selectedTerm}
                sections={sections}
                courses={courses}
                lecturers={lecturers}
                loading={termLoading}
                onSectionsChanged={refreshSections}
              />
            </div>
          ) : activeTab === 'accounts' ? (
            <div
              role="tabpanel"
              id="ops-panel-accounts"
              aria-labelledby="ops-tab-accounts"
            >
              <AccountsTab
                api={api}
                selectedTerm={selectedTerm}
                terms={terms}
                courses={courses}
                students={students}
                lecturers={lecturers}
                onStudentsChanged={refreshStudents}
                onLecturersChanged={refreshLecturers}
              />
            </div>
          ) : (
            <div
              role="tabpanel"
              id="ops-panel-surveys"
              aria-labelledby="ops-tab-surveys"
            >
              <SurveysTab
                api={api}
                selectedTerm={selectedTerm}
                terms={terms}
                surveys={surveys}
                loading={termLoading}
                onSurveysChanged={refreshSurveys}
              />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
