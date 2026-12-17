export function LoadingFallback({ label = 'Đang tải không gian làm việc...' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="ledger-panel"
      style={{ margin: '1rem auto', maxWidth: '32rem', textAlign: 'center' }}
    >
      <p style={{ margin: 0 }} className="text-muted">
        {label}
      </p>
    </div>
  );
}
