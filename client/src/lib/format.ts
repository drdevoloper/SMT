export const inr = (v: number | undefined | null) =>
  '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Number(v || 0));

export const num = (v: number | undefined | null, d = 0) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: d }).format(Number(v || 0));

export const shortDate = (d: string) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }) : '';

export const inputDate = (d?: string) => (d ? new Date(d).toISOString().slice(0, 10) : '');
