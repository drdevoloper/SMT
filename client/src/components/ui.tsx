import { ReactNode } from 'react';
import type { TripStatus } from '../lib/types';

export const Spinner = () => (
  <div className="h-8 w-8 animate-spin rounded-full border-2 border-gold-500 border-t-transparent" />
);

const STATUS_STYLE: Record<TripStatus, string> = {
  'Booking': 'bg-sky-500/15 text-sky-300',
  'Vehicle Started': 'bg-indigo-500/15 text-indigo-300',
  'In Transit': 'bg-amber-500/15 text-amber-300',
  'Delivered': 'bg-teal-500/15 text-teal-300',
  'Completed': 'bg-emerald-500/15 text-emerald-300',
  'Cancelled': 'bg-red-500/15 text-red-300',
};

export function StatusBadge({ status }: { status: TripStatus }) {
  return <span className={`badge ${STATUS_STYLE[status] || 'bg-white/10'}`}>{status}</span>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label className="label">{label}{hint && <span className="ml-1 normal-case tracking-normal opacity-70">· {hint}</span>}</label>
      {children}
    </div>
  );
}
