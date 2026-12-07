export interface ProblemDetail {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  errorCode: string;
  timestamp?: string;
  errors?: Record<string, string>;
}

export interface FormattedProblem {
  title: string;
  message: string;
  status: number | null;
  errorCode: string;
  detail: string | null;
  errors?: Record<string, string>;
  retryAfterSeconds: number | null;
}

export function isProblemDetail(value: unknown): value is ProblemDetail {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.status === 'number' &&
    typeof obj.errorCode === 'string' &&
    typeof obj.detail === 'string'
  );
}

export class ApiProblemError extends Error {
  readonly problem: ProblemDetail;
  readonly retryAfterSeconds: number | null;

  constructor(problem: ProblemDetail, retryAfterSeconds: number | null = null) {
    super(problem.detail);
    this.name = 'ApiProblemError';
    this.problem = problem;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const PROBLEM_ERROR_MESSAGES_VI: Record<string, string> = {
  // Cross-cutting auth, security, validation & rate limiting
  VALIDATION_FAILED: 'Dữ liệu gửi lên không hợp lệ. Vui lòng kiểm tra lại các trường thông tin.',
  CONSTRAINT_VIOLATION: 'Dữ liệu vi phạm ràng buộc hệ thống.',
  INVALID_EVENT_ID: 'Mã sự kiện đăng ký không hợp lệ.',
  INVALID_TERM_ID: 'Mã học kỳ không hợp lệ.',
  INVALID_IDEMPOTENCY_KEY: 'Khóa chống trùng lặp (Idempotency-Key) không hợp lệ.',
  INVALID_JSON: 'Dữ liệu JSON không đúng định dạng.',
  INVALID_REQUEST_BODY: 'Nội dung yêu cầu không hợp lệ.',
  INVALID_REQUEST: 'Yêu cầu không hợp lệ.',
  DOMAIN_ERROR: 'Yêu cầu vi phạm quy tắc nghiệp vụ.',
  UNAUTHORIZED: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
  TOKEN_EXPIRED: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  UNAUTHENTICATED: 'Bạn cần đăng nhập để thực hiện thao tác này.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  MISSING_STUDENT_ID_CLAIM: 'Tài khoản chưa được gắn mã hồ sơ sinh viên (student_id). Vui lòng liên hệ Phòng Đào tạo.',
  SECTION_ROSTER_FORBIDDEN: 'Bạn không được phân công giảng dạy lớp học phần này nên không thể xem danh sách sinh viên.',
  RESOURCE_NOT_FOUND: 'Không tìm thấy tài nguyên được yêu cầu.',
  METHOD_NOT_ALLOWED: 'Phương thức HTTP không được hỗ trợ cho đường dẫn này.',
  UNSUPPORTED_MEDIA_TYPE: 'Định dạng dữ liệu yêu cầu phải là application/json.',
  RATE_LIMIT_EXCEEDED: 'Bạn đang thao tác quá nhanh, hệ thống tạm giới hạn tần suất.',
  ANTI_BOT_CHALLENGE_REQUIRED: 'Hệ thống yêu cầu xác minh bảo mật trước khi tiếp tục.',
  AI_ADVISOR_RATE_LIMITED: 'Bạn đã vượt quá giới hạn lượt hỏi Trợ lý AI trong phút.',
  INTERNAL_ERROR: 'Hệ thống gặp lỗi nội bộ. Vui lòng thử lại sau.',
  ENGINE_INTERNAL_ERROR: 'Cụm xử lý đăng ký gặp sự cố nội bộ. Vui lòng thử lại sau.',
  OIDC_JWKS_UNAVAILABLE: 'Không thể kết nối máy chủ xác thực Keycloak. Vui lòng thử lại sau ít phút.',
  ENGINE_NOT_READY: 'Hệ thống đăng ký đang nạp dữ liệu học kỳ, vui lòng đợi trong giây lát.',
  NODE_STANDBY: 'Nút xử lý hiện ở chế độ dự phòng, chưa thể tiếp nhận đăng ký.',
  SSE_GATEWAY_NOT_READY: 'Kênh cập nhật trực tiếp (SSE) đang khởi động, hệ thống sẽ tự kết nối lại.',
  MAX_CONNECTIONS_REACHED: 'Số kết nối trực tiếp (SSE) đang đạt ngưỡng tối đa. Vui lòng thử lại sau.',

  // Hot Path RuleErrorCode
  STUDENT_NOT_FOUND: 'Không tìm thấy hồ sơ sinh viên trong hệ thống.',
  SECTION_NOT_FOUND: 'Không tìm thấy lớp học phần.',
  EVENT_NOT_FOUND: 'Không tìm thấy bản ghi sự kiện đăng ký.',
  TERM_NOT_FOUND: 'Không tìm thấy học kỳ.',
  SECTION_FULL: 'Lớp học phần đã đủ sĩ số.',
  SECTION_NOT_OPEN: 'Lớp học phần hiện không ở trạng thái mở đăng ký.',
  ALREADY_ENROLLED_IN_COURSE: 'Bạn đã đăng ký học phần này trong học kỳ hiện tại.',
  NOT_ENROLLED_IN_SECTION: 'Bạn chưa đăng ký lớp học phần này nên không thể hủy.',
  STALE_EPOCH: 'Phiên mở cổng đăng ký đã thay đổi. Vui lòng tải lại dữ liệu.',
  DUPLICATE_EVENT_ID: 'Yêu cầu đăng ký này đã được tiếp nhận trước đó.',
  SEAT_CAPACITY_OVERFLOW: 'Không thể giữ chỗ vì lớp đã chạm giới hạn sĩ số tối đa.',
  DATABASE_CONSTRAINT_VIOLATION: 'Cơ sở dữ liệu từ chối thay đổi do vi phạm ràng buộc sĩ số hoặc dữ liệu.',
  SNAPSHOT_BLOCKED: 'Dữ liệu lớp học phần đang được đồng bộ lại, vui lòng thử lại sau.',
  NO_ACTIVE_WINDOW: 'Hiện chưa có đợt đăng ký tín chỉ nào đang mở.',
  WINDOW_NOT_ACTIVE: 'Đợt đăng ký hiện không ở trạng thái kích hoạt.',
  WINDOW_OUTSIDE_TIME_RANGE: 'Hiện đang ngoài khung thời gian của đợt đăng ký.',
  WINDOW_ACTION_NOT_ALLOWED: 'Đợt đăng ký hiện tại không cho phép thao tác bạn vừa chọn.',
  WINDOW_COHORT_NOT_ALLOWED: 'Khóa đào tạo của bạn chưa thuộc đối tượng được phép đăng ký trong đợt này.',
  WINDOW_FACULTY_NOT_ALLOWED: 'Khoa của bạn chưa thuộc phạm vi mở cổng của đợt đăng ký này.',
  WINDOW_NOT_ELIGIBLE: 'Bạn chưa đủ điều kiện tham gia đợt đăng ký hiện tại.',
  STUDENT_NOT_ACTIVE: 'Trạng thái học vụ của sinh viên hiện không cho phép đăng ký tín chỉ.',
  ENROLLMENT_BLOCKED: 'Tài khoản sinh viên đang bị khóa quyền đăng ký học phần.',
  TUITION_DEBT_EXCEEDED: 'Công nợ học phí vượt quá ngưỡng cho phép của quy chế hiện hành.',
  MISSING_PREREQUISITE: 'Chưa hoàn thành môn học tiên quyết theo quy định.',
  MISSING_PRIOR_STUDY: 'Chưa hoàn thành môn học trước theo quy định.',
  MISSING_COREQUISITE: 'Chưa đăng ký hoặc hoàn thành môn học song hành bắt buộc.',
  COURSE_ALREADY_PASSED_USE_IMPROVE: 'Bạn đã đạt học phần này trước đó. Hãy chọn chế độ "Học cải thiện" nếu muốn đăng ký lại.',
  USE_RETAKE_ACTION: 'Bạn từng học nhưng chưa đạt học phần này. Hãy chọn chế độ "Học lại".',
  RETAKE_REQUIRES_PRIOR_ATTEMPT: 'Không thể chọn "Học lại" khi chưa có kết quả học phần trước đó.',
  IMPROVE_NOT_ALLOWED: 'Quy chế học kỳ này không cho phép đăng ký học cải thiện điểm.',
  IMPROVE_REQUIRES_PASSED_COURSE: 'Chỉ có thể đăng ký "Học cải thiện" đối với môn đã đạt trước đó.',
  GRADE_TOO_HIGH_FOR_IMPROVE: 'Điểm hiện tại của môn học đã cao hơn mức tối đa được phép học cải thiện.',
  MAX_IMPROVE_ATTEMPTS_REACHED: 'Bạn đã sử dụng hết số lần học cải thiện cho phép đối với môn này.',
  BELOW_MIN_CREDITS: 'Tổng số tín chỉ đăng ký đang thấp hơn mức tối thiểu của quy chế.',
  CREDIT_LIMIT_EXCEEDED: 'Tổng số tín chỉ đăng ký vượt quá giới hạn tối đa cho phép.',
  SCHEDULE_CONFLICT: 'Lịch học của lớp này bị trùng tiết với lớp bạn đã đăng ký.',
  BUFFER_GAP_VIOLATION: 'Lịch học vi phạm khoảng đệm tiết nghỉ tối thiểu giữa hai lớp.',
  GATE_CLOSED: 'Cổng đăng ký trực tuyến hiện đang đóng hoặc tạm dừng.',
  KAFKA_PUBLISH_FAILED: 'Không thể chuyển yêu cầu vào hàng đợi xử lý. Vui lòng thử lại.',
  KAFKA_BACKPRESSURE: 'Hệ thống đang quá tải tạm thời. Vui lòng thử lại sau vài giây.',

  // Warm Path (core-java) codes — 400 Bad Request
  INVALID_KEYCLOAK_SUB: 'Mã định danh Keycloak (sub) không hợp lệ.',
  INVALID_LECTURER_STATUS: 'Trạng thái giảng viên không hợp lệ.',
  LECTURER_RESIGNED: 'Giảng viên đã nghỉ việc, không thể thực hiện chuyển trạng thái này.',
  INVALID_STUDENT_STATUS: 'Trạng thái học vụ của sinh viên không hợp lệ.',
  TERMINAL_STUDENT_STATUS: 'Sinh viên đang ở trạng thái kết thúc (tốt nghiệp hoặc buộc thôi học), không thể cập nhật.',
  INVALID_ACADEMIC_STANDING: 'Thông tin xếp loại học lực hoặc điểm tích lũy không hợp lệ.',
  NEGATIVE_TUITION_DEBT: 'Công nợ học phí không được là số âm.',
  INVALID_LETTER_GRADE: 'Điểm chữ không hợp lệ theo thang điểm hệ thống.',
  INVALID_GRADE_INPUT: 'Dữ liệu điểm học phần không hợp lệ.',
  INVALID_ATTEMPT_NUMBER: 'Số lần học (attempt) không hợp lệ.',
  INVALID_NUMERIC_SCORE: 'Điểm số phải nằm trong khoảng từ 0 đến 10.',
  INVALID_FACULTY_CODE: 'Mã khoa không hợp lệ.',
  INVALID_FACULTY_NAME: 'Tên khoa không hợp lệ.',
  INVALID_MAJOR_DATA: 'Thông tin ngành đào tạo không hợp lệ.',
  FACULTY_REQUIRED: 'Vui lòng chọn khoa trực thuộc.',
  INVALID_REQUIRED_CREDITS: 'Số tín chỉ yêu cầu tốt nghiệp phải lớn hơn hoặc bằng 1.',
  INVALID_CURRICULUM_DATA: 'Thông tin chương trình khung không hợp lệ.',
  MAJOR_REQUIRED: 'Vui lòng chọn ngành đào tạo.',
  COURSE_REQUIRED: 'Vui lòng chọn học phần.',
  INVALID_RECOMMENDED_SEMESTER: 'Học kỳ gợi ý phải nằm trong khoảng từ 1 đến 16.',
  INVALID_COURSE_CREDITS: 'Số tín chỉ học phần phải nằm trong khoảng từ 1 đến 20.',
  INVALID_COURSE_DATA: 'Thông tin học phần không hợp lệ.',
  INVALID_RELATION_TYPE: 'Loại quan hệ tiên quyết không hợp lệ.',
  INVALID_TERM_CODE: 'Mã học kỳ không hợp lệ.',
  INVALID_TERM_NAME: 'Tên học kỳ không hợp lệ.',
  INVALID_TERM_DATES: 'Ngày kết thúc học kỳ phải sau ngày bắt đầu.',
  INVALID_DAY_OF_WEEK: 'Thứ trong tuần phải nằm trong khoảng từ 1 (Thứ 2) đến 7 (Chủ nhật).',
  INVALID_START_PERIOD: 'Tiết bắt đầu phải nằm trong khoảng từ 1 đến 16.',
  INVALID_PERIOD_RANGE: 'Khoảng tiết học vượt quá giới hạn 16 tiết trong ngày.',
  INVALID_WEEKS_MASK: 'Chuỗi tuần học phải gồm đúng 20 ký tự nhị phân (0 hoặc 1).',
  INVALID_SCHEDULE_BITMASK: 'Dữ liệu lịch học bitmask không hợp lệ.',
  INVALID_ROOM_CODE: 'Mã phòng học không hợp lệ.',
  INVALID_SECTION_DATA: 'Thông tin lớp học phần hoặc sức chứa không hợp lệ.',
  EMPTY_SCHEDULES: 'Lớp học phần phải có ít nhất một khung giờ học.',
  SELF_OVERLAPPING_SCHEDULES: 'Các khung giờ học trong cùng lớp học phần đang bị trùng nhau.',
  CANCEL_REASON_REQUIRED: 'Vui lòng nhập lý do hủy lớp học phần.',
  INVALID_POLICY_CONFIGURATION: 'Cấu hình quy chế đăng ký không hợp lệ.',
  INVALID_GRADE_CODE: 'Mã điểm chữ trong quy chế không hợp lệ.',
  INVALID_WINDOW_ACTION: 'Thao tác đăng ký cho phép trong đợt không hợp lệ.',
  INVALID_WINDOW_CONFIGURATION: 'Cấu hình đợt đăng ký không hợp lệ.',
  INVALID_WINDOW_TIME_RANGE: 'Thời điểm đóng đợt đăng ký phải sau thời điểm mở.',
  INVALID_SURVEY_CAMPAIGN: 'Thông tin đợt khảo sát nguyện vọng không hợp lệ.',
  INVALID_SURVEY_ENTRY: 'Danh sách nguyện vọng không hợp lệ.',
  INVALID_SURVEY_PRIORITY: 'Độ ưu tiên nguyện vọng phải nằm trong khoảng từ 1 đến 5.',
  INVALID_SURVEY_STATE: 'Trạng thái đợt khảo sát không cho phép thực hiện thao tác này.',
  INVALID_SURVEY_TIME_RANGE: 'Thời điểm đóng khảo sát phải sau thời điểm mở.',
  INVALID_ENROLLMENT_DATA: 'Dữ liệu can thiệp ghi danh không hợp lệ.',
  MISSING_ADVISOR_TOOL_CONTEXT: 'Thiếu ngữ cảnh sinh viên để Trợ lý AI tra cứu dữ liệu.',
  INVALID_ADVISOR_TOOL_CONTEXT: 'Ngữ cảnh tra cứu Trợ lý AI không hợp lệ.',
  UNSAFE_ADVISOR_TOOL: 'Yêu cầu bị chặn bởi lớp bảo vệ an toàn của Trợ lý AI.',

  // Warm Path (core-java) codes — 404 Not Found
  ACADEMIC_TERM_NOT_FOUND: 'Không tìm thấy học kỳ.',
  FACULTY_NOT_FOUND: 'Không tìm thấy khoa.',
  MAJOR_NOT_FOUND: 'Không tìm thấy ngành đào tạo.',
  CURRICULUM_NOT_FOUND: 'Không tìm thấy chương trình khung.',
  COURSE_NOT_FOUND: 'Không tìm thấy học phần.',
  PREREQUISITE_NOT_FOUND: 'Không tìm thấy ràng buộc môn học tiên quyết.',
  COURSE_SECTION_NOT_FOUND: 'Không tìm thấy lớp học phần.',
  LECTURER_NOT_FOUND: 'Không tìm thấy hồ sơ giảng viên.',
  ENROLLMENT_NOT_FOUND: 'Không tìm thấy thông tin đăng ký học phần.',
  ENROLLMENT_POLICY_NOT_FOUND: 'Không tìm thấy quy chế đăng ký.',
  ACTIVE_POLICY_NOT_FOUND: 'Học kỳ này chưa kích hoạt quy chế đăng ký.',
  POLICY_SNAPSHOT_NOT_FOUND: 'Học kỳ này chưa xuất bản snapshot quy chế cho cổng đăng ký.',
  REGISTRATION_WINDOW_NOT_FOUND: 'Không tìm thấy đợt đăng ký tín chỉ.',
  SURVEY_CAMPAIGN_NOT_FOUND: 'Không tìm thấy đợt khảo sát nguyện vọng.',
  KEYCLOAK_USER_NOT_FOUND: 'Không tìm thấy tài khoản tương ứng trên Keycloak.',

  // Warm Path (core-java) codes — 409 Conflict
  ACADEMIC_TERM_ALREADY_EXISTS: 'Mã học kỳ này đã tồn tại trong hệ thống.',
  INVALID_TERM_STATUS_TRANSITION: 'Không thể chuyển học kỳ sang trạng thái này từ trạng thái hiện tại.',
  FACULTY_ALREADY_EXISTS: 'Mã khoa này đã tồn tại.',
  MAJOR_ALREADY_EXISTS: 'Mã ngành đào tạo này đã tồn tại.',
  CURRICULUM_ALREADY_EXISTS: 'Chương trình khung cho ngành và khóa này đã tồn tại.',
  CURRICULUM_COURSE_DUPLICATE: 'Học phần này đã có trong chương trình khung.',
  COURSE_CODE_EXISTS: 'Mã học phần này đã tồn tại.',
  PREREQUISITE_ALREADY_EXISTS: 'Môn học ràng buộc này đã được khai báo trước đó.',
  PREREQUISITE_CYCLE_DETECTED: 'Phát hiện vòng lặp phụ thuộc tiên quyết giữa các học phần.',
  SECTION_CODE_EXISTS: 'Mã lớp học phần này đã tồn tại trong học kỳ.',
  LECTURER_SCHEDULE_CONFLICT: 'Giảng viên bị trùng lịch giảng dạy với một lớp học phần khác.',
  CAPACITY_BELOW_ENROLLED: 'Sức chứa tối đa mới không được nhỏ hơn số sinh viên đã đăng ký.',
  INVALID_SECTION_TRANSITION: 'Không thể chuyển lớp học phần sang trạng thái mới từ trạng thái hiện tại.',
  ALREADY_CANCELLED: 'Lớp học phần này đã ở trạng thái hủy.',
  SECTION_HAS_ENROLLED_STUDENTS: 'Không thể thực hiện thao tác vì lớp đã có sinh viên đăng ký.',
  SECTION_NOT_READY_TO_PUBLISH: 'Lớp học phần chưa đủ điều kiện mở (cần có lịch học và sức chứa hợp lệ).',
  SECTION_ZERO_ENROLLED: 'Lớp học phần hiện chưa có sinh viên nào đăng ký.',
  SECTION_FULL_OR_UNAVAILABLE: 'Lớp học phần đã đầy hoặc không còn ở trạng thái mở.',
  LECTURER_CODE_EXISTS: 'Mã giảng viên này đã tồn tại.',
  LECTURER_EMAIL_EXISTS: 'Email giảng viên này đã được sử dụng.',
  STUDENT_CODE_EXISTS: 'Mã sinh viên này đã tồn tại.',
  STUDENT_EMAIL_EXISTS: 'Email sinh viên này đã được sử dụng.',
  KEYCLOAK_USER_ALREADY_EXISTS: 'Tài khoản đăng nhập đã tồn tại trên Keycloak.',
  REGISTRATION_GATE_OPEN: 'Cổng đăng ký tự động đang mở, thao tác can thiệp trực tiếp tạm thời bị khóa.',
  DUPLICATE_COURSE_ENROLLMENT: 'Sinh viên đã đăng ký học phần này trong học kỳ.',
  SECTION_CANCELLED: 'Lớp học phần này đã bị hủy.',
  ALREADY_DROPPED: 'Lớp học phần này đã được hủy trước đó.',
  CROSS_TERM_TRANSFER: 'Không thể chuyển sinh viên giữa hai lớp thuộc khác học kỳ.',
  SAME_SECTION_TRANSFER: 'Lớp nguồn và lớp đích không được trùng nhau khi chuyển lớp.',
  POLICY_CODE_EXISTS: 'Mã quy chế đăng ký này đã tồn tại trong học kỳ.',
  SECTION_TERM_MISMATCH: 'Lớp học phần không thuộc học kỳ đang chọn.',
  INVALID_WINDOW_STATE: 'Trạng thái đợt đăng ký không cho phép thực hiện chuyển trạng thái này.',
  SURVEY_CAMPAIGN_CLOSED: 'Đợt khảo sát nguyện vọng đã đóng, không thể gửi hoặc chỉnh sửa.',
  SURVEY_COHORT_NOT_ELIGIBLE: 'Khóa của bạn không thuộc đối tượng tham gia đợt khảo sát này.',
  DUPLICATE_SURVEY_COURSE: 'Danh sách nguyện vọng có học phần bị trùng lặp.',
  INACTIVE_COURSE: 'Học phần này hiện đang tạm ngưng mở.',

  // Warm Path (core-java) codes — 502 Bad Gateway
  KEYCLOAK_AUTH_FAILED: 'Không thể xác thực dịch vụ quản trị tài khoản Keycloak.',
  KEYCLOAK_PROVISIONING_FAILED: 'Cấp phát tài khoản trên Keycloak thất bại. Vui lòng thử lại.',
  KEYCLOAK_ROLE_NOT_FOUND: 'Không tìm thấy vai trò tương ứng trong realm Keycloak.',
  KEYCLOAK_ROLE_ASSIGNMENT_FAILED: 'Gán vai trò cho tài khoản trên Keycloak thất bại.',
  KEYCLOAK_STATUS_UPDATE_FAILED: 'Đồng bộ trạng thái khóa/mở tài khoản trên Keycloak thất bại.',
  KEYCLOAK_PASSWORD_RESET_FAILED: 'Đặt lại mật khẩu trên Keycloak thất bại.',
  KEYCLOAK_DELETE_FAILED: 'Xóa tài khoản bồi hoàn trên Keycloak thất bại.',
};

const STATUS_FALLBACK_TITLES_VI: Record<number, string> = {
  400: 'Dữ liệu không hợp lệ',
  401: 'Chưa xác thực',
  403: 'Không có quyền truy cập',
  404: 'Không tìm thấy dữ liệu',
  409: 'Xung đột trạng thái',
  422: 'Không thỏa điều kiện nghiệp vụ',
  429: 'Vượt quá giới hạn tần suất',
  500: 'Lỗi hệ thống',
  502: 'Lỗi kết nối dịch vụ',
  503: 'Dịch vụ tạm thời gián đoạn',
};

const STATUS_FALLBACK_MESSAGES_VI: Record<number, string> = {
  400: 'Yêu cầu gửi lên chưa đúng định dạng hoặc thiếu thông tin bắt buộc.',
  401: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
  403: 'Bạn không có quyền thực hiện thao tác này.',
  404: 'Không tìm thấy thông tin tương ứng trong hệ thống.',
  409: 'Thao tác bị từ chối do xung đột trạng thái dữ liệu.',
  422: 'Yêu cầu không đáp ứng quy chế hoặc điều kiện nghiệp vụ hiện hành.',
  429: 'Bạn gửi yêu cầu quá nhanh. Vui lòng chờ một lát rồi thử lại.',
  500: 'Hệ thống gặp sự cố không mong muốn. Vui lòng thử lại sau.',
  502: 'Không thể kết nối tới dịch vụ xử lý phía sau.',
  503: 'Hệ thống hiện đang bận hoặc tạm ngừng bảo trì. Vui lòng thử lại sau.',
};

export function formatProblemMessage(error: unknown): FormattedProblem {
  if (error instanceof ApiProblemError) {
    const { problem, retryAfterSeconds } = error;
    const mapped = PROBLEM_ERROR_MESSAGES_VI[problem.errorCode];
    let message =
      mapped ??
      STATUS_FALLBACK_MESSAGES_VI[problem.status] ??
      'Yêu cầu không thể hoàn tất.';

    if (!mapped && problem.detail) {
      message = `${message} (${problem.detail})`;
    }

    if (
      (problem.errorCode === 'RATE_LIMIT_EXCEEDED' ||
        problem.errorCode === 'AI_ADVISOR_RATE_LIMITED' ||
        problem.status === 429) &&
      retryAfterSeconds !== null &&
      retryAfterSeconds > 0
    ) {
      message = `${message} Vui lòng thử lại sau ${retryAfterSeconds} giây.`;
    }

    return {
      title: STATUS_FALLBACK_TITLES_VI[problem.status] ?? 'Yêu cầu thất bại',
      message,
      status: problem.status,
      errorCode: problem.errorCode,
      detail: problem.detail || null,
      errors: problem.errors,
      retryAfterSeconds,
    };
  }

  if (isProblemDetail(error)) {
    return formatProblemMessage(new ApiProblemError(error));
  }

  if (error instanceof TypeError) {
    return {
      title: 'Lỗi kết nối mạng',
      message: 'Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng và thử lại.',
      status: null,
      errorCode: 'NETWORK_ERROR',
      detail: error.message || null,
      retryAfterSeconds: null,
    };
  }

  if (error instanceof Error) {
    return {
      title: 'Đã xảy ra lỗi',
      message: error.message || 'Thao tác không thành công.',
      status: null,
      errorCode: 'CLIENT_ERROR',
      detail: error.message || null,
      retryAfterSeconds: null,
    };
  }

  return {
    title: 'Đã xảy ra lỗi',
    message: 'Không thể hoàn tất thao tác. Vui lòng thử lại.',
    status: null,
    errorCode: 'UNKNOWN_ERROR',
    detail: null,
    retryAfterSeconds: null,
  };
}
