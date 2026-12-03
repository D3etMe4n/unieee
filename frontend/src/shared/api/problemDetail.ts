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
