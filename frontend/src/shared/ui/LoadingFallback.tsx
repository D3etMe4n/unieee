export function LoadingFallback() {
  return (
    <div role="status" aria-live="polite" style={{ padding: '2rem', fontFamily: 'sans-serif' }}>
      Loading workspace...
    </div>
  );
}
