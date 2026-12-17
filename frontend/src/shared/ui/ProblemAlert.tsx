import { formatProblemMessage } from '@/shared/api/problemDetail';
import { AlertTriangleIcon, XIcon } from '@/shared/ui/icons';

interface ProblemAlertProps {
  error: unknown;
  title?: string;
  onDismiss?: () => void;
}

export function ProblemAlert({ error, title, onDismiss }: ProblemAlertProps) {
  if (!error) {
    return null;
  }

  const formatted = formatProblemMessage(error);
  const fieldEntries = formatted.errors ? Object.entries(formatted.errors) : [];

  return (
    <div className="problem-alert" role="alert" aria-live="polite">
      <div className="problem-alert-header">
        <div className="problem-alert-title-row">
          <AlertTriangleIcon />
          <span>{title ?? formatted.title}</span>
          <span className="badge badge-danger mono">{formatted.errorCode}</span>
        </div>
        {onDismiss ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={onDismiss}
            aria-label="Đóng thông báo lỗi"
          >
            <XIcon />
            Đóng
          </button>
        ) : null}
      </div>

      <p style={{ margin: 0 }}>{formatted.message}</p>

      {formatted.retryAfterSeconds !== null && formatted.retryAfterSeconds > 0 ? (
        <p style={{ margin: 0 }} className="text-muted tabular-nums">
          Thời gian chờ đề xuất: {formatted.retryAfterSeconds} giây.
        </p>
      ) : null}

      {fieldEntries.length > 0 ? (
        <ul className="problem-alert-errors">
          {fieldEntries.map(([field, msg]) => (
            <li key={field}>
              <span className="mono">{field}</span>: {msg}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
