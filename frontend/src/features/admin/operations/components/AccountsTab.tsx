import { useCallback, useMemo, useState, type FormEvent } from 'react';
import type { ApiClient } from '@/shared/api/useApiClient';
import {
  formatCurrencyVnd,
  translateLecturerStatus,
  translateStudentStatus,
} from '@/shared/lib/formatters';
import type {
  AcademicTermResponse,
  CourseResponse,
  LecturerStatus,
  StudentAcademicStatus,
} from '@/shared/lib/types';
import { AwardIcon, RefreshCwIcon, UsersIcon } from '@/shared/ui/icons';
import { LoadingFallback } from '@/shared/ui/LoadingFallback';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import {
  createAdminLecturer,
  createAdminStudent,
  fetchAdminLecturerDetail,
  fetchAdminStudentDetail,
  fetchAdminStudentResults,
  recordAdminStudentResult,
  updateAdminLecturerStatus,
  updateAdminStudentFinancial,
  updateAdminStudentStatus,
  type LecturerProfileResponse,
  type LetterGrade,
  type StudentCourseResultResponse,
  type StudentProfileResponse,
} from '../operationsApi';
import {
  getLecturerStatusTone,
  getStudentStatusTone,
  LECTURER_STATUSES,
  LETTER_GRADES,
  STUDENT_STATUSES,
} from '../operationsHelpers';

interface AccountsTabProps {
  api: ApiClient;
  selectedTerm: AcademicTermResponse | null;
  terms: AcademicTermResponse[];
  courses: CourseResponse[];
  students: StudentProfileResponse[];
  lecturers: LecturerProfileResponse[];
  onStudentsChanged: () => Promise<void>;
  onLecturersChanged: () => Promise<void>;
}

type AccountSubTab = 'students' | 'lecturers';

export function AccountsTab({
  api,
  selectedTerm,
  terms,
  courses,
  students,
  lecturers,
  onStudentsChanged,
  onLecturersChanged,
}: AccountsTabProps) {
  const [subTab, setSubTab] = useState<AccountSubTab>('students');

  // Shared tab feedback
  const [actionError, setActionError] = useState<unknown>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Student filters & create form
  const [studentSearch, setStudentSearch] = useState('');
  const [studentStatusFilter, setStudentStatusFilter] = useState<'ALL' | StudentAcademicStatus>(
    'ALL',
  );
  const [showCreateStudent, setShowCreateStudent] = useState(false);
  const [newStudentCode, setNewStudentCode] = useState('');
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentEmail, setNewStudentEmail] = useState('');
  const [newStudentCohort, setNewStudentCohort] = useState('K2026');
  const [newStudentFaculty, setNewStudentFaculty] = useState('FIT');
  const [newStudentMajor, setNewStudentMajor] = useState('SE');
  const [newStudentDebt, setNewStudentDebt] = useState('0');
  const [newStudentExempt, setNewStudentExempt] = useState(false);
  const [newStudentPassword, setNewStudentPassword] = useState('');
  const [studentFormError, setStudentFormError] = useState<string | null>(null);
  const [creatingStudent, setCreatingStudent] = useState(false);

  // Student inspector state
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<StudentProfileResponse | null>(null);
  const [studentResults, setStudentResults] = useState<StudentCourseResultResponse[]>([]);
  const [studentDetailLoading, setStudentDetailLoading] = useState(false);

  // Student financial editor
  const [editTuitionDebt, setEditTuitionDebt] = useState('0');
  const [editTuitionExempt, setEditTuitionExempt] = useState(false);
  const [editEnrollmentBlocked, setEditEnrollmentBlocked] = useState(false);
  const [savingFinancial, setSavingFinancial] = useState(false);

  // Student academic status editor
  const [editStudentStatus, setEditStudentStatus] = useState<StudentAcademicStatus>('ACTIVE');
  const [savingStudentStatus, setSavingStudentStatus] = useState(false);

  // Record course result form
  const [resultCourseId, setResultCourseId] = useState('');
  const [resultTermId, setResultTermId] = useState('');
  const [resultNumericScore, setResultNumericScore] = useState('');
  const [resultLetterGrade, setResultLetterGrade] = useState<LetterGrade>('A');
  const [resultFormError, setResultFormError] = useState<string | null>(null);
  const [savingResult, setSavingResult] = useState(false);

  // Lecturer filters & create form
  const [lecturerSearch, setLecturerSearch] = useState('');
  const [lecturerStatusFilter, setLecturerStatusFilter] = useState<'ALL' | LecturerStatus>('ALL');
  const [showCreateLecturer, setShowCreateLecturer] = useState(false);
  const [newLecturerCode, setNewLecturerCode] = useState('');
  const [newLecturerName, setNewLecturerName] = useState('');
  const [newLecturerEmail, setNewLecturerEmail] = useState('');
  const [newLecturerDept, setNewLecturerDept] = useState('FIT');
  const [newLecturerTitle, setNewLecturerTitle] = useState('');
  const [newLecturerPassword, setNewLecturerPassword] = useState('');
  const [lecturerFormError, setLecturerFormError] = useState<string | null>(null);
  const [creatingLecturer, setCreatingLecturer] = useState(false);

  // Lecturer inspector state
  const [selectedLecturerId, setSelectedLecturerId] = useState<string | null>(null);
  const [selectedLecturer, setSelectedLecturer] = useState<LecturerProfileResponse | null>(null);
  const [lecturerDetailLoading, setLecturerDetailLoading] = useState(false);
  const [editLecturerStatus, setEditLecturerStatus] = useState<LecturerStatus>('ACTIVE');
  const [savingLecturerStatus, setSavingLecturerStatus] = useState(false);

  const termMap = useMemo(() => {
    const map = new Map<string, AcademicTermResponse>();
    for (const term of terms) {
      map.set(term.id, term);
    }
    return map;
  }, [terms]);

  const isRegistrationOpen = selectedTerm?.status === 'REGISTRATION_OPEN';

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students.filter((student) => {
      if (studentStatusFilter !== 'ALL' && student.academicStatus !== studentStatusFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        student.studentCode.toLowerCase().includes(q) ||
        student.fullName.toLowerCase().includes(q) ||
        student.email.toLowerCase().includes(q) ||
        student.cohortCode.toLowerCase().includes(q) ||
        student.majorCode.toLowerCase().includes(q)
      );
    });
  }, [students, studentStatusFilter, studentSearch]);

  const filteredLecturers = useMemo(() => {
    const q = lecturerSearch.trim().toLowerCase();
    return lecturers.filter((lecturer) => {
      if (lecturerStatusFilter !== 'ALL' && lecturer.status !== lecturerStatusFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        lecturer.lecturerCode.toLowerCase().includes(q) ||
        lecturer.fullName.toLowerCase().includes(q) ||
        lecturer.email.toLowerCase().includes(q) ||
        lecturer.departmentCode.toLowerCase().includes(q)
      );
    });
  }, [lecturers, lecturerStatusFilter, lecturerSearch]);

  const syncStudentEditors = useCallback(
    (profile: StudentProfileResponse) => {
      setSelectedStudent(profile);
      setEditTuitionDebt(String(profile.tuitionDebt));
      setEditTuitionExempt(profile.tuitionExempt);
      setEditEnrollmentBlocked(profile.enrollmentBlocked);
      setEditStudentStatus(profile.academicStatus);
      setResultCourseId((prev) => prev || courses[0]?.id || '');
      setResultTermId((prev) => prev || selectedTerm?.id || terms[0]?.id || '');
    },
    [courses, selectedTerm?.id, terms],
  );

  const loadStudentInspector = useCallback(
    async (studentId: string) => {
      setSelectedStudentId(studentId);
      setStudentDetailLoading(true);
      setActionError(null);
      try {
        const [profile, results] = await Promise.all([
          fetchAdminStudentDetail(api, studentId),
          fetchAdminStudentResults(api, studentId),
        ]);
        syncStudentEditors(profile);
        setStudentResults(results);
      } catch (error) {
        setActionError(error);
      } finally {
        setStudentDetailLoading(false);
      }
    },
    [api, syncStudentEditors],
  );

  const loadLecturerInspector = useCallback(
    async (lecturerId: string) => {
      setSelectedLecturerId(lecturerId);
      setLecturerDetailLoading(true);
      setActionError(null);
      try {
        const profile = await fetchAdminLecturerDetail(api, lecturerId);
        setSelectedLecturer(profile);
        setEditLecturerStatus(profile.status);
      } catch (error) {
        setActionError(error);
      } finally {
        setLecturerDetailLoading(false);
      }
    },
    [api],
  );

  const handleCreateStudent = async (event: FormEvent) => {
    event.preventDefault();
    setStudentFormError(null);
    setActionError(null);
    setActionNotice(null);

    const parsedDebt = Number(newStudentDebt || '0');
    if (
      !newStudentCode.trim() ||
      !newStudentName.trim() ||
      !newStudentEmail.trim() ||
      !newStudentCohort.trim() ||
      !newStudentFaculty.trim() ||
      !newStudentMajor.trim()
    ) {
      setStudentFormError('Vui lòng nhập đầy đủ mã SV, họ tên, email, khóa, khoa và ngành.');
      return;
    }
    if (!Number.isFinite(parsedDebt) || parsedDebt < 0) {
      setStudentFormError('Công nợ học phí ban đầu phải lớn hơn hoặc bằng 0.');
      return;
    }
    if (newStudentPassword.length < 8) {
      setStudentFormError('Mật khẩu khởi tạo phải có tối thiểu 8 ký tự.');
      return;
    }

    setCreatingStudent(true);
    try {
      const created = await createAdminStudent(api, {
        studentCode: newStudentCode.trim(),
        fullName: newStudentName.trim(),
        email: newStudentEmail.trim(),
        cohortCode: newStudentCohort.trim(),
        facultyCode: newStudentFaculty.trim(),
        majorCode: newStudentMajor.trim(),
        initialTuitionDebt: parsedDebt,
        tuitionExempt: newStudentExempt,
        initialPassword: newStudentPassword,
      });
      setActionNotice(`Đã cấp tài khoản sinh viên ${created.studentCode} (${created.fullName}).`);
      setShowCreateStudent(false);
      setNewStudentCode('');
      setNewStudentName('');
      setNewStudentEmail('');
      setNewStudentDebt('0');
      setNewStudentExempt(false);
      setNewStudentPassword('');
      await onStudentsChanged();
      await loadStudentInspector(created.id);
    } catch (error) {
      setActionError(error);
    } finally {
      setCreatingStudent(false);
    }
  };

  const handleSaveStudentFinancial = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedStudent) {
      return;
    }
    setActionError(null);
    setActionNotice(null);

    const parsedDebt = Number(editTuitionDebt);
    if (!Number.isFinite(parsedDebt) || parsedDebt < 0) {
      setActionError(new Error('Công nợ học phí phải là số không âm.'));
      return;
    }

    setSavingFinancial(true);
    try {
      const updated = await updateAdminStudentFinancial(api, selectedStudent.id, {
        tuitionDebt: parsedDebt,
        tuitionExempt: editTuitionExempt,
        enrollmentBlocked: editEnrollmentBlocked,
      });
      syncStudentEditors(updated);
      setActionNotice(`Đã cập nhật tình trạng tài chính cho sinh viên ${updated.studentCode}.`);
      await onStudentsChanged();
    } catch (error) {
      setActionError(error);
    } finally {
      setSavingFinancial(false);
    }
  };

  const handleSaveStudentStatus = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedStudent) {
      return;
    }
    setActionError(null);
    setActionNotice(null);
    setSavingStudentStatus(true);

    try {
      const updated = await updateAdminStudentStatus(api, selectedStudent.id, {
        academicStatus: editStudentStatus,
      });
      syncStudentEditors(updated);
      setActionNotice(
        `Đã chuyển trạng thái học vụ của ${updated.studentCode} sang "${translateStudentStatus(updated.academicStatus)}".`,
      );
      await onStudentsChanged();
    } catch (error) {
      setActionError(error);
    } finally {
      setSavingStudentStatus(false);
    }
  };

  const handleRecordResult = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedStudent) {
      return;
    }
    setResultFormError(null);
    setActionError(null);
    setActionNotice(null);

    if (!resultCourseId || !resultTermId) {
      setResultFormError('Vui lòng chọn học phần và học kỳ.');
      return;
    }

    let numericScoreValue: number | null = null;
    if (resultNumericScore.trim() !== '') {
      const parsed = Number(resultNumericScore);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10) {
        setResultFormError('Điểm số thang 10 phải nằm trong khoảng 0.00 đến 10.00.');
        return;
      }
      numericScoreValue = parsed;
    }

    setSavingResult(true);
    try {
      await recordAdminStudentResult(api, selectedStudent.id, {
        courseId: resultCourseId,
        termId: resultTermId,
        numericScore: numericScoreValue,
        letterGrade: resultLetterGrade,
      });
      setResultNumericScore('');
      setActionNotice(`Đã ghi nhận kết quả học phần cho sinh viên ${selectedStudent.studentCode}.`);
      await Promise.all([loadStudentInspector(selectedStudent.id), onStudentsChanged()]);
    } catch (error) {
      setActionError(error);
    } finally {
      setSavingResult(false);
    }
  };

  const handleCreateLecturer = async (event: FormEvent) => {
    event.preventDefault();
    setLecturerFormError(null);
    setActionError(null);
    setActionNotice(null);

    if (
      !newLecturerCode.trim() ||
      !newLecturerName.trim() ||
      !newLecturerEmail.trim() ||
      !newLecturerDept.trim()
    ) {
      setLecturerFormError('Vui lòng nhập đầy đủ mã GV, họ tên, email và mã khoa/bộ môn.');
      return;
    }
    if (newLecturerPassword.length < 8) {
      setLecturerFormError('Mật khẩu khởi tạo phải có tối thiểu 8 ký tự.');
      return;
    }

    setCreatingLecturer(true);
    try {
      const created = await createAdminLecturer(api, {
        lecturerCode: newLecturerCode.trim(),
        fullName: newLecturerName.trim(),
        email: newLecturerEmail.trim(),
        departmentCode: newLecturerDept.trim(),
        academicTitle: newLecturerTitle.trim() ? newLecturerTitle.trim() : null,
        initialPassword: newLecturerPassword,
      });
      setActionNotice(`Đã cấp tài khoản giảng viên ${created.lecturerCode} (${created.fullName}).`);
      setShowCreateLecturer(false);
      setNewLecturerCode('');
      setNewLecturerName('');
      setNewLecturerEmail('');
      setNewLecturerTitle('');
      setNewLecturerPassword('');
      await onLecturersChanged();
      await loadLecturerInspector(created.id);
    } catch (error) {
      setActionError(error);
    } finally {
      setCreatingLecturer(false);
    }
  };

  const handleSaveLecturerStatus = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedLecturer) {
      return;
    }
    setActionError(null);
    setActionNotice(null);
    setSavingLecturerStatus(true);

    try {
      const updated = await updateAdminLecturerStatus(api, selectedLecturer.id, {
        status: editLecturerStatus,
      });
      setSelectedLecturer(updated);
      setEditLecturerStatus(updated.status);
      setActionNotice(
        `Đã cập nhật trạng thái giảng viên ${updated.lecturerCode} sang "${translateLecturerStatus(updated.status)}".`,
      );
      await onLecturersChanged();
    } catch (error) {
      setActionError(error);
    } finally {
      setSavingLecturerStatus(false);
    }
  };

  return (
    <div className="admin-ops-stack">
      <div className="notice-banner" role="note">
        <strong>Chính sách cấp tài khoản:</strong> Phòng Đào tạo cấp phát tài khoản, không có tự đăng
        ký. Mọi tài khoản sinh viên và giảng viên được tạo tại đây sẽ đồng bộ trực tiếp sang Keycloak.
      </div>

      {actionError ? (
        <ProblemAlert
          error={actionError}
          title="Thao tác tài khoản không thành công"
          onDismiss={() => setActionError(null)}
        />
      ) : null}

      {actionNotice ? (
        <div className="notice-banner" role="status">
          {actionNotice}
        </div>
      ) : null}

      <div className="admin-ops-subtabs" role="tablist" aria-label="Loại tài khoản quản lý">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'students'}
          className={`admin-ops-tab ${subTab === 'students' ? 'active' : ''}`}
          onClick={() => setSubTab('students')}
        >
          <UsersIcon />
          Sinh viên
          <span className="badge badge-neutral tabular-nums">{students.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'lecturers'}
          className={`admin-ops-tab ${subTab === 'lecturers' ? 'active' : ''}`}
          onClick={() => setSubTab('lecturers')}
        >
          <UsersIcon />
          Giảng viên
          <span className="badge badge-neutral tabular-nums">{lecturers.length}</span>
        </button>
      </div>

      {subTab === 'students' ? (
        <div className="admin-ops-stack">
          <div className="admin-ops-filter-bar">
            <div className="admin-ops-filter-controls">
              <label className="field-group admin-ops-search-field">
                <span className="field-label">Tìm sinh viên</span>
                <input
                  type="search"
                  className="input"
                  value={studentSearch}
                  onChange={(event) => setStudentSearch(event.target.value)}
                  placeholder="Nhập mã SV, họ tên, email, khóa hoặc ngành..."
                />
              </label>

              <label className="field-group">
                <span className="field-label">Trạng thái học vụ</span>
                <select
                  className="select"
                  aria-label="Lọc sinh viên theo trạng thái"
                  value={studentStatusFilter}
                  onChange={(event) =>
                    setStudentStatusFilter(event.target.value as 'ALL' | StudentAcademicStatus)
                  }
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  {STUDENT_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {translateStudentStatus(status)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setShowCreateStudent((prev) => !prev);
                setStudentFormError(null);
              }}
            >
              {showCreateStudent ? 'Đóng biểu mẫu' : 'Cấp tài khoản sinh viên'}
            </button>
          </div>

          {showCreateStudent ? (
            <form
              className="admin-ops-form-panel"
              onSubmit={(event) => void handleCreateStudent(event)}
              aria-label="Biểu mẫu cấp tài khoản sinh viên"
            >
              <h2 style={{ margin: 0 }}>Cấp tài khoản sinh viên mới</h2>
              <div className="admin-ops-form-grid">
                <label className="field-group">
                  <span className="field-label">Mã sinh viên</span>
                  <input
                    type="text"
                    className="input mono"
                    value={newStudentCode}
                    onChange={(event) => setNewStudentCode(event.target.value)}
                    placeholder="Ví dụ: 20260001"
                    maxLength={32}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Họ và tên sinh viên</span>
                  <input
                    type="text"
                    className="input"
                    value={newStudentName}
                    onChange={(event) => setNewStudentName(event.target.value)}
                    placeholder="Nguyễn Văn An"
                    maxLength={150}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Email sinh viên</span>
                  <input
                    type="email"
                    className="input"
                    value={newStudentEmail}
                    onChange={(event) => setNewStudentEmail(event.target.value)}
                    placeholder="sv20260001@unieee.edu.vn"
                    maxLength={150}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Khóa đào tạo</span>
                  <input
                    type="text"
                    className="input mono"
                    value={newStudentCohort}
                    onChange={(event) => setNewStudentCohort(event.target.value)}
                    placeholder="K2026"
                    maxLength={32}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Mã khoa</span>
                  <input
                    type="text"
                    className="input mono"
                    value={newStudentFaculty}
                    onChange={(event) => setNewStudentFaculty(event.target.value)}
                    placeholder="FIT"
                    maxLength={32}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Mã ngành</span>
                  <input
                    type="text"
                    className="input mono"
                    value={newStudentMajor}
                    onChange={(event) => setNewStudentMajor(event.target.value)}
                    placeholder="SE"
                    maxLength={32}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Công nợ ban đầu (VND)</span>
                  <input
                    type="number"
                    className="input tabular-nums"
                    min={0}
                    value={newStudentDebt}
                    onChange={(event) => setNewStudentDebt(event.target.value)}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Mật khẩu khởi tạo (tối thiểu 8 ký tự)</span>
                  <input
                    type="password"
                    className="input"
                    value={newStudentPassword}
                    onChange={(event) => setNewStudentPassword(event.target.value)}
                    minLength={8}
                    maxLength={128}
                  />
                </label>
              </div>

              <label className="admin-ops-checkbox-row">
                <input
                  type="checkbox"
                  checked={newStudentExempt}
                  onChange={(event) => setNewStudentExempt(event.target.checked)}
                />
                <span>Miễn giảm / gia hạn học phí</span>
              </label>

              {studentFormError ? (
                <div className="problem-alert" role="alert">
                  {studentFormError}
                </div>
              ) : null}

              <div className="admin-ops-form-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setShowCreateStudent(false)}
                >
                  Hủy bỏ
                </button>
                <button type="submit" className="btn btn-primary" disabled={creatingStudent}>
                  {creatingStudent ? 'Đang cấp tài khoản...' : 'Tạo tài khoản sinh viên'}
                </button>
              </div>
            </form>
          ) : null}

          {filteredStudents.length === 0 ? (
            <div className="admin-ops-empty">Không tìm thấy hồ sơ sinh viên phù hợp.</div>
          ) : (
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Mã SV</th>
                    <th>Họ và tên</th>
                    <th>Khóa / Khoa / Ngành</th>
                    <th>Công nợ</th>
                    <th>GPA / Tín chỉ</th>
                    <th>Trạng thái</th>
                    <th>Quyền ĐK</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.map((student) => (
                    <tr
                      key={student.id}
                      className={
                        selectedStudentId === student.id ? 'admin-ops-row-selected' : undefined
                      }
                    >
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {student.studentCode}
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem' }}>
                          <span style={{ fontWeight: 550 }}>{student.fullName}</span>
                          <span className="text-muted" style={{ fontSize: '0.8rem' }}>
                            {student.email}
                          </span>
                        </div>
                      </td>
                      <td className="mono">
                        {student.cohortCode} · {student.facultyCode} · {student.majorCode}
                      </td>
                      <td className="tabular-nums">
                        {formatCurrencyVnd(student.tuitionDebt)}
                        {student.tuitionExempt ? (
                          <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                            Miễn / gia hạn
                          </div>
                        ) : null}
                      </td>
                      <td className="tabular-nums">
                        {student.cumulativeGpa.toFixed(2)} ({student.earnedCredits} TC)
                      </td>
                      <td>
                        <StatusBadge
                          label={translateStudentStatus(student.academicStatus)}
                          tone={getStudentStatusTone(student.academicStatus)}
                        />
                      </td>
                      <td>
                        {student.enrollmentBlocked ? (
                          <StatusBadge label="Bị khóa ĐK" tone="danger" />
                        ) : student.eligibleForRegistration ? (
                          <StatusBadge label="Đủ điều kiện" tone="confirmed" />
                        ) : (
                          <StatusBadge label="Chưa đủ ĐK" tone="reserved" />
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void loadStudentInspector(student.id)}
                        >
                          Chi tiết & Học bạ
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {selectedStudentId !== null ? (
            <section className="admin-ops-inspector" aria-label="Chi tiết hồ sơ sinh viên">
              {studentDetailLoading ? (
                <LoadingFallback label="Đang tải hồ sơ tài chính và bảng điểm sinh viên..." />
              ) : selectedStudent ? (
                <>
                  <div className="ledger-panel-header" style={{ marginBottom: 0 }}>
                    <div>
                      <h2 style={{ margin: 0 }}>
                        Hồ sơ sinh viên <span className="mono">{selectedStudent.studentCode}</span> —{' '}
                        {selectedStudent.fullName}
                      </h2>
                      <p className="page-subtitle">
                        {selectedStudent.email} · KeyCloak Sub:{' '}
                        <span className="mono">{selectedStudent.keycloakSub}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void loadStudentInspector(selectedStudent.id)}
                    >
                      <RefreshCwIcon />
                      Làm mới
                    </button>
                  </div>

                  <div className="admin-ops-kv-grid">
                    <div className="admin-ops-kv">
                      <span className="admin-ops-kv-label">Khóa / Khoa / Ngành</span>
                      <span className="admin-ops-kv-value mono">
                        {selectedStudent.cohortCode} / {selectedStudent.facultyCode} /{' '}
                        {selectedStudent.majorCode}
                      </span>
                    </div>
                    <div className="admin-ops-kv">
                      <span className="admin-ops-kv-label">GPA tích lũy</span>
                      <span className="admin-ops-kv-value tabular-nums">
                        {selectedStudent.cumulativeGpa.toFixed(2)}
                      </span>
                    </div>
                    <div className="admin-ops-kv">
                      <span className="admin-ops-kv-label">Tín chỉ tích lũy</span>
                      <span className="admin-ops-kv-value tabular-nums">
                        {selectedStudent.earnedCredits} tín chỉ
                      </span>
                    </div>
                    <div className="admin-ops-kv">
                      <span className="admin-ops-kv-label">Điều kiện đăng ký</span>
                      <span className="admin-ops-kv-value">
                        {selectedStudent.eligibleForRegistration
                          ? 'Đủ điều kiện tham gia'
                          : 'Chưa đủ điều kiện'}
                      </span>
                    </div>
                  </div>

                  {isRegistrationOpen ? (
                    <div className="notice-banner notice-banner-warn">
                      Học kỳ hiện tại đang <strong>REGISTRATION_OPEN</strong>: cập nhật tài chính
                      hoặc trạng thái học vụ sẽ tự động phát sự kiện <strong>Hot Delta</strong> sang
                      cụm đăng ký.
                    </div>
                  ) : null}

                  <div className="admin-ops-split-cards">
                    <form
                      className="admin-ops-subbox"
                      onSubmit={(event) => void handleSaveStudentFinancial(event)}
                      aria-label="Cập nhật tình trạng tài chính sinh viên"
                    >
                      <h3 style={{ margin: 0 }}>Tình trạng tài chính & Khóa đăng ký</h3>

                      <label className="field-group">
                        <span className="field-label">Công nợ học phí (VND)</span>
                        <input
                          type="number"
                          className="input tabular-nums"
                          min={0}
                          value={editTuitionDebt}
                          onChange={(event) => setEditTuitionDebt(event.target.value)}
                        />
                      </label>

                      <label className="admin-ops-checkbox-row">
                        <input
                          type="checkbox"
                          checked={editTuitionExempt}
                          onChange={(event) => setEditTuitionExempt(event.target.checked)}
                        />
                        <span>Miễn giảm / được gia hạn công nợ học phí</span>
                      </label>

                      <label className="admin-ops-checkbox-row">
                        <input
                          type="checkbox"
                          checked={editEnrollmentBlocked}
                          onChange={(event) => setEditEnrollmentBlocked(event.target.checked)}
                        />
                        <span>Khóa quyền đăng ký tín chỉ (enrollmentBlocked)</span>
                      </label>

                      <div>
                        <button
                          type="submit"
                          className="btn btn-primary btn-sm"
                          disabled={savingFinancial}
                        >
                          {savingFinancial ? 'Đang lưu...' : 'Lưu thông tin tài chính'}
                        </button>
                      </div>
                    </form>

                    <form
                      className="admin-ops-subbox"
                      onSubmit={(event) => void handleSaveStudentStatus(event)}
                      aria-label="Cập nhật trạng thái học vụ sinh viên"
                    >
                      <h3 style={{ margin: 0 }}>Trạng thái học vụ</h3>

                      <label className="field-group">
                        <span className="field-label">Trạng thái mới</span>
                        <select
                          className="select"
                          aria-label="Trạng thái học vụ sinh viên"
                          value={editStudentStatus}
                          onChange={(event) =>
                            setEditStudentStatus(event.target.value as StudentAcademicStatus)
                          }
                        >
                          {STUDENT_STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {translateStudentStatus(status)}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div>
                        <button
                          type="submit"
                          className="btn btn-primary btn-sm"
                          disabled={savingStudentStatus}
                        >
                          {savingStudentStatus ? 'Đang cập nhật...' : 'Cập nhật trạng thái học vụ'}
                        </button>
                      </div>
                    </form>
                  </div>

                  <div className="admin-ops-subbox">
                    <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <AwardIcon />
                      Bảng điểm & Ghi nhận kết quả học phần ({studentResults.length})
                    </h3>

                    <form
                      className="admin-ops-form-grid"
                      onSubmit={(event) => void handleRecordResult(event)}
                      aria-label="Ghi nhận kết quả học phần cho sinh viên"
                    >
                      <label className="field-group">
                        <span className="field-label">Học phần</span>
                        <select
                          className="select"
                          aria-label="Chọn học phần nhập điểm"
                          value={resultCourseId}
                          onChange={(event) => setResultCourseId(event.target.value)}
                        >
                          {courses.map((course) => (
                            <option key={course.id} value={course.id}>
                              {course.code} — {course.name} ({course.credits} TC)
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="field-group">
                        <span className="field-label">Học kỳ ghi nhận</span>
                        <select
                          className="select"
                          aria-label="Chọn học kỳ nhập điểm"
                          value={resultTermId}
                          onChange={(event) => setResultTermId(event.target.value)}
                        >
                          {terms.map((term) => (
                            <option key={term.id} value={term.id}>
                              {term.code} — {term.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="field-group">
                        <span className="field-label">Điểm số (thang 10, tùy chọn)</span>
                        <input
                          type="number"
                          className="input tabular-nums"
                          min={0}
                          max={10}
                          step="0.1"
                          value={resultNumericScore}
                          onChange={(event) => setResultNumericScore(event.target.value)}
                          placeholder="Ví dụ: 8.5"
                        />
                      </label>

                      <label className="field-group">
                        <span className="field-label">Điểm chữ</span>
                        <select
                          className="select mono"
                          aria-label="Điểm chữ học phần"
                          value={resultLetterGrade}
                          onChange={(event) => setResultLetterGrade(event.target.value as LetterGrade)}
                        >
                          {LETTER_GRADES.map((grade) => (
                            <option key={grade} value={grade}>
                              {grade}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={savingResult || courses.length === 0 || terms.length === 0}
                        >
                          {savingResult ? 'Đang ghi nhận...' : 'Ghi nhận kết quả'}
                        </button>
                      </div>
                    </form>

                    {resultFormError ? (
                      <div className="problem-alert" role="alert">
                        {resultFormError}
                      </div>
                    ) : null}

                    {studentResults.length === 0 ? (
                      <div className="admin-ops-empty">
                        Sinh viên này chưa có bản ghi kết quả học phần nào.
                      </div>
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
                              <th>Điểm số</th>
                              <th>Điểm chữ</th>
                              <th>Hệ 4</th>
                              <th>Kết quả</th>
                            </tr>
                          </thead>
                          <tbody>
                            {studentResults.map((result) => {
                              const term = termMap.get(result.termId);
                              return (
                                <tr key={result.id}>
                                  <td className="mono">{result.courseCode}</td>
                                  <td>{result.courseName}</td>
                                  <td className="tabular-nums">{result.credits}</td>
                                  <td className="mono">{term ? term.code : result.termId}</td>
                                  <td className="tabular-nums">Lần {result.attemptNumber}</td>
                                  <td className="tabular-nums">
                                    {result.numericScore !== null
                                      ? result.numericScore.toFixed(2)
                                      : '—'}
                                  </td>
                                  <td className="mono" style={{ fontWeight: 700 }}>
                                    {result.letterGrade}
                                  </td>
                                  <td className="tabular-nums">{result.gradePoint.toFixed(2)}</td>
                                  <td>
                                    <StatusBadge
                                      label={result.passed ? 'Đạt' : 'Không đạt'}
                                      tone={result.passed ? 'confirmed' : 'danger'}
                                    />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </section>
          ) : null}
        </div>
      ) : (
        <div className="admin-ops-stack">
          <div className="admin-ops-filter-bar">
            <div className="admin-ops-filter-controls">
              <label className="field-group admin-ops-search-field">
                <span className="field-label">Tìm giảng viên</span>
                <input
                  type="search"
                  className="input"
                  value={lecturerSearch}
                  onChange={(event) => setLecturerSearch(event.target.value)}
                  placeholder="Nhập mã GV, họ tên, email hoặc mã khoa..."
                />
              </label>

              <label className="field-group">
                <span className="field-label">Trạng thái công tác</span>
                <select
                  className="select"
                  aria-label="Lọc giảng viên theo trạng thái"
                  value={lecturerStatusFilter}
                  onChange={(event) =>
                    setLecturerStatusFilter(event.target.value as 'ALL' | LecturerStatus)
                  }
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  {LECTURER_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {translateLecturerStatus(status)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setShowCreateLecturer((prev) => !prev);
                setLecturerFormError(null);
              }}
            >
              {showCreateLecturer ? 'Đóng biểu mẫu' : 'Cấp tài khoản giảng viên'}
            </button>
          </div>

          {showCreateLecturer ? (
            <form
              className="admin-ops-form-panel"
              onSubmit={(event) => void handleCreateLecturer(event)}
              aria-label="Biểu mẫu cấp tài khoản giảng viên"
            >
              <h2 style={{ margin: 0 }}>Cấp tài khoản giảng viên mới</h2>
              <div className="admin-ops-form-grid">
                <label className="field-group">
                  <span className="field-label">Mã giảng viên</span>
                  <input
                    type="text"
                    className="input mono"
                    value={newLecturerCode}
                    onChange={(event) => setNewLecturerCode(event.target.value)}
                    placeholder="Ví dụ: GV010"
                    maxLength={32}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Họ và tên giảng viên</span>
                  <input
                    type="text"
                    className="input"
                    value={newLecturerName}
                    onChange={(event) => setNewLecturerName(event.target.value)}
                    placeholder="Nguyễn Minh Tuấn"
                    maxLength={150}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Email công vụ</span>
                  <input
                    type="email"
                    className="input"
                    value={newLecturerEmail}
                    onChange={(event) => setNewLecturerEmail(event.target.value)}
                    placeholder="gv010@unieee.edu.vn"
                    maxLength={150}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Mã khoa / Bộ môn</span>
                  <input
                    type="text"
                    className="input mono"
                    value={newLecturerDept}
                    onChange={(event) => setNewLecturerDept(event.target.value)}
                    placeholder="FIT"
                    maxLength={32}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Học hàm / Học vị (tùy chọn)</span>
                  <input
                    type="text"
                    className="input"
                    value={newLecturerTitle}
                    onChange={(event) => setNewLecturerTitle(event.target.value)}
                    placeholder="TS., PGS.TS..."
                    maxLength={64}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Mật khẩu khởi tạo (tối thiểu 8 ký tự)</span>
                  <input
                    type="password"
                    className="input"
                    value={newLecturerPassword}
                    onChange={(event) => setNewLecturerPassword(event.target.value)}
                    minLength={8}
                    maxLength={128}
                  />
                </label>
              </div>

              {lecturerFormError ? (
                <div className="problem-alert" role="alert">
                  {lecturerFormError}
                </div>
              ) : null}

              <div className="admin-ops-form-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setShowCreateLecturer(false)}
                >
                  Hủy bỏ
                </button>
                <button type="submit" className="btn btn-primary" disabled={creatingLecturer}>
                  {creatingLecturer ? 'Đang cấp tài khoản...' : 'Tạo tài khoản giảng viên'}
                </button>
              </div>
            </form>
          ) : null}

          {filteredLecturers.length === 0 ? (
            <div className="admin-ops-empty">Không tìm thấy hồ sơ giảng viên phù hợp.</div>
          ) : (
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Mã GV</th>
                    <th>Học vị & Họ tên</th>
                    <th>Khoa / Bộ môn</th>
                    <th>Email</th>
                    <th>Trạng thái</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLecturers.map((lecturer) => (
                    <tr
                      key={lecturer.id}
                      className={
                        selectedLecturerId === lecturer.id ? 'admin-ops-row-selected' : undefined
                      }
                    >
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {lecturer.lecturerCode}
                      </td>
                      <td style={{ fontWeight: 550 }}>
                        {lecturer.academicTitle ? `${lecturer.academicTitle} ` : ''}
                        {lecturer.fullName}
                      </td>
                      <td className="mono">{lecturer.departmentCode}</td>
                      <td>{lecturer.email}</td>
                      <td>
                        <StatusBadge
                          label={translateLecturerStatus(lecturer.status)}
                          tone={getLecturerStatusTone(lecturer.status)}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void loadLecturerInspector(lecturer.id)}
                        >
                          Chi tiết & Trạng thái
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {selectedLecturerId !== null ? (
            <section className="admin-ops-inspector" aria-label="Chi tiết hồ sơ giảng viên">
              {lecturerDetailLoading ? (
                <LoadingFallback label="Đang tải hồ sơ giảng viên..." />
              ) : selectedLecturer ? (
                <>
                  <div className="ledger-panel-header" style={{ marginBottom: 0 }}>
                    <div>
                      <h2 style={{ margin: 0 }}>
                        Giảng viên <span className="mono">{selectedLecturer.lecturerCode}</span> —{' '}
                        {selectedLecturer.academicTitle ? `${selectedLecturer.academicTitle} ` : ''}
                        {selectedLecturer.fullName}
                      </h2>
                      <p className="page-subtitle">
                        {selectedLecturer.email} · KeyCloak Sub:{' '}
                        <span className="mono">{selectedLecturer.keycloakSub}</span>
                      </p>
                    </div>
                    <StatusBadge
                      label={translateLecturerStatus(selectedLecturer.status)}
                      tone={getLecturerStatusTone(selectedLecturer.status)}
                    />
                  </div>

                  <form
                    className="admin-ops-subbox"
                    onSubmit={(event) => void handleSaveLecturerStatus(event)}
                    aria-label="Cập nhật trạng thái giảng viên"
                  >
                    <h3 style={{ margin: 0 }}>Cập nhật trạng thái công tác</h3>
                    <div className="admin-ops-form-grid">
                      <label className="field-group">
                        <span className="field-label">Trạng thái giảng viên</span>
                        <select
                          className="select"
                          aria-label="Trạng thái công tác giảng viên"
                          value={editLecturerStatus}
                          onChange={(event) =>
                            setEditLecturerStatus(event.target.value as LecturerStatus)
                          }
                        >
                          {LECTURER_STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {translateLecturerStatus(status)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div>
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={savingLecturerStatus}
                      >
                        {savingLecturerStatus ? 'Đang lưu...' : 'Lưu trạng thái giảng viên'}
                      </button>
                    </div>
                  </form>
                </>
              ) : null}
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
