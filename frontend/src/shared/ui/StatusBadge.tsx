export type BadgeTone = 'confirmed' | 'reserved' | 'danger' | 'neutral' | 'accent';

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  mono?: boolean;
}

export function StatusBadge({ label, tone = 'neutral', mono = false }: StatusBadgeProps) {
  const className = `badge badge-${tone}${mono ? ' mono' : ''}`;
  return <span className={className}>{label}</span>;
}
