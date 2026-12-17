import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  fetchSectionDetail,
  fetchSectionRoster,
  type SectionRosterEntryResponse,
} from '@/features/lecturer/api/lecturerApi';
import {
  getEnrollmentStatusTone,
  getSectionStatusTone,
} from '@/features/lecturer/lib/lecturerHelpers';
import { downloadRosterCsv } from '@/features/lecturer/lib/rosterCsv';
import '@/features/lecturer/lecturer.css';
import { useApiClient } from '@/shared/api/useApiClient';
import {
  translateActionType,
  translateEnrollmentState,
  translateSectionStatus,
} from '@/shared/lib/formatters';
import { formatScheduleSlotsVi } from '@/shared/lib/scheduleBitmask';
import type { CourseSectionDetailResponse } from '@/shared/lib/types';
import { RefreshCwIcon } from '@/shared/ui/icons';
import { LoadingFallback } from '@/shared/ui/LoadingFallback';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';

export default function LecturerRosterPage() {
  const { sectionId: rawSectionId } = useParams<{ sectionId: string }>();
  const api = useApiClient();

  const parsedSectionId = useMemo(() => {
    if (!rawSectionId || !/^\d+$/.test(rawSectionId)) {
      return null;
    }
    const num = Number.parseInt(rawSectionId, 10);
    return Number.isSafeInteger(num) && num > 0 ? num : null;
  }, [rawSectionId]);

  const [section, setSection] = useState<CourseSectionDetailResponse | null>(null);
  const [roster, setRoster] = useState<SectionRosterEntryResponse[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [sectionError, setSectionError] = useState<unknown>(null);
  const [rosterError, setRosterError] = useState<unknown>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [cohortFilter, setCohortFilter] = useState('ALL');
  const [actionFilter, setActionFilter] = useState('ALL');

  const loadRosterData = useCallback(async () => {
    if (parsedSectionId === null) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setSectionError(null);
    setRosterError(null);

    const [sectionRes, rosterRes] = await Promise.allSettled([
      fetchSectionDetail(api, parsedSectionId),
      fetchSectionRoster(api, parsedSectionId),
    ]);

    if (sectionRes.status === 'fulfilled') {
      setSection(sectionRes.value);
    } else {
      setSection(null);
      setSectionError(sectionRes.reason);
    }

    if (rosterRes.status === 'fulfilled') {
      setRoster(rosterRes.value);
    } else {
      setRoster(null);
      setRosterError(rosterRes.reason);
    }

    setLoading(false);
  }, [api, parsedSectionId]);

  useEffect(() => {
    void loadRosterData();
  }, [loadRosterData]);

  const distinctCohorts = useMemo(() => {
    if (!roster) {
      return [];
    }
    const set = new Set<string>();
    for (const entry of roster) {
      if (entry.cohortCode) {
        set.add(entry.cohortCode);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [roster]);

  const distinctActions = useMemo(() => {
    if (!roster) {
      return [];
    }
    const set = new Set<string>();
    for (const entry of roster) {
      if (entry.actionType) {
        set.add(entry.actionType);
      }
    }
    return Array.from(set).sort();
  }, [roster]);

  const filteredRoster = useMemo(() => {
    if (!roster) {
      return [];
    }
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return roster.filter((entry) => {
      if (cohortFilter !== 'ALL' && entry.cohortCode !== cohortFilter) {
        return false;
      }
      if (actionFilter !== 'ALL' && entry.actionType !== actionFilter) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      return (
        entry.studentCode.toLowerCase().includes(normalizedQuery) ||
        entry.fullName.toLowerCase().includes(normalizedQuery) ||
        entry.email.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [roster, searchQuery, cohortFilter, actionFilter]);

  const hasActiveFilters =
    searchQuery.trim() !== '' || cohortFilter !== 'ALL' || actionFilter !== 'ALL';

  if (parsedSectionId === null) {
    return (
      <section className="ledger-panel">
        <ProblemAlert
          error={{
            type: 'urn:unieee:error:INVALID_REQUEST',
            title: 'Mã lớp học phần không hợp lệ',
            status: 400,
            detail: 'Mã lớp học phần trên đường dẫn phải là số nguyên dương.',
            instance: `/lecturer/sections/${rawSectionId ?? ''}`,
            errorCode: 'INVALID_REQUEST',
          }}
        />
        <div style={{ marginTop: '1rem' }}>
          <Link to="/lecturer" className="btn">
            Quay lại danh sách lớp học phần
          </Link>
        </div>
      </section>
    );
  }

  if (loading) {
    return <LoadingFallback label="Đang tải chi tiết lớp học phần và danh sách sinh viên..." />;
  }

  return (
    <div className="lecturer-stack">
      <header className="page-header">
        <div>
          <h1>
            {section
              ? `Danh sách sinh viên lớp ${section.sectionCode}`
              : `Danh sách sinh viên lớp #${parsedSectionId}`}
          </h1>
          <p className="page-subtitle">
            {section
              ? `${section.courseCode} — ${section.courseName}`
              : 'Thông tin lớp học phần và danh sách sinh viên đã xác nhận đăng ký.'}
          </p>
        </div>

        <div className="lecturer-toolbar">
          <Link to="/lecturer" className="btn">
            Quay lại cổng giảng viên
          </Link>
          <button type="button" className="btn" onClick={() => void loadRosterData()}>
            <RefreshCwIcon />
            Tải lại
          </button>
        </div>
      </header>

      {sectionError ? (
        <ProblemAlert error={sectionError} title="Không thể tải thông tin lớp học phần" />
      ) : null}

      {section ? (
        <section className="ledger-panel" aria-label="Thông tin lớp học phần">
          <div className="ledger-panel-header">
            <div>
              <h2>Thông tin lớp học phần</h2>
              <p className="page-subtitle">{formatScheduleSlotsVi(section.schedules)}</p>
            </div>
            <StatusBadge
              label={translateSectionStatus(section.status)}
              tone={getSectionStatusTone(section.status)}
            />
          </div>

          <div className="lecturer-profile-grid">
            <div className="lecturer-kv">
              <span className="lecturer-kv-label">Mã lớp học phần</span>
              <span className="lecturer-kv-value mono">{section.sectionCode}</span>
            </div>
            <div className="lecturer-kv">
              <span className="lecturer-kv-label">Mã học phần</span>
              <span className="lecturer-kv-value mono">{section.courseCode}</span>
            </div>
            <div className="lecturer-kv">
              <span className="lecturer-kv-label">Số tín chỉ</span>
              <span className="lecturer-kv-value tabular-nums">{section.credits}</span>
            </div>
            <div className="lecturer-kv">
              <span className="lecturer-kv-label">Sĩ số hiện tại</span>
              <span className="lecturer-kv-value tabular-nums">
                {section.enrolledCount} / {section.maxCapacity} (còn trống {section.availableSeats})
              </span>
            </div>
          </div>

          {section.status === 'CANCELLED' && section.cancelReason ? (
            <div className="notice-banner notice-banner-warn" style={{ marginTop: '1rem' }}>
              <strong>Lý do hủy lớp:</strong> {section.cancelReason}
            </div>
          ) : null}
        </section>
      ) : null}

      {rosterError ? (
        <section className="ledger-panel">
          <ProblemAlert error={rosterError} title="Không thể truy cập danh sách sinh viên" />
          <div style={{ marginTop: '1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <Link to="/lecturer" className="btn btn-primary">
              Quay lại danh sách lớp phụ trách
            </Link>
          </div>
        </section>
      ) : null}

      {roster !== null ? (
        <section className="ledger-panel" aria-label="Danh sách sinh viên lớp học phần">
          <div className="ledger-panel-header">
            <div>
              <h2>Danh sách sinh viên đã xác nhận</h2>
              <p className="page-subtitle tabular-nums">
                Hiển thị {filteredRoster.length} / {roster.length} sinh viên trong lớp.
              </p>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={filteredRoster.length === 0}
              onClick={() => {
                downloadRosterCsv(
                  section?.sectionCode ?? String(parsedSectionId),
                  filteredRoster,
                );
              }}
            >
              Xuất CSV ({filteredRoster.length} SV)
            </button>
          </div>

          <div className="lecturer-filter-bar">
            <div className="lecturer-filter-controls">
              <label className="field-group lecturer-search-field">
                <span className="field-label">Tìm kiếm sinh viên</span>
                <input
                  type="search"
                  className="input"
                  placeholder="Nhập mã SV, họ tên hoặc email..."
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                />
              </label>

              <label className="field-group">
                <span className="field-label">Khóa đào tạo</span>
                <select
                  className="select"
                  aria-label="Lọc theo khóa đào tạo"
                  value={cohortFilter}
                  onChange={(event) => setCohortFilter(event.target.value)}
                >
                  <option value="ALL">Tất cả khóa</option>
                  {distinctCohorts.map((cohort) => (
                    <option key={cohort} value={cohort}>
                      {cohort}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field-group">
                <span className="field-label">Hình thức đăng ký</span>
                <select
                  className="select"
                  aria-label="Lọc theo hình thức đăng ký"
                  value={actionFilter}
                  onChange={(event) => setActionFilter(event.target.value)}
                >
                  <option value="ALL">Tất cả hình thức</option>
                  {distinctActions.map((action) => (
                    <option key={action} value={action}>
                      {translateActionType(action)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {hasActiveFilters ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setSearchQuery('');
                  setCohortFilter('ALL');
                  setActionFilter('ALL');
                }}
              >
                Xóa bộ lọc
              </button>
            ) : null}
          </div>

          {roster.length === 0 ? (
            <div className="lecturer-empty-state">
              <p style={{ margin: 0 }}>Lớp học phần này hiện chưa có sinh viên nào được xác nhận.</p>
            </div>
          ) : filteredRoster.length === 0 ? (
            <div className="lecturer-empty-state">
              <p style={{ margin: 0 }}>
                Không có sinh viên nào khớp với điều kiện tìm kiếm hoặc bộ lọc hiện tại.
              </p>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setSearchQuery('');
                  setCohortFilter('ALL');
                  setActionFilter('ALL');
                }}
              >
                Đặt lại bộ lọc
              </button>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>STT</th>
                    <th>Mã sinh viên</th>
                    <th>Họ và tên</th>
                    <th>Email</th>
                    <th>Khóa</th>
                    <th>Hình thức</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRoster.map((entry, idx) => (
                    <tr key={entry.enrollmentId}>
                      <td className="tabular-nums">{idx + 1}</td>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {entry.studentCode}
                      </td>
                      <td>{entry.fullName}</td>
                      <td>{entry.email}</td>
                      <td className="mono">{entry.cohortCode}</td>
                      <td>{translateActionType(entry.actionType)}</td>
                      <td>
                        <StatusBadge
                          label={translateEnrollmentState(entry.status)}
                          tone={getEnrollmentStatusTone(entry.status)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
