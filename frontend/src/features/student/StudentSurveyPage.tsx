import { useEffect, useMemo, useState } from 'react';
import { useApiClient } from '@/shared/api/useApiClient';
import {
  formatDateTimeVi,
  translateSurveyStatus,
  translateTermStatus,
} from '@/shared/lib/formatters';
import type { AcademicTermResponse, CourseResponse } from '@/shared/lib/types';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge, type BadgeTone } from '@/shared/ui/StatusBadge';
import { createStudentApi } from '@/features/student/studentApi';
import { pickDefaultTermId } from '@/features/student/studentHelpers';
import type {
  StudentWishSurveyResponse,
  WishSurveyCampaignResponse,
} from '@/features/student/types';
import '@/features/student/student.css';

interface DraftWishEntry {
  courseId: string;
  courseCode: string;
  courseName: string;
  credits: number;
  priority: number;
  note: string;
}

function getSurveyStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'OPEN':
      return 'confirmed';
    case 'CLOSED':
      return 'neutral';
    default:
      return 'reserved';
  }
}

export default function StudentSurveyPage() {
  const apiClient = useApiClient();
  const studentApi = useMemo(() => createStudentApi(apiClient), [apiClient]);

  const [terms, setTerms] = useState<AcademicTermResponse[]>([]);
  const [courses, setCourses] = useState<CourseResponse[]>([]);
  const [selectedTermId, setSelectedTermId] = useState('');
  const [campaigns, setCampaigns] = useState<WishSurveyCampaignResponse[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState('');
  const [savedSurvey, setSavedSurvey] = useState<StudentWishSurveyResponse | null>(null);
  const [draftWishes, setDraftWishes] = useState<DraftWishEntry[]>([]);

  const [courseToAddId, setCourseToAddId] = useState('');
  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingWishes, setLoadingWishes] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let active = true;
    setLoadingInit(true);
    setError(null);

    Promise.all([studentApi.getAcademicTerms(), studentApi.getCourses()])
      .then(([termList, courseList]) => {
        if (!active) {
          return;
        }
        setTerms(termList);
        setCourses(courseList.filter((c) => c.active));
        setSelectedTermId((prev) =>
          prev || pickDefaultTermId(termList, ['SURVEY_OPEN', 'PLANNING', 'REGISTRATION_OPEN']),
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

  useEffect(() => {
    if (!selectedTermId) {
      return undefined;
    }

    let active = true;
    setError(null);
    setSaveMessage(null);
    setCampaigns([]);
    setSelectedCampaignId('');
    setSavedSurvey(null);
    setDraftWishes([]);

    studentApi
      .getSurveysByTerm(selectedTermId)
      .then((list) => {
        if (!active) {
          return;
        }
        setCampaigns(list);
        const openCampaign = list.find((c) => c.status === 'OPEN') ?? list[0];
        if (openCampaign) {
          setSelectedCampaignId(openCampaign.id);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedTermId, studentApi]);

  useEffect(() => {
    if (!selectedCampaignId) {
      setSavedSurvey(null);
      setDraftWishes([]);
      return undefined;
    }

    let active = true;
    setLoadingWishes(true);
    setError(null);
    setSaveMessage(null);

    studentApi
      .getMySurveyWishes(selectedCampaignId)
      .then((res) => {
        if (!active) {
          return;
        }
        setSavedSurvey(res);
        if (res) {
          setDraftWishes(
            res.entries.map((e) => ({
              courseId: e.courseId,
              courseCode: e.courseCode,
              courseName: e.courseName,
              credits: e.credits,
              priority: e.priority,
              note: e.note ?? '',
            })),
          );
        } else {
          setDraftWishes([]);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err);
        }
      })
      .finally(() => {
        if (active) {
          setLoadingWishes(false);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedCampaignId, studentApi]);

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedCampaignId) ?? null,
    [campaigns, selectedCampaignId],
  );

  const selectedCourseIds = useMemo(
    () => new Set(draftWishes.map((w) => w.courseId)),
    [draftWishes],
  );

  const availableCoursesToAdd = useMemo(
    () => courses.filter((c) => !selectedCourseIds.has(c.id)),
    [courses, selectedCourseIds],
  );

  const totalDesiredCredits = useMemo(
    () => draftWishes.reduce((sum, entry) => sum + entry.credits, 0),
    [draftWishes],
  );

  const isCampaignOpen = selectedCampaign?.status === 'OPEN';

  const handleAddCourse = () => {
    if (!courseToAddId) {
      return;
    }
    const course = courses.find((c) => c.id === courseToAddId);
    if (!course || selectedCourseIds.has(course.id)) {
      return;
    }
    setDraftWishes((prev) => [
      ...prev,
      {
        courseId: course.id,
        courseCode: course.code,
        courseName: course.name,
        credits: course.credits,
        priority: 3,
        note: '',
      },
    ]);
    setCourseToAddId('');
    setSaveMessage(null);
  };

  const handleUpdatePriority = (courseId: string, priority: number) => {
    setDraftWishes((prev) =>
      prev.map((item) => (item.courseId === courseId ? { ...item, priority } : item)),
    );
    setSaveMessage(null);
  };

  const handleUpdateNote = (courseId: string, note: string) => {
    setDraftWishes((prev) =>
      prev.map((item) => (item.courseId === courseId ? { ...item, note } : item)),
    );
    setSaveMessage(null);
  };

  const handleRemoveEntry = (courseId: string) => {
    setDraftWishes((prev) => prev.filter((item) => item.courseId !== courseId));
    setSaveMessage(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedCampaignId) {
      return;
    }
    setSaving(true);
    setError(null);
    setSaveMessage(null);

    try {
      const response = await studentApi.submitMySurveyWishes(selectedCampaignId, {
        wishes: draftWishes.map((w) => ({
          courseId: w.courseId,
          priority: w.priority,
          note: w.note.trim() ? w.note.trim() : null,
        })),
      });
      setSavedSurvey(response);
      setDraftWishes(
        response.entries.map((e) => ({
          courseId: e.courseId,
          courseCode: e.courseCode,
          courseName: e.courseName,
          credits: e.credits,
          priority: e.priority,
          note: e.note ?? '',
        })),
      );
      setSaveMessage('Đã lưu danh sách nguyện vọng khảo sát của bạn.');
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="student-stack">
      <div className="page-header">
        <div>
          <h1>Khảo sát nguyện vọng học phần</h1>
          <p className="page-subtitle">
            Đăng ký nhu cầu học phần dự kiến để Phòng Đào tạo hoạch định số lượng lớp mở trong học kỳ.
          </p>
        </div>

        <label className="field-group">
          <span className="field-label">Học kỳ</span>
          <select
            className="select"
            value={selectedTermId}
            onChange={(e) => setSelectedTermId(e.target.value)}
            aria-label="Chọn học kỳ khảo sát"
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

      <div className="notice-banner notice-banner-warn" role="note">
        <strong>Lưu ý quan trọng:</strong> Khảo sát nguyện vọng chỉ dùng để dự báo nhu cầu mở lớp,{' '}
        <strong>KHÔNG giữ chỗ đăng ký</strong>. Bạn vẫn cần đăng ký lớp học phần chính thức khi cổng đăng ký tín chỉ mở.
      </div>

      <ProblemAlert error={error} onDismiss={() => setError(null)} />

      {saveMessage ? (
        <div className="notice-banner" role="status">
          {saveMessage}
        </div>
      ) : null}

      <section className="ledger-panel" aria-label="Đợt khảo sát nguyện vọng">
        <div className="ledger-panel-header">
          <div>
            <h2 style={{ margin: 0 }}>Đợt khảo sát trong học kỳ</h2>
            <p className="page-subtitle">Chọn đợt khảo sát để xem và gửi danh sách nguyện vọng.</p>
          </div>

          {campaigns.length > 0 ? (
            <label className="field-group">
              <span className="field-label">Chiến dịch khảo sát</span>
              <select
                className="select"
                value={selectedCampaignId}
                onChange={(e) => setSelectedCampaignId(e.target.value)}
                aria-label="Chọn đợt khảo sát nguyện vọng"
              >
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({translateSurveyStatus(c.status)})
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        {campaigns.length === 0 ? (
          <p className="text-muted" style={{ margin: 0 }}>
            Học kỳ này hiện chưa có đợt khảo sát nguyện vọng nào.
          </p>
        ) : selectedCampaign ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
              <StatusBadge
                label={translateSurveyStatus(selectedCampaign.status)}
                tone={getSurveyStatusTone(selectedCampaign.status)}
              />
              <span className="text-muted tabular-nums" style={{ fontSize: '0.86rem' }}>
                Thời gian: {formatDateTimeVi(selectedCampaign.openAt)} –{' '}
                {formatDateTimeVi(selectedCampaign.closeAt)}
              </span>
              {selectedCampaign.allowedCohorts.length > 0 ? (
                <span className="text-muted" style={{ fontSize: '0.86rem' }}>
                  Khóa áp dụng: <span className="mono">{selectedCampaign.allowedCohorts.join(', ')}</span>
                </span>
              ) : null}
            </div>
            {selectedCampaign.description ? (
              <p style={{ margin: 0 }}>{selectedCampaign.description}</p>
            ) : null}
          </div>
        ) : null}
      </section>

      {selectedCampaign ? (
        <form className="ledger-panel" onSubmit={(e) => void handleSubmit(e)}>
          <div className="ledger-panel-header">
            <div>
              <h2 style={{ margin: 0 }}>Danh sách học phần nguyện vọng</h2>
              <p className="page-subtitle tabular-nums">
                Tổng tín chỉ dự kiến: <strong>{totalDesiredCredits} TC</strong>
                {savedSurvey ? ` (Đã ghi nhận lần gần nhất: ${savedSurvey.totalDesiredCredits} TC)` : ''}
              </p>
            </div>

            {isCampaignOpen ? (
              <div className="student-toolbar-controls">
                <label className="field-group">
                  <span className="field-label">Thêm học phần</span>
                  <select
                    className="select"
                    value={courseToAddId}
                    onChange={(e) => setCourseToAddId(e.target.value)}
                    aria-label="Chọn học phần để thêm vào nguyện vọng"
                  >
                    <option value="">-- Chọn học phần --</option>
                    {availableCoursesToAdd.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.name} ({c.credits} TC)
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn"
                  disabled={!courseToAddId}
                  onClick={handleAddCourse}
                >
                  Thêm môn
                </button>
              </div>
            ) : null}
          </div>

          {loadingWishes ? (
            <p className="text-muted" style={{ margin: 0 }}>
              Đang tải nguyện vọng đã lưu...
            </p>
          ) : draftWishes.length === 0 ? (
            <p className="text-muted" style={{ marginBottom: 'var(--space-4)' }}>
              Bạn chưa thêm học phần nào vào danh sách nguyện vọng.
            </p>
          ) : (
            <div className="table-scroll" style={{ marginBottom: 'var(--space-4)' }}>
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Mã HP</th>
                    <th>Tên học phần</th>
                    <th>Tín chỉ</th>
                    <th>Mức ưu tiên (1–5)</th>
                    <th>Ghi chú (tối đa 500 ký tự)</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {draftWishes.map((item) => (
                    <tr key={item.courseId}>
                      <td className="mono">{item.courseCode}</td>
                      <td>{item.courseName}</td>
                      <td className="tabular-nums">{item.credits}</td>
                      <td>
                        <select
                          className="select tabular-nums"
                          value={item.priority}
                          disabled={!isCampaignOpen}
                          aria-label={`Mức ưu tiên cho ${item.courseCode}`}
                          onChange={(e) =>
                            handleUpdatePriority(item.courseId, Number.parseInt(e.target.value, 10))
                          }
                        >
                          {[1, 2, 3, 4, 5].map((p) => (
                            <option key={p} value={p}>
                              Mức {p}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          type="text"
                          className="input"
                          style={{ width: '100%', minWidth: '200px' }}
                          maxLength={500}
                          disabled={!isCampaignOpen}
                          placeholder="Ví dụ: ưu tiên ca sáng..."
                          value={item.note}
                          aria-label={`Ghi chú cho ${item.courseCode}`}
                          onChange={(e) => handleUpdateNote(item.courseId, e.target.value)}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={!isCampaignOpen}
                          onClick={() => handleRemoveEntry(item.courseId)}
                        >
                          Xóa
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
            <span className="text-muted" style={{ fontSize: '0.86rem' }}>
              {isCampaignOpen
                ? 'Mức 5 là ưu tiên cao nhất. Bạn có thể cập nhật lại trước khi đợt khảo sát đóng.'
                : 'Đợt khảo sát hiện không ở trạng thái mở nên chỉ có thể xem lại.'}
            </span>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!isCampaignOpen || saving || loadingWishes}
            >
              {saving ? 'Đang gửi nguyện vọng...' : 'Lưu nguyện vọng khảo sát'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
