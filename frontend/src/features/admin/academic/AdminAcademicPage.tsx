import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  fetchAcademicTerms,
  fetchCourses,
  fetchFaculties,
  fetchMajors,
  type FacultyResponse,
  type MajorResponse,
} from '@/features/admin/academic/academicApi';
import { CoursesTab } from '@/features/admin/academic/components/CoursesTab';
import { StructureTab } from '@/features/admin/academic/components/StructureTab';
import { TermsTab } from '@/features/admin/academic/components/TermsTab';
import '@/features/admin/academic/academic.css';
import { useApiClient } from '@/shared/api/useApiClient';
import type { AcademicTermResponse, CourseResponse } from '@/shared/lib/types';
import { BookOpenIcon, CalendarIcon, ClipboardListIcon, RefreshCwIcon } from '@/shared/ui/icons';
import { LoadingFallback } from '@/shared/ui/LoadingFallback';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

type AcademicTabId = 'terms' | 'structure' | 'courses';

interface AcademicTabConfig {
  id: AcademicTabId;
  label: string;
}

const ACADEMIC_TABS: readonly AcademicTabConfig[] = [
  { id: 'terms', label: 'Học kỳ' },
  { id: 'structure', label: 'Khoa / Ngành / CTK' },
  { id: 'courses', label: 'Môn học & Tiên quyết' },
];

function parseTabParam(raw: string | null): AcademicTabId {
  if (raw === 'structure' || raw === 'courses' || raw === 'terms') {
    return raw;
  }
  return 'terms';
}

export default function AdminAcademicPage() {
  const api = useApiClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = parseTabParam(searchParams.get('tab'));

  const [terms, setTerms] = useState<AcademicTermResponse[]>([]);
  const [faculties, setFaculties] = useState<FacultyResponse[]>([]);
  const [majors, setMajors] = useState<MajorResponse[]>([]);
  const [courses, setCourses] = useState<CourseResponse[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [termList, facultyList, majorList, courseList] = await Promise.all([
        fetchAcademicTerms(api),
        fetchFaculties(api),
        fetchMajors(api),
        fetchCourses(api),
      ]);
      setTerms(termList);
      setFaculties(facultyList);
      setMajors(majorList);
      setCourses(courseList);
    } catch (error) {
      setLoadError(error);
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const facultyById = useMemo(() => {
    const map = new Map<string, FacultyResponse>();
    for (const faculty of faculties) {
      map.set(faculty.id, faculty);
    }
    return map;
  }, [faculties]);

  const majorById = useMemo(() => {
    const map = new Map<string, MajorResponse>();
    for (const major of majors) {
      map.set(major.id, major);
    }
    return map;
  }, [majors]);

  const courseById = useMemo(() => {
    const map = new Map<string, CourseResponse>();
    for (const course of courses) {
      map.set(course.id, course);
    }
    return map;
  }, [courses]);

  const openRegistrationTerm = useMemo(
    () => terms.find((term) => term.status === 'REGISTRATION_OPEN') ?? null,
    [terms],
  );

  const handleSelectTab = useCallback(
    (tabId: AcademicTabId) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', tabId);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const handleTermCreated = useCallback((created: AcademicTermResponse) => {
    setTerms((prev) => [created, ...prev]);
  }, []);

  const handleTermUpdated = useCallback((updated: AcademicTermResponse) => {
    setTerms((prev) => prev.map((term) => (term.id === updated.id ? updated : term)));
  }, []);

  const handleFacultyCreated = useCallback((created: FacultyResponse) => {
    setFaculties((prev) => [...prev, created]);
  }, []);

  const handleMajorCreated = useCallback((created: MajorResponse) => {
    setMajors((prev) => [...prev, created]);
  }, []);

  const handleCourseCreated = useCallback((created: CourseResponse) => {
    setCourses((prev) => [...prev, created]);
  }, []);

  function renderTabIcon(tabId: AcademicTabId) {
    switch (tabId) {
      case 'terms':
        return <CalendarIcon />;
      case 'structure':
        return <ClipboardListIcon />;
      case 'courses':
        return <BookOpenIcon />;
    }
  }

  return (
    <div className="admin-academic-stack">
      <section className="ledger-panel">
        <div className="page-header" style={{ marginBottom: 'var(--space-4)' }}>
          <div>
            <h1>Danh mục đào tạo &amp; cấu trúc học vụ</h1>
            <p className="page-subtitle">
              Quản trị học kỳ, đơn vị đào tạo, chương trình khung và ma trận môn học tiên quyết.
            </p>
          </div>
          <button
            type="button"
            className="btn"
            onClick={() => void loadAll()}
            disabled={loading}
          >
            <RefreshCwIcon />
            {loading ? 'Đang tải...' : 'Tải lại dữ liệu'}
          </button>
        </div>

        <div className="admin-academic-summary-strip" aria-label="Tổng quan danh mục đào tạo">
          <div className="admin-academic-metric-cell">
            <span className="admin-academic-metric-label">Học kỳ</span>
            <span className="admin-academic-metric-value tabular-nums">{terms.length}</span>
            <span className="admin-academic-metric-note">
              {openRegistrationTerm
                ? `Đang mở đăng ký: ${openRegistrationTerm.code}`
                : 'Chưa có học kỳ mở đăng ký'}
            </span>
          </div>

          <div className="admin-academic-metric-cell">
            <span className="admin-academic-metric-label">Khoa đào tạo</span>
            <span className="admin-academic-metric-value tabular-nums">{faculties.length}</span>
            <span className="admin-academic-metric-note">Đơn vị quản lý chuyên môn</span>
          </div>

          <div className="admin-academic-metric-cell">
            <span className="admin-academic-metric-label">Ngành đào tạo</span>
            <span className="admin-academic-metric-value tabular-nums">{majors.length}</span>
            <span className="admin-academic-metric-note">Gắn chuẩn tín chỉ tốt nghiệp</span>
          </div>

          <div className="admin-academic-metric-cell">
            <span className="admin-academic-metric-label">Học phần</span>
            <span className="admin-academic-metric-value tabular-nums">{courses.length}</span>
            <span className="admin-academic-metric-note">Danh mục môn học toàn trường</span>
          </div>
        </div>
      </section>

      {loadError ? (
        <ProblemAlert
          error={loadError}
          title="Không thể tải danh mục đào tạo"
          onDismiss={() => setLoadError(null)}
        />
      ) : null}

      <div className="admin-academic-tabs" role="tablist" aria-label="Phân hệ danh mục đào tạo">
        {ACADEMIC_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`panel-${tab.id}`}
              className={isActive ? 'admin-academic-tab active' : 'admin-academic-tab'}
              onClick={() => handleSelectTab(tab.id)}
            >
              {renderTabIcon(tab.id)}
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <LoadingFallback label="Đang tải dữ liệu học vụ..." />
      ) : (
        <div role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}>
          {activeTab === 'terms' ? (
            <TermsTab
              api={api}
              terms={terms}
              onTermCreated={handleTermCreated}
              onTermUpdated={handleTermUpdated}
            />
          ) : null}

          {activeTab === 'structure' ? (
            <StructureTab
              api={api}
              faculties={faculties}
              majors={majors}
              courses={courses}
              facultyById={facultyById}
              majorById={majorById}
              onFacultyCreated={handleFacultyCreated}
              onMajorCreated={handleMajorCreated}
            />
          ) : null}

          {activeTab === 'courses' ? (
            <CoursesTab
              api={api}
              courses={courses}
              courseById={courseById}
              onCourseCreated={handleCourseCreated}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
