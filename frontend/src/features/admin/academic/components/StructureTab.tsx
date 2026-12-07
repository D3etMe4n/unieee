import { useMemo, useState, type FormEvent } from 'react';
import {
  addCurriculumCourse,
  createCurriculum,
  createFaculty,
  createMajor,
  fetchCurriculum,
  type CurriculumResponse,
  type FacultyResponse,
  type MajorResponse,
} from '@/features/admin/academic/academicApi';
import { getAcademicProblemTitle } from '@/features/admin/academic/academicHelpers';
import type { ApiClient } from '@/shared/api/useApiClient';
import type { CourseResponse } from '@/shared/lib/types';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';

interface StructureTabProps {
  api: ApiClient;
  faculties: readonly FacultyResponse[];
  majors: readonly MajorResponse[];
  courses: readonly CourseResponse[];
  facultyById: ReadonlyMap<string, FacultyResponse>;
  majorById: ReadonlyMap<string, MajorResponse>;
  onFacultyCreated: (created: FacultyResponse) => void;
  onMajorCreated: (created: MajorResponse) => void;
}

export function StructureTab({
  api,
  faculties,
  majors,
  courses,
  facultyById,
  majorById,
  onFacultyCreated,
  onMajorCreated,
}: StructureTabProps) {
  // Faculty form state
  const [facultyCode, setFacultyCode] = useState('');
  const [facultyName, setFacultyName] = useState('');
  const [facultyValidationError, setFacultyValidationError] = useState<string | null>(null);
  const [submittingFaculty, setSubmittingFaculty] = useState(false);
  const [facultyError, setFacultyError] = useState<unknown>(null);

  // Major filter & form state
  const [majorFacultyFilter, setMajorFacultyFilter] = useState<string>('ALL');
  const [majorFacultyId, setMajorFacultyId] = useState<string>('');
  const [majorCode, setMajorCode] = useState('');
  const [majorName, setMajorName] = useState('');
  const [majorCredits, setMajorCredits] = useState('120');
  const [majorValidationError, setMajorValidationError] = useState<string | null>(null);
  const [submittingMajor, setSubmittingMajor] = useState(false);
  const [majorError, setMajorError] = useState<unknown>(null);

  // Curriculum lookup, create & course assignment state
  const [lookupMajorId, setLookupMajorId] = useState<string>('');
  const [lookupCohortCode, setLookupCohortCode] = useState('');
  const [loadingCurriculum, setLoadingCurriculum] = useState(false);
  const [curriculum, setCurriculum] = useState<CurriculumResponse | null>(null);
  const [curriculumError, setCurriculumError] = useState<unknown>(null);
  const [curriculumLookupValidation, setCurriculumLookupValidation] = useState<string | null>(null);

  const [showCreateCurriculumForm, setShowCreateCurriculumForm] = useState(false);
  const [createCurrMajorId, setCreateCurrMajorId] = useState<string>('');
  const [createCurrCohortCode, setCreateCurrCohortCode] = useState('');
  const [createCurrName, setCreateCurrName] = useState('');
  const [createCurrValidation, setCreateCurrValidation] = useState<string | null>(null);
  const [submittingCreateCurr, setSubmittingCreateCurr] = useState(false);

  const [addCourseId, setAddCourseId] = useState<string>('');
  const [recommendedSemester, setRecommendedSemester] = useState('1');
  const [mandatory, setMandatory] = useState(true);
  const [addCourseValidation, setAddCourseValidation] = useState<string | null>(null);
  const [submittingAddCourse, setSubmittingAddCourse] = useState(false);

  const effectiveMajorFacultyId = majorFacultyId || faculties[0]?.id || '';
  const effectiveLookupMajorId = lookupMajorId || majors[0]?.id || '';
  const effectiveCreateCurrMajorId = createCurrMajorId || majors[0]?.id || '';
  const effectiveAddCourseId = addCourseId || courses[0]?.id || '';

  const filteredMajors = useMemo(() => {
    if (majorFacultyFilter === 'ALL') {
      return majors;
    }
    return majors.filter((major) => major.facultyId === majorFacultyFilter);
  }, [majors, majorFacultyFilter]);

  const sortedCurriculumCourses = useMemo(() => {
    if (!curriculum) {
      return [];
    }
    return [...curriculum.courses].sort((a, b) => {
      if (a.recommendedSemester !== b.recommendedSemester) {
        return a.recommendedSemester - b.recommendedSemester;
      }
      return a.courseCode.localeCompare(b.courseCode);
    });
  }, [curriculum]);

  const curriculumTotalCredits = useMemo(() => {
    if (!curriculum) {
      return 0;
    }
    let sum = 0;
    for (const item of curriculum.courses) {
      sum += item.credits;
    }
    return sum;
  }, [curriculum]);

  async function handleCreateFaculty(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFacultyValidationError(null);
    setFacultyError(null);

    const trimmedCode = facultyCode.trim();
    const trimmedName = facultyName.trim();
    if (!trimmedCode || !trimmedName) {
      setFacultyValidationError('Vui lòng nhập đầy đủ mã khoa và tên khoa.');
      return;
    }

    setSubmittingFaculty(true);
    try {
      const created = await createFaculty(api, {
        code: trimmedCode,
        name: trimmedName,
      });
      onFacultyCreated(created);
      setFacultyCode('');
      setFacultyName('');
    } catch (error) {
      setFacultyError(error);
    } finally {
      setSubmittingFaculty(false);
    }
  }

  async function handleCreateMajor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMajorValidationError(null);
    setMajorError(null);

    const trimmedCode = majorCode.trim();
    const trimmedName = majorName.trim();
    const parsedCredits = Number.parseInt(majorCredits, 10);

    if (!effectiveMajorFacultyId || !trimmedCode || !trimmedName) {
      setMajorValidationError('Vui lòng chọn khoa và nhập mã ngành, tên ngành.');
      return;
    }
    if (!Number.isFinite(parsedCredits) || parsedCredits < 1) {
      setMajorValidationError('Tổng số tín chỉ yêu cầu phải từ 1 trở lên.');
      return;
    }

    setSubmittingMajor(true);
    try {
      const created = await createMajor(api, {
        facultyId: effectiveMajorFacultyId,
        code: trimmedCode,
        name: trimmedName,
        totalRequiredCredits: parsedCredits,
      });
      onMajorCreated(created);
      setMajorCode('');
      setMajorName('');
      setMajorCredits('120');
    } catch (error) {
      setMajorError(error);
    } finally {
      setSubmittingMajor(false);
    }
  }

  async function handleLookupCurriculum(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCurriculumLookupValidation(null);
    setCurriculumError(null);

    const trimmedCohort = lookupCohortCode.trim();
    if (!effectiveLookupMajorId || !trimmedCohort) {
      setCurriculumLookupValidation('Vui lòng chọn ngành đào tạo và nhập mã khóa để tra cứu.');
      return;
    }

    setLoadingCurriculum(true);
    try {
      const found = await fetchCurriculum(api, effectiveLookupMajorId, trimmedCohort);
      setCurriculum(found);
    } catch (error) {
      setCurriculum(null);
      setCurriculumError(error);
    } finally {
      setLoadingCurriculum(false);
    }
  }

  async function handleCreateCurriculum(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateCurrValidation(null);
    setCurriculumError(null);

    const trimmedCohort = createCurrCohortCode.trim();
    const trimmedName = createCurrName.trim();
    if (!effectiveCreateCurrMajorId || !trimmedCohort || !trimmedName) {
      setCreateCurrValidation('Vui lòng chọn ngành đào tạo, nhập mã khóa và tên chương trình khung.');
      return;
    }

    setSubmittingCreateCurr(true);
    try {
      const created = await createCurriculum(api, {
        majorId: effectiveCreateCurrMajorId,
        cohortCode: trimmedCohort,
        name: trimmedName,
      });
      setCurriculum(created);
      setLookupMajorId(created.majorId);
      setLookupCohortCode(created.cohortCode);
      setCreateCurrCohortCode('');
      setCreateCurrName('');
      setShowCreateCurriculumForm(false);
    } catch (error) {
      setCurriculumError(error);
    } finally {
      setSubmittingCreateCurr(false);
    }
  }

  async function handleAddCourseToCurriculum(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!curriculum) {
      return;
    }
    setAddCourseValidation(null);
    setCurriculumError(null);

    const semesterNum = Number.parseInt(recommendedSemester, 10);
    if (!effectiveAddCourseId) {
      setAddCourseValidation('Vui lòng chọn học phần cần đưa vào chương trình khung.');
      return;
    }
    if (!Number.isFinite(semesterNum) || semesterNum < 1 || semesterNum > 16) {
      setAddCourseValidation('Học kỳ gợi ý phải nằm trong khoảng từ 1 đến 16.');
      return;
    }

    setSubmittingAddCourse(true);
    try {
      const updated = await addCurriculumCourse(api, curriculum.id, {
        courseId: effectiveAddCourseId,
        recommendedSemester: semesterNum,
        mandatory,
      });
      setCurriculum(updated);
      setRecommendedSemester('1');
      setMandatory(true);
    } catch (error) {
      setCurriculumError(error);
    } finally {
      setSubmittingAddCourse(false);
    }
  }

  const activeCurriculumMajor = curriculum ? majorById.get(curriculum.majorId) : undefined;

  return (
    <div className="admin-academic-stack">
      <div className="admin-academic-structure-grid">
        {/* Faculties Ledger */}
        <section className="ledger-panel" aria-labelledby="faculties-heading">
          <div className="ledger-panel-header">
            <div>
              <h2 id="faculties-heading">Khoa đào tạo</h2>
              <p className="page-subtitle">Quản lý danh sách các khoa trực thuộc.</p>
            </div>
            <span className="badge badge-neutral tabular-nums">{faculties.length} khoa</span>
          </div>

          {facultyError ? (
            <div style={{ marginBottom: 'var(--space-3)' }}>
              <ProblemAlert
                error={facultyError}
                title={getAcademicProblemTitle(facultyError)}
                onDismiss={() => setFacultyError(null)}
              />
            </div>
          ) : null}

          <form
            className="admin-academic-form-panel"
            onSubmit={(e) => void handleCreateFaculty(e)}
            noValidate
          >
            <h3>Thêm khoa mới</h3>
            {facultyValidationError ? (
              <div className="admin-academic-inline-error" role="alert">
                {facultyValidationError}
              </div>
            ) : null}
            <div className="admin-academic-form-grid">
              <div className="field-group">
                <label className="field-label" htmlFor="faculty-code-input">
                  Mã khoa
                </label>
                <input
                  id="faculty-code-input"
                  type="text"
                  className="input mono"
                  maxLength={32}
                  placeholder="VD: FIT"
                  value={facultyCode}
                  onChange={(e) => setFacultyCode(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="faculty-name-input">
                  Tên khoa
                </label>
                <input
                  id="faculty-name-input"
                  type="text"
                  className="input"
                  maxLength={150}
                  placeholder="VD: Khoa Công nghệ Thông tin"
                  value={facultyName}
                  onChange={(e) => setFacultyName(e.target.value)}
                />
              </div>
            </div>

            <div className="admin-academic-form-actions">
              <button type="submit" className="btn btn-primary" disabled={submittingFaculty}>
                {submittingFaculty ? 'Đang lưu khoa...' : 'Thêm khoa'}
              </button>
            </div>
          </form>

          {faculties.length === 0 ? (
            <div className="admin-academic-empty-state">
              <p style={{ margin: 0 }}>Chưa có khoa đào tạo nào trong hệ thống.</p>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Mã khoa</th>
                    <th>Tên khoa</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {faculties.map((faculty) => (
                    <tr key={faculty.id}>
                      <td className="mono">{faculty.code}</td>
                      <td>{faculty.name}</td>
                      <td>
                        <StatusBadge
                          label={faculty.active ? 'Đang hoạt động' : 'Ngưng hoạt động'}
                          tone={faculty.active ? 'confirmed' : 'neutral'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Majors Ledger */}
        <section className="ledger-panel" aria-labelledby="majors-heading">
          <div className="ledger-panel-header">
            <div>
              <h2 id="majors-heading">Ngành đào tạo</h2>
              <p className="page-subtitle">Gắn ngành vào khoa và cấu hình tổng tín chỉ tích lũy.</p>
            </div>
            <span className="badge badge-neutral tabular-nums">{filteredMajors.length} ngành</span>
          </div>

          {majorError ? (
            <div style={{ marginBottom: 'var(--space-3)' }}>
              <ProblemAlert
                error={majorError}
                title={getAcademicProblemTitle(majorError)}
                onDismiss={() => setMajorError(null)}
              />
            </div>
          ) : null}

          <form
            className="admin-academic-form-panel"
            onSubmit={(e) => void handleCreateMajor(e)}
            noValidate
          >
            <h3>Thêm ngành mới</h3>
            {majorValidationError ? (
              <div className="admin-academic-inline-error" role="alert">
                {majorValidationError}
              </div>
            ) : null}
            <div className="admin-academic-form-grid">
              <div className="field-group">
                <label className="field-label" htmlFor="major-faculty-select">
                  Thuộc khoa
                </label>
                <select
                  id="major-faculty-select"
                  className="select"
                  value={effectiveMajorFacultyId}
                  onChange={(e) => setMajorFacultyId(e.target.value)}
                  disabled={faculties.length === 0}
                >
                  {faculties.length === 0 ? (
                    <option value="">Chưa có khoa</option>
                  ) : (
                    faculties.map((faculty) => (
                      <option key={faculty.id} value={faculty.id}>
                        {faculty.code} — {faculty.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="major-code-input">
                  Mã ngành
                </label>
                <input
                  id="major-code-input"
                  type="text"
                  className="input mono"
                  maxLength={32}
                  placeholder="VD: SE"
                  value={majorCode}
                  onChange={(e) => setMajorCode(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="major-name-input">
                  Tên ngành
                </label>
                <input
                  id="major-name-input"
                  type="text"
                  className="input"
                  maxLength={150}
                  placeholder="VD: Kỹ thuật Phần mềm"
                  value={majorName}
                  onChange={(e) => setMajorName(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="major-credits-input">
                  Tổng tín chỉ yêu cầu
                </label>
                <input
                  id="major-credits-input"
                  type="number"
                  min={1}
                  className="input tabular-nums"
                  value={majorCredits}
                  onChange={(e) => setMajorCredits(e.target.value)}
                />
              </div>
            </div>

            <div className="admin-academic-form-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submittingMajor || faculties.length === 0}
              >
                {submittingMajor ? 'Đang lưu ngành...' : 'Thêm ngành'}
              </button>
            </div>
          </form>

          <div className="admin-academic-toolbar">
            <div className="field-group" style={{ minWidth: '220px' }}>
              <label className="field-label" htmlFor="majors-faculty-filter">
                Lọc ngành theo khoa
              </label>
              <select
                id="majors-faculty-filter"
                className="select"
                value={majorFacultyFilter}
                onChange={(e) => setMajorFacultyFilter(e.target.value)}
              >
                <option value="ALL">Tất cả các khoa</option>
                {faculties.map((faculty) => (
                  <option key={faculty.id} value={faculty.id}>
                    {faculty.code} — {faculty.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredMajors.length === 0 ? (
            <div className="admin-academic-empty-state">
              <p style={{ margin: 0 }}>Chưa có ngành đào tạo nào thuộc bộ lọc đã chọn.</p>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Mã ngành</th>
                    <th>Tên ngành</th>
                    <th>Khoa</th>
                    <th>Tín chỉ yêu cầu</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMajors.map((major) => {
                    const faculty = facultyById.get(major.facultyId);
                    return (
                      <tr key={major.id}>
                        <td className="mono">{major.code}</td>
                        <td>{major.name}</td>
                        <td>
                          <span className="mono">{major.facultyCode}</span>
                          {faculty ? ` — ${faculty.name}` : ''}
                        </td>
                        <td className="tabular-nums">{major.totalRequiredCredits} TC</td>
                        <td>
                          <StatusBadge
                            label={major.active ? 'Đang hoạt động' : 'Ngưng hoạt động'}
                            tone={major.active ? 'confirmed' : 'neutral'}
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

      {/* Curricula Ledger */}
      <section className="ledger-panel" aria-labelledby="curricula-heading">
        <div className="ledger-panel-header">
          <div>
            <h2 id="curricula-heading">Chương trình khung theo ngành &amp; khóa</h2>
            <p className="page-subtitle">
              Tra cứu, khởi tạo chương trình khung và gắn học phần theo học kỳ gợi ý (1–16).
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setShowCreateCurriculumForm((prev) => !prev);
              setCreateCurrValidation(null);
              setCurriculumError(null);
            }}
          >
            {showCreateCurriculumForm ? 'Đóng biểu mẫu CTK' : 'Tạo chương trình khung'}
          </button>
        </div>

        {curriculumError ? (
          <div style={{ marginBottom: 'var(--space-4)' }}>
            <ProblemAlert
              error={curriculumError}
              title={getAcademicProblemTitle(curriculumError)}
              onDismiss={() => setCurriculumError(null)}
            />
          </div>
        ) : null}

        {showCreateCurriculumForm ? (
          <form
            className="admin-academic-form-panel"
            onSubmit={(e) => void handleCreateCurriculum(e)}
            noValidate
          >
            <h3>Tạo chương trình khung mới</h3>
            {createCurrValidation ? (
              <div className="admin-academic-inline-error" role="alert">
                {createCurrValidation}
              </div>
            ) : null}
            <div className="admin-academic-form-grid">
              <div className="field-group">
                <label className="field-label" htmlFor="create-curriculum-major">
                  Ngành đào tạo (tạo mới)
                </label>
                <select
                  id="create-curriculum-major"
                  className="select"
                  value={effectiveCreateCurrMajorId}
                  onChange={(e) => setCreateCurrMajorId(e.target.value)}
                  disabled={majors.length === 0}
                >
                  {majors.length === 0 ? (
                    <option value="">Chưa có ngành</option>
                  ) : (
                    majors.map((major) => (
                      <option key={major.id} value={major.id}>
                        {major.code} — {major.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="create-curriculum-cohort">
                  Mã khóa đào tạo
                </label>
                <input
                  id="create-curriculum-cohort"
                  type="text"
                  className="input mono"
                  maxLength={32}
                  placeholder="VD: K2025"
                  value={createCurrCohortCode}
                  onChange={(e) => setCreateCurrCohortCode(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="create-curriculum-name">
                  Tên chương trình khung
                </label>
                <input
                  id="create-curriculum-name"
                  type="text"
                  className="input"
                  maxLength={150}
                  placeholder="VD: Chương trình đào tạo Kỹ thuật Phần mềm K2025"
                  value={createCurrName}
                  onChange={(e) => setCreateCurrName(e.target.value)}
                />
              </div>
            </div>

            <div className="admin-academic-form-actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setShowCreateCurriculumForm(false);
                  setCreateCurrValidation(null);
                }}
                disabled={submittingCreateCurr}
              >
                Hủy
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submittingCreateCurr || majors.length === 0}
              >
                {submittingCreateCurr ? 'Đang tạo CTK...' : 'Lưu chương trình khung'}
              </button>
            </div>
          </form>
        ) : null}

        <form
          className="admin-academic-form-panel"
          onSubmit={(e) => void handleLookupCurriculum(e)}
          noValidate
        >
          <h3>Tra cứu chương trình khung</h3>
          {curriculumLookupValidation ? (
            <div className="admin-academic-inline-error" role="alert">
              {curriculumLookupValidation}
            </div>
          ) : null}
          <div className="admin-academic-form-grid">
            <div className="field-group">
              <label className="field-label" htmlFor="lookup-curriculum-major">
                Ngành đào tạo (tra cứu)
              </label>
              <select
                id="lookup-curriculum-major"
                className="select"
                value={effectiveLookupMajorId}
                onChange={(e) => setLookupMajorId(e.target.value)}
                disabled={majors.length === 0}
              >
                {majors.length === 0 ? (
                  <option value="">Chưa có ngành</option>
                ) : (
                  majors.map((major) => (
                    <option key={major.id} value={major.id}>
                      {major.code} — {major.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="lookup-curriculum-cohort">
                Mã khóa (tra cứu)
              </label>
              <input
                id="lookup-curriculum-cohort"
                type="text"
                className="input mono"
                maxLength={32}
                placeholder="VD: K2024"
                value={lookupCohortCode}
                onChange={(e) => setLookupCohortCode(e.target.value)}
              />
            </div>

            <div className="field-group">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={loadingCurriculum || majors.length === 0}
              >
                {loadingCurriculum ? 'Đang tra cứu...' : 'Tra cứu chương trình khung'}
              </button>
            </div>
          </div>
        </form>

        {curriculum ? (
          <div>
            <div className="admin-academic-curriculum-meta">
              <div>
                <strong>{curriculum.name}</strong>
                <div className="text-muted">
                  Ngành <span className="mono">{curriculum.majorCode}</span>
                  {activeCurriculumMajor ? ` (${activeCurriculumMajor.name})` : ''} · Khóa{' '}
                  <span className="mono">{curriculum.cohortCode}</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
                <span className="badge badge-accent tabular-nums">
                  {sortedCurriculumCourses.length} học phần ({curriculumTotalCredits} TC)
                </span>
                <StatusBadge
                  label={curriculum.active ? 'Đang áp dụng' : 'Ngưng áp dụng'}
                  tone={curriculum.active ? 'confirmed' : 'neutral'}
                />
              </div>
            </div>

            <form
              className="admin-academic-form-panel"
              onSubmit={(e) => void handleAddCourseToCurriculum(e)}
              noValidate
            >
              <h3>Thêm học phần vào chương trình khung</h3>
              {addCourseValidation ? (
                <div className="admin-academic-inline-error" role="alert">
                  {addCourseValidation}
                </div>
              ) : null}
              <div className="admin-academic-form-grid">
                <div className="field-group">
                  <label className="field-label" htmlFor="curriculum-add-course-select">
                    Học phần
                  </label>
                  <select
                    id="curriculum-add-course-select"
                    className="select"
                    value={effectiveAddCourseId}
                    onChange={(e) => setAddCourseId(e.target.value)}
                    disabled={courses.length === 0}
                  >
                    {courses.length === 0 ? (
                      <option value="">Chưa có học phần</option>
                    ) : (
                      courses.map((course) => (
                        <option key={course.id} value={course.id}>
                          {course.code} — {course.name} ({course.credits} TC)
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="curriculum-semester-input">
                    Học kỳ gợi ý (1–16)
                  </label>
                  <input
                    id="curriculum-semester-input"
                    type="number"
                    min={1}
                    max={16}
                    className="input tabular-nums"
                    value={recommendedSemester}
                    onChange={(e) => setRecommendedSemester(e.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label className="admin-academic-checkbox-label" htmlFor="curriculum-mandatory-toggle">
                    <input
                      id="curriculum-mandatory-toggle"
                      type="checkbox"
                      checked={mandatory}
                      onChange={(e) => setMandatory(e.target.checked)}
                    />
                    Học phần bắt buộc
                  </label>
                </div>

                <div className="field-group">
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={submittingAddCourse || courses.length === 0}
                  >
                    {submittingAddCourse ? 'Đang thêm...' : 'Thêm vào chương trình khung'}
                  </button>
                </div>
              </div>
            </form>

            {sortedCurriculumCourses.length === 0 ? (
              <div className="admin-academic-empty-state">
                <p style={{ margin: 0 }}>
                  Chương trình khung này chưa có học phần nào. Hãy thêm học phần bằng biểu mẫu phía trên.
                </p>
              </div>
            ) : (
              <div className="table-scroll">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th>Học kỳ gợi ý</th>
                      <th>Mã học phần</th>
                      <th>Tên học phần</th>
                      <th>Số tín chỉ</th>
                      <th>Tính chất</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedCurriculumCourses.map((item) => (
                      <tr key={item.id}>
                        <td className="tabular-nums">Học kỳ {item.recommendedSemester}</td>
                        <td className="mono">{item.courseCode}</td>
                        <td>{item.courseName}</td>
                        <td className="tabular-nums">{item.credits} TC</td>
                        <td>
                          <StatusBadge
                            label={item.mandatory ? 'Bắt buộc' : 'Tự chọn'}
                            tone={item.mandatory ? 'accent' : 'neutral'}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="admin-academic-empty-state">
            <p style={{ margin: 0 }}>
              Chọn ngành và nhập mã khóa để tra cứu chương trình khung hiện có, hoặc tạo mới ở nút góc phải.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
