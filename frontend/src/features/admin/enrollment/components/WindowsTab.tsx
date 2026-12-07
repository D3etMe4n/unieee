import { useEffect, useId, useState, type FormEvent } from 'react';
import type {
  AdminEnrollmentApi,
  CreateRegistrationWindowRequest,
  RegistrationWindowResponse,
  UpdateRegistrationWindowRequest,
  WindowEligibilityResponse,
} from '@/features/admin/enrollment/enrollmentApi';
import {
  ALL_ENROLLMENT_ACTIONS,
  getWindowStatusTone,
  parseCsvScopeList,
  toDatetimeLocalInput,
  toIsoStringOrNull,
} from '@/features/admin/enrollment/enrollmentHelpers';
import {
  formatDateTimeVi,
  translateActionType,
  translateWindowStatus,
} from '@/shared/lib/formatters';
import type { AcademicTermResponse, EnrollmentAction } from '@/shared/lib/types';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';

interface WindowsTabProps {
  term: AcademicTermResponse;
  windows: RegistrationWindowResponse[];
  api: AdminEnrollmentApi;
  onWindowsUpdated: () => Promise<void>;
}

interface WindowFormState {
  name: string;
  allowedCohortsText: string;
  allowedFacultiesText: string;
  allowedActions: EnrollmentAction[];
  startAt: string;
  endAt: string;
}

function buildEmptyWindowForm(): WindowFormState {
  return {
    name: '',
    allowedCohortsText: '',
    allowedFacultiesText: '',
    allowedActions: ['REGISTER', 'DROP'],
    startAt: '',
    endAt: '',
  };
}

function windowToFormState(win: RegistrationWindowResponse): WindowFormState {
  return {
    name: win.name,
    allowedCohortsText: win.allowedCohorts.join(', '),
    allowedFacultiesText: win.allowedFaculties.join(', '),
    allowedActions: [...win.allowedActions],
    startAt: toDatetimeLocalInput(win.startAt),
    endAt: toDatetimeLocalInput(win.endAt),
  };
}

export function WindowsTab({ term, windows, api, onWindowsUpdated }: WindowsTabProps) {
  const idPrefix = useId();
  const [editingWindowId, setEditingWindowId] = useState<string | null>(null);
  const [formState, setFormState] = useState<WindowFormState>(() => buildEmptyWindowForm());
  const [clientError, setClientError] = useState<string | null>(null);
  const [windowError, setWindowError] = useState<unknown>(null);
  const [windowSuccess, setWindowSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lifecycleBusyId, setLifecycleBusyId] = useState<string | null>(null);

  const [eligCohort, setEligCohort] = useState('K26');
  const [eligFaculty, setEligFaculty] = useState('FIT');
  const [eligAction, setEligAction] = useState<EnrollmentAction>('REGISTER');
  const [eligEvaluatedAt, setEligEvaluatedAt] = useState('');
  const [checkingElig, setCheckingElig] = useState(false);
  const [eligError, setEligError] = useState<unknown>(null);
  const [eligResult, setEligResult] = useState<WindowEligibilityResponse | null>(null);

  useEffect(() => {
    setEditingWindowId(null);
    setFormState(buildEmptyWindowForm());
    setClientError(null);
    setWindowError(null);
    setWindowSuccess(null);
    setEligResult(null);
    setEligError(null);
  }, [term.id]);

  const handleToggleAction = (action: EnrollmentAction) => {
    setFormState((prev) => {
      const exists = prev.allowedActions.includes(action);
      const next = exists
        ? prev.allowedActions.filter((item) => item !== action)
        : [...prev.allowedActions, action];
      return { ...prev, allowedActions: next };
    });
  };

  const handleStartEdit = (win: RegistrationWindowResponse) => {
    setEditingWindowId(win.id);
    setFormState(windowToFormState(win));
    setClientError(null);
    setWindowError(null);
    setWindowSuccess(null);
  };

  const handleResetToCreate = () => {
    setEditingWindowId(null);
    setFormState(buildEmptyWindowForm());
    setClientError(null);
    setWindowError(null);
    setWindowSuccess(null);
  };

  const handleSaveWindow = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setClientError(null);
    setWindowError(null);
    setWindowSuccess(null);

    const trimmedName = formState.name.trim();
    if (!trimmedName) {
      setClientError('Vui lòng nhập tên đợt đăng ký.');
      return;
    }
    if (formState.allowedActions.length === 0) {
      setClientError('Vui lòng chọn ít nhất một thao tác được phép trong đợt đăng ký.');
      return;
    }

    const startIso = toIsoStringOrNull(formState.startAt);
    const endIso = toIsoStringOrNull(formState.endAt);
    if (!startIso || !endIso) {
      setClientError('Vui lòng nhập đầy đủ thời điểm bắt đầu và kết thúc hợp lệ.');
      return;
    }
    if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
      setClientError('Thời điểm kết thúc phải nằm sau thời điểm bắt đầu.');
      return;
    }

    const sharedFields: UpdateRegistrationWindowRequest = {
      name: trimmedName,
      allowedCohorts: parseCsvScopeList(formState.allowedCohortsText),
      allowedFaculties: parseCsvScopeList(formState.allowedFacultiesText),
      allowedActions: formState.allowedActions,
      startAt: startIso,
      endAt: endIso,
    };

    setSubmitting(true);
    try {
      if (editingWindowId) {
        const updated = await api.updateWindow(editingWindowId, sharedFields);
        setWindowSuccess(`Đã cập nhật đợt đăng ký "${updated.name}".`);
        setFormState(windowToFormState(updated));
      } else {
        const createPayload: CreateRegistrationWindowRequest = {
          termId: term.id,
          ...sharedFields,
        };
        const created = await api.createWindow(createPayload);
        setWindowSuccess(`Đã tạo đợt đăng ký "${created.name}".`);
        setFormState(buildEmptyWindowForm());
      }
      await onWindowsUpdated();
    } catch (err) {
      setWindowError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLifecycle = async (
    win: RegistrationWindowResponse,
    action: 'activate' | 'pause' | 'close',
  ) => {
    setLifecycleBusyId(win.id);
    setWindowError(null);
    setWindowSuccess(null);
    try {
      const updated =
        action === 'activate'
          ? await api.activateWindow(win.id)
          : action === 'pause'
            ? await api.pauseWindow(win.id)
            : await api.closeWindow(win.id);
      const label =
        action === 'activate'
          ? 'kích hoạt'
          : action === 'pause'
            ? 'tạm dừng'
            : 'đóng';
      setWindowSuccess(`Đã ${label} đợt đăng ký "${updated.name}".`);
      await onWindowsUpdated();
    } catch (err) {
      setWindowError(err);
    } finally {
      setLifecycleBusyId(null);
    }
  };

  const handleCheckEligibility = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEligError(null);
    const cohortCode = eligCohort.trim().toUpperCase();
    const facultyCode = eligFaculty.trim().toUpperCase();
    if (!cohortCode || !facultyCode) {
      return;
    }

    setCheckingElig(true);
    try {
      const evaluatedAtIso = toIsoStringOrNull(eligEvaluatedAt);
      const res = await api.checkWindowEligibility({
        termId: term.id,
        cohortCode,
        facultyCode,
        action: eligAction,
        ...(evaluatedAtIso ? { evaluatedAt: evaluatedAtIso } : {}),
      });
      setEligResult(res);
    } catch (err) {
      setEligError(err);
    } finally {
      setCheckingElig(false);
    }
  };

  return (
    <div className="admin-enroll-split">
      {/* 1. Danh sách đợt đăng ký */}
      <section className="ledger-panel">
        <div className="ledger-panel-header">
          <div>
            <h2>Đợt đăng ký tín chỉ học kỳ {term.code}</h2>
            <p className="page-subtitle">
              Phân chia khung giờ đăng ký theo khóa, khoa, thao tác và điều khiển vòng đời kích hoạt / tạm dừng / đóng đợt.
            </p>
          </div>
          {editingWindowId ? (
            <button type="button" className="btn btn-sm" onClick={handleResetToCreate}>
              Tạo đợt mới
            </button>
          ) : null}
        </div>

        <ProblemAlert error={windowError} onDismiss={() => setWindowError(null)} />
        {windowSuccess ? (
          <div className="notice-banner" style={{ marginBottom: 'var(--space-3)' }}>
            {windowSuccess}
          </div>
        ) : null}

        {windows.length === 0 ? (
          <div className="admin-enroll-empty">
            <p style={{ margin: 0 }}>Học kỳ {term.code} chưa có đợt đăng ký nào.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Tên đợt</th>
                  <th>Khóa áp dụng</th>
                  <th>Khoa áp dụng</th>
                  <th>Thao tác cho phép</th>
                  <th>Khung thời gian</th>
                  <th>Trạng thái</th>
                  <th>Điều khiển</th>
                </tr>
              </thead>
              <tbody>
                {windows.map((win) => {
                  const isBusy = lifecycleBusyId === win.id;
                  const canActivate = win.status === 'SCHEDULED' || win.status === 'PAUSED';
                  const canPause = win.status === 'ACTIVE';
                  const canClose = win.status !== 'CLOSED';
                  return (
                    <tr key={win.id}>
                      <td>{win.name}</td>
                      <td className="mono">
                        {win.allowedCohorts.length > 0
                          ? win.allowedCohorts.join(', ')
                          : 'Tất cả khóa'}
                      </td>
                      <td className="mono">
                        {win.allowedFaculties.length > 0
                          ? win.allowedFaculties.join(', ')
                          : 'Tất cả khoa'}
                      </td>
                      <td>
                        {win.allowedActions.map((act) => translateActionType(act)).join(', ')}
                      </td>
                      <td className="tabular-nums">
                        <div>{formatDateTimeVi(win.startAt)}</div>
                        <div className="text-muted">→ {formatDateTimeVi(win.endAt)}</div>
                      </td>
                      <td>
                        <StatusBadge
                          label={translateWindowStatus(win.status)}
                          tone={getWindowStatusTone(win.status)}
                        />
                      </td>
                      <td>
                        <div className="admin-enroll-table-actions">
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={win.status === 'CLOSED' || isBusy}
                            onClick={() => handleStartEdit(win)}
                          >
                            Chỉnh sửa
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={!canActivate || isBusy}
                            onClick={() => void handleLifecycle(win, 'activate')}
                          >
                            Kích hoạt
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={!canPause || isBusy}
                            onClick={() => void handleLifecycle(win, 'pause')}
                          >
                            Tạm dừng
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={!canClose || isBusy}
                            onClick={() => void handleLifecycle(win, 'close')}
                          >
                            Đóng đợt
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
      </section>

      {/* 2. Form Tạo / Sửa đợt đăng ký */}
      <section className="ledger-panel">
        <div className="ledger-panel-header">
          <div>
            <h3>{editingWindowId ? 'Chỉnh sửa đợt đăng ký' : 'Tạo đợt đăng ký mới'}</h3>
            <p className="page-subtitle">
              Để trống danh sách khóa hoặc khoa nếu cho phép tất cả sinh viên tham gia.
            </p>
          </div>
        </div>

        {clientError ? (
          <div className="problem-alert" role="alert" style={{ marginBottom: 'var(--space-3)' }}>
            <div className="problem-alert-title-row">
              <span>Lỗi kiểm tra biểu mẫu</span>
            </div>
            <p style={{ margin: 0 }}>{clientError}</p>
          </div>
        ) : null}

        <form onSubmit={(e) => void handleSaveWindow(e)} className="admin-enroll-stack">
          <div className="admin-enroll-form-grid">
            <div className="field-group">
              <label className="field-label" htmlFor={`${idPrefix}-name`}>
                Tên đợt đăng ký
              </label>
              <input
                id={`${idPrefix}-name`}
                className="input"
                type="text"
                maxLength={255}
                value={formState.name}
                onChange={(e) => setFormState((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="VD: Đợt 1 — Sinh viên năm cuối K26"
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${idPrefix}-cohorts`}>
                Khóa được phép (phân cách bằng dấu phẩy)
              </label>
              <input
                id={`${idPrefix}-cohorts`}
                className="input mono"
                type="text"
                value={formState.allowedCohortsText}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, allowedCohortsText: e.target.value }))
                }
                placeholder="VD: K26, K27"
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${idPrefix}-faculties`}>
                Khoa được phép (phân cách bằng dấu phẩy)
              </label>
              <input
                id={`${idPrefix}-faculties`}
                className="input mono"
                type="text"
                value={formState.allowedFacultiesText}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, allowedFacultiesText: e.target.value }))
                }
                placeholder="VD: FIT, EEE"
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${idPrefix}-start`}>
                Thời điểm bắt đầu
              </label>
              <input
                id={`${idPrefix}-start`}
                className="input"
                type="datetime-local"
                value={formState.startAt}
                onChange={(e) => setFormState((prev) => ({ ...prev, startAt: e.target.value }))}
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${idPrefix}-end`}>
                Thời điểm kết thúc
              </label>
              <input
                id={`${idPrefix}-end`}
                className="input"
                type="datetime-local"
                value={formState.endAt}
                onChange={(e) => setFormState((prev) => ({ ...prev, endAt: e.target.value }))}
                required
              />
            </div>
          </div>

          <fieldset
            style={{
              border: '1px solid var(--border-hairline)',
              borderRadius: 'var(--radius-sm)',
              padding: 'var(--space-3)',
              margin: 0,
            }}
          >
            <legend className="field-label" style={{ padding: '0 0.35rem' }}>
              Thao tác cho phép trong đợt
            </legend>
            <div className="admin-enroll-checkbox-grid" style={{ border: 'none', padding: 0, background: 'transparent' }}>
              {ALL_ENROLLMENT_ACTIONS.map((action) => (
                <label key={action} className="admin-enroll-checkbox-item">
                  <input
                    type="checkbox"
                    checked={formState.allowedActions.includes(action)}
                    onChange={() => handleToggleAction(action)}
                  />
                  <span>
                    {translateActionType(action)} (<span className="mono">{action}</span>)
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="admin-enroll-form-actions">
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting
                ? 'Đang lưu...'
                : editingWindowId
                  ? 'Lưu thay đổi đợt đăng ký'
                  : 'Tạo đợt đăng ký'}
            </button>
            {editingWindowId ? (
              <button type="button" className="btn" onClick={handleResetToCreate}>
                Hủy chỉnh sửa
              </button>
            ) : null}
          </div>
        </form>
      </section>

      {/* 3. Eligibility Checker */}
      <section className="ledger-panel">
        <div className="ledger-panel-header">
          <div>
            <h3>Kiểm tra điều kiện tham gia đợt đăng ký</h3>
            <p className="page-subtitle">
              Kiểm thử nhanh theo mã khóa, mã khoa và thao tác tại một thời điểm cụ thể.
            </p>
          </div>
        </div>

        <ProblemAlert error={eligError} onDismiss={() => setEligError(null)} />

        <form onSubmit={(e) => void handleCheckEligibility(e)} className="admin-enroll-stack">
          <div className="admin-enroll-form-grid">
            <div className="field-group">
              <label className="field-label" htmlFor={`${idPrefix}-elig-cohort`}>
                Mã khóa (cohortCode)
              </label>
              <input
                id={`${idPrefix}-elig-cohort`}
                className="input mono"
                type="text"
                value={eligCohort}
                onChange={(e) => setEligCohort(e.target.value)}
                placeholder="VD: K26"
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${idPrefix}-elig-faculty`}>
                Mã khoa (facultyCode)
              </label>
              <input
                id={`${idPrefix}-elig-faculty`}
                className="input mono"
                type="text"
                value={eligFaculty}
                onChange={(e) => setEligFaculty(e.target.value)}
                placeholder="VD: FIT"
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${idPrefix}-elig-action`}>
                Thao tác kiểm tra
              </label>
              <select
                id={`${idPrefix}-elig-action`}
                className="select"
                value={eligAction}
                onChange={(e) => setEligAction(e.target.value as EnrollmentAction)}
              >
                {ALL_ENROLLMENT_ACTIONS.map((action) => (
                  <option key={action} value={action}>
                    {translateActionType(action)} ({action})
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${idPrefix}-elig-time`}>
                Thời điểm kiểm tra (tùy chọn)
              </label>
              <input
                id={`${idPrefix}-elig-time`}
                className="input"
                type="datetime-local"
                value={eligEvaluatedAt}
                onChange={(e) => setEligEvaluatedAt(e.target.value)}
              />
            </div>
          </div>

          <div>
            <button type="submit" className="btn btn-primary" disabled={checkingElig}>
              {checkingElig ? 'Đang kiểm tra...' : 'Kiểm tra tính hợp lệ'}
            </button>
          </div>
        </form>

        {eligResult ? (
          <div className="notice-banner" style={{ marginTop: 'var(--space-4)' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
              <StatusBadge
                label={eligResult.eligible ? 'Hợp lệ tham gia đợt' : 'Chưa đủ điều kiện'}
                tone={eligResult.eligible ? 'confirmed' : 'danger'}
              />
              {eligResult.matchedWindowName ? (
                <span>
                  Đợt khớp: <strong>{eligResult.matchedWindowName}</strong>
                </span>
              ) : null}
              {eligResult.reasonCode ? (
                <span className="badge badge-neutral mono">{eligResult.reasonCode}</span>
              ) : null}
            </div>
            <p style={{ margin: 0 }}>{eligResult.message}</p>
          </div>
        ) : null}
      </section>
    </div>
  );
}
