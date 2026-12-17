import { useEffect, useId, useState, type FormEvent } from 'react';
import type {
  AdminEnrollmentApi,
  CreateEnrollmentPolicyRequest,
  PolicyEvaluationResponse,
  PolicySnapshotResponse,
  SimulationAction,
  StudentProfileResponse,
  UpdateEnrollmentPolicyRequest,
} from '@/features/admin/enrollment/enrollmentApi';
import {
  PASSING_LETTER_GRADES,
  toIsoStringOrNull,
} from '@/features/admin/enrollment/enrollmentHelpers';
import { formatCurrencyVnd, formatDateTimeVi } from '@/shared/lib/formatters';
import type {
  AcademicTermResponse,
  CourseSectionSummaryResponse,
  EnrollmentPolicyResponse,
} from '@/shared/lib/types';
import { CheckCircleIcon } from '@/shared/ui/icons';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';

interface PoliciesTabProps {
  term: AcademicTermResponse;
  policies: EnrollmentPolicyResponse[];
  snapshot: PolicySnapshotResponse | null;
  students: StudentProfileResponse[];
  sections: CourseSectionSummaryResponse[];
  api: AdminEnrollmentApi;
  onPoliciesUpdated: () => Promise<void>;
  onSnapshotUpdated: (snapshot: PolicySnapshotResponse) => void;
}

interface PolicyFormState {
  policyCode: string;
  name: string;
  minCredits: string;
  maxCredits: string;
  gpaBonusThreshold: string;
  maxCreditsWithBonus: string;
  enforceCreditLimit: boolean;
  blockOnTuitionDebt: boolean;
  maxAllowedDebt: string;
  enforcePrerequisite: boolean;
  minPassingGrade: string;
  allowConcurrentForRetake: boolean;
  allowImprovePassedCourse: boolean;
  maxGradeToImprove: string;
  maxImproveAttempts: string;
  countRetakeInCreditLimit: boolean;
  strictNoOverlap: boolean;
  allowBufferGapPeriods: string;
  extendedRulesText: string;
}

function buildEmptyPolicyForm(): PolicyFormState {
  return {
    policyCode: '',
    name: '',
    minCredits: '12',
    maxCredits: '24',
    gpaBonusThreshold: '3.20',
    maxCreditsWithBonus: '28',
    enforceCreditLimit: true,
    blockOnTuitionDebt: true,
    maxAllowedDebt: '0',
    enforcePrerequisite: true,
    minPassingGrade: 'D',
    allowConcurrentForRetake: true,
    allowImprovePassedCourse: true,
    maxGradeToImprove: 'B',
    maxImproveAttempts: '2',
    countRetakeInCreditLimit: true,
    strictNoOverlap: true,
    allowBufferGapPeriods: '0',
    extendedRulesText: '{}',
  };
}

function policyToFormState(policy: EnrollmentPolicyResponse): PolicyFormState {
  return {
    policyCode: policy.policyCode,
    name: policy.name,
    minCredits: String(policy.minCredits),
    maxCredits: String(policy.maxCredits),
    gpaBonusThreshold:
      policy.gpaBonusThreshold !== null && policy.gpaBonusThreshold !== undefined
        ? String(policy.gpaBonusThreshold)
        : '',
    maxCreditsWithBonus:
      policy.maxCreditsWithBonus !== null && policy.maxCreditsWithBonus !== undefined
        ? String(policy.maxCreditsWithBonus)
        : '',
    enforceCreditLimit: policy.enforceCreditLimit,
    blockOnTuitionDebt: policy.blockOnTuitionDebt,
    maxAllowedDebt: String(policy.maxAllowedDebt ?? 0),
    enforcePrerequisite: policy.enforcePrerequisite,
    minPassingGrade: policy.minPassingGrade,
    allowConcurrentForRetake: policy.allowConcurrentForRetake,
    allowImprovePassedCourse: policy.allowImprovePassedCourse,
    maxGradeToImprove: policy.maxGradeToImprove,
    maxImproveAttempts: String(policy.maxImproveAttempts),
    countRetakeInCreditLimit: policy.countRetakeInCreditLimit,
    strictNoOverlap: policy.strictNoOverlap,
    allowBufferGapPeriods: String(policy.allowBufferGapPeriods),
    extendedRulesText: JSON.stringify(policy.extendedRules ?? {}, null, 2),
  };
}

const SIMULATION_ACTIONS: readonly { value: SimulationAction; label: string }[] = [
  { value: 'REGISTER', label: 'Đăng ký mới (REGISTER)' },
  { value: 'RETAKE', label: 'Học lại (RETAKE)' },
  { value: 'IMPROVE', label: 'Học cải thiện (IMPROVE)' },
];

export function PoliciesTab({
  term,
  policies,
  snapshot,
  students,
  sections,
  api,
  onPoliciesUpdated,
  onSnapshotUpdated,
}: PoliciesTabProps) {
  const formIdPrefix = useId();
  const [editingPolicyId, setEditingPolicyId] = useState<string | null>(null);
  const [formState, setFormState] = useState<PolicyFormState>(() => buildEmptyPolicyForm());
  const [clientError, setClientError] = useState<string | null>(null);
  const [policyError, setPolicyError] = useState<unknown>(null);
  const [policySuccess, setPolicySuccess] = useState<string | null>(null);
  const [submittingPolicy, setSubmittingPolicy] = useState(false);
  const [activatingId, setActivatingId] = useState<string | null>(null);

  const [exportingSnapshot, setExportingSnapshot] = useState(false);
  const [snapshotError, setSnapshotError] = useState<unknown>(null);
  const [showSnapshotPayload, setShowSnapshotPayload] = useState(false);

  const [simStudentId, setSimStudentId] = useState<string>(students[0]?.id ?? '');
  const [simSectionId, setSimSectionId] = useState<string>(
    sections[0] ? String(sections[0].id) : '',
  );
  const [simAction, setSimAction] = useState<SimulationAction>('REGISTER');
  const [simFailFast, setSimFailFast] = useState(false);
  const [simEvaluatedAt, setSimEvaluatedAt] = useState('');
  const [simulating, setSimulating] = useState(false);
  const [simError, setSimError] = useState<unknown>(null);
  const [simResult, setSimResult] = useState<PolicyEvaluationResponse | null>(null);

  useEffect(() => {
    setEditingPolicyId(null);
    setFormState(buildEmptyPolicyForm());
    setClientError(null);
    setPolicyError(null);
    setPolicySuccess(null);
    setSnapshotError(null);
    setShowSnapshotPayload(false);
    setSimResult(null);
    setSimError(null);
  }, [term.id]);

  useEffect(() => {
    if (!simStudentId && students.length > 0) {
      setSimStudentId(students[0].id);
    }
  }, [students, simStudentId]);

  useEffect(() => {
    if (sections.length === 0) {
      setSimSectionId('');
      return;
    }
    const stillExists = sections.some((item) => String(item.id) === simSectionId);
    if (!simSectionId || !stillExists) {
      setSimSectionId(String(sections[0].id));
    }
  }, [sections, simSectionId]);

  const handleStartEdit = (policy: EnrollmentPolicyResponse) => {
    setEditingPolicyId(policy.id);
    setFormState(policyToFormState(policy));
    setClientError(null);
    setPolicyError(null);
    setPolicySuccess(null);
  };

  const handleResetToCreate = () => {
    setEditingPolicyId(null);
    setFormState(buildEmptyPolicyForm());
    setClientError(null);
    setPolicyError(null);
    setPolicySuccess(null);
  };

  const handleSavePolicy = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setClientError(null);
    setPolicyError(null);
    setPolicySuccess(null);

    const trimmedCode = formState.policyCode.trim();
    const trimmedName = formState.name.trim();
    if (!editingPolicyId && !trimmedCode) {
      setClientError('Vui lòng nhập mã quy chế (policyCode).');
      return;
    }
    if (!trimmedName) {
      setClientError('Vui lòng nhập tên quy chế.');
      return;
    }

    const minCredits = Number.parseInt(formState.minCredits, 10);
    const maxCredits = Number.parseInt(formState.maxCredits, 10);
    if (!Number.isFinite(minCredits) || minCredits < 0 || !Number.isFinite(maxCredits) || maxCredits < minCredits) {
      setClientError('Số tín chỉ tối thiểu và tối đa phải hợp lệ (0 <= minCredits <= maxCredits).');
      return;
    }

    const bonusThresholdStr = formState.gpaBonusThreshold.trim();
    const bonusCreditsStr = formState.maxCreditsWithBonus.trim();
    if ((bonusThresholdStr === '') !== (bonusCreditsStr === '')) {
      setClientError(
        'Ngưỡng GPA thưởng tín chỉ và số tín chỉ tối đa khi vượt GPA phải cùng nhập hoặc cùng bỏ trống.',
      );
      return;
    }

    const gpaBonusThreshold = bonusThresholdStr ? Number(bonusThresholdStr) : null;
    const maxCreditsWithBonus = bonusCreditsStr ? Number.parseInt(bonusCreditsStr, 10) : null;
    if (
      gpaBonusThreshold !== null &&
      (!Number.isFinite(gpaBonusThreshold) || gpaBonusThreshold < 0 || gpaBonusThreshold > 4)
    ) {
      setClientError('Ngưỡng GPA thưởng tín chỉ phải nằm trong khoảng 0.00 đến 4.00.');
      return;
    }
    if (
      maxCreditsWithBonus !== null &&
      (!Number.isFinite(maxCreditsWithBonus) || maxCreditsWithBonus < maxCredits)
    ) {
      setClientError('Số tín chỉ tối đa khi vượt GPA phải lớn hơn hoặc bằng số tín chỉ tối đa chuẩn.');
      return;
    }

    const maxAllowedDebt = Number(formState.maxAllowedDebt);
    const maxImproveAttempts = Number.parseInt(formState.maxImproveAttempts, 10);
    const allowBufferGapPeriods = Number.parseInt(formState.allowBufferGapPeriods, 10);
    if (!Number.isFinite(maxAllowedDebt) || maxAllowedDebt < 0) {
      setClientError('Hạn mức công nợ tối đa phải >= 0.');
      return;
    }
    if (!Number.isFinite(maxImproveAttempts) || maxImproveAttempts < 0) {
      setClientError('Số lần học cải thiện tối đa phải >= 0.');
      return;
    }
    if (!Number.isFinite(allowBufferGapPeriods) || allowBufferGapPeriods < 0 || allowBufferGapPeriods > 4) {
      setClientError('Khoảng đệm tiết nghỉ giữa các lớp phải từ 0 đến 4.');
      return;
    }

    let parsedExtendedRules: Record<string, unknown> = {};
    const rawJson = formState.extendedRulesText.trim();
    if (rawJson) {
      try {
        const parsed: unknown = JSON.parse(rawJson);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          setClientError('Quy tắc mở rộng (extendedRules) phải là một JSON object hợp lệ (ví dụ: {}).');
          return;
        }
        parsedExtendedRules = parsed as Record<string, unknown>;
      } catch {
        setClientError('Quy tắc mở rộng (extendedRules) không đúng cú pháp JSON.');
        return;
      }
    }

    const sharedFields: UpdateEnrollmentPolicyRequest = {
      name: trimmedName,
      minCredits,
      maxCredits,
      gpaBonusThreshold,
      maxCreditsWithBonus,
      enforceCreditLimit: formState.enforceCreditLimit,
      blockOnTuitionDebt: formState.blockOnTuitionDebt,
      maxAllowedDebt,
      enforcePrerequisite: formState.enforcePrerequisite,
      minPassingGrade: formState.minPassingGrade,
      allowConcurrentForRetake: formState.allowConcurrentForRetake,
      allowImprovePassedCourse: formState.allowImprovePassedCourse,
      maxGradeToImprove: formState.maxGradeToImprove,
      maxImproveAttempts,
      countRetakeInCreditLimit: formState.countRetakeInCreditLimit,
      strictNoOverlap: formState.strictNoOverlap,
      allowBufferGapPeriods,
      extendedRules: parsedExtendedRules,
    };

    setSubmittingPolicy(true);
    try {
      if (editingPolicyId) {
        const updated = await api.updatePolicy(editingPolicyId, sharedFields);
        setPolicySuccess(`Đã cập nhật quy chế ${updated.policyCode} (phiên bản ${updated.version}).`);
        setFormState(policyToFormState(updated));
      } else {
        const createPayload: CreateEnrollmentPolicyRequest = {
          termId: term.id,
          policyCode: trimmedCode.toUpperCase(),
          ...sharedFields,
        };
        const created = await api.createPolicy(createPayload);
        setPolicySuccess(`Đã tạo quy chế mới ${created.policyCode}.`);
        setFormState(buildEmptyPolicyForm());
      }
      await onPoliciesUpdated();
    } catch (err) {
      setPolicyError(err);
    } finally {
      setSubmittingPolicy(false);
    }
  };

  const handleActivatePolicy = async (policy: EnrollmentPolicyResponse) => {
    setActivatingId(policy.id);
    setPolicyError(null);
    setPolicySuccess(null);
    try {
      const activated = await api.activatePolicy(policy.id);
      setPolicySuccess(`Đã kích hoạt quy chế ${activated.policyCode} cho học kỳ ${term.code}.`);
      await onPoliciesUpdated();
    } catch (err) {
      setPolicyError(err);
    } finally {
      setActivatingId(null);
    }
  };

  const handleExportSnapshot = async () => {
    setExportingSnapshot(true);
    setSnapshotError(null);
    try {
      const exported = await api.exportPolicySnapshot(term.id);
      onSnapshotUpdated(exported);
    } catch (err) {
      setSnapshotError(err);
    } finally {
      setExportingSnapshot(false);
    }
  };

  const handleSimulate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSimError(null);
    if (!simStudentId || !simSectionId) {
      return;
    }
    const candidateSectionId = Number.parseInt(simSectionId, 10);
    if (!Number.isFinite(candidateSectionId)) {
      return;
    }

    setSimulating(true);
    try {
      const evaluatedAtIso = toIsoStringOrNull(simEvaluatedAt);
      const response = await api.simulatePolicy({
        termId: term.id,
        studentId: simStudentId,
        candidateSectionId,
        action: simAction,
        failFast: simFailFast,
        ...(evaluatedAtIso ? { evaluatedAt: evaluatedAtIso } : {}),
      });
      setSimResult(response);
    } catch (err) {
      setSimError(err);
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div className="admin-enroll-split">
      {/* 1. Danh sách quy chế học kỳ */}
      <section className="ledger-panel">
        <div className="ledger-panel-header">
          <div>
            <h2>Danh sách quy chế học kỳ {term.code}</h2>
            <p className="page-subtitle">
              Quản lý giới hạn tín chỉ, ngưỡng nợ học phí, điều kiện tiên quyết và kích hoạt quy chế chính thức.
            </p>
          </div>
          {editingPolicyId ? (
            <button type="button" className="btn btn-sm" onClick={handleResetToCreate}>
              Tạo quy chế mới
            </button>
          ) : null}
        </div>

        <ProblemAlert error={policyError} onDismiss={() => setPolicyError(null)} />
        {policySuccess ? (
          <div className="notice-banner" style={{ marginBottom: 'var(--space-3)' }}>
            {policySuccess}
          </div>
        ) : null}

        {policies.length === 0 ? (
          <div className="admin-enroll-empty">
            <p style={{ margin: 0 }}>Học kỳ {term.code} chưa có quy chế đăng ký nào.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Mã quy chế</th>
                  <th>Tên quy chế</th>
                  <th>Giới hạn TC</th>
                  <th>Công nợ tối đa</th>
                  <th>Điểm đạt / Cải thiện</th>
                  <th>Phiên bản</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {policies.map((policy) => (
                  <tr
                    key={policy.id}
                    className={policy.active ? 'admin-enroll-row-active' : undefined}
                  >
                    <td className="mono">{policy.policyCode}</td>
                    <td>{policy.name}</td>
                    <td className="tabular-nums">
                      {policy.minCredits}–{policy.maxCredits} TC
                      {policy.gpaBonusThreshold !== null && policy.maxCreditsWithBonus !== null
                        ? ` (GPA ≥ ${policy.gpaBonusThreshold}: ${policy.maxCreditsWithBonus} TC)`
                        : ''}
                    </td>
                    <td className="tabular-nums">
                      {policy.blockOnTuitionDebt
                        ? formatCurrencyVnd(policy.maxAllowedDebt)
                        : 'Không chặn nợ'}
                    </td>
                    <td className="mono">
                      Đạt ≥ {policy.minPassingGrade} · Cải thiện ≤ {policy.maxGradeToImprove}
                    </td>
                    <td className="mono tabular-nums">v{policy.version}</td>
                    <td>
                      {policy.active ? (
                        <StatusBadge label="Đang kích hoạt" tone="confirmed" />
                      ) : (
                        <StatusBadge label="Chưa kích hoạt" tone="neutral" />
                      )}
                    </td>
                    <td>
                      <div className="admin-enroll-table-actions">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => handleStartEdit(policy)}
                        >
                          Chỉnh sửa
                        </button>
                        {!policy.active ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={activatingId === policy.id}
                            onClick={() => void handleActivatePolicy(policy)}
                          >
                            {activatingId === policy.id ? 'Đang kích hoạt...' : 'Kích hoạt'}
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2. Form Tạo / Sửa quy chế */}
      <section className="ledger-panel">
        <div className="ledger-panel-header">
          <div>
            <h3>{editingPolicyId ? 'Cập nhật quy chế đăng ký' : 'Tạo quy chế đăng ký mới'}</h3>
            <p className="page-subtitle">
              {editingPolicyId
                ? `Đang chỉnh sửa quy chế ${formState.policyCode}`
                : `Thiết lập quy chế mới cho học kỳ ${term.code}`}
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

        <form onSubmit={(e) => void handleSavePolicy(e)} className="admin-enroll-stack">
          <div className="admin-enroll-form-grid">
            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-code`}>
                Mã quy chế
              </label>
              <input
                id={`${formIdPrefix}-code`}
                className="input mono"
                type="text"
                maxLength={64}
                disabled={Boolean(editingPolicyId)}
                value={formState.policyCode}
                onChange={(e) => setFormState((prev) => ({ ...prev, policyCode: e.target.value }))}
                placeholder="VD: POL_2026_1"
                required={!editingPolicyId}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-name`}>
                Tên quy chế
              </label>
              <input
                id={`${formIdPrefix}-name`}
                className="input"
                type="text"
                maxLength={255}
                value={formState.name}
                onChange={(e) => setFormState((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Quy chế đăng ký tín chỉ chính quy"
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-min-credits`}>
                Tín chỉ tối thiểu
              </label>
              <input
                id={`${formIdPrefix}-min-credits`}
                className="input tabular-nums"
                type="number"
                min={0}
                value={formState.minCredits}
                onChange={(e) => setFormState((prev) => ({ ...prev, minCredits: e.target.value }))}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-max-credits`}>
                Tín chỉ tối đa
              </label>
              <input
                id={`${formIdPrefix}-max-credits`}
                className="input tabular-nums"
                type="number"
                min={0}
                value={formState.maxCredits}
                onChange={(e) => setFormState((prev) => ({ ...prev, maxCredits: e.target.value }))}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-gpa-bonus`}>
                Ngưỡng GPA thưởng TC (0–4)
              </label>
              <input
                id={`${formIdPrefix}-gpa-bonus`}
                className="input tabular-nums"
                type="number"
                step="0.01"
                min={0}
                max={4}
                value={formState.gpaBonusThreshold}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, gpaBonusThreshold: e.target.value }))
                }
                placeholder="Để trống nếu không áp dụng"
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-max-bonus`}>
                Tín chỉ tối đa khi đạt GPA thưởng
              </label>
              <input
                id={`${formIdPrefix}-max-bonus`}
                className="input tabular-nums"
                type="number"
                min={0}
                value={formState.maxCreditsWithBonus}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, maxCreditsWithBonus: e.target.value }))
                }
                placeholder="Để trống nếu không áp dụng"
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-max-debt`}>
                Hạn mức công nợ tối đa (VNĐ)
              </label>
              <input
                id={`${formIdPrefix}-max-debt`}
                className="input tabular-nums"
                type="number"
                min={0}
                step="1000"
                value={formState.maxAllowedDebt}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, maxAllowedDebt: e.target.value }))
                }
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-min-grade`}>
                Điểm đạt tối thiểu
              </label>
              <select
                id={`${formIdPrefix}-min-grade`}
                className="select"
                value={formState.minPassingGrade}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, minPassingGrade: e.target.value }))
                }
              >
                {PASSING_LETTER_GRADES.map((grade) => (
                  <option key={grade} value={grade}>
                    {grade}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-improve-grade`}>
                Điểm tối đa được học cải thiện
              </label>
              <select
                id={`${formIdPrefix}-improve-grade`}
                className="select"
                value={formState.maxGradeToImprove}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, maxGradeToImprove: e.target.value }))
                }
              >
                {PASSING_LETTER_GRADES.map((grade) => (
                  <option key={grade} value={grade}>
                    {grade}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-improve-attempts`}>
                Số lần học cải thiện tối đa
              </label>
              <input
                id={`${formIdPrefix}-improve-attempts`}
                className="input tabular-nums"
                type="number"
                min={0}
                value={formState.maxImproveAttempts}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, maxImproveAttempts: e.target.value }))
                }
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-buffer-gap`}>
                Khoảng đệm tiết nghỉ (0–4)
              </label>
              <input
                id={`${formIdPrefix}-buffer-gap`}
                className="input tabular-nums"
                type="number"
                min={0}
                max={4}
                value={formState.allowBufferGapPeriods}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, allowBufferGapPeriods: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="admin-enroll-checkbox-grid">
            <label className="admin-enroll-checkbox-item">
              <input
                type="checkbox"
                checked={formState.enforceCreditLimit}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, enforceCreditLimit: e.target.checked }))
                }
              />
              <span>Kiểm soát giới hạn tín chỉ</span>
            </label>

            <label className="admin-enroll-checkbox-item">
              <input
                type="checkbox"
                checked={formState.blockOnTuitionDebt}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, blockOnTuitionDebt: e.target.checked }))
                }
              />
              <span>Chặn đăng ký khi vượt nợ học phí</span>
            </label>

            <label className="admin-enroll-checkbox-item">
              <input
                type="checkbox"
                checked={formState.enforcePrerequisite}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, enforcePrerequisite: e.target.checked }))
                }
              />
              <span>Kiểm tra môn tiên quyết / học trước</span>
            </label>

            <label className="admin-enroll-checkbox-item">
              <input
                type="checkbox"
                checked={formState.allowConcurrentForRetake}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    allowConcurrentForRetake: e.target.checked,
                  }))
                }
              />
              <span>Cho phép học song hành khi học lại</span>
            </label>

            <label className="admin-enroll-checkbox-item">
              <input
                type="checkbox"
                checked={formState.allowImprovePassedCourse}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    allowImprovePassedCourse: e.target.checked,
                  }))
                }
              />
              <span>Cho phép đăng ký học cải thiện</span>
            </label>

            <label className="admin-enroll-checkbox-item">
              <input
                type="checkbox"
                checked={formState.countRetakeInCreditLimit}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    countRetakeInCreditLimit: e.target.checked,
                  }))
                }
              />
              <span>Tính môn học lại vào tổng tín chỉ</span>
            </label>

            <label className="admin-enroll-checkbox-item">
              <input
                type="checkbox"
                checked={formState.strictNoOverlap}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, strictNoOverlap: e.target.checked }))
                }
              />
              <span>Cấm tuyệt đối trùng lịch học</span>
            </label>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor={`${formIdPrefix}-extended-rules`}>
              Quy tắc mở rộng (JSON object tùy chọn — extendedRules)
            </label>
            <textarea
              id={`${formIdPrefix}-extended-rules`}
              className="textarea mono"
              rows={4}
              value={formState.extendedRulesText}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, extendedRulesText: e.target.value }))
              }
              placeholder='{"exemptTuitionCohorts": ["K26"]}'
            />
          </div>

          <div className="admin-enroll-form-actions">
            <button type="submit" className="btn btn-primary" disabled={submittingPolicy}>
              {submittingPolicy
                ? 'Đang lưu...'
                : editingPolicyId
                  ? 'Lưu thay đổi quy chế'
                  : 'Tạo quy chế mới'}
            </button>
            {editingPolicyId ? (
              <button type="button" className="btn" onClick={handleResetToCreate}>
                Hủy chỉnh sửa
              </button>
            ) : null}
          </div>
        </form>
      </section>

      {/* 3. Policy Snapshot Panel */}
      <section className="ledger-panel">
        <div className="ledger-panel-header">
          <div>
            <h3>Snapshot quy chế cho Hot Path</h3>
            <p className="page-subtitle">
              Xuất bản chụp bất biến (kèm SHA-256) của quy chế đang kích hoạt và các đợt đăng ký để nạp vào cụm Rust.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={exportingSnapshot}
            onClick={() => void handleExportSnapshot()}
          >
            {exportingSnapshot ? 'Đang xuất snapshot...' : 'Xuất Snapshot quy chế'}
          </button>
        </div>

        <ProblemAlert error={snapshotError} onDismiss={() => setSnapshotError(null)} />

        {!snapshot ? (
          <div className="admin-enroll-empty">
            <p style={{ margin: 0 }}>
              Chưa có bản snapshot quy chế nào được xuất cho học kỳ này.
            </p>
          </div>
        ) : (
          <div>
            <div className="admin-enroll-kv-grid">
              <div className="admin-enroll-kv">
                <span className="admin-enroll-kv-label">Snapshot ID</span>
                <span className="admin-enroll-kv-value mono">{snapshot.snapshotId}</span>
              </div>
              <div className="admin-enroll-kv">
                <span className="admin-enroll-kv-label">Phiên bản Snapshot</span>
                <span className="admin-enroll-kv-value mono tabular-nums">
                  v{snapshot.snapshotVersion}
                </span>
              </div>
              <div className="admin-enroll-kv">
                <span className="admin-enroll-kv-label">Checksum SHA-256</span>
                <span className="admin-enroll-kv-value mono">{snapshot.checksumSha256}</span>
              </div>
              <div className="admin-enroll-kv">
                <span className="admin-enroll-kv-label">Người xuất</span>
                <span className="admin-enroll-kv-value mono">{snapshot.exportedBy}</span>
              </div>
              <div className="admin-enroll-kv">
                <span className="admin-enroll-kv-label">Thời điểm xuất</span>
                <span className="admin-enroll-kv-value tabular-nums">
                  {formatDateTimeVi(snapshot.exportedAt)}
                </span>
              </div>
            </div>

            <div className="admin-enroll-form-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowSnapshotPayload((prev) => !prev)}
              >
                {showSnapshotPayload ? 'Thu gọn JSON Snapshot' : 'Xem JSON Snapshot'}
              </button>
            </div>

            {showSnapshotPayload ? (
              <pre className="admin-enroll-json-box">
                {JSON.stringify(snapshot.payload, null, 2)}
              </pre>
            ) : null}
          </div>
        )}
      </section>

      {/* 4. Policy Simulator */}
      <section className="ledger-panel">
        <div className="ledger-panel-header">
          <div>
            <h3>Mô phỏng đánh giá quy chế (Policy Simulator)</h3>
            <p className="page-subtitle">
              Kiểm thử trước xem một sinh viên có đủ điều kiện đăng ký lớp học phần theo quy chế đang kích hoạt hay không.
            </p>
          </div>
        </div>

        <ProblemAlert error={simError} onDismiss={() => setSimError(null)} />

        <form onSubmit={(e) => void handleSimulate(e)} className="admin-enroll-stack">
          <div className="admin-enroll-form-grid">
            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-sim-student`}>
                Sinh viên kiểm thử
              </label>
              <select
                id={`${formIdPrefix}-sim-student`}
                className="select"
                value={simStudentId}
                onChange={(e) => setSimStudentId(e.target.value)}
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

            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-sim-section`}>
                Lớp học phần dự kiến
              </label>
              <select
                id={`${formIdPrefix}-sim-section`}
                className="select"
                value={simSectionId}
                onChange={(e) => setSimSectionId(e.target.value)}
                required
              >
                {sections.length === 0 ? (
                  <option value="">Học kỳ chưa có lớp học phần</option>
                ) : null}
                {sections.map((section) => (
                  <option key={section.id} value={String(section.id)}>
                    {section.sectionCode} — {section.courseCode} {section.courseName} ({section.credits} TC)
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-sim-action`}>
                Loại thao tác
              </label>
              <select
                id={`${formIdPrefix}-sim-action`}
                className="select"
                value={simAction}
                onChange={(e) => setSimAction(e.target.value as SimulationAction)}
              >
                {SIMULATION_ACTIONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={`${formIdPrefix}-sim-eval-at`}>
                Thời điểm giả lập (tùy chọn)
              </label>
              <input
                id={`${formIdPrefix}-sim-eval-at`}
                className="input"
                type="datetime-local"
                value={simEvaluatedAt}
                onChange={(e) => setSimEvaluatedAt(e.target.value)}
              />
            </div>
          </div>

          <label className="admin-enroll-checkbox-item">
            <input
              type="checkbox"
              checked={simFailFast}
              onChange={(e) => setSimFailFast(e.target.checked)}
            />
            <span>Dừng ngay tại lỗi đầu tiên (failFast)</span>
          </label>

          <div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={simulating || !simStudentId || !simSectionId}
            >
              {simulating ? 'Đang mô phỏng...' : 'Chạy mô phỏng quy chế'}
            </button>
          </div>
        </form>

        {simResult ? (
          <div className="admin-enroll-stack" style={{ marginTop: 'var(--space-4)' }}>
            <div className="admin-enroll-kpi-row">
              <div className="admin-enroll-kpi-box">
                <span className="admin-enroll-kpi-label">Kết luận mô phỏng</span>
                <div>
                  {simResult.allowed ? (
                    <StatusBadge label="Đủ điều kiện" tone="confirmed" />
                  ) : (
                    <StatusBadge label="Không đủ điều kiện" tone="danger" />
                  )}
                </div>
              </div>
              <div className="admin-enroll-kpi-box">
                <span className="admin-enroll-kpi-label">Quy chế áp dụng</span>
                <span className="admin-enroll-kpi-value mono" style={{ fontSize: '1rem' }}>
                  {simResult.policyCode}
                </span>
              </div>
              <div className="admin-enroll-kpi-box">
                <span className="admin-enroll-kpi-label">Tín chỉ hiện tại / Dự kiến</span>
                <span className="admin-enroll-kpi-value tabular-nums">
                  {simResult.currentConfirmedCredits} → {simResult.projectedCredits} TC
                </span>
              </div>
              <div className="admin-enroll-kpi-box">
                <span className="admin-enroll-kpi-label">Trần tín chỉ hiệu lực</span>
                <span className="admin-enroll-kpi-value tabular-nums">
                  {simResult.effectiveMaxCredits} TC
                </span>
              </div>
            </div>

            {simResult.violations.length > 0 ? (
              <div className="table-scroll">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th>Mã quy tắc (ruleCode)</th>
                      <th>Mã lý do (reasonCode)</th>
                      <th>Mô tả chi tiết</th>
                    </tr>
                  </thead>
                  <tbody>
                    {simResult.violations.map((v, index) => (
                      <tr key={`${v.ruleCode}-${v.reasonCode}-${index}`}>
                        <td className="mono">{v.ruleCode}</td>
                        <td className="mono">
                          <StatusBadge label={v.reasonCode} tone="danger" mono />
                        </td>
                        <td>{v.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="notice-banner" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CheckCircleIcon />
                <span>Không phát hiện vi phạm quy chế nào đối với sinh viên và lớp học phần đã chọn.</span>
              </div>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
