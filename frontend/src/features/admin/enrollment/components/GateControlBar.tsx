import { useEffect, useState } from 'react';
import type {
  AdminEnrollmentApi,
  RegistrationCacheWarmupResponse,
  SectionSeatResponse,
} from '@/features/admin/enrollment/enrollmentApi';
import {
  getTermStatusTone,
  isGateConfirmationRequired,
  isHotPathOfflineError,
  TERM_STATUS_TRANSITIONS,
} from '@/features/admin/enrollment/enrollmentHelpers';
import { formatDateTimeVi, translateTermStatus } from '@/shared/lib/formatters';
import type { AcademicTermResponse, AcademicTermStatus } from '@/shared/lib/types';
import { AlertTriangleIcon, CheckCircleIcon, RefreshCwIcon } from '@/shared/ui/icons';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';

interface GateControlBarProps {
  term: AcademicTermResponse;
  api: AdminEnrollmentApi;
  onTermUpdated: (updated: AcademicTermResponse) => void;
}

export function GateControlBar({ term, api, onTermUpdated }: GateControlBarProps) {
  const [pendingTarget, setPendingTarget] = useState<AcademicTermStatus | null>(null);
  const [transitioning, setTransitioning] = useState(false);
  const [warmingCache, setWarmingCache] = useState(false);
  const [warmupResult, setWarmupResult] = useState<RegistrationCacheWarmupResponse | null>(null);

  const [checkingSeats, setCheckingSeats] = useState(false);
  const [liveSeats, setLiveSeats] = useState<SectionSeatResponse[] | null>(null);
  const [hotPathOfflineNotice, setHotPathOfflineNotice] = useState<string | null>(null);

  const [actionError, setActionError] = useState<unknown>(null);

  useEffect(() => {
    setPendingTarget(null);
    setWarmupResult(null);
    setLiveSeats(null);
    setHotPathOfflineNotice(null);
    setActionError(null);
  }, [term.id, term.status]);

  const isGateOpen = term.status === 'REGISTRATION_OPEN';
  const nextStatuses = TERM_STATUS_TRANSITIONS[term.status];

  const executeTransition = async (targetStatus: AcademicTermStatus) => {
    setTransitioning(true);
    setActionError(null);
    try {
      const updated = await api.transitionTermStatus(term.id, { targetStatus });
      setPendingTarget(null);
      onTermUpdated(updated);
    } catch (err) {
      setActionError(err);
    } finally {
      setTransitioning(false);
    }
  };

  const handleTransitionClick = (targetStatus: AcademicTermStatus) => {
    setActionError(null);
    if (isGateConfirmationRequired(targetStatus)) {
      setPendingTarget(targetStatus);
      return;
    }
    void executeTransition(targetStatus);
  };

  const handleWarmCache = async () => {
    setWarmingCache(true);
    setActionError(null);
    try {
      const result = await api.warmRegistrationCache(term.id);
      setWarmupResult(result);
    } catch (err) {
      setActionError(err);
    } finally {
      setWarmingCache(false);
    }
  };

  const handleCheckLiveSeats = async () => {
    setCheckingSeats(true);
    setActionError(null);
    setHotPathOfflineNotice(null);
    try {
      const seats = await api.getHotPathSeats(term.id);
      setLiveSeats(seats);
    } catch (err) {
      if (isHotPathOfflineError(err)) {
        setLiveSeats(null);
        setHotPathOfflineNotice(
          'Cụm Rust Hot Path hiện đang ngoại tuyến hoặc chưa sẵn sàng (503).',
        );
      } else {
        setActionError(err);
      }
    } finally {
      setCheckingSeats(false);
    }
  };

  const totalLiveAvailable = liveSeats
    ? liveSeats.reduce((sum, item) => sum + item.availableSeats, 0)
    : 0;

  return (
    <section
      className={`admin-enroll-gate${isGateOpen ? ' admin-enroll-gate--open' : ''}`}
      aria-label="Thanh điều khiển Single-Writer Gate"
    >
      <div className="admin-enroll-gate-top">
        <div>
          <div className="admin-enroll-gate-title">
            {isGateOpen ? <AlertTriangleIcon /> : <CheckCircleIcon />}
            <strong>Trạng thái học kỳ {term.code}:</strong>
            <StatusBadge label={translateTermStatus(term.status)} tone={getTermStatusTone(term.status)} />
            <span className="badge badge-neutral mono">{term.status}</span>
          </div>
          <p className="admin-enroll-gate-message">
            {isGateOpen
              ? 'Cổng đăng ký ĐANG MỞ — Cụm Rust Hot Path nắm quyền ghi duy nhất; thao tác can thiệp Admin bị khóa (409 REGISTRATION_GATE_OPEN)'
              : 'Cổng đăng ký đang ĐÓNG — Phòng Đào tạo được phép can thiệp ghi danh và đối soát'}
          </p>
        </div>

        <div className="admin-enroll-gate-actions">
          {nextStatuses.map((targetStatus) => (
            <button
              key={targetStatus}
              type="button"
              className={
                targetStatus === 'REGISTRATION_OPEN'
                  ? 'btn btn-primary btn-sm'
                  : targetStatus === 'REGISTRATION_CLOSED'
                    ? 'btn btn-danger btn-sm'
                    : 'btn btn-sm'
              }
              disabled={transitioning}
              onClick={() => handleTransitionClick(targetStatus)}
            >
              Chuyển sang: {translateTermStatus(targetStatus)}
            </button>
          ))}

          <button
            type="button"
            className="btn btn-sm"
            disabled={warmingCache}
            onClick={() => void handleWarmCache()}
          >
            <RefreshCwIcon />
            {warmingCache ? 'Đang làm ấm...' : 'Làm ấm bộ đệm Redis'}
          </button>

          <button
            type="button"
            className="btn btn-sm"
            disabled={checkingSeats}
            onClick={() => void handleCheckLiveSeats()}
          >
            {checkingSeats ? 'Đang kiểm tra...' : 'Kiểm tra chỗ trống Hot Path'}
          </button>
        </div>
      </div>

      {pendingTarget ? (
        <div className="admin-enroll-gate-confirm" role="region" aria-label="Xác nhận chuyển cổng đăng ký">
          <div>
            <strong>
              {pendingTarget === 'REGISTRATION_OPEN'
                ? `Xác nhận mở cổng đăng ký cho học kỳ ${term.code}?`
                : `Xác nhận đóng cổng đăng ký cho học kỳ ${term.code}?`}
            </strong>
            <p className="text-muted" style={{ margin: '0.2rem 0 0', fontSize: '0.86rem' }}>
              {pendingTarget === 'REGISTRATION_OPEN'
                ? 'Khi chuyển sang Đang mở đăng ký (REGISTRATION_OPEN), cụm Rust Hot Path sẽ nắm quyền ghi duy nhất và mọi thao tác thêm/hủy/chuyển lớp của Admin sẽ bị chặn.'
                : 'Sau khi đóng cổng đăng ký (REGISTRATION_CLOSED), bạn có thể chạy đối soát học kỳ và can thiệp ghi danh nếu cần.'}
            </p>
          </div>
          <div className="admin-enroll-gate-actions">
            <button
              type="button"
              className={pendingTarget === 'REGISTRATION_OPEN' ? 'btn btn-primary btn-sm' : 'btn btn-danger btn-sm'}
              disabled={transitioning}
              onClick={() => void executeTransition(pendingTarget)}
            >
              {transitioning ? 'Đang chuyển...' : 'Xác nhận chuyển trạng thái'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={transitioning}
              onClick={() => setPendingTarget(null)}
            >
              Hủy bỏ
            </button>
          </div>
        </div>
      ) : null}

      {warmupResult || liveSeats || hotPathOfflineNotice ? (
        <div className="admin-enroll-gate-meta">
          {warmupResult ? (
            <span>
              <strong>Redis Cache:</strong> đã nạp{' '}
              <span className="mono tabular-nums">{warmupResult.warmedSections}</span> lớp học phần ·{' '}
              <StatusBadge
                label={warmupResult.redisEnabled ? 'Redis đang bật' : 'Redis đang tắt'}
                tone={warmupResult.redisEnabled ? 'confirmed' : 'reserved'}
              />{' '}
              · lúc <span className="tabular-nums">{formatDateTimeVi(warmupResult.warmedAt)}</span>
            </span>
          ) : null}

          {liveSeats ? (
            <span>
              <strong>Hot Path Seats:</strong>{' '}
              <span className="mono tabular-nums">{liveSeats.length}</span> lớp đang theo dõi, tổng{' '}
              <span className="mono tabular-nums">{totalLiveAvailable}</span> chỗ trống khả dụng.
            </span>
          ) : null}

          {hotPathOfflineNotice ? (
            <span className="badge badge-reserved">{hotPathOfflineNotice}</span>
          ) : null}
        </div>
      ) : null}

      <ProblemAlert error={actionError} onDismiss={() => setActionError(null)} />
    </section>
  );
}
