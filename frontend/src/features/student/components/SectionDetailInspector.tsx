import {
  formatScheduleSlotsVi,
  getDayLabelVi,
} from '@/shared/lib/scheduleBitmask';
import {
  translatePrerequisiteRelation,
  translateSectionStatus,
} from '@/shared/lib/formatters';
import type {
  CoursePrerequisiteResponse,
  CourseSectionDetailResponse,
  CourseSectionSummaryResponse,
} from '@/shared/lib/types';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { AlertTriangleIcon, CheckCircleIcon, XIcon } from '@/shared/ui/icons';
import { getSectionStatusTone } from '@/features/student/studentHelpers';
import type { StudentCourseResultResponse } from '@/features/student/types';

interface SectionDetailInspectorProps {
  summary: CourseSectionSummaryResponse;
  detail: CourseSectionDetailResponse | null;
  prerequisites: readonly CoursePrerequisiteResponse[] | null;
  conflictingSections: readonly CourseSectionDetailResponse[];
  studentResults: readonly StudentCourseResultResponse[];
  isLoading: boolean;
  errorMessage: string | null;
  onClose: () => void;
}

export function SectionDetailInspector({
  summary,
  detail,
  prerequisites,
  conflictingSections,
  studentResults,
  isLoading,
  errorMessage,
  onClose,
}: SectionDetailInspectorProps) {
  const activeStatus = detail?.status ?? summary.status;

  const hasPassedCourse = (courseId: string) =>
    studentResults.some((r) => r.courseId === courseId && r.passed);

  return (
    <section
      className="section-detail-panel"
      aria-label={`Chi tiết lớp học phần ${summary.sectionCode}`}
    >
      <div className="ledger-panel-header" style={{ marginBottom: 0 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0 }}>
              <span className="mono">{summary.courseCode}</span> — {summary.courseName}
            </h3>
            <StatusBadge label={summary.sectionCode} tone="accent" mono />
            <StatusBadge
              label={translateSectionStatus(activeStatus)}
              tone={getSectionStatusTone(activeStatus)}
            />
          </div>
          <p className="page-subtitle tabular-nums" style={{ marginTop: '0.25rem' }}>
            Số tín chỉ: {summary.credits} TC | Sĩ số tối thiểu: {summary.minCapacity} | Tối đa:{' '}
            {summary.maxCapacity}
          </p>
        </div>

        <button type="button" className="btn btn-sm" onClick={onClose}>
          <XIcon />
          Đóng chi tiết
        </button>
      </div>

      {isLoading ? (
        <p className="text-muted" style={{ margin: 0 }}>
          Đang tải chi tiết lịch học và điều kiện tiên quyết...
        </p>
      ) : null}

      {errorMessage ? (
        <div className="notice-banner notice-banner-warn" role="alert">
          {errorMessage}
        </div>
      ) : null}

      {detail?.cancelReason ? (
        <div className="notice-banner notice-banner-warn">
          <strong>Lý do hủy lớp:</strong> {detail.cancelReason}
        </div>
      ) : null}

      {detail ? (
        <div className="detail-split-grid">
          <div className="detail-subbox">
            <strong>Lịch học & Phòng học</strong>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>
              {formatScheduleSlotsVi(detail.schedules)}
            </p>
            {detail.schedules.length > 0 ? (
              <ul className="inline-list" style={{ fontSize: '0.84rem' }}>
                {detail.schedules.map((slot, index) => {
                  const endPeriod = slot.startPeriod + slot.periodCount - 1;
                  const activeWeeks = slot.weeksMask
                    .split('')
                    .map((bit, idx) => (bit === '1' ? idx + 1 : null))
                    .filter((w): w is number => w !== null);
                  return (
                    <li key={slot.id ?? `${slot.dayOfWeek}-${slot.startPeriod}-${index}`} className="tabular-nums">
                      {getDayLabelVi(slot.dayOfWeek)}, Tiết {slot.startPeriod}–{endPeriod}, phòng{' '}
                      <span className="mono">{slot.roomCode || 'Chưa xếp'}</span> (Tuần:{' '}
                      {activeWeeks.length > 0 ? activeWeeks.join(', ') : 'Chưa gán'})
                    </li>
                  );
                })}
              </ul>
            ) : null}

            <div style={{ marginTop: '0.35rem' }}>
              {conflictingSections.length > 0 ? (
                <div className="notice-banner notice-banner-warn" style={{ padding: '0.5rem 0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600 }}>
                    <AlertTriangleIcon />
                    <span>Trùng lịch Bitmask với lớp đã chọn:</span>
                  </div>
                  <ul className="inline-list" style={{ marginTop: '0.25rem', fontSize: '0.84rem' }}>
                    {conflictingSections.map((c) => (
                      <li key={c.id}>
                        <span className="mono">{c.sectionCode}</span> — {c.courseName}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: '0.85rem',
                    color: 'var(--signal-confirmed-ink)',
                    fontWeight: 600,
                  }}
                >
                  <CheckCircleIcon />
                  <span>Không trùng lịch với các lớp đã giữ chỗ/xác nhận trong học kỳ.</span>
                </div>
              )}
            </div>
          </div>

          <div className="detail-subbox">
            <strong>Điều kiện học phần (Tiên quyết / Song hành)</strong>
            {prerequisites === null ? (
              <p className="text-muted" style={{ margin: 0, fontSize: '0.86rem' }}>
                Đang chờ dữ liệu điều kiện môn học.
              </p>
            ) : prerequisites.length === 0 ? (
              <p className="text-muted" style={{ margin: 0, fontSize: '0.86rem' }}>
                Học phần này không có môn tiên quyết bắt buộc.
              </p>
            ) : (
              <ul className="inline-list" style={{ fontSize: '0.86rem' }}>
                {prerequisites.map((pre) => {
                  const passed = hasPassedCourse(pre.requiredCourseId);
                  return (
                    <li key={pre.id}>
                      <span className="mono">{pre.requiredCourseCode}</span> — {pre.requiredCourseName}{' '}
                      ({translatePrerequisiteRelation(pre.relationType)}, điểm tối thiểu{' '}
                      <span className="mono">{pre.minGrade}</span>){' '}
                      <StatusBadge
                        label={passed ? 'Đã đạt' : 'Chưa đạt'}
                        tone={passed ? 'confirmed' : 'reserved'}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
