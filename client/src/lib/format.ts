export const inr = (v: number | undefined | null) => {
  const x = Number(v || 0);
  return (x < 0 ? '−₹' : '₹') + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.abs(x));
};

export const num = (v: number | undefined | null, d = 0) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: d }).format(Number(v || 0));

export const shortDate = (d: string) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit', timeZone: 'Asia/Kolkata' }) : '';

/** DD.MM.YYYY in India time — invoice style. */
export const dotDate = (d?: string) => { const s = inputDate(d); return s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : ''; };

/** ₹ with paise when needed. */
export const inr2 = (v: number | undefined | null) => {
  const x = Number(v || 0);
  return (x < 0 ? '−₹' : '₹') + new Intl.NumberFormat('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Math.abs(x));
};

// Calendar day in India time as YYYY-MM-DD (trip dates may be stored at UTC or IST midnight).
export const inputDate = (d?: string | Date) => {
  if (!d) return '';
  const t = new Date(d).getTime();
  return Number.isFinite(t) ? new Date(t + 330 * 60000).toISOString().slice(0, 10) : '';
};
export const today = () => inputDate(new Date());
