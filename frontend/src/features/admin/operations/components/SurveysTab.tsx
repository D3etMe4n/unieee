import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { ApiClient } from '@/shared/api/useApiClient';
import { formatDateTimeVi, translateSurveyStatus } from '@/shared/lib/formatters';
import type { AcademicTermResponse } from '@/shared/lib/types';
import { RefreshCwIcon } from '@/shared/ui/icons';
import { LoadingFallback } from '@/shared/ui/LoadingFallback';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import {
  closeAdminSurvey,
  createAdminSurvey,
  fetchAdminSurveyReport,
  openAdminSurvey,
  type WishSurveyCampaignResponse,
  type WishSurveyDemandReportResponse,
} from '../operationsApi';
import {
  getSurveyStatusTone,
  parseCohortsCsv,
  toIsoTimestamp,
} from '../operationsHelpers';

interface SurveysTabProps {
  api: ApiClient;
  selectedTerm: AcademicTermResponse | null;
  terms: AcademicTermResponse[];
  surveys: WishSurveyCampaignResponse[];
  loading: boolean;
  onSurveysChanged: () => Promise<void>;
}

export function SurveysTab({
  api,
  selectedTerm,
  terms,
  surveys,
  loading,
  onSurveysChanged,
}: SurveysTabProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [formTermId, setFormTermId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCohortsCsv, setFormCohortsCsv] = useState('');
  const [formOpenAt, setFormOpenAt] = useState('');
  const [formCloseAt, setFormCloseAt] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [busyCampaignId, setBusyCampaignId] = useState<string | null>(null);
  const [report, setReport] = useState<WishSurveyDemandReportResponse | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  useEffect(() => {
    setFormTermId(selectedTerm?.id ?? terms[0]?.id ?? '');
    setReport(null);
    setActionError(null);
    setActionNotice(null);
  }, [selectedTerm?.id, terms]);

  const handleCreateCampaign = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setActionError(null);
    setActionNotice(null);

    const targetTermId = formTermId || selectedTerm?.id || '';
    if (!targetTermId) {
      setFormError('Vui lòng chọn học kỳ cho đợt khảo sát.');
      return;
    }
    if (!formTitle.trim()) {
      setFormError('Vui lòng nhập tiêu đề đợt khảo sát.');
      return;
    }
    if (!formOpenAt.trim() || !formCloseAt.trim()) {
      setFormError('Vui lòng nhập đầy đủ thời điểm mở và đóng khảo sát.');
      return;
    }

    const openAtIso = toIsoTimestamp(formOpenAt);
    const closeAtIso = toIsoTimestamp(formCloseAt);
    if (new Date(openAtIso).getTime() >= new Date(closeAtIso).getTime()) {
      setFormError('Thời điểm đóng khảo sát phải sau thời điểm mở khảo sát.');
      return;
    }

    const cohorts = parseCohortsCsv(formCohortsCsv);
    setCreating(true);
    try {
      const created = await createAdminSurvey(api, {
        termId: targetTermId,
        title: formTitle.trim(),
        description: formDescription.trim() ? formDescription.trim() : null,
        allowedCohorts: cohorts.length > 0 ? cohorts : undefined,
        openAt: openAtIso,
        closeAt: closeAtIso,
      });
      setActionNotice(`Đã tạo đợt khảo sát "${created.title}".`);
      setShowCreateForm(false);
      setFormTitle('');
      setFormDescription('');
      setFormCohortsCsv('');
      setFormOpenAt('');
      setFormCloseAt('');
      await onSurveysChanged();
    } catch (error) {
      setActionError(error);
    } finally {
      setCreating(false);
    }
  };

  const handleOpenCampaign = async (campaign: WishSurveyCampaignResponse) => {
    setBusyCampaignId(campaign.id);
    setActionError(null);
    setActionNotice(null);
    try {
      const updated = await openAdminSurvey(api, campaign.id);
      setActionNotice(`Đã mở đợt khảo sát "${updated.title}".`);
      await onSurveysChanged();
      if (report?.campaignId === updated.id) {
        const refreshedReport = await fetchAdminSurveyReport(api, updated.id);
        setReport(refreshedReport);
      }
    } catch (error) {
      setActionError(error);
    } finally {
      setBusyCampaignId(null);
    }
  };

  const handleCloseCampaign = async (campaign: WishSurveyCampaignResponse) => {
    setBusyCampaignId(campaign.id);
    setActionError(null);
    setActionNotice(null);
    try {
      const updated = await closeAdminSurvey(api, campaign.id);
      setActionNotice(`Đã đóng đợt khảo sát "${updated.title}".`);
      await onSurveysChanged();
      if (report?.campaignId === updated.id) {
        const refreshedReport = await fetchAdminSurveyReport(api, updated.id);
        setReport(refreshedReport);
      }
    } catch (error) {
      setActionError(error);
    } finally {
      setBusyCampaignId(null);
    }
  };

  const handleLoadReport = useCallback(
    async (campaignId: string) => {
      setReportLoading(true);
      setActionError(null);
      try {
        const data = await fetchAdminSurveyReport(api, campaignId);
        setReport(data);
      } catch (error) {
        setActionError(error);
      } finally {
        setReportLoading(false);
      }
    },
    [api],
  );

  if (!selectedTerm) {
    return (
      <div className="notice-banner">
        Chưa có học kỳ nào được chọn để quản lý đợt khảo sát nguyện vọng.
      </div>
    );
  }

  const gapOverflowCourses = report
    ? report.courses.filter((course) => course.capacityGap > 0).length
    : 0;

  return (
    <div className="admin-ops-stack">
      <div className="notice-banner notice-banner-warn" role="note">
        <strong>Lưu ý nghiệp vụ:</strong> Khảo sát nguyện vọng chỉ dùng để dự báo nhu cầu mở lớp và{' '}
        <strong>KHÔNG giữ chỗ</strong>. Sinh viên vẫn phải tham gia đăng ký tín chỉ chính thức khi
        mở cổng.
      </div>

      {actionError ? (
        <ProblemAlert
          error={actionError}
          title="Thao tác khảo sát nguyện vọng không thành công"
          onDismiss={() => setActionError(null)}
        />
      ) : null}

      {actionNotice ? (
        <div className="notice-banner" role="status">
          {actionNotice}
        </div>
      ) : null}

      <div className="admin-ops-filter-bar">
        <div>
          <h2 style={{ margin: 0 }}>Đợt khảo sát học kỳ {selectedTerm.code}</h2>
          <p className="page-subtitle">
            Tạo chiến dịch khảo sát, điều khiển vòng đời Mở/Đóng và tổng hợp nhu cầu mở lớp.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setShowCreateForm((prev) => !prev);
            setFormError(null);
          }}
        >
          {showCreateForm ? 'Đóng biểu mẫu' : 'Tạo đợt khảo sát mới'}
        </button>
      </div>

      {showCreateForm ? (
        <form
          className="admin-ops-form-panel"
          onSubmit={(event) => void handleCreateCampaign(event)}
          aria-label="Biểu mẫu tạo đợt khảo sát nguyện vọng"
        >
          <h3 style={{ margin: 0 }}>Tạo chiến dịch khảo sát nguyện vọng</h3>

          <div className="admin-ops-form-grid">
            <label className="field-group">
              <span className="field-label">Học kỳ áp dụng</span>
              <select
                className="select"
                aria-label="Học kỳ đợt khảo sát"
                value={formTermId}
                onChange={(event) => setFormTermId(event.target.value)}
              >
                {terms.map((term) => (
                  <option key={term.id} value={term.id}>
                    {term.code} — {term.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field-group">
              <span className="field-label">Tiêu đề đợt khảo sát</span>
              <input
                type="text"
                className="input"
                value={formTitle}
                onChange={(event) => setFormTitle(event.target.value)}
                placeholder="Ví dụ: Khảo sát nhu cầu học kỳ 1 năm 2026–2027"
                maxLength={255}
              />
            </label>

            <label className="field-group">
              <span className="field-label">Khóa được tham gia (phân cách bằng dấu phẩy)</span>
              <input
                type="text"
                className="input mono"
                value={formCohortsCsv}
                onChange={(event) => setFormCohortsCsv(event.target.value)}
                placeholder="K2023, K2024 (để trống = tất cả)"
              />
            </label>

            <label className="field-group">
              <span className="field-label">Thời điểm mở khảo sát</span>
              <input
                type="datetime-local"
                className="input tabular-nums"
                aria-label="Thời điểm mở khảo sát"
                value={formOpenAt}
                onChange={(event) => setFormOpenAt(event.target.value)}
              />
            </label>

            <label className="field-group">
              <span className="field-label">Thời điểm đóng khảo sát</span>
              <input
                type="datetime-local"
                className="input tabular-nums"
                aria-label="Thời điểm đóng khảo sát"
                value={formCloseAt}
                onChange={(event) => setFormCloseAt(event.target.value)}
              />
            </label>
          </div>

          <label className="field-group">
            <span className="field-label">Mô tả hướng dẫn sinh viên (tùy chọn)</span>
            <textarea
              className="textarea"
              rows={2}
              value={formDescription}
              onChange={(event) => setFormDescription(event.target.value)}
              placeholder="Ghi chú phạm vi môn học hoặc hướng dẫn chọn độ ưu tiên 1–5..."
              maxLength={1000}
            />
          </label>

          {formError ? (
            <div className="problem-alert" role="alert">
              {formError}
            </div>
          ) : null}

          <div className="admin-ops-form-actions">
            <button
              type="button"
              className="btn"
              onClick={() => setShowCreateForm(false)}
            >
              Hủy bỏ
            </button>
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? 'Đang tạo...' : 'Lưu đợt khảo sát'}
            </button>
          </div>
        </form>
      ) : null}

      {loading ? (
        <LoadingFallback label="Đang tải danh sách đợt khảo sát nguyện vọng..." />
      ) : surveys.length === 0 ? (
        <div className="admin-ops-empty">
          Chưa có đợt khảo sát nguyện vọng nào cho học kỳ {selectedTerm.code}.
        </div>
      ) : (
        <div className="table-scroll">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Tiêu đề đợt khảo sát</th>
                <th>Khóa áp dụng</th>
                <th>Thời gian mở – đóng</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {surveys.map((campaign) => {
                const busy = busyCampaignId === campaign.id;
                const isSelected = report?.campaignId === campaign.id;
                return (
                  <tr
                    key={campaign.id}
                    className={isSelected ? 'admin-ops-row-selected' : undefined}
                  >
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                        <span style={{ fontWeight: 600 }}>{campaign.title}</span>
                        {campaign.description ? (
                          <span className="text-muted" style={{ fontSize: '0.82rem' }}>
                            {campaign.description}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="mono">
                      {campaign.allowedCohorts.length > 0
                        ? campaign.allowedCohorts.join(', ')
                        : 'Tất cả khóa'}
                    </td>
                    <td className="tabular-nums">
                      <div>{formatDateTimeVi(campaign.openAt)}</div>
                      <div className="text-muted" style={{ fontSize: '0.8rem' }}>
                        đến {formatDateTimeVi(campaign.closeAt)}
                      </div>
                    </td>
                    <td>
                      <StatusBadge
                        label={translateSurveyStatus(campaign.status)}
                        tone={getSurveyStatusTone(campaign.status)}
                      />
                    </td>
                    <td>
                      <div className="admin-ops-action-group">
                        {campaign.status === 'DRAFT' ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={busy}
                            onClick={() => void handleOpenCampaign(campaign)}
                          >
                            Mở khảo sát
                          </button>
                        ) : null}
                        {campaign.status === 'OPEN' ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            disabled={busy}
                            onClick={() => void handleCloseCampaign(campaign)}
                          >
                            Đóng khảo sát
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void handleLoadReport(campaign.id)}
                        >
                          Xem báo cáo nhu cầu
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {reportLoading ? (
        <LoadingFallback label="Đang tổng hợp báo cáo nhu cầu mở lớp..." />
      ) : report ? (
        <section className="admin-ops-inspector" aria-label="Báo cáo nhu cầu mở lớp">
          <div className="ledger-panel-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 style={{ margin: 0 }}>Báo cáo nhu cầu: {report.title}</h2>
              <p className="page-subtitle">
                Tổng hợp số lượng sinh viên đăng ký nguyện vọng so với tổng chỉ tiêu lớp dự kiến.
              </p>
            </div>
            <div className="admin-ops-action-group">
              <StatusBadge
                label={translateSurveyStatus(report.status)}
                tone={getSurveyStatusTone(report.status)}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void handleLoadReport(report.campaignId)}
              >
                <RefreshCwIcon />
                Làm mới báo cáo
              </button>
            </div>
          </div>

          <div className="admin-ops-summary-strip">
            <div className="admin-ops-metric-cell">
              <span className="admin-ops-metric-label">Sinh viên đã tham gia</span>
              <span className="admin-ops-metric-value tabular-nums">
                {report.totalParticipatingStudents}
              </span>
            </div>
            <div className="admin-ops-metric-cell">
              <span className="admin-ops-metric-label">Tổng lượt nguyện vọng</span>
              <span className="admin-ops-metric-value tabular-nums">
                {report.totalWishEntries}
              </span>
            </div>
            <div className="admin-ops-metric-cell">
              <span className="admin-ops-metric-label">Học phần thiếu chỉ tiêu</span>
              <span className="admin-ops-metric-value tabular-nums">{gapOverflowCourses}</span>
            </div>
          </div>

          {report.courses.length === 0 ? (
            <div className="admin-ops-empty">
              Chưa có dữ liệu nguyện vọng cho học phần nào trong đợt khảo sát này.
            </div>
          ) : (
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Mã HP</th>
                    <th>Tên học phần</th>
                    <th>Tín chỉ</th>
                    <th>Số nguyện vọng</th>
                    <th>Ưu tiên TB</th>
                    <th>Số lớp dự kiến</th>
                    <th>Tổng chỉ tiêu</th>
                    <th>Chênh lệch nhu cầu</th>
                  </tr>
                </thead>
                <tbody>
                  {report.courses.map((course) => (
                    <tr key={course.courseId}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {course.courseCode}
                      </td>
                      <td style={{ fontWeight: 550 }}>{course.courseName}</td>
                      <td className="tabular-nums">{course.credits}</td>
                      <td className="tabular-nums">{course.wishCount}</td>
                      <td className="tabular-nums">{course.averagePriority.toFixed(2)}</td>
                      <td className="tabular-nums">{course.plannedSections}</td>
                      <td className="tabular-nums">{course.totalPlannedCapacity}</td>
                      <td className="tabular-nums">
                        {course.capacityGap > 0 ? (
                          <StatusBadge
                            label={`Thiếu ${course.capacityGap} chỗ`}
                            tone="danger"
                          />
                        ) : (
                          <StatusBadge
                            label={
                              course.capacityGap === 0
                                ? 'Đủ chỉ tiêu (0)'
                                : `Dư ${Math.abs(course.capacityGap)} chỗ`
                            }
                            tone="confirmed"
                          />
                        )}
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
