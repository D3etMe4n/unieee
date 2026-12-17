import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  addCoursePrerequisite,
  createCourse,
  fetchCoursePrerequisites,
  MIN_GRADE_OPTIONS,
  PREREQUISITE_RELATION_OPTIONS,
  removeCoursePrerequisite,
  type MinGradeCode,
} from '@/features/admin/academic/academicApi';
import { getAcademicProblemTitle } from '@/features/admin/academic/academicHelpers';
import type { ApiClient } from '@/shared/api/useApiClient';
import { translatePrerequisiteRelation } from '@/shared/lib/formatters';
import type {
  CoursePrerequisiteResponse,
  CourseResponse,
  PrerequisiteRelationType,
} from '@/shared/lib/types';
import { ProblemAlert } from '@/shared/ui/ProblemAlert';
import { StatusBadge } from '@/shared/ui/StatusBadge';

interface CoursesTabProps {
  api: ApiClient;
  courses: readonly CourseResponse[];
  courseById: ReadonlyMap<string, CourseResponse>;
  onCourseCreated: (created: CourseResponse) => void;
}

export function CoursesTab({ api, courses, courseById, onCourseCreated }: CoursesTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [courseCode, setCourseCode] = useState('');
  const [courseName, setCourseName] = useState('');
  const [courseCredits, setCourseCredits] = useState('3');
  const [departmentCode, setDepartmentCode] = useState('');
  const [courseValidationError, setCourseValidationError] = useState<string | null>(null);
  const [submittingCourse, setSubmittingCourse] = useState(false);
  const [courseMutationError, setCourseMutationError] = useState<unknown>(null);

  // Prerequisite drawer state
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [prerequisites, setPrerequisites] = useState<CoursePrerequisiteResponse[]>([]);
  const [loadingPrerequisites, setLoadingPrerequisites] = useState(false);
  const [prerequisiteError, setPrerequisiteError] = useState<unknown>(null);

  const [requiredCourseId, setRequiredCourseId] = useState('');
  const [relationType, setRelationType] = useState<PrerequisiteRelationType>('PREREQUISITE');
  const [minGrade, setMinGrade] = useState<MinGradeCode>('D');
  const [prereqValidationError, setPrereqValidationError] = useState<string | null>(null);
  const [submittingPrerequisite, setSubmittingPrerequisite] = useState(false);
  const [removingPrerequisiteId, setRemovingPrerequisiteId] = useState<string | null>(null);

  const departmentCodes = useMemo(() => {
    const unique = new Set<string>();
    for (const course of courses) {
      if (course.departmentCode) {
        unique.add(course.departmentCode);
      }
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [courses]);

  const filteredCourses = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return courses.filter((course) => {
      if (departmentFilter !== 'ALL' && course.departmentCode !== departmentFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        course.code.toLowerCase().includes(query) ||
        course.name.toLowerCase().includes(query) ||
        course.departmentCode.toLowerCase().includes(query)
      );
    });
  }, [courses, searchQuery, departmentFilter]);

  const selectedCourse = selectedCourseId ? courseById.get(selectedCourseId) ?? null : null;

  const candidateRequiredCourses = useMemo(() => {
    if (!selectedCourseId) {
      return [];
    }
    return courses.filter((course) => course.id !== selectedCourseId);
  }, [courses, selectedCourseId]);

  const effectiveRequiredCourseId =
    requiredCourseId && requiredCourseId !== selectedCourseId
      ? requiredCourseId
      : candidateRequiredCourses[0]?.id ?? '';

  const loadPrerequisites = useCallback(
    async (courseId: string) => {
      setLoadingPrerequisites(true);
      setPrerequisiteError(null);
      try {
        const items = await fetchCoursePrerequisites(api, courseId);
        setPrerequisites(items);
      } catch (error) {
        setPrerequisites([]);
        setPrerequisiteError(error);
      } finally {
        setLoadingPrerequisites(false);
      }
    },
    [api],
  );

  useEffect(() => {
    if (!selectedCourseId) {
      setPrerequisites([]);
      setPrerequisiteError(null);
      return;
    }
    void loadPrerequisites(selectedCourseId);
  }, [selectedCourseId, loadPrerequisites]);

  async function handleCreateCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCourseValidationError(null);
    setCourseMutationError(null);

    const trimmedCode = courseCode.trim();
    const trimmedName = courseName.trim();
    const trimmedDept = departmentCode.trim();
    const parsedCredits = Number.parseInt(courseCredits, 10);

    if (!trimmedCode || !trimmedName || !trimmedDept) {
      setCourseValidationError('Vui lòng nhập đầy đủ mã học phần, tên học phần và mã bộ môn.');
      return;
    }
    if (!Number.isFinite(parsedCredits) || parsedCredits < 1 || parsedCredits > 20) {
      setCourseValidationError('Số tín chỉ phải nằm trong khoảng từ 1 đến 20.');
      return;
    }

    setSubmittingCourse(true);
    try {
      const created = await createCourse(api, {
        code: trimmedCode,
        name: trimmedName,
        credits: parsedCredits,
        departmentCode: trimmedDept,
      });
      onCourseCreated(created);
      setCourseCode('');
      setCourseName('');
      setCourseCredits('3');
      setDepartmentCode('');
      setShowCreateForm(false);
    } catch (error) {
      setCourseMutationError(error);
    } finally {
      setSubmittingCourse(false);
    }
  }

  async function handleAddPrerequisite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCourseId) {
      return;
    }
    setPrereqValidationError(null);
    setPrerequisiteError(null);

    if (!effectiveRequiredCourseId) {
      setPrereqValidationError('Vui lòng chọn học phần yêu cầu.');
      return;
    }

    setSubmittingPrerequisite(true);
    try {
      const added = await addCoursePrerequisite(api, selectedCourseId, {
        requiredCourseId: effectiveRequiredCourseId,
        relationType,
        minGrade,
      });
      setPrerequisites((prev) => [...prev, added]);
    } catch (error) {
      setPrerequisiteError(error);
    } finally {
      setSubmittingPrerequisite(false);
    }
  }

  async function handleRemovePrerequisite(prerequisiteId: string) {
    if (!selectedCourseId) {
      return;
    }
    setPrerequisiteError(null);
    setRemovingPrerequisiteId(prerequisiteId);
    try {
      await removeCoursePrerequisite(api, selectedCourseId, prerequisiteId);
      setPrerequisites((prev) => prev.filter((item) => item.id !== prerequisiteId));
    } catch (error) {
      setPrerequisiteError(error);
    } finally {
      setRemovingPrerequisiteId(null);
    }
  }

  return (
    <div
      className={
        selectedCourse
          ? 'admin-academic-courses-layout has-drawer'
          : 'admin-academic-courses-layout'
      }
    >
      <section className="ledger-panel" aria-labelledby="courses-heading">
        <div className="ledger-panel-header">
          <div>
            <h2 id="courses-heading">Danh mục học phần</h2>
            <p className="page-subtitle">
              Quản lý học phần và chọn một học phần để thiết lập môn tiên quyết, học trước, song hành.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setShowCreateForm((prev) => !prev);
              setCourseValidationError(null);
              setCourseMutationError(null);
            }}
          >
            {showCreateForm ? 'Đóng biểu mẫu' : 'Tạo học phần mới'}
          </button>
        </div>

        {courseMutationError ? (
          <div style={{ marginBottom: 'var(--space-4)' }}>
            <ProblemAlert
              error={courseMutationError}
              title={getAcademicProblemTitle(courseMutationError)}
              onDismiss={() => setCourseMutationError(null)}
            />
          </div>
        ) : null}

        {showCreateForm ? (
          <form
            className="admin-academic-form-panel"
            onSubmit={(e) => void handleCreateCourse(e)}
            noValidate
          >
            <h3>Tạo học phần mới</h3>
            {courseValidationError ? (
              <div className="admin-academic-inline-error" role="alert">
                {courseValidationError}
              </div>
            ) : null}
            <div className="admin-academic-form-grid">
              <div className="field-group">
                <label className="field-label" htmlFor="course-code-input">
                  Mã học phần
                </label>
                <input
                  id="course-code-input"
                  type="text"
                  className="input mono"
                  maxLength={32}
                  placeholder="VD: CS301"
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="course-name-input">
                  Tên học phần
                </label>
                <input
                  id="course-name-input"
                  type="text"
                  className="input"
                  maxLength={200}
                  placeholder="VD: Cơ sở dữ liệu"
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="course-credits-input">
                  Số tín chỉ (1–20)
                </label>
                <input
                  id="course-credits-input"
                  type="number"
                  min={1}
                  max={20}
                  className="input tabular-nums"
                  value={courseCredits}
                  onChange={(e) => setCourseCredits(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="course-dept-input">
                  Mã bộ môn / khoa
                </label>
                <input
                  id="course-dept-input"
                  type="text"
                  className="input mono"
                  maxLength={32}
                  placeholder="VD: FIT"
                  value={departmentCode}
                  onChange={(e) => setDepartmentCode(e.target.value)}
                />
              </div>
            </div>

            <div className="admin-academic-form-actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setShowCreateForm(false);
                  setCourseValidationError(null);
                }}
                disabled={submittingCourse}
              >
                Hủy
              </button>
              <button type="submit" className="btn btn-primary" disabled={submittingCourse}>
                {submittingCourse ? 'Đang lưu học phần...' : 'Lưu học phần'}
              </button>
            </div>
          </form>
        ) : null}

        <div className="admin-academic-toolbar">
          <div className="admin-academic-filter-controls">
            <div className="field-group admin-academic-search-field">
              <label className="field-label" htmlFor="courses-search-input">
                Tìm kiếm học phần
              </label>
              <input
                id="courses-search-input"
                type="search"
                className="input"
                placeholder="Nhập mã học phần, tên môn hoặc mã bộ môn..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="courses-dept-filter">
                Lọc theo bộ môn
              </label>
              <select
                id="courses-dept-filter"
                className="select"
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
              >
                <option value="ALL">Tất cả bộ môn</option>
                {departmentCodes.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <span className="text-muted tabular-nums">
            Hiển thị {filteredCourses.length} / {courses.length} học phần
          </span>
        </div>

        {filteredCourses.length === 0 ? (
          <div className="admin-academic-empty-state">
            <p style={{ margin: 0 }}>Chưa có học phần nào khớp với điều kiện tìm kiếm hiện tại.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Mã học phần</th>
                  <th>Tên học phần</th>
                  <th>Tín chỉ</th>
                  <th>Bộ môn</th>
                  <th>Trạng thái</th>
                  <th>Điều kiện tiên quyết</th>
                </tr>
              </thead>
              <tbody>
                {filteredCourses.map((course) => {
                  const isSelected = course.id === selectedCourseId;
                  return (
                    <tr
                      key={course.id}
                      className={isSelected ? 'admin-academic-row-selected' : undefined}
                    >
                      <td className="mono">{course.code}</td>
                      <td>{course.name}</td>
                      <td className="tabular-nums">{course.credits} TC</td>
                      <td className="mono">{course.departmentCode}</td>
                      <td>
                        <StatusBadge
                          label={course.active ? 'Đang mở' : 'Tạm ngưng'}
                          tone={course.active ? 'confirmed' : 'neutral'}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className={isSelected ? 'btn btn-sm btn-primary' : 'btn btn-sm'}
                          onClick={() => {
                            setPrereqValidationError(null);
                            setPrerequisiteError(null);
                            setRequiredCourseId('');
                            setSelectedCourseId(isSelected ? null : course.id);
                          }}
                        >
                          {isSelected ? 'Đang xem' : 'Quản lý tiên quyết'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedCourse ? (
        <aside
          className="admin-academic-drawer"
          aria-labelledby="prerequisite-drawer-heading"
        >
          <div className="admin-academic-drawer-header">
            <div>
              <h3 id="prerequisite-drawer-heading">
                Điều kiện môn học: <span className="mono">{selectedCourse.code}</span>
              </h3>
              <p className="page-subtitle">
                {selectedCourse.name} ({selectedCourse.credits} TC · {selectedCourse.departmentCode})
              </p>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setSelectedCourseId(null)}
            >
              Đóng
            </button>
          </div>

          {prerequisiteError ? (
            <ProblemAlert
              error={prerequisiteError}
              title={getAcademicProblemTitle(prerequisiteError)}
              onDismiss={() => setPrerequisiteError(null)}
            />
          ) : null}

          <form
            className="admin-academic-form-panel"
            style={{ marginBottom: 0 }}
            onSubmit={(e) => void handleAddPrerequisite(e)}
            noValidate
          >
            <h3>Thêm điều kiện mới</h3>
            {prereqValidationError ? (
              <div className="admin-academic-inline-error" role="alert">
                {prereqValidationError}
              </div>
            ) : null}

            <div className="field-group">
              <label className="field-label" htmlFor="prereq-required-course-select">
                Học phần yêu cầu
              </label>
              <select
                id="prereq-required-course-select"
                className="select"
                value={effectiveRequiredCourseId}
                onChange={(e) => setRequiredCourseId(e.target.value)}
                disabled={candidateRequiredCourses.length === 0}
              >
                {candidateRequiredCourses.length === 0 ? (
                  <option value="">Không có học phần khả dụng</option>
                ) : (
                  candidateRequiredCourses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.code} — {course.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="admin-academic-form-grid">
              <div className="field-group">
                <label className="field-label" htmlFor="prereq-relation-select">
                  Loại ràng buộc
                </label>
                <select
                  id="prereq-relation-select"
                  className="select"
                  value={relationType}
                  onChange={(e) => setRelationType(e.target.value as PrerequisiteRelationType)}
                >
                  {PREREQUISITE_RELATION_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {translatePrerequisiteRelation(option)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="prereq-mingrade-select">
                  Điểm tối thiểu
                </label>
                <select
                  id="prereq-mingrade-select"
                  className="select mono"
                  value={minGrade}
                  onChange={(e) => setMinGrade(e.target.value as MinGradeCode)}
                >
                  {MIN_GRADE_OPTIONS.map((grade) => (
                    <option key={grade} value={grade}>
                      {grade}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="admin-academic-form-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submittingPrerequisite || candidateRequiredCourses.length === 0}
              >
                {submittingPrerequisite ? 'Đang thêm...' : 'Thêm điều kiện'}
              </button>
            </div>
          </form>

          {loadingPrerequisites ? (
            <p className="text-muted" role="status">
              Đang tải danh sách điều kiện tiên quyết...
            </p>
          ) : prerequisites.length === 0 ? (
            <div className="admin-academic-empty-state">
              <p style={{ margin: 0 }}>Học phần này chưa có điều kiện tiên quyết nào.</p>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Học phần yêu cầu</th>
                    <th>Loại</th>
                    <th>Điểm tối thiểu</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {prerequisites.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="mono">{item.requiredCourseCode}</div>
                        <div className="text-muted">{item.requiredCourseName}</div>
                      </td>
                      <td>
                        <StatusBadge
                          label={translatePrerequisiteRelation(item.relationType)}
                          tone={item.relationType === 'PREREQUISITE' ? 'reserved' : 'accent'}
                        />
                      </td>
                      <td className="mono">{item.minGrade}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={removingPrerequisiteId === item.id}
                          onClick={() => void handleRemovePrerequisite(item.id)}
                        >
                          {removingPrerequisiteId === item.id ? 'Đang gỡ...' : 'Gỡ điều kiện'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </aside>
      ) : null}
    </div>
  );
}
