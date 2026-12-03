import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  fetchAcademicTerms,
  fetchActiveTermPolicy,
  fetchMyLecturerProfile,
  fetchMyTeachingSections,
  fetchTermSeatsOptional,
  type LecturerProfileResponse,
  type OptionalTermSeatsResult,
} from '@/features/lecturer/api/lecturerApi';
import { useLecturerLiveSeats } from '@/features/lecturer/hooks/useLecturerLiveSeats';
import {
  formatLecturerDisplayName,
  getLecturerStatusTone,
  getSectionStatusTone,
  getSseStatusBadge,
  getTermStatusTone,
  selectDefaultTermId,
} from '@/features/lecturer/lib/lecturerHelpers';
import '@/features/lecturer/lecturer.css';
import { useApiClient } from '@/shared/api/useApiClient';
import {
  formatDateVi,
  translateGateState,
  translateLecturerStatus,
  translateSectionStatus,
  translateTermStatus,
} from '@/shared/lib/formatters';
import { formatScheduleSlotsVi } from '@/shared/lib/scheduleBitmask';
import type {
  AcademicTermResponse,
  CourseSectionDetailResponse,
  EnrollmentPolicyResponse,
} from '@/shared/lib/types';
import { CalendarIcon, ClipboardListIcon, RefreshCwIcon, UsersIcon } from '@/shared/ui/icons';
import { LoadingFallback } from '@/shared/ui/LoadingFallback';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { WeeklyTimetableGrid, type TimetableEntry } from '@/shared/ui/WeeklyTimetableGrid';

type LecturerPortalTab = 'sections' | 'timetable';

function formatSectionWeeksSummary(section: CourseSectionDetailResponse): string {
  if (section.schedules.length === 0) {
    return '—';
  }
  const activeWeeks = new Set<number>();
  for (const slot of section.schedules) {
    for (let w = 0; w < slot.weeksMask.length; w += 1) {
      if (slot.weeksMask.charAt(w) === '1') {
        activeWeeks.add(w + 1);
      }
    }
  }
  if (activeWeeks.size === 0) {
    return 'Chưa gắn tuần học';
  }
  const sorted = Array.from(activeWeeks).sort((a, b) => a - b);
  return `${sorted.length} tuần (Tuần ${sorted[0]}–${sorted[sorted.length - 1]})`;
}

export default function LecturerPortalPage() {
  const api = useApiClient();

  const [profile, setProfile] = useState<LecturerProfileResponse | null>(null);
  const [terms, setTerms] = useState<AcademicTermResponse[]>([]);
  const [selectedTermId, setSelectedTermId] = useState<string>('');
  const [initialLoading, setInitialLoading] = useState(true);
  const [initialError, setInitialError] = useState<unknown>(null);

  const [sections, setSections] = useState<CourseSectionDetailResponse[]>([]);
  const [policy, setPolicy] = useState<EnrollmentPolicyResponse | null>(null);
  const [initialSeats, setInitialSeats] = useState<OptionalTermSeatsResult | null>(null);
  const [termLoading, setTermLoading] = useState(false);
  const [termError, setTermError] = useState<unknown>(null);

  const [activeTab, setActiveTab] = useState<LecturerPortalTab>('sections');
  const [selectedWeek, setSelectedWeek] = useState<number | 'ALL'>('ALL');
  const [reloadCounter, setReloadCounter] = useState(0);

  const loadInitialData = useCallback(async () => {
    setInitialLoading(true);
    setInitialError(null);
    try {
      const [lecturerProfile, termList] = await Promise.all([
        fetchMyLecturerProfile(api),
        fetchAcademicTerms(api),
      ]);
      setProfile(lecturerProfile);
      setTerms(termList);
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
    void loadInitialData();
  }, [loadInitialData]);

  const selectedTerm = useMemo(
    () => terms.find((term) => term.id === selectedTermId) ?? null,
    [terms, selectedTermId],
  );
  const selectedTermStatus = selectedTerm?.status ?? null;
  const isRegistrationOpen = selectedTermStatus === 'REGISTRATION_OPEN';

  useEffect(() => {
    if (!selectedTermId || !selectedTermStatus) {
      return;
    }

    let cancelled = false;
    setTermLoading(true);
    setTermError(null);

    const run = async () => {
      try {
        const [mySections, activePolicy, optionalSeats] = await Promise.all([
          fetchMyTeachingSections(api, selectedTermId),
          fetchActiveTermPolicy(api, selectedTermId),
          isRegistrationOpen
            ? fetchTermSeatsOptional(api, selectedTermId)
            : Promise.resolve(null),
        ]);
        if (cancelled) {
          return;
        }
        setSections(mySections);
        setPolicy(activePolicy);
        setInitialSeats(optionalSeats);
      } catch (error) {
        if (!cancelled) {
          setTermError(error);
        }
      } finally {
        if (!cancelled) {
          setTermLoading(false);
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [api, selectedTermId, selectedTermStatus, isRegistrationOpen, reloadCounter]);

  const sectionIds = useMemo(() => sections.map((section) => section.id), [sections]);

  const { liveSeatsBySectionId, sseStatus, sseDegraded, gateState, hotPathOnline } =
    useLecturerLiveSeats({
      termId: selectedTermId,
      isRegistrationOpen,
      sectionIds,
      initialSeats,
      api,
    });

  const summaryStats = useMemo(() => {
    let activeCount = 0;
    let cancelledCount = 0;
    let totalEnrolled = 0;
    let totalCapacity = 0;
    let totalCredits = 0;

    for (const section of sections) {
      const live = liveSeatsBySectionId.get(section.id);
      const maxCap = live?.maxCapacity ?? section.maxCapacity;
      const enrolled = live
        ? Math.max(0, maxCap - live.availableSeats)
        : section.enrolledCount;

      if (section.status === 'CANCELLED') {
        cancelledCount += 1;
      } else {
        activeCount += 1;
        totalCredits += section.credits;
        totalEnrolled += enrolled;
        totalCapacity += maxCap;
      }
    }

    return {
      totalCount: sections.length,
      activeCount,
      cancelledCount,
      totalEnrolled,
      totalCapacity,
      totalCredits,
    };
  }, [sections, liveSeatsBySectionId]);

  const timetableEntries = useMemo<TimetableEntry[]>(() => {
    const entries: TimetableEntry[] = [];
    for (const section of sections) {
      if (section.status === 'CANCELLED') {
        continue;
      }
      entries.push({
        id: String(section.id),
        courseCode: section.courseCode,
        courseName: section.courseName,
        sectionCode: section.sectionCode,
        status: section.status,
        slots: section.schedules,
      });
    }
    return entries;
  }, [sections]);

  const sseBadge = getSseStatusBadge(sseStatus, sseDegraded);

  if (initialLoading) {
    return <LoadingFallback label="Đang tải hồ sơ giảng viên và danh sách học kỳ..." />;
  }

  return (
    <div className="lecturer-stack">
      <header className="page-header">
        <div>
          <h1>Lịch giảng dạy & Lớp học phần</h1>
          <p className="page-subtitle">
            Theo dõi lớp học phần được phân công, sĩ số sinh viên đăng ký và thời khóa biểu giảng dạy.
          </p>
        </div>

        <div className="lecturer-toolbar">
          <label className="field-group">
            <span className="field-label">Học kỳ làm việc</span>
            <select
              className="select"
              aria-label="Chọn học kỳ làm việc"
              value={selectedTermId}
              disabled={terms.length === 0}
              onChange={(event) => {
                setSelectedTermId(event.target.value);
              }}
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
            disabled={termLoading || !selectedTermId}
            onClick={() => {
              setReloadCounter((prev) => prev + 1);
            }}
          >
            <RefreshCwIcon />
            Tải lại dữ liệu
          </button>
        </div>
      </header>

      {initialError ? (
        <section className="ledger-panel">
          <ProblemAlert error={initialError} title="Không thể tải thông tin giảng viên" />
          <div style={{ marginTop: '0.75rem' }}>
            <button type="button" className="btn btn-primary" onClick={() => void loadInitialData()}>
              Thử lại
            </button>
          </div>
        </section>
      ) : null}

      {profile ? (
        <section className="ledger-panel" aria-label="Hồ sơ giảng viên">
          <div className="ledger-panel-header">
            <div>
              <h2>Hồ sơ giảng viên</h2>
              <p className="page-subtitle">Thông tin định danh công tác từ hệ thống quản lý đào tạo.</p>
            </div>
            <StatusBadge
              label={translateLecturerStatus(profile.status)}
              tone={getLecturerStatusTone(profile.status)}
            />
          </div>

          <div className="lecturer-profile-grid">
            <div className="lecturer-kv">
              <span className="lecturer-kv-label">Họ và tên</span>
              <span className="lecturer-kv-value">
                {formatLecturerDisplayName(profile.fullName, profile.academicTitle)}
              </span>
            </div>
            <div className="lecturer-kv">
              <span className="lecturer-kv-label">Mã giảng viên</span>
              <span className="lecturer-kv-value mono">{profile.lecturerCode}</span>
            </div>
            <div className="lecturer-kv">
              <span className="lecturer-kv-label">Khoa / Bộ môn</span>
              <span className="lecturer-kv-value mono">{profile.departmentCode}</span>
            </div>
            <div className="lecturer-kv">
              <span className="lecturer-kv-label">Email công vụ</span>
              <span className="lecturer-kv-value">{profile.email}</span>
            </div>
          </div>
        </section>
      ) : null}

      {terms.length === 0 && !initialError ? (
        <div className="notice-banner">
          Hệ thống hiện chưa có học kỳ nào. Vui lòng liên hệ Phòng Đào tạo khi mở kế hoạch giảng dạy mới.
        </div>
      ) : null}

      {selectedTerm ? (
        <section className="lecturer-context-bar" aria-label="Ngữ cảnh học kỳ và quy chế">
          <div className="lecturer-context-items">
            <span>
              <strong>{selectedTerm.code}</strong> ({formatDateVi(selectedTerm.startDate)} –{' '}
              {formatDateVi(selectedTerm.endDate)})
            </span>
            <StatusBadge
              label={translateTermStatus(selectedTerm.status)}
              tone={getTermStatusTone(selectedTerm.status)}
            />
            {policy ? (
              <span className="text-muted tabular-nums">
                Quy chế <span className="mono">{policy.policyCode}</span>: {policy.minCredits}–
                {policy.maxCredits} tín chỉ
                {policy.strictNoOverlap ? ', không trùng tiết' : ''}
              </span>
            ) : (
              <span className="text-muted">Chưa kích hoạt quy chế đăng ký cho học kỳ này</span>
            )}
          </div>

          <div className="lecturer-context-items" aria-live="polite">
            {isRegistrationOpen ? (
              <>
                <StatusBadge label={sseBadge.label} tone={sseBadge.tone} />
                {gateState ? (
                  <StatusBadge label={translateGateState(gateState)} tone="accent" />
                ) : null}
                {!hotPathOnline && sseDegraded ? (
                  <span className="text-muted" style={{ fontSize: '0.8rem' }}>
                    Đang hiển thị sĩ số từ Cổng Đào tạo
                  </span>
                ) : null}
              </>
            ) : (
              <StatusBadge label="Ngoài giờ mở cổng" tone="neutral" />
            )}
          </div>
        </section>
      ) : null}

      {termError ? (
        <ProblemAlert
          error={termError}
          title="Không thể tải danh sách lớp học phần"
          onDismiss={() => setTermError(null)}
        />
      ) : null}

      {selectedTerm ? (
        <section className="ledger-panel">
          <div className="lecturer-tabs" role="tablist" aria-label="Chế độ xem giảng dạy">
            <button
              type="button"
              role="tab"
              id="lecturer-tab-sections"
              aria-selected={activeTab === 'sections'}
              aria-controls="lecturer-panel-sections"
              className={`lecturer-tab ${activeTab === 'sections' ? 'active' : ''}`}
              onClick={() => setActiveTab('sections')}
            >
              <ClipboardListIcon />
              Lớp học phần phụ trách
              <span className="badge badge-neutral tabular-nums">{summaryStats.totalCount}</span>
            </button>

            <button
              type="button"
              role="tab"
              id="lecturer-tab-timetable"
              aria-selected={activeTab === 'timetable'}
              aria-controls="lecturer-panel-timetable"
              className={`lecturer-tab ${activeTab === 'timetable' ? 'active' : ''}`}
              onClick={() => setActiveTab('timetable')}
            >
              <CalendarIcon />
              Lịch giảng dạy theo tuần
            </button>
          </div>

          {termLoading ? (
            <LoadingFallback label="Đang tải lớp học phần được phân công..." />
          ) : activeTab === 'sections' ? (
            <div
              role="tabpanel"
              id="lecturer-panel-sections"
              aria-labelledby="lecturer-tab-sections"
              style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}
            >
              <div className="lecturer-summary-strip">
                <div className="lecturer-metric-cell">
                  <span className="lecturer-metric-label">Số lớp đang hoạt động</span>
                  <span className="lecturer-metric-value tabular-nums">
                    {summaryStats.activeCount}
                    {summaryStats.cancelledCount > 0
                      ? ` (+${summaryStats.cancelledCount} đã hủy)`
                      : ''}
                  </span>
                </div>
                <div className="lecturer-metric-cell">
                  <span className="lecturer-metric-label">Tổng tín chỉ phụ trách</span>
                  <span className="lecturer-metric-value tabular-nums">
                    {summaryStats.totalCredits}
                  </span>
                </div>
                <div className="lecturer-metric-cell">
                  <span className="lecturer-metric-label">Tổng sinh viên đăng ký</span>
                  <span className="lecturer-metric-value tabular-nums">
                    {summaryStats.totalEnrolled} / {summaryStats.totalCapacity}
                  </span>
                </div>
              </div>

              {sections.length === 0 ? (
                <div className="lecturer-empty-state">
                  <p style={{ margin: 0 }}>
                    Bạn chưa được phân công giảng dạy lớp học phần nào trong học kỳ này.
                  </p>
                </div>
              ) : (
                <div className="table-scroll">
                  <table className="ledger-table">
                    <thead>
                      <tr>
                        <th>Mã lớp HP</th>
                        <th>Học phần</th>
                        <th>Tín chỉ</th>
                        <th>Lịch giảng dạy</th>
                        <th>Tuần học</th>
                        <th>Sĩ số</th>
                        <th>Trạng thái</th>
                        <th>Danh sách sinh viên</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sections.map((section) => {
                        const liveSeat = liveSeatsBySectionId.get(section.id);
                        const maxCapacity = liveSeat?.maxCapacity ?? section.maxCapacity;
                        const availableSeats = liveSeat?.availableSeats ?? section.availableSeats;
                        const enrolledCount = liveSeat
                          ? Math.max(0, maxCapacity - availableSeats)
                          : section.enrolledCount;

                        return (
                          <tr key={section.id}>
                            <td className="mono" style={{ fontWeight: 600 }}>
                              {section.sectionCode}
                            </td>
                            <td>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem' }}>
                                <span className="mono text-muted" style={{ fontSize: '0.8rem' }}>
                                  {section.courseCode}
                                </span>
                                <span style={{ fontWeight: 550 }}>{section.courseName}</span>
                              </div>
                            </td>
                            <td className="tabular-nums">{section.credits}</td>
                            <td>{formatScheduleSlotsVi(section.schedules)}</td>
                            <td className="tabular-nums">{formatSectionWeeksSummary(section)}</td>
                            <td>
                              <div className="lecturer-seat-cell tabular-nums">
                                <span>
                                  <strong>{enrolledCount}</strong> / {maxCapacity}
                                </span>
                                <span className="lecturer-seat-sub">
                                  Còn trống: {availableSeats} (tối thiểu {section.minCapacity})
                                </span>
                                {liveSeat && liveSeat.source !== 'SNAPSHOT' ? (
                                  <StatusBadge
                                    label={
                                      liveSeat.source === 'TENTATIVE'
                                        ? 'Cập nhật tạm giữ'
                                        : 'Đã xác nhận'
                                    }
                                    tone={
                                      liveSeat.source === 'TENTATIVE' ? 'reserved' : 'confirmed'
                                    }
                                  />
                                ) : null}
                              </div>
                            </td>
                            <td>
                              <StatusBadge
                                label={translateSectionStatus(section.status)}
                                tone={getSectionStatusTone(section.status)}
                              />
                              {section.status === 'CANCELLED' && section.cancelReason ? (
                                <p className="lecturer-cancel-reason" style={{ marginBottom: 0 }}>
                                  Lý do hủy: {section.cancelReason}
                                </p>
                              ) : null}
                            </td>
                            <td>
                              <Link
                                to={`/lecturer/sections/${section.id}`}
                                className="btn btn-sm btn-primary"
                              >
                                <UsersIcon />
                                Xem danh sách SV
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div
              role="tabpanel"
              id="lecturer-panel-timetable"
              aria-labelledby="lecturer-tab-timetable"
              style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}
            >
              {summaryStats.cancelledCount > 0 ? (
                <div className="notice-banner notice-banner-warn">
                  Có {summaryStats.cancelledCount} lớp học phần đã bị hủy nên không hiển thị trên lưới
                  lịch giảng dạy.
                </div>
              ) : null}

              <WeeklyTimetableGrid
                entries={timetableEntries}
                selectedWeek={selectedWeek}
                onWeekChange={setSelectedWeek}
                title="Lịch giảng dạy theo tuần"
                emptyMessage="Không có buổi giảng dạy nào trong tuần đã chọn."
              />
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
