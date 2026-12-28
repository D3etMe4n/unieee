import { useEffect, useMemo, useState } from 'react';
import { useApiClient } from '@/shared/api/useApiClient';
import type { AcademicTermResponse } from '@/shared/lib/types';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { StudentStandingStrip } from '@/features/student/components/StudentStandingStrip';
import { createStudentApi } from '@/features/student/studentApi';
import type { StudentCourseResultResponse, StudentProfileResponse } from '@/features/student/types';
import '@/features/student/student.css';

type PassFilter = 'ALL' | 'PASSED' | 'FAILED';

export default function StudentGradesPage() {
  const apiClient = useApiClient();
  const studentApi = useMemo(() => createStudentApi(apiClient), [apiClient]);

  const [profile, setProfile] = useState<StudentProfileResponse | null>(null);
  const [results, setResults] = useState<StudentCourseResultResponse[]>([]);
  const [terms, setTerms] = useState<AcademicTermResponse[]>([]);
  const [termFilter, setTermFilter] = useState<string>('ALL');
  const [passFilter, setPassFilter] = useState<PassFilter>('ALL');
  const [searchText, setSearchText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      studentApi.getMyProfile(),
      studentApi.getMyResults(),
      studentApi.getAcademicTerms(),
    ])
      .then(([profileRes, resultsRes, termsRes]) => {
        if (!active) {
          return;
        }
        setProfile(profileRes);
        setResults(resultsRes);
        setTerms(termsRes);
      })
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
  }, [studentApi]);

  const termById = useMemo(() => {
    const map = new Map<string, AcademicTermResponse>();
    for (const term of terms) {
      map.set(term.id, term);
    }
    return map;
  }, [terms]);

  const filteredResults = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    return results.filter((row) => {
      if (termFilter !== 'ALL' && row.termId !== termFilter) {
        return false;
      }
      if (passFilter === 'PASSED' && !row.passed) {
        return false;
      }
      if (passFilter === 'FAILED' && row.passed) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        row.courseCode.toLowerCase().includes(query) ||
        row.courseName.toLowerCase().includes(query)
      );
    });
  }, [passFilter, results, searchText, termFilter]);

  const passedCount = useMemo(() => results.filter((r) => r.passed).length, [results]);
  const failedCount = useMemo(() => results.filter((r) => !r.passed).length, [results]);

  return (
    <div className="student-stack">
      <div className="page-header">
        <div>
          <h1>Kết quả học tập & GPA</h1>
          <p className="page-subtitle">
            Bảng điểm tích lũy theo học kỳ, số lần học và trạng thái đạt/chưa đạt của từng học phần.
          </p>
        </div>
      </div>

      <ProblemAlert error={error} />

      {profile ? <StudentStandingStrip profile={profile} /> : null}

      <section className="summary-metrics-row" aria-label="Tổng hợp kết quả học tập">
        <div className="metric-box">
          <span className="metric-box-label">GPA tích lũy (Hệ 4)</span>
          <span className="metric-box-value tabular-nums">
            {profile ? profile.cumulativeGpa.toFixed(2) : '—'}
          </span>
        </div>
        <div className="metric-box">
          <span className="metric-box-label">Tín chỉ đã tích lũy</span>
          <span className="metric-box-value tabular-nums">
            {profile ? `${profile.earnedCredits} TC` : '—'}
          </span>
        </div>
        <div className="metric-box">
          <span className="metric-box-label">Lượt học đạt</span>
          <span className="metric-box-value tabular-nums">{passedCount}</span>
        </div>
        <div className="metric-box">
          <span className="metric-box-label">Lượt học chưa đạt</span>
          <span className="metric-box-value tabular-nums">{failedCount}</span>
        </div>
      </section>

      <section className="ledger-panel" aria-label="Bảng điểm chi tiết">
        <div className="ledger-panel-header">
          <div>
            <h2 style={{ margin: 0 }}>Bảng điểm học phần</h2>
            <p className="page-subtitle tabular-nums">
              Hiển thị {filteredResults.length} / {results.length} bản ghi kết quả.
            </p>
          </div>

          <div className="student-toolbar-controls">
            <label className="field-group">
              <span className="field-label">Tìm học phần</span>
              <input
                type="search"
                className="input"
                placeholder="Mã môn hoặc tên môn..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </label>

            <label className="field-group">
              <span className="field-label">Học kỳ</span>
              <select
                className="select"
                value={termFilter}
                onChange={(e) => setTermFilter(e.target.value)}
                aria-label="Lọc bảng điểm theo học kỳ"
              >
                <option value="ALL">Tất cả học kỳ</option>
                {terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code} — {t.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field-group">
              <span className="field-label">Trạng thái</span>
              <select
                className="select"
                value={passFilter}
                onChange={(e) => setPassFilter(e.target.value as PassFilter)}
                aria-label="Lọc bảng điểm theo trạng thái đạt"
              >
                <option value="ALL">Tất cả</option>
                <option value="PASSED">Đạt</option>
                <option value="FAILED">Chưa đạt</option>
              </select>
            </label>
          </div>
        </div>

        {loading ? (
          <p className="text-muted" style={{ margin: 0 }}>
            Đang tải kết quả học tập...
          </p>
        ) : filteredResults.length === 0 ? (
          <p className="text-muted" style={{ margin: 0 }}>
            Chưa có dữ liệu điểm học phần phù hợp với bộ lọc.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Mã HP</th>
                  <th>Tên học phần</th>
                  <th>Tín chỉ</th>
                  <th>Học kỳ</th>
                  <th>Lần học</th>
                  <th>Điểm hệ 10</th>
                  <th>Điểm chữ</th>
                  <th>Điểm hệ 4</th>
                  <th>Kết quả</th>
                </tr>
              </thead>
              <tbody>
                {filteredResults.map((row) => {
                  const term = termById.get(row.termId);
                  return (
                    <tr key={row.id}>
                      <td className="mono">{row.courseCode}</td>
                      <td>{row.courseName}</td>
                      <td className="tabular-nums">{row.credits}</td>
                      <td className="mono">{term ? term.code : row.termId}</td>
                      <td className="tabular-nums">{row.attemptNumber}</td>
                      <td className="tabular-nums">
                        {row.numericScore !== null && row.numericScore !== undefined
                          ? Number(row.numericScore).toFixed(2)
                          : '—'}
                      </td>
                      <td className="mono">{row.letterGrade}</td>
                      <td className="tabular-nums">{Number(row.gradePoint).toFixed(2)}</td>
                      <td>
                        <StatusBadge
                          label={row.passed ? 'Đạt' : 'Chưa đạt'}
                          tone={row.passed ? 'confirmed' : 'danger'}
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
