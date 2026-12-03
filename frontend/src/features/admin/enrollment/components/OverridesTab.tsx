import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import type {
  AdminEnrollmentApi,
  EnrollmentEventResponse,
  EnrollmentResponse,
  EnrollmentStatusResponse,
  StudentProfileResponse,
} from '@/features/admin/enrollment/enrollmentApi';
import { getEnrollmentStateTone } from '@/features/admin/enrollment/enrollmentHelpers';
import {
  formatDateTimeVi,
  translateActionType,
  translateEnrollmentState,
} from '@/shared/lib/formatters';
import type { AcademicTermResponse, CourseSectionSummaryResponse } from '@/shared/lib/types';
import { AlertTriangleIcon, RefreshCwIcon } from '@/shared/ui/icons';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';

interface OverridesTabProps {
  term: AcademicTermResponse;
  students: StudentProfileResponse[];
  sections: CourseSectionSummaryResponse[];
  api: AdminEnrollmentApi;
}

type OverrideMode = 'ADD' | 'DROP' | 'TRANSFER';

export function OverridesTab({ term, students, sections, api }: OverridesTabProps) {
  const idPrefix = useId();
  const isGateOpen = term.status === 'REGISTRATION_OPEN';

  const sectionsById = useMemo(() => {
    const map = new Map<number, CourseSectionSummaryResponse>();
    for (const section of sections) {
      map.set(section.id, section);
    }
    return map;
  }, [sections]);

  const [mode, setMode] = useState<OverrideMode>('ADD');

  const [studentId, setStudentId] = useState<string>(students[0]?.id ?? '');
  const [sectionId, setSectionId] = useState<string>(sections[0] ? String(sections[0].id) : '');
  const [fromSectionId, setFromSectionId] = useState<string>(
    sections[0] ? String(sections[0].id) : '',
  );
  const [toSectionId, setToSectionId] = useState<string>(
    sections[1] ? String(sections[1].id) : sections[0] ? String(sections[0].id) : '',
  );
  const [reason, setReason] = useState('');
  const [bypassCapacity, setBypassCapacity] = useState(false);
  const [bypassScheduleConflict, setBypassScheduleConflict] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [overrideError, setOverrideError] = useState<unknown>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [overrideResult, setOverrideResult] = useState<EnrollmentResponse | null>(null);

  const [auditStudentId, setAuditStudentId] = useState<string>(students[0]?.id ?? '');
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [eventsError, setEventsError] = useState<unknown>(null);
  const [events, setEvents] = useState<EnrollmentEventResponse[]>([]);
  const [eventsLoadedForStudent, setEventsLoadedForStudent] = useState<string | null>(null);

  const [lookupEventId, setLookupEventId] = useState('');
  const [lookingUpStatus, setLookingUpStatus] = useState(false);
  const [lookupError, setLookupError] = useState<unknown>(null);
  const [lookupResult, setLookupResult] = useState<EnrollmentStatusResponse | null>(null);

  useEffect(() => {
    setOverrideError(null);
    setClientError(null);
    setOverrideResult(null);
  }, [term.id]);

  useEffect(() => {
    if (!studentId && students.length > 0) {
      setStudentId(students[0].id);
    }
    if (!auditStudentId && students.length > 0) {
      setAuditStudentId(students[0].id);
    }
  }, [students, studentId, auditStudentId]);

  useEffect(() => {
    if (sections.length === 0) {
      setSectionId('');
      setFromSectionId('');
      setToSectionId('');
      return;
    }
    const hasSection = sections.some((s) => String(s.id) === sectionId);
    if (!sectionId || !hasSection) {
      setSectionId(String(sections[0].id));
    }
    const hasFrom = sections.some((s) => String(s.id) === fromSectionId);
    if (!fromSectionId || !hasFrom) {
      setFromSectionId(String(sections[0].id));
    }
    const hasTo = sections.some((s) => String(s.id) === toSectionId);
    if (!toSectionId || !hasTo) {
      setToSectionId(String(sections[1]?.id ?? sections[0].id));
    }
  }, [sections, sectionId, fromSectionId, toSectionId]);

  const loadStudentEvents = useCallback(
    async (targetStudentId: string) => {
      if (!targetStudentId) {
        return;
      }
      setLoadingEvents(true);
      setEventsError(null);
      try {
        const list = await api.listStudentEnrollmentEvents(targetStudentId);
        setEvents(list);
        setEventsLoadedForStudent(targetStudentId);
      } catch (err) {
        setEventsError(err);
      } finally {
        setLoadingEvents(false);
      }
    },
    [api],
  );

  const handleOverrideSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isGateOpen) {
      return;
    }
    setClientError(null);
    setOverrideError(null);
    setOverrideResult(null);

    const trimmedReason = reason.trim();
    if (!studentId) {
      setClientError('Vui lòng chọn sinh viên.');
      return;
    }
    if (!trimmedReason) {
      setClientError('Vui lòng nhập lý do can thiệp để lưu vết kiểm toán.');
      return;
    }

    setSubmitting(true);
    try {
      let response: EnrollmentResponse;
      if (mode === 'ADD') {
        const parsedSectionId = Number.parseInt(sectionId, 10);
        if (!Number.isFinite(parsedSectionId)) {
          setClientError('Vui lòng chọn lớp học phần.');
          setSubmitting(false);
          return;
        }
        response = await api.adminAddEnrollment({
          studentId,
          sectionId: parsedSectionId,
          reason: trimmedReason,
          bypassCapacity,
          bypassScheduleConflict,
        });
      } else if (mode === 'DROP') {
        const parsedSectionId = Number.parseInt(sectionId, 10);
        if (!Number.isFinite(parsedSectionId)) {
          setClientError('Vui lòng chọn lớp học phần cần hủy.');
          setSubmitting(false);
          return;
        }
        response = await api.adminDropEnrollment({
          studentId,
          sectionId: parsedSectionId,
          reason: trimmedReason,
        });
      } else {
        const parsedFrom = Number.parseInt(fromSectionId, 10);
        const parsedTo = Number.parseInt(toSectionId, 10);
        if (!Number.isFinite(parsedFrom) || !Number.isFinite(parsedTo)) {
          setClientError('Vui lòng chọn đầy đủ lớp nguồn và lớp đích.');
          setSubmitting(false);
          return;
        }
        if (parsedFrom === parsedTo) {
          setClientError('Lớp nguồn và lớp đích không được trùng nhau.');
          setSubmitting(false);
          return;
        }
        response = await api.adminTransferEnrollment({
          studentId,
          fromSectionId: parsedFrom,
          toSectionId: parsedTo,
          reason: trimmedReason,
          bypassCapacity,
          bypassScheduleConflict,
        });
      }

      setOverrideResult(response);
      setReason('');
      setAuditStudentId(studentId);
      await loadStudentEvents(studentId);
    } catch (err) {
      setOverrideError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const runHotPathStatusLookup = async (targetEventId: string) => {
    const trimmed = targetEventId.trim();
    if (!trimmed) {
      return;
    }
    setLookupEventId(trimmed);
    setLookingUpStatus(true);
    setLookupError(null);
    try {
      const res = await api.getHotPathEventStatus(trimmed);
      setLookupResult(res);
    } catch (err) {
      setLookupResult(null);
      setLookupError(err);
    } finally {
      setLookingUpStatus(false);
    }
  };

  const handleLookupSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runHotPathStatusLookup(lookupEventId);
  };

  return (
    <div className="admin-enroll-split">
      {/* 1. Can thiệp ghi danh Admin */}
      <section className="ledger-panel">
        <div className="ledger-panel-header">
          <div>
            <h2>Can thiệp ghi danh (Phòng Đào tạo)</h2>
            <p className="page-subtitle">
              Thực hiện thêm lớp (ADMIN_ADD), hủy lớp (ADMIN_DROP) hoặc chuyển lớp (ADMIN_TRANSFER) ngoài giờ mở cổng.
            </p>
          </div>
        </div>

        {isGateOpen ? (
          <div
            className="notice-banner notice-banner-warn"
            role="alert"
            style={{ marginBottom: 'var(--space-4)', display: 'flex', gap: '0.6rem', alignItems: 'flex-start' }}
          >
            <AlertTriangleIcon style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>Khóa can thiệp theo Single-Writer Gate (REGISTRATION_GATE_OPEN):</strong>{' '}
              Học kỳ <span className="mono">{term.code}</span> đang ở trạng thái{' '}
              <span className="mono">REGISTRATION_OPEN</span>. Cụm Rust Hot Path đang giữ quyền ghi duy nhất, nên{' '}
              <span className="mono">ADMIN_ADD</span>, <span className="mono">ADMIN_DROP</span> và{' '}
              <span className="mono">ADMIN_TRANSFER</span> tạm thời bị vô hiệu hóa cho tới khi đóng cổng.
            </div>
          </div>
        ) : null}

        <ProblemAlert error={overrideError} onDismiss={() => setOverrideError(null)} />

        {clientError ? (
          <div className="problem-alert" role="alert" style={{ marginBottom: 'var(--space-3)' }}>
            <div className="problem-alert-title-row">
              <span>Lỗi kiểm tra biểu mẫu</span>
            </div>
            <p style={{ margin: 0 }}>{clientError}</p>
          </div>
        ) : null}

        <div className="admin-enroll-mode-bar" role="group" aria-label="Chế độ can thiệp ghi danh">
          <button
            type="button"
            className={`admin-enroll-mode-btn${mode === 'ADD' ? ' active' : ''}`}
            onClick={() => {
              setMode('ADD');
              setClientError(null);
            }}
          >
            Thêm sinh viên vào lớp (ADMIN_ADD)
          </button>
          <button
            type="button"
            className={`admin-enroll-mode-btn${mode === 'DROP' ? ' active' : ''}`}
            onClick={() => {
              setMode('DROP');
              setClientError(null);
            }}
          >
            Hủy sinh viên khỏi lớp (ADMIN_DROP)
          </button>
          <button
            type="button"
            className={`admin-enroll-mode-btn${mode === 'TRANSFER' ? ' active' : ''}`}
            onClick={() => {
              setMode('TRANSFER');
              setClientError(null);
            }}
          >
            Chuyển lớp (ADMIN_TRANSFER)
          </button>
        </div>

        <form onSubmit={(e) => void handleOverrideSubmit(e)} className="admin-enroll-stack">
          <div className="admin-enroll-form-grid">
            <div className="field-group">
              <label className="field-label" htmlFor={`${idPrefix}-student`}>
                Sinh viên
              </label>
              <select
                id={`${idPrefix}-student`}
                className="select"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                required
              >
                {students.length === 0 ? (
                  <option value="">Chưa có dữ liệu sinh viên</option>
                ) : null}
                {students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.studentCode} — {student.fullName} ({student.cohortCode})
                  </option>
                ))}
              </select>
            </div>

            {mode === 'TRANSFER' ? (
              <>
                <div className="field-group">
                  <label className="field-label" htmlFor={`${idPrefix}-from-section`}>
                    Từ lớp học phần (fromSectionId)
                  </label>
                  <select
                    id={`${idPrefix}-from-section`}
                    className="select"
                    value={fromSectionId}
                    onChange={(e) => setFromSectionId(e.target.value)}
                    required
                  >
                    {sections.length === 0 ? (
                      <option value="">Chưa có lớp học phần</option>
                    ) : null}
                    {sections.map((section) => (
                      <option key={section.id} value={String(section.id)}>
                        {section.sectionCode} — {section.courseCode} ({section.enrolledCount}/{section.maxCapacity})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor={`${idPrefix}-to-section`}>
                    Sang lớp học phần (toSectionId)
                  </label>
                  <select
                    id={`${idPrefix}-to-section`}
                    className="select"
                    value={toSectionId}
                    onChange={(e) => setToSectionId(e.target.value)}
                    required
                  >
                    {sections.length === 0 ? (
                      <option value="">Chưa có lớp học phần</option>
                    ) : null}
                    {sections.map((section) => (
                      <option key={section.id} value={String(section.id)}>
                        {section.sectionCode} — {section.courseCode} ({section.enrolledCount}/{section.maxCapacity})
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <div className="field-group">
                <label className="field-label" htmlFor={`${idPrefix}-section`}>
                  Lớp học phần
                </label>
                <select
                  id={`${idPrefix}-section`}
                  className="select"
                  value={sectionId}
                  onChange={(e) => setSectionId(e.target.value)}
                  required
                >
                  {sections.length === 0 ? (
                    <option value="">Chưa có lớp học phần</option>
                  ) : null}
                  {sections.map((section) => (
                    <option key={section.id} value={String(section.id)}>
                      {section.sectionCode} — {section.courseCode} {section.courseName} ({section.enrolledCount}/{section.maxCapacity})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor={`${idPrefix}-reason`}>
              Lý do can thiệp (bắt buộc, tối đa 500 ký tự)
            </label>
            <textarea
              id={`${idPrefix}-reason`}
              className="textarea"
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="VD: Bổ sung lớp tốt nghiệp theo quyết định của Phòng Đào tạo"
              required
            />
          </div>

          {mode !== 'DROP' ? (
            <div className="admin-enroll-checkbox-grid">
              <label className="admin-enroll-checkbox-item">
                <input
                  type="checkbox"
                  checked={bypassCapacity}
                  onChange={(e) => setBypassCapacity(e.target.checked)}
                />
                <span>Vượt sĩ số tối đa (bypassCapacity)</span>
              </label>
              <label className="admin-enroll-checkbox-item">
                <input
                  type="checkbox"
                  checked={bypassScheduleConflict}
                  onChange={(e) => setBypassScheduleConflict(e.target.checked)}
                />
                <span>Bỏ qua kiểm tra trùng lịch (bypassScheduleConflict)</span>
              </label>
            </div>
          ) : null}

          <div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isGateOpen || submitting || !studentId || sections.length === 0}
            >
              {submitting
                ? 'Đang xử lý...'
                : mode === 'ADD'
                  ? 'Thực hiện ADMIN_ADD'
                  : mode === 'DROP'
                    ? 'Thực hiện ADMIN_DROP'
                    : 'Thực hiện ADMIN_TRANSFER'}
            </button>
          </div>
        </form>

        {overrideResult ? (
          <div className="notice-banner" style={{ marginTop: 'var(--space-4)' }}>
            <strong>Đã ghi nhận thao tác can thiệp:</strong>{' '}
            <span className="mono">{overrideResult.studentCode}</span> —{' '}
            <span className="mono">{overrideResult.sectionCode}</span> ({overrideResult.courseCode} ·{' '}
            {overrideResult.courseName}) · Trạng thái:{' '}
            <StatusBadge
              label={translateEnrollmentState(overrideResult.status)}
              tone={getEnrollmentStateTone(overrideResult.status)}
            />{' '}
            · lúc <span className="tabular-nums">{formatDateTimeVi(overrideResult.createdAt)}</span>
          </div>
        ) : null}
      </section>

      {/* 2. Nhật ký sự kiện ghi danh của sinh viên */}
      <section className="ledger-panel">
        <div className="ledger-panel-header">
          <div>
            <h3>Nhật ký sự kiện ghi danh sinh viên</h3>
            <p className="page-subtitle">
              Tra cứu toàn bộ chuỗi sự kiện Event Sourcing (Warm Path &amp; Hot Path) theo hồ sơ sinh viên.
            </p>
          </div>
        </div>

        <ProblemAlert error={eventsError} onDismiss={() => setEventsError(null)} />

        <div className="admin-enroll-inline-field" style={{ marginBottom: 'var(--space-4)' }}>
          <div className="field-group" style={{ minWidth: '280px', flex: '1 1 320px' }}>
            <label className="field-label" htmlFor={`${idPrefix}-audit-student`}>
              Chọn sinh viên tra cứu nhật ký
            </label>
            <select
              id={`${idPrefix}-audit-student`}
              className="select"
              value={auditStudentId}
              onChange={(e) => setAuditStudentId(e.target.value)}
            >
              {students.length === 0 ? (
                <option value="">Chưa có dữ liệu sinh viên</option>
              ) : null}
              {students.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.studentCode} — {student.fullName}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={loadingEvents || !auditStudentId}
            onClick={() => void loadStudentEvents(auditStudentId)}
          >
            <RefreshCwIcon />
            {loadingEvents ? 'Đang tải...' : 'Tải nhật ký sự kiện'}
          </button>
        </div>

        {eventsLoadedForStudent === null ? (
          <div className="admin-enroll-empty">
            <p style={{ margin: 0 }}>
              Chọn sinh viên và nhấn &ldquo;Tải nhật ký sự kiện&rdquo; để xem lịch sử ghi danh chi tiết.
            </p>
          </div>
        ) : events.length === 0 ? (
          <div className="admin-enroll-empty">
            <p style={{ margin: 0 }}>Sinh viên này chưa có sự kiện ghi danh nào.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Seq</th>
                  <th>Event ID</th>
                  <th>Lớp học phần</th>
                  <th>Loại sự kiện</th>
                  <th>Trạng thái</th>
                  <th>Mã lý do</th>
                  <th>Ghi chú kiểm toán</th>
                  <th>Người thực hiện</th>
                  <th>Thời gian</th>
                  <th>Hot Path</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => {
                  const matchedSection = sectionsById.get(ev.sectionId);
                  return (
                    <tr key={ev.eventId}>
                      <td className="mono tabular-nums">{ev.seq}</td>
                      <td className="mono" style={{ maxWidth: '180px', wordBreak: 'break-all' }}>
                        {ev.eventId}
                      </td>
                      <td className="mono">
                        {matchedSection
                          ? `${matchedSection.sectionCode} (#${ev.sectionId})`
                          : `#${ev.sectionId}`}
                      </td>
                      <td>{translateActionType(ev.eventType)}</td>
                      <td>
                        <StatusBadge
                          label={translateEnrollmentState(ev.status)}
                          tone={getEnrollmentStateTone(ev.status)}
                        />
                      </td>
                      <td className="mono">{ev.reasonCode ?? '—'}</td>
                      <td>{ev.auditNote ?? '—'}</td>
                      <td className="mono">{ev.actedBy ?? '—'}</td>
                      <td className="tabular-nums">{formatDateTimeVi(ev.createdAt)}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void runHotPathStatusLookup(ev.eventId)}
                        >
                          Tra cứu
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 3. Tra cứu trạng thái sự kiện trên cụm Rust Hot Path */}
      <section className="ledger-panel">
        <div className="ledger-panel-header">
          <div>
            <h3>Tra cứu trạng thái sự kiện Hot Path</h3>
            <p className="page-subtitle">
              Kiểm tra trực tiếp trạng thái xử lý bất đồng bộ của một <span className="mono">eventId</span> (UUID) trên Rust enrollment-engine.
            </p>
          </div>
        </div>

        <ProblemAlert error={lookupError} onDismiss={() => setLookupError(null)} />

        <form onSubmit={(e) => void handleLookupSubmit(e)} className="admin-enroll-inline-field">
          <div className="field-group" style={{ minWidth: '300px', flex: '1 1 360px' }}>
            <label className="field-label" htmlFor={`${idPrefix}-event-id`}>
              Event ID (UUID)
            </label>
            <input
              id={`${idPrefix}-event-id`}
              className="input mono"
              type="text"
              value={lookupEventId}
              onChange={(e) => setLookupEventId(e.target.value)}
              placeholder="VD: 0195a7e2-3c4b-7000-8000-000000000001"
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={lookingUpStatus}>
            {lookingUpStatus ? 'Đang tra cứu...' : 'Tra cứu trạng thái Hot Path'}
          </button>
        </form>

        {lookupResult ? (
          <div className="admin-enroll-kv-grid" style={{ marginTop: 'var(--space-4)' }}>
            <div className="admin-enroll-kv">
              <span className="admin-enroll-kv-label">Event ID</span>
              <span className="admin-enroll-kv-value mono">{lookupResult.eventId}</span>
            </div>
            <div className="admin-enroll-kv">
              <span className="admin-enroll-kv-label">Thao tác</span>
              <span className="admin-enroll-kv-value">
                {translateActionType(lookupResult.action)}
              </span>
            </div>
            <div className="admin-enroll-kv">
              <span className="admin-enroll-kv-label">Trạng thái Hot Path</span>
              <div>
                <StatusBadge
                  label={translateEnrollmentState(lookupResult.status)}
                  tone={getEnrollmentStateTone(lookupResult.status)}
                />
              </div>
            </div>
            <div className="admin-enroll-kv">
              <span className="admin-enroll-kv-label">Lớp học phần (sectionId)</span>
              <span className="admin-enroll-kv-value mono tabular-nums">
                #{lookupResult.sectionId}
              </span>
            </div>
            <div className="admin-enroll-kv">
              <span className="admin-enroll-kv-label">Mã lý do</span>
              <span className="admin-enroll-kv-value mono">{lookupResult.reasonCode ?? '—'}</span>
            </div>
            <div className="admin-enroll-kv">
              <span className="admin-enroll-kv-label">Engine Epoch</span>
              <span className="admin-enroll-kv-value mono tabular-nums">
                {lookupResult.engineEpoch}
              </span>
            </div>
            <div className="admin-enroll-kv">
              <span className="admin-enroll-kv-label">Cập nhật lúc</span>
              <span className="admin-enroll-kv-value tabular-nums">
                {formatDateTimeVi(lookupResult.updatedAt)}
              </span>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
