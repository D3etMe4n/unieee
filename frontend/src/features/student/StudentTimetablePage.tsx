import { useEffect, useMemo, useState } from 'react';
import { ApiProblemError } from '@/shared/api/problemDetail';
import { useApiClient } from '@/shared/api/useApiClient';
import {
  translateActionType,
  translateEnrollmentState,
  translateTermStatus,
} from '@/shared/lib/formatters';
import { formatScheduleSlotsVi } from '@/shared/lib/scheduleBitmask';
import type { AcademicTermResponse, CourseSectionDetailResponse } from '@/shared/lib/types';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { WeeklyTimetableGrid, type TimetableEntry } from '@/shared/ui/WeeklyTimetableGrid';
import { createStudentApi } from '@/features/student/studentApi';
import {
  getEnrollmentStateTone,
  isHotPathServiceUnavailable,
  pickDefaultTermId,
} from '@/features/student/studentHelpers';
import '@/features/student/student.css';

interface CombinedEnrollmentItem {
  sectionId: number;
  courseId: string;
  actionType: string;
  status: string;
  courseCode?: string;
  courseName?: string;
  sectionCode?: string;
  credits?: number;
}

export default function StudentTimetablePage() {
  const apiClient = useApiClient();
  const studentApi = useMemo(() => createStudentApi(apiClient), [apiClient]);

  const [terms, setTerms] = useState<AcademicTermResponse[]>([]);
  const [selectedTermId, setSelectedTermId] = useState('');
  const [selectedWeek, setSelectedWeek] = useState<number | 'ALL'>('ALL');
  const [items, setItems] = useState<CombinedEnrollmentItem[]>([]);
  const [detailMap, setDetailMap] = useState<Record<number, CourseSectionDetailResponse>>({});
  const [hotPathFallbackNotice, setHotPathFallbackNotice] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let active = true;
    studentApi
      .getAcademicTerms()
      .then((termList) => {
        if (!active) {
          return;
        }
        setTerms(termList);
        setSelectedTermId((prev) =>
          prev || pickDefaultTermId(termList, ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'COMPLETED']),
        );
      })
      .catch((err) => {
        if (active) {
          setError(err);
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [studentApi]);

  const selectedTerm = useMemo(
    () => terms.find((t) => t.id === selectedTermId) ?? null,
    [terms, selectedTermId],
  );

  useEffect(() => {
    if (!selectedTermId || !selectedTerm) {
      return undefined;
    }

    let active = true;
    setLoading(true);
    setError(null);
    setHotPathFallbackNotice(false);

    const loadTimetable = async () => {
      const isOpen = selectedTerm.status === 'REGISTRATION_OPEN';

      const [warmRows, hotOutcome] = await Promise.all([
        studentApi.getMyTimetable(selectedTermId),
        isOpen
          ? studentApi
              .getHotPathMyEnrollments(selectedTermId)
              .then((res) => ({ ok: true as const, data: res }))
              .catch((err) => {
                if (
                  isHotPathServiceUnavailable(err) ||
                  (err instanceof ApiProblemError && err.problem.status === 404)
                ) {
                  return { ok: false as const };
                }
                throw err;
              })
          : Promise.resolve(null),
      ]);

      if (!active) {
        return;
      }

      const warmBySectionId = new Map<number, (typeof warmRows)[number]>();
      for (const row of warmRows) {
        warmBySectionId.set(row.sectionId, row);
      }

      const merged = new Map<number, CombinedEnrollmentItem>();

      if (hotOutcome) {
        if (hotOutcome.ok) {
          for (const hotItem of hotOutcome.data.items) {
            if (hotItem.status === 'REVERTED' || hotItem.status === 'DROPPED') {
              continue;
            }
            const warm = warmBySectionId.get(hotItem.sectionId);
            merged.set(hotItem.sectionId, {
              sectionId: hotItem.sectionId,
              courseId: hotItem.courseId,
              actionType: hotItem.action,
              status: hotItem.status,
              courseCode: warm?.courseCode,
              courseName: warm?.courseName,
              sectionCode: warm?.sectionCode,
              credits: warm?.credits,
            });
          }
        } else {
          setHotPathFallbackNotice(true);
          for (const row of warmRows) {
            merged.set(row.sectionId, {
              sectionId: row.sectionId,
              courseId: row.courseId,
              actionType: row.actionType,
              status: row.status,
              courseCode: row.courseCode,
              courseName: row.courseName,
              sectionCode: row.sectionCode,
              credits: row.credits,
            });
          }
        }
      } else {
        for (const row of warmRows) {
          merged.set(row.sectionId, {
            sectionId: row.sectionId,
            courseId: row.courseId,
            actionType: row.actionType,
            status: row.status,
            courseCode: row.courseCode,
            courseName: row.courseName,
            sectionCode: row.sectionCode,
            credits: row.credits,
          });
        }
      }

      const combinedList = Array.from(merged.values()).sort((a, b) => a.sectionId - b.sectionId);
      setItems(combinedList);

      const sectionIds = combinedList.map((item) => item.sectionId);
      if (sectionIds.length === 0) {
        setDetailMap({});
        return;
      }

      const details = await Promise.all(
        sectionIds.map((id) => studentApi.getSectionDetail(id).catch(() => null)),
      );
      if (!active) {
        return;
      }
      const nextDetails: Record<number, CourseSectionDetailResponse> = {};
      for (const detail of details) {
        if (detail) {
          nextDetails[detail.id] = detail;
        }
      }
      setDetailMap(nextDetails);
    };

    loadTimetable()
      .catch((err) => {
        if (active) {
          setError(err);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedTerm, selectedTermId, studentApi]);

  const timetableEntries = useMemo<TimetableEntry[]>(() => {
    const entries: TimetableEntry[] = [];
    for (const item of items) {
      const detail = detailMap[item.sectionId];
      if (!detail) {
        continue;
      }
      entries.push({
        id: String(item.sectionId),
        courseCode: detail.courseCode,
        courseName: detail.courseName,
        sectionCode: detail.sectionCode,
        status: item.status,
        slots: detail.schedules,
      });
    }
    return entries;
  }, [detailMap, items]);

  const totalCredits = useMemo(
    () =>
      items.reduce((sum, item) => {
        const credits = item.credits ?? detailMap[item.sectionId]?.credits ?? 0;
        return sum + credits;
      }, 0),
    [detailMap, items],
  );

  return (
    <div className="student-stack">
      <div className="page-header">
        <div>
          <h1>Thời khóa biểu & Ma trận Bitmask</h1>
          <p className="page-subtitle">
            Lịch học chi tiết theo 20 tuần học và danh sách lớp học phần đã ghi danh trong học kỳ.
          </p>
        </div>

        <label className="field-group">
          <span className="field-label">Học kỳ</span>
          <select
            className="select"
            value={selectedTermId}
            onChange={(e) => setSelectedTermId(e.target.value)}
            aria-label="Chọn học kỳ xem thời khóa biểu"
            disabled={terms.length === 0}
          >
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.code} — {t.name} ({translateTermStatus(t.status)})
              </option>
            ))}
          </select>
        </label>
      </div>

      <ProblemAlert error={error} />

      {hotPathFallbackNotice ? (
        <div className="notice-banner notice-banner-warn" role="status">
          Không thể kết nối cụm đăng ký trực tiếp (Hot Path) để lấy trạng thái giữ chỗ tạm thời (<span className="mono">RESERVED</span>). Đang hiển thị thời khóa biểu đã xác nhận từ hệ thống học vụ.
        </div>
      ) : null}

      <section className="ledger-panel">
        {loading ? (
          <p className="text-muted" style={{ margin: 0 }}>
            Đang tải ma trận thời khóa biểu...
          </p>
        ) : (
          <WeeklyTimetableGrid
            entries={timetableEntries}
            selectedWeek={selectedWeek}
            onWeekChange={setSelectedWeek}
            title="Thời khóa biểu cá nhân theo tuần"
            emptyMessage="Bạn chưa có lớp học phần nào có lịch học trong tuần đang chọn."
          />
        )}
      </section>

      <section className="ledger-panel" aria-label="Danh sách học phần trong thời khóa biểu">
        <div className="ledger-panel-header">
          <div>
            <h2 style={{ margin: 0 }}>Tổng hợp lớp học phần trong học kỳ</h2>
            <p className="page-subtitle tabular-nums">
              Số lớp: {items.length} | Tổng tín chỉ: {totalCredits} TC
            </p>
          </div>
          <span className="badge badge-accent tabular-nums">{totalCredits} TC</span>
        </div>

        {items.length === 0 ? (
          <p className="text-muted" style={{ margin: 0 }}>
            Chưa có học phần nào được ghi danh trong học kỳ này.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Mã lớp</th>
                  <th>Mã HP</th>
                  <th>Tên học phần</th>
                  <th>TC</th>
                  <th>Lịch học & Phòng</th>
                  <th>Hình thức</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const detail = detailMap[item.sectionId];
                  return (
                    <tr key={item.sectionId}>
                      <td className="mono">{detail?.sectionCode ?? item.sectionCode ?? `#${item.sectionId}`}</td>
                      <td className="mono">{detail?.courseCode ?? item.courseCode ?? '—'}</td>
                      <td>{detail?.courseName ?? item.courseName ?? 'Đang cập nhật'}</td>
                      <td className="tabular-nums">{detail?.credits ?? item.credits ?? 0}</td>
                      <td>{detail ? formatScheduleSlotsVi(detail.schedules) : 'Đang tải lịch...'}</td>
                      <td>{translateActionType(item.actionType)}</td>
                      <td>
                        <StatusBadge
                          label={translateEnrollmentState(item.status)}
                          tone={getEnrollmentStateTone(item.status)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
