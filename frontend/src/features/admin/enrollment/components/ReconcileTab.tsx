import { useEffect, useState } from 'react';
import type {
  AdminEnrollmentApi,
  ReconciliationReportResponse,
} from '@/features/admin/enrollment/enrollmentApi';
import type { AcademicTermResponse } from '@/shared/lib/types';
import { RefreshCwIcon } from '@/shared/ui/icons';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';

interface ReconcileTabProps {
  term: AcademicTermResponse;
  api: AdminEnrollmentApi;
}

export function ReconcileTab({ term, api }: ReconcileTabProps) {
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<ReconciliationReportResponse | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    setReport(null);
    setError(null);
  }, [term.id]);

  const handleRunReconcile = async () => {
    setRunning(true);
    setError(null);
    try {
      const result = await api.reconcileTerm(term.id);
      setReport(result);
    } catch (err) {
      setError(err);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="admin-enroll-split">
      <section className="ledger-panel">
        <div className="ledger-panel-header">
          <div>
            <h2>Đối soát sĩ số học kỳ {term.code}</h2>
            <p className="page-subtitle">
              Kiểm tra đối chiếu sĩ số ghi nhận trên từng lớp học phần với tổng số lượt ghi danh xác nhận trong bảng đăng ký.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={running}
            onClick={() => void handleRunReconcile()}
          >
            <RefreshCwIcon />
            {running ? 'Đang đối soát...' : 'Chạy đối soát học kỳ'}
          </button>
        </div>

        <ProblemAlert error={error} onDismiss={() => setError(null)} />

        {!report ? (
          <div className="admin-enroll-empty">
            <p style={{ margin: 0 }}>
              Nhấn &ldquo;Chạy đối soát học kỳ&rdquo; để kiểm tra toàn vẹn dữ liệu sĩ số cho học kỳ{' '}
              <span className="mono">{term.code}</span>.
            </p>
          </div>
        ) : (
          <div className="admin-enroll-stack">
            <div className="admin-enroll-kpi-row">
              <div className="admin-enroll-kpi-box">
                <span className="admin-enroll-kpi-label">Tổng số lớp đã kiểm tra</span>
                <span className="admin-enroll-kpi-value tabular-nums">
                  {report.totalSectionsChecked}
                </span>
              </div>

              <div className="admin-enroll-kpi-box">
                <span className="admin-enroll-kpi-label">Số lớp sai lệch</span>
                <span className="admin-enroll-kpi-value tabular-nums">{report.mismatchCount}</span>
              </div>

              <div className="admin-enroll-kpi-box">
                <span className="admin-enroll-kpi-label">Kết quả đối soát</span>
                <div>
                  {report.mismatchCount === 0 ? (
                    <StatusBadge label="Khớp 100% (0 sai lệch)" tone="confirmed" />
                  ) : (
                    <StatusBadge
                      label={`Phát hiện ${report.mismatchCount} sai lệch`}
                      tone="danger"
                    />
                  )}
                </div>
              </div>
            </div>

            {report.mismatchCount === 0 ? (
              <div className="notice-banner">
                Toàn bộ {report.totalSectionsChecked} lớp học phần trong học kỳ{' '}
                <span className="mono">{term.code}</span> đều khớp chính xác giữa sĩ số ghi nhận và số lượt xác nhận.
              </div>
            ) : (
              <div className="table-scroll">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th>Mã ID lớp</th>
                      <th>Mã lớp học phần</th>
                      <th>Sĩ số ghi nhận</th>
                      <th>Số lượng xác nhận thực tế</th>
                      <th>Độ lệch (drift)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.mismatches.map((item) => (
                      <tr key={item.sectionId}>
                        <td className="mono tabular-nums">{item.sectionId}</td>
                        <td className="mono">{item.sectionCode}</td>
                        <td className="mono tabular-nums">{item.recordedEnrolledCount}</td>
                        <td className="mono tabular-nums">{item.actualConfirmedCount}</td>
                        <td className="mono tabular-nums">
                          <StatusBadge
                            label={item.drift > 0 ? `+${item.drift}` : String(item.drift)}
                            tone="danger"
                            mono
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
