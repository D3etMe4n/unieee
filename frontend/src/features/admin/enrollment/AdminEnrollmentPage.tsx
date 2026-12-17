import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GateControlBar } from '@/features/admin/enrollment/components/GateControlBar';
import { OverridesTab } from '@/features/admin/enrollment/components/OverridesTab';
import { PoliciesTab } from '@/features/admin/enrollment/components/PoliciesTab';
import { ReconcileTab } from '@/features/admin/enrollment/components/ReconcileTab';
import { WindowsTab } from '@/features/admin/enrollment/components/WindowsTab';
import {
  createAdminEnrollmentApi,
  type PolicySnapshotResponse,
  type RegistrationWindowResponse,
  type StudentProfileResponse,
} from '@/features/admin/enrollment/enrollmentApi';
import {
  ADMIN_ENROLLMENT_TABS,
  type AdminEnrollmentTab,
  parseAdminEnrollmentTab,
  selectDefaultTermId,
} from '@/features/admin/enrollment/enrollmentHelpers';
import '@/features/admin/enrollment/enrollment.css';
import { useApiClient } from '@/shared/api/useApiClient';
import { translateTermStatus } from '@/shared/lib/formatters';
import type {
  AcademicTermResponse,
  CourseSectionSummaryResponse,
  EnrollmentPolicyResponse,
} from '@/shared/lib/types';
import { RefreshCwIcon } from '@/shared/ui/icons';
import { LoadingFallback } from '@/shared/ui/LoadingFallback';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';

export default function AdminEnrollmentPage() {
  const apiClient = useApiClient();
  const enrollmentApi = useMemo(() => createAdminEnrollmentApi(apiClient), [apiClient]);
  const [searchParams, setSearchParams] = useSearchParams();
  const termSelectId = useId();

  const activeTab: AdminEnrollmentTab = parseAdminEnrollmentTab(searchParams.get('tab'));

  const [terms, setTerms] = useState<AcademicTermResponse[]>([]);
  const [students, setStudents] = useState<StudentProfileResponse[]>([]);
  const [selectedTermId, setSelectedTermId] = useState('');
  const [initialLoading, setInitialLoading] = useState(true);
  const [initialError, setInitialError] = useState<unknown>(null);

  const [sections, setSections] = useState<CourseSectionSummaryResponse[]>([]);
  const [policies, setPolicies] = useState<EnrollmentPolicyResponse[]>([]);
  const [snapshot, setSnapshot] = useState<PolicySnapshotResponse | null>(null);
  const [windows, setWindows] = useState<RegistrationWindowResponse[]>([]);
  const [termLoading, setTermLoading] = useState(false);
  const [termError, setTermError] = useState<unknown>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const termsById = useMemo(() => {
    const map = new Map<string, AcademicTermResponse>();
    for (const term of terms) {
      map.set(term.id, term);
    }
    return map;
  }, [terms]);

  const selectedTerm = selectedTermId ? (termsById.get(selectedTermId) ?? null) : null;

  const loadInitial = useCallback(async () => {
    setInitialLoading(true);
    setInitialError(null);
    try {
      const [termList, studentList] = await Promise.all([
        enrollmentApi.getAcademicTerms(),
        enrollmentApi.getAdminStudents(),
      ]);
      setTerms(termList);
      setStudents(studentList);
      setSelectedTermId((prev) => {
        if (prev && termList.some((item) => item.id === prev)) {
          return prev;
        }
        return selectDefaultTermId(termList);
      });
    } catch (err) {
      setInitialError(err);
    } finally {
      setInitialLoading(false);
    }
  }, [enrollmentApi]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (!selectedTermId) {
      setSections([]);
      setPolicies([]);
      setSnapshot(null);
      setWindows([]);
      return;
    }

    let cancelled = false;
    setTermLoading(true);
    setTermError(null);

    void Promise.all([
      enrollmentApi.getSectionsByTerm(selectedTermId),
      enrollmentApi.listPolicies(selectedTermId),
      enrollmentApi.getLatestPolicySnapshot(selectedTermId),
      enrollmentApi.listWindows(selectedTermId),
    ])
      .then(([sectionList, policyList, snapshotData, windowList]) => {
        if (cancelled) {
          return;
        }
        setSections(sectionList);
        setPolicies(policyList);
        setSnapshot(snapshotData);
        setWindows(windowList);
      })
      .catch((err) => {
        if (cancelled) {
          return;
        }
        setTermError(err);
      })
      .finally(() => {
        if (!cancelled) {
          setTermLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [enrollmentApi, selectedTermId, reloadNonce]);

  const handleTabChange = (nextTab: AdminEnrollmentTab) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', nextTab);
    setSearchParams(nextParams, { replace: true });
  };

  const handleTermUpdated = useCallback((updated: AcademicTermResponse) => {
    setTerms((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  }, []);

  const refreshPolicies = useCallback(async () => {
    if (!selectedTermId) {
      return;
    }
    const [policyList, snapshotData] = await Promise.all([
      enrollmentApi.listPolicies(selectedTermId),
      enrollmentApi.getLatestPolicySnapshot(selectedTermId),
    ]);
    setPolicies(policyList);
    setSnapshot(snapshotData);
  }, [enrollmentApi, selectedTermId]);

  const refreshWindows = useCallback(async () => {
    if (!selectedTermId) {
      return;
    }
    const windowList = await enrollmentApi.listWindows(selectedTermId);
    setWindows(windowList);
  }, [enrollmentApi, selectedTermId]);

  if (initialLoading) {
    return <LoadingFallback label="Đang tải dữ liệu quản trị ghi danh..." />;
  }

  return (
    <div className="admin-enroll-stack">
      <header className="page-header">
        <div>
          <h1>Quản trị Ghi danh &amp; Cổng đăng ký</h1>
          <p className="page-subtitle">
            Điều phối Single-Writer Gate, quy chế học kỳ, đợt đăng ký, can thiệp ghi danh và đối soát số liệu.
          </p>
        </div>

        <div className="admin-enroll-toolbar">
          <div className="field-group">
            <label className="field-label" htmlFor={termSelectId}>
              Học kỳ làm việc
            </label>
            <select
              id={termSelectId}
              className="select"
              value={selectedTermId}
              onChange={(e) => setSelectedTermId(e.target.value)}
            >
              {terms.length === 0 ? <option value="">Chưa có học kỳ</option> : null}
              {terms.map((term) => (
                <option key={term.id} value={term.id}>
                  {term.code} — {term.name} ({translateTermStatus(term.status)})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="btn"
            disabled={termLoading || !selectedTermId}
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            <RefreshCwIcon />
            Làm mới dữ liệu
          </button>
        </div>
      </header>

      <ProblemAlert error={initialError} onDismiss={() => setInitialError(null)} />
      <ProblemAlert error={termError} onDismiss={() => setTermError(null)} />

      {!selectedTerm ? (
        <section className="ledger-panel">
          <div className="admin-enroll-empty">
            <p style={{ margin: 0 }}>
              Chưa có học kỳ nào trong hệ thống. Vui lòng tạo học kỳ tại phân hệ Danh mục đào tạo trước khi cấu hình ghi danh.
            </p>
          </div>
        </section>
      ) : (
        <>
          <GateControlBar
            term={selectedTerm}
            api={enrollmentApi}
            onTermUpdated={handleTermUpdated}
          />

          <nav className="admin-enroll-tabs" role="tablist" aria-label="Phân hệ quản trị ghi danh">
            {ADMIN_ENROLLMENT_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`admin-enroll-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`admin-enroll-panel-${tab.id}`}
                  className={`admin-enroll-tab${selected ? ' active' : ''}`}
                  onClick={() => handleTabChange(tab.id)}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {termLoading ? (
            <LoadingFallback label={`Đang tải dữ liệu học kỳ ${selectedTerm.code}...`} />
          ) : (
            <div
              id={`admin-enroll-panel-${activeTab}`}
              role="tabpanel"
              aria-labelledby={`admin-enroll-tab-${activeTab}`}
            >
              {activeTab === 'policies' ? (
                <PoliciesTab
                  term={selectedTerm}
                  policies={policies}
                  snapshot={snapshot}
                  students={students}
                  sections={sections}
                  api={enrollmentApi}
                  onPoliciesUpdated={refreshPolicies}
                  onSnapshotUpdated={setSnapshot}
                />
              ) : activeTab === 'windows' ? (
                <WindowsTab
                  term={selectedTerm}
                  windows={windows}
                  api={enrollmentApi}
                  onWindowsUpdated={refreshWindows}
                />
              ) : activeTab === 'overrides' ? (
                <OverridesTab
                  term={selectedTerm}
                  students={students}
                  sections={sections}
                  api={enrollmentApi}
                />
              ) : (
                <ReconcileTab term={selectedTerm} api={enrollmentApi} />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
