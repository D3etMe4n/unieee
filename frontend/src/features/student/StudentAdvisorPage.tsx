import { useEffect, useMemo, useState } from 'react';
import { useApiClient } from '@/shared/api/useApiClient';
import { formatDateTimeVi, translateTermStatus } from '@/shared/lib/formatters';
import { formatScheduleSlotsVi, getDayLabelVi } from '@/shared/lib/scheduleBitmask';
import type { AcademicTermResponse, CourseResponse } from '@/shared/lib/types';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { WeeklyTimetableGrid, type TimetableEntry } from '@/shared/ui/WeeklyTimetableGrid';
import { SparklesIcon } from '@/shared/ui/icons';
import { createStudentApi } from '@/features/student/studentApi';
import { pickDefaultTermId } from '@/features/student/studentHelpers';
import type { AiAdvisorScheduleSuggestionResponse } from '@/features/student/types';
import '@/features/student/student.css';

const QUICK_PROMPTS_VI = [
  'Gợi ý phương án xếp lịch cân bằng khoảng 15 tín chỉ, hạn chế trùng tiết và tránh học buổi tối.',
  'Ưu tiên các môn cơ sở ngành đủ điều kiện tiên quyết, nghỉ Thứ 7 và Chủ nhật.',
  'Sắp xếp lịch học gọn vào buổi sáng từ Thứ 2 đến Thứ 6, tối đa 18 tín chỉ.',
] as const;

const DAYS_OF_WEEK = [1, 2, 3, 4, 5, 6, 7] as const;

export default function StudentAdvisorPage() {
  const apiClient = useApiClient();
  const studentApi = useMemo(() => createStudentApi(apiClient), [apiClient]);

  const [terms, setTerms] = useState<AcademicTermResponse[]>([]);
  const [courses, setCourses] = useState<CourseResponse[]>([]);
  const [selectedTermId, setSelectedTermId] = useState('');

  const [message, setMessage] = useState<string>(QUICK_PROMPTS_VI[0]);
  const [targetCredits, setTargetCredits] = useState<string>('15');
  const [preferredCourseCodes, setPreferredCourseCodes] = useState<string[]>([]);
  const [avoidDaysOfWeek, setAvoidDaysOfWeek] = useState<number[]>([]);
  const [avoidMorningPeriods, setAvoidMorningPeriods] = useState(false);
  const [avoidEveningPeriods, setAvoidEveningPeriods] = useState(false);

  const [suggestion, setSuggestion] = useState<AiAdvisorScheduleSuggestionResponse | null>(null);
  const [previewOptionIndex, setPreviewOptionIndex] = useState<number | null>(null);
  const [loadingInit, setLoadingInit] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let active = true;
    setLoadingInit(true);

    Promise.all([studentApi.getAcademicTerms(), studentApi.getCourses()])
      .then(([termList, courseList]) => {
        if (!active) {
          return;
        }
        setTerms(termList);
        setCourses(courseList.filter((c) => c.active));
        setSelectedTermId((prev) =>
          prev || pickDefaultTermId(termList, ['REGISTRATION_OPEN', 'SECTION_FINALIZED', 'SURVEY_OPEN']),
        );
      })
      .catch((err) => {
        if (active) {
          setError(err);
        }
      })
      .finally(() => {
        if (active) {
          setLoadingInit(false);
        }
      });

    return () => {
      active = false;
    };
  }, [studentApi]);

  const togglePreferredCourse = (code: string) => {
    setPreferredCourseCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  };

  const toggleAvoidDay = (day: number) => {
    setAvoidDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b),
    );
  };

  const handleAsk = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedTermId || !message.trim()) {
      return;
    }

    setSubmitting(true);
    setError(null);
    setPreviewOptionIndex(null);

    const parsedCredits = targetCredits.trim() ? Number.parseInt(targetCredits, 10) : null;

    try {
      const response = await studentApi.askAiAdvisor({
        termId: selectedTermId,
        message: message.trim(),
        targetCredits:
          parsedCredits !== null && Number.isFinite(parsedCredits) && parsedCredits >= 1 && parsedCredits <= 40
            ? parsedCredits
            : undefined,
        preferredCourseCodes: preferredCourseCodes.length > 0 ? preferredCourseCodes : undefined,
        avoidDaysOfWeek: avoidDaysOfWeek.length > 0 ? avoidDaysOfWeek : undefined,
        avoidMorningPeriods,
        avoidEveningPeriods,
      });
      setSuggestion(response);
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="student-stack">
      <div className="page-header">
        <div>
          <h1>Trợ lý AI xếp lịch học phần</h1>
          <p className="page-subtitle">
            Tư vấn chọn môn và tổ hợp lớp học phần không trùng tiết dựa trên hồ sơ điểm, quy chế và kiểm chứng Bitmask.
          </p>
        </div>
      </div>

      <div className="notice-banner" role="note">
        <strong>Chế độ chỉ đọc (Read-only Guardrails):</strong> Trợ lý AI chỉ đề xuất phương án tham khảo dựa trên dữ liệu học vụ của bạn và kiểm tra trùng lịch bằng Bitmask, <strong>không thể giữ chỗ hoặc tự động đăng ký môn</strong>.
      </div>

      <ProblemAlert error={error} onDismiss={() => setError(null)} />

      <form className="ledger-panel" onSubmit={(e) => void handleAsk(e)}>
        <div className="ledger-panel-header">
          <h2 style={{ margin: 0 }}>Yêu cầu tư vấn lịch học</h2>
          <label className="field-group">
            <span className="field-label">Học kỳ tư vấn</span>
            <select
              className="select"
              value={selectedTermId}
              onChange={(e) => setSelectedTermId(e.target.value)}
              aria-label="Chọn học kỳ tư vấn AI"
              disabled={loadingInit || terms.length === 0}
            >
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} — {t.name} ({translateTermStatus(t.status)})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div className="field-group">
            <span className="field-label">Gợi ý câu hỏi nhanh</span>
            <div className="chip-group">
              {QUICK_PROMPTS_VI.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="filter-chip"
                  onClick={() => setMessage(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          <label className="field-group">
            <span className="field-label">Nội dung yêu cầu (1–2000 ký tự)</span>
            <textarea
              className="textarea"
              rows={3}
              maxLength={2000}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Mô tả mục tiêu tín chỉ, môn ưu tiên hoặc khung giờ bạn muốn tránh..."
            />
          </label>

          <div className="advisor-form-grid">
            <label className="field-group">
              <span className="field-label">Số tín chỉ mục tiêu (1–40)</span>
              <input
                type="number"
                className="input tabular-nums"
                min={1}
                max={40}
                value={targetCredits}
                onChange={(e) => setTargetCredits(e.target.value)}
              />
            </label>

            <div className="field-group">
              <span className="field-label">Khung giờ muốn tránh</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', paddingTop: '0.35rem' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <input
                    type="checkbox"
                    checked={avoidMorningPeriods}
                    onChange={(e) => setAvoidMorningPeriods(e.target.checked)}
                  />
                  Tránh tiết sáng sớm
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <input
                    type="checkbox"
                    checked={avoidEveningPeriods}
                    onChange={(e) => setAvoidEveningPeriods(e.target.checked)}
                  />
                  Tránh buổi tối
                </label>
              </div>
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">Tránh ngày học trong tuần</span>
            <div className="chip-group">
              {DAYS_OF_WEEK.map((day) => {
                const active = avoidDaysOfWeek.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    className={`filter-chip ${active ? 'active' : ''}`}
                    aria-pressed={active}
                    onClick={() => toggleAvoidDay(day)}
                  >
                    {getDayLabelVi(day)}
                  </button>
                );
              })}
            </div>
          </div>

          {courses.length > 0 ? (
            <div className="field-group">
              <span className="field-label">Ưu tiên học phần (tùy chọn)</span>
              <div className="chip-group">
                {courses.map((course) => {
                  const active = preferredCourseCodes.includes(course.code);
                  return (
                    <button
                      key={course.id}
                      type="button"
                      className={`filter-chip ${active ? 'active' : ''}`}
                      aria-pressed={active}
                      onClick={() => togglePreferredCourse(course.code)}
                    >
                      <span className="mono">{course.code}</span> — {course.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !selectedTermId || !message.trim()}
            >
              <SparklesIcon />
              {submitting ? 'Đang phân tích lịch học...' : 'Nhờ Trợ lý AI gợi ý lịch'}
            </button>
          </div>
        </div>
      </form>

      {suggestion ? (
        <div className="student-stack">
          <section className="ledger-panel" aria-label="Tóm tắt tư vấn từ Trợ lý AI">
            <div className="ledger-panel-header">
              <div>
                <h2 style={{ margin: 0 }}>Kết quả gợi ý từ Trợ lý AI</h2>
                <p className="page-subtitle tabular-nums">
                  Tạo lúc: {formatDateTimeVi(suggestion.generatedAt)}
                  {suggestion.filteredOutOptionCount > 0
                    ? ` | Đã loại ${suggestion.filteredOutOptionCount} phương án vi phạm quy chế/trùng lịch`
                    : ''}
                </p>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {suggestion.fallbackUsed ? (
                  <StatusBadge label="Chế độ gợi ý dự phòng (Fallback)" tone="reserved" />
                ) : (
                  <StatusBadge label="Phân tích AI + Bitmask" tone="confirmed" />
                )}
              </div>
            </div>

            <p>{suggestion.summary}</p>

            {suggestion.recommendedCourseCodes.length > 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: 'var(--space-3)' }}>
                <span className="field-label">Môn học đề xuất:</span>
                {suggestion.recommendedCourseCodes.map((code) => (
                  <StatusBadge key={code} label={code} tone="accent" mono />
                ))}
              </div>
            ) : null}

            {suggestion.guardrailWarnings.length > 0 ? (
              <div className="notice-banner notice-banner-warn" style={{ marginBottom: 'var(--space-3)' }}>
                <strong>Cảnh báo kiểm tra an toàn & quy chế:</strong>
                <ul className="inline-list" style={{ marginTop: '0.35rem' }}>
                  {suggestion.guardrailWarnings.map((warn, idx) => (
                    <li key={idx}>{warn}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="text-muted" style={{ margin: 0, fontSize: '0.86rem' }}>
              {suggestion.disclaimer}
            </p>
          </section>

          {suggestion.scheduleOptions.length === 0 ? (
            <section className="ledger-panel">
              <p className="text-muted" style={{ margin: 0 }}>
                Không tìm thấy tổ hợp lớp học phần nào đáp ứng toàn bộ tiêu chí và điều kiện quy chế hiện tại.
              </p>
            </section>
          ) : (
            suggestion.scheduleOptions.map((opt, idx) => {
              const showGrid = previewOptionIndex === idx;
              const previewEntries: TimetableEntry[] = opt.sections.map((sec) => ({
                id: String(sec.sectionId),
                courseCode: sec.courseCode,
                courseName: sec.courseName,
                sectionCode: sec.sectionCode,
                slots: sec.schedules,
              }));

              return (
                <section key={`${opt.optionLabel}-${idx}`} className="advisor-option-card">
                  <div className="advisor-option-header">
                    <div>
                      <h3 style={{ margin: 0 }}>{opt.optionLabel}</h3>
                      <p className="page-subtitle tabular-nums">
                        Tín chỉ gợi ý: {opt.candidateCredits} TC | Tổng tín chỉ dự kiến:{' '}
                        {opt.projectedTotalCredits} TC
                      </p>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <StatusBadge
                        label={opt.bitmaskVerified ? 'Đã kiểm chứng Bitmask' : 'Chưa kiểm chứng Bitmask'}
                        tone={opt.bitmaskVerified ? 'confirmed' : 'danger'}
                      />
                      <StatusBadge
                        label={opt.policyCompliant ? 'Đạt quy chế học kỳ' : 'Cần lưu ý quy chế'}
                        tone={opt.policyCompliant ? 'confirmed' : 'reserved'}
                      />
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setPreviewOptionIndex(showGrid ? null : idx)}
                      >
                        {showGrid ? 'Ẩn lưới thời khóa biểu' : 'Xem thử trên lưới tuần'}
                      </button>
                    </div>
                  </div>

                  <p style={{ margin: 0 }}>{opt.rationale}</p>

                  {opt.policyNotes.length > 0 ? (
                    <ul className="inline-list text-muted" style={{ fontSize: '0.86rem' }}>
                      {opt.policyNotes.map((note, noteIdx) => (
                        <li key={noteIdx}>{note}</li>
                      ))}
                    </ul>
                  ) : null}

                  <div className="table-scroll">
                    <table className="ledger-table">
                      <thead>
                        <tr>
                          <th>Mã lớp</th>
                          <th>Mã HP</th>
                          <th>Tên học phần</th>
                          <th>TC</th>
                          <th>Lịch học</th>
                          <th>Chỗ trống ước tính</th>
                        </tr>
                      </thead>
                      <tbody>
                        {opt.sections.map((sec) => (
                          <tr key={sec.sectionId}>
                            <td className="mono">{sec.sectionCode}</td>
                            <td className="mono">{sec.courseCode}</td>
                            <td>{sec.courseName}</td>
                            <td className="tabular-nums">{sec.credits}</td>
                            <td>{formatScheduleSlotsVi(sec.schedules)}</td>
                            <td className="tabular-nums">
                              {sec.estimatedAvailableSeats} / {sec.maxCapacity}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {showGrid ? (
                    <WeeklyTimetableGrid
                      entries={previewEntries}
                      title={`Xem thử ${opt.optionLabel}`}
                    />
                  ) : null}
                </section>
              );
            })
          )}
        </div>
      ) : null}
    </div>
  );
}
