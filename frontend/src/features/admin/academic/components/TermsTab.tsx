import { useMemo, useState, type FormEvent } from 'react';
import {
  createAcademicTerm,
  transitionAcademicTermStatus,
} from '@/features/admin/academic/academicApi';
import {
  ALLOWED_TERM_TRANSITIONS,
  getAcademicProblemTitle,
  getTermStatusTone,
  getTermTransitionActionLabel,
} from '@/features/admin/academic/academicHelpers';
import type { ApiClient } from '@/shared/api/useApiClient';
import { formatDateVi, translateTermStatus } from '@/shared/lib/formatters';
import type { AcademicTermResponse, AcademicTermStatus } from '@/shared/lib/types';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';

interface TermsTabProps {
  api: ApiClient;
  terms: readonly AcademicTermResponse[];
  onTermCreated: (created: AcademicTermResponse) => void;
  onTermUpdated: (updated: AcademicTermResponse) => void;
}

const ALL_TERM_STATUSES: readonly AcademicTermStatus[] = [
  'PLANNING',
  'SURVEY_OPEN',
  'SURVEY_CLOSED',
  'SECTION_FINALIZED',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'COMPLETED',
];

export function TermsTab({ api, terms, onTermCreated, onTermUpdated }: TermsTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [formValidationError, setFormValidationError] = useState<string | null>(null);
  const [submittingCreate, setSubmittingCreate] = useState(false);
  const [transitioningTermId, setTransitioningTermId] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<unknown>(null);

  const filteredTerms = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return terms.filter((term) => {
      if (statusFilter !== 'ALL' && term.status !== statusFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        term.code.toLowerCase().includes(query) ||
        term.name.toLowerCase().includes(query)
      );
    });
  }, [terms, searchQuery, statusFilter]);

  async function handleCreateTerm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormValidationError(null);
    setMutationError(null);

    const trimmedCode = code.trim();
    const trimmedName = name.trim();
    if (!trimmedCode || !trimmedName || !startDate || !endDate) {
      setFormValidationError('Vui lòng nhập đầy đủ mã học kỳ, tên học kỳ, ngày bắt đầu và ngày kết thúc.');
      return;
    }

    if (endDate <= startDate) {
      setFormValidationError('Ngày kết thúc phải sau ngày bắt đầu.');
      return;
    }

    setSubmittingCreate(true);
    try {
      const created = await createAcademicTerm(api, {
        code: trimmedCode,
        name: trimmedName,
        startDate,
        endDate,
      });
      onTermCreated(created);
      setCode('');
      setName('');
      setStartDate('');
      setEndDate('');
      setShowCreateForm(false);
    } catch (error) {
      setMutationError(error);
    } finally {
      setSubmittingCreate(false);
    }
  }

  async function handleTransitionStatus(termId: string, targetStatus: AcademicTermStatus) {
    setMutationError(null);
    setTransitioningTermId(termId);
    try {
      const updated = await transitionAcademicTermStatus(api, termId, { targetStatus });
      onTermUpdated(updated);
    } catch (error) {
      setMutationError(error);
    } finally {
      setTransitioningTermId(null);
    }
  }

  return (
    <section className="ledger-panel" aria-labelledby="terms-tab-heading">
      <div className="ledger-panel-header">
        <div>
          <h2 id="terms-tab-heading">Danh mục học kỳ &amp; vòng đời mở cổng</h2>
          <p className="page-subtitle">
            Khởi tạo học kỳ mới và điều phối chuyển trạng thái theo đúng luồng nghiệp vụ đào tạo.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setShowCreateForm((prev) => !prev);
            setFormValidationError(null);
            setMutationError(null);
          }}
        >
          {showCreateForm ? 'Đóng biểu mẫu' : 'Tạo học kỳ mới'}
        </button>
      </div>

      {mutationError ? (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <ProblemAlert
            error={mutationError}
            title={getAcademicProblemTitle(mutationError)}
            onDismiss={() => setMutationError(null)}
          />
        </div>
      ) : null}

      {showCreateForm ? (
        <form className="admin-academic-form-panel" onSubmit={(e) => void handleCreateTerm(e)} noValidate>
          <h3>Tạo học kỳ mới</h3>

          {formValidationError ? (
            <div className="admin-academic-inline-error" role="alert">
              {formValidationError}
            </div>
          ) : null}

          <div className="admin-academic-form-grid">
            <div className="field-group">
              <label className="field-label" htmlFor="term-code-input">
                Mã học kỳ
              </label>
              <input
                id="term-code-input"
                type="text"
                className="input mono"
                maxLength={32}
                placeholder="VD: 2026-2"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="term-name-input">
                Tên học kỳ
              </label>
              <input
                id="term-name-input"
                type="text"
                className="input"
                maxLength={150}
                placeholder="VD: Học kỳ 2 năm 2026–2027"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="term-start-date">
                Ngày bắt đầu
              </label>
              <input
                id="term-start-date"
                type="date"
                className="input tabular-nums"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="term-end-date">
                Ngày kết thúc
              </label>
              <input
                id="term-end-date"
                type="date"
                className="input tabular-nums"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <div className="admin-academic-form-actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                setShowCreateForm(false);
                setFormValidationError(null);
              }}
              disabled={submittingCreate}
            >
              Hủy
            </button>
            <button type="submit" className="btn btn-primary" disabled={submittingCreate}>
              {submittingCreate ? 'Đang tạo học kỳ...' : 'Lưu học kỳ'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="admin-academic-toolbar">
        <div className="admin-academic-filter-controls">
          <div className="field-group admin-academic-search-field">
            <label className="field-label" htmlFor="terms-search-input">
              Tìm kiếm học kỳ
            </label>
            <input
              id="terms-search-input"
              type="search"
              className="input"
              placeholder="Nhập mã học kỳ hoặc tên học kỳ..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="terms-status-filter">
              Lọc theo trạng thái
            </label>
            <select
              id="terms-status-filter"
              className="select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">Tất cả trạng thái</option>
              {ALL_TERM_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {translateTermStatus(status)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <span className="text-muted tabular-nums">
          Hiển thị {filteredTerms.length} / {terms.length} học kỳ
        </span>
      </div>

      {filteredTerms.length === 0 ? (
        <div className="admin-academic-empty-state">
          <p style={{ margin: 0 }}>Chưa có học kỳ nào khớp với điều kiện tìm kiếm hiện tại.</p>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Mã học kỳ</th>
                <th>Tên học kỳ</th>
                <th>Thời gian áp dụng</th>
                <th>Trạng thái</th>
                <th>Chuyển trạng thái hợp lệ</th>
              </tr>
            </thead>
            <tbody>
              {filteredTerms.map((term) => {
                const allowedTargets = ALLOWED_TERM_TRANSITIONS[term.status] ?? [];
                const isRowBusy = transitioningTermId === term.id;
                return (
                  <tr key={term.id}>
                    <td className="mono">{term.code}</td>
                    <td>{term.name}</td>
                    <td className="tabular-nums">
                      {formatDateVi(term.startDate)} – {formatDateVi(term.endDate)}
                    </td>
                    <td>
                      <StatusBadge
                        label={translateTermStatus(term.status)}
                        tone={getTermStatusTone(term.status)}
                      />
                    </td>
                    <td>
                      {allowedTargets.length === 0 ? (
                        <span className="text-muted">Đã hoàn tất vòng đời</span>
                      ) : (
                        <div className="admin-academic-transition-group">
                          {allowedTargets.map((targetStatus) => (
                            <button
                              key={targetStatus}
                              type="button"
                              className="btn btn-sm"
                              disabled={isRowBusy}
                              onClick={() => void handleTransitionStatus(term.id, targetStatus)}
                            >
                              {getTermTransitionActionLabel(targetStatus)}
                            </button>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
