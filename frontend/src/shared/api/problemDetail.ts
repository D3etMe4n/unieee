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

  // Warm Path (core-java) codes
  ACADEMIC_TERM_NOT_FOUND: 'Không tìm thấy học kỳ.',
  COURSE_NOT_FOUND: 'Không tìm thấy học phần.',
  COURSE_SECTION_NOT_FOUND: 'Không tìm thấy lớp học phần.',
  LECTURER_NOT_FOUND: 'Không tìm thấy hồ sơ giảng viên.',
  ENROLLMENT_NOT_FOUND: 'Không tìm thấy thông tin đăng ký học phần.',
  ACTIVE_POLICY_NOT_FOUND: 'Học kỳ này chưa kích hoạt quy chế đăng ký.',
  SURVEY_CAMPAIGN_NOT_FOUND: 'Không tìm thấy đợt khảo sát nguyện vọng.',
  SURVEY_CAMPAIGN_CLOSED: 'Đợt khảo sát nguyện vọng đã đóng, không thể gửi hoặc chỉnh sửa.',
  SURVEY_COHORT_NOT_ELIGIBLE: 'Khóa của bạn không thuộc đối tượng tham gia đợt khảo sát này.',
  DUPLICATE_SURVEY_COURSE: 'Danh sách nguyện vọng có học phần bị trùng lặp.',
  INACTIVE_COURSE: 'Học phần này hiện đang tạm ngưng mở.',
  INVALID_SURVEY_ENTRY: 'Danh sách nguyện vọng không hợp lệ.',
  INVALID_SURVEY_PRIORITY: 'Độ ưu tiên nguyện vọng phải nằm trong khoảng từ 1 đến 5.',
  REGISTRATION_GATE_OPEN: 'Cổng đăng ký tự động đang mở, thao tác can thiệp trực tiếp tạm thời bị khóa.',
  SECTION_CANCELLED: 'Lớp học phần này đã bị hủy.',
  DUPLICATE_COURSE_ENROLLMENT: 'Sinh viên đã đăng ký học phần này trong học kỳ.',
  ALREADY_DROPPED: 'Lớp học phần này đã được hủy trước đó.',
  MISSING_ADVISOR_TOOL_CONTEXT: 'Thiếu ngữ cảnh sinh viên để Trợ lý AI tra cứu dữ liệu.',
  INVALID_ADVISOR_TOOL_CONTEXT: 'Ngữ cảnh tra cứu Trợ lý AI không hợp lệ.',
  UNSAFE_ADVISOR_TOOL: 'Yêu cầu bị chặn bởi lớp bảo vệ an toàn của Trợ lý AI.',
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
