import { ReactNode } from 'react';

export const Spinner = () => (
  <div className="h-8 w-8 animate-spin rounded-full border-2 border-gold-500 border-t-transparent" />
);

export function StatusBadge({ status }: { status: 'RUNNING' | 'COMPLETED' }) {
  const running = status === 'RUNNING';
  return (
    <span className={`badge ${running ? 'bg-amber-500/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
      {running ? '● Running' : '✓ Completed'}
    </span>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}

export function Money({ value, className = '' }: { value: number; className?: string }) {
  const neg = value < 0;
  return <span className={`${neg ? 'text-red-400' : ''} ${className}`}>{'₹' + Math.round(value).toLocaleString('en-IN')}</span>;
}
