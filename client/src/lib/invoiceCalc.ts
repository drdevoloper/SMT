// Mirror of server/src/utils/invoiceCalc.js for the live invoice preview.
// The server recalculates every total on save and on issue; server/test/invoice-mirror.test.js
// checks that both files give identical results.
/* eslint-disable @typescript-eslint/no-explicit-any */
function istParts(date: any) {
  const d = new Date(new Date(date).getTime() + 330 * 60000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
}
const toPaise = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.round(x * 100) : 0;
};
const toRupees = (p: number) => p / 100;

/**
 * Invoice amount rules (explicit, see docs/CHANGES.md):
 *   line amount   = rate × qty                       (rate defaults to the trip's Party Freight)
 *   lines total   = Σ line amounts
 *   charges       = Σ additional charges (e.g. halting, loading)
 *   taxable       = lines + charges − discount       (discount cannot exceed lines + charges)
 *   GST           = none | CGST+SGST (rate split in half) | IGST (full rate) on the taxable value
 *                   (under reverse charge the tax is shown as payable by the recipient and NOT added)
 *   roundOff      = to the nearest rupee when roundToRupee is on
 *   total         = taxable + GST (+ roundOff)
 *   charge amount = rate × qty when a rate is given (e.g. halting 3500/day × 7), otherwise the amount typed
 *   advance       = amount already received (defaults to the trips' party advance), capped at the total
 *   balanceDue    = total − advance           (later payments reduce it further — see balanceOf)
 */
export function computeInvoiceTotals(inv: any = {}) {
  const lines = (inv.lines || []).map((l: any) => {
    const qty = Number.isFinite(Number(l.qty)) && Number(l.qty) > 0 ? Number(l.qty) : 1;
    const amountP = Math.round(toPaise(l.rate) * qty);
    return { ...l, qty, amount: toRupees(amountP), _p: amountP };
  });
  const linesP = lines.reduce((a: number, l: any) => a + l._p, 0);
  const charges = (inv.charges || []).map((c: any) => {
    const hasRate = Number.isFinite(Number(c.rate)) && Number(c.rate) > 0 && c.rate !== '' && c.rate !== null;
    const qty = Number.isFinite(Number(c.qty)) && Number(c.qty) > 0 ? Number(c.qty) : 1;
    const amountP = hasRate ? Math.round(toPaise(c.rate) * qty) : toPaise(c.amount);
    return { ...c, qty: hasRate ? qty : (c.qty ?? null), amount: toRupees(amountP), _p: amountP };
  });
  const chargesP = charges.reduce((a: number, c: any) => a + c._p, 0);
  const grossP = linesP + chargesP;
  const discountP = Math.min(Math.max(0, toPaise(inv.discount)), Math.max(0, grossP));
  const taxableP = grossP - discountP;

  const mode = inv.tax?.mode || 'none';
  const rate = Math.max(0, Math.min(100, Number(inv.tax?.rate) || 0));
  let cgstP = 0, sgstP = 0, igstP = 0;
  if (mode === 'cgst_sgst' && rate > 0) { cgstP = Math.round((taxableP * rate) / 200); sgstP = cgstP; }
  if (mode === 'igst' && rate > 0) igstP = Math.round((taxableP * rate) / 100);
  const taxP = cgstP + sgstP + igstP;
  const chargedTaxP = inv.tax?.reverseCharge ? 0 : taxP;

  const beforeRoundP = taxableP + chargedTaxP;
  const roundTo = inv.roundToRupee === false ? beforeRoundP : Math.round(beforeRoundP / 100) * 100;
  const roundOffP = roundTo - beforeRoundP;
  const advanceP = Math.min(Math.max(0, toPaise(inv.advance)), Math.max(0, roundTo));

  return {
    lines: lines.map(({ _p, ...l }: any) => l),
    charges: charges.map(({ _p, ...c }: any) => c),
    totals: {
      lines: toRupees(linesP), charges: toRupees(chargesP), discount: toRupees(discountP), taxable: toRupees(taxableP),
      cgst: toRupees(cgstP), sgst: toRupees(sgstP), igst: toRupees(igstP), taxTotal: toRupees(taxP),
      roundOff: toRupees(roundOffP), total: toRupees(roundTo),
      advance: toRupees(advanceP), balanceDue: toRupees(roundTo - advanceP),
    },
  };
}

/** Still to be received: total − advance (already received) − recorded payments. */
export const balanceOf = (inv: any) => toRupees(Math.max(0, toPaise(inv?.totals?.total) - toPaise(inv?.totals?.advance) - toPaise(inv?.amountPaid)));

/** Start of "today" in India time, as a comparable YYYYMMDD number. */
const dayKey = (d: any) => { const p = istParts(d); return p.y * 10000 + (p.m + 1) * 100 + p.d; };

/**
 * Displayed status.
 *   Draft / Cancelled                         -> as stored
 *   Issued and amountPaid ≥ total             -> Paid
 *   Issued, balance > 0, due date before today (India time) -> Overdue
 *   Issued and 0 < amountPaid < total         -> Partially Paid
 *   otherwise                                 -> Issued
 * The due date is invoice date + payment terms (days). With 0 days there is no due date,
 * so the invoice never becomes Overdue.
 */
export function effectiveStatus(inv: any, now = new Date()) {
  if (!inv || inv.status !== 'Issued') return inv?.status || 'Draft';
  // The advance received before billing counts as paid.
  const total = toPaise(inv.totals?.total), paid = toPaise(inv.amountPaid) + toPaise(inv.totals?.advance);
  if (total > 0 && paid >= total) return 'Paid';
  if (total <= 0) return 'Paid';
  if (inv.dueDate && dayKey(inv.dueDate) < dayKey(now)) return 'Overdue';
  if (paid > 0) return 'Partially Paid';
  return 'Issued';
}

export function dueDateFor(invoiceDate: any, days: any) {
  const d = Number(days) || 0;
  if (!invoiceDate || d <= 0) return null;
  return new Date(new Date(invoiceDate).getTime() + d * 86400000);
}

/** Default invoice line for a trip. Rate = Party Freight (1st FERIGHT). */
export function lineFromTrip(t: any) {
  return {
    tripId: t._id,
    tripDate: t.date,
    description: '',
    vehicleNo: t.vehicleNo || '',
    containerNo: t.containerNo || '',
    size: t.size == null ? '' : String(t.size),
    weight: t.weight || '',
    from: t.from || '',
    to: t.to || '',
    rate: Number(t.partyFreight) || 0,
    qty: 1,
  };
}

export function formatInvoiceNo(prefix: string, seq: number) {
  return `${(prefix || '').trim()}${seq}`;
}

/* ---------------------------------------------------------------- words ---- */
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`;
}
function threeDigits(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? twoDigits(r) : ''].filter(Boolean).join(' ');
}
/** Whole number in the Indian system (Crore, Lakh, Thousand, Hundred). */
export function indianWords(num: number): string {
  let n = Math.floor(Math.abs(num));
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(`${crore > 99 ? indianWords(crore) : twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (n) parts.push(threeDigits(n));
  return parts.join(' ');
}

/** "Fifty Thousand Only", "One Lakh Two Thousand Five Hundred and Fifty Paise Only". */
export function amountInWords(amount: unknown): string {
  const p = Math.round(Math.abs(Number(amount) || 0) * 100);
  const rupees = Math.floor(p / 100), paise = p % 100;
  const neg = Number(amount) < 0 ? 'Minus ' : '';
  if (!paise) return `${neg}${indianWords(rupees)} Only`;
  return `${neg}${rupees ? indianWords(rupees) + ' and ' : ''}${twoDigits(paise)} Paise Only`;
}

/* ------------------------------------------------------- printed table ---- */
/** 50000 -> "50000", 1234.5 -> "1234.50" (bill style inside the table). */
export const plain = (v: unknown) => {
  const x = Math.round((Number(v) || 0) * 100) / 100;
  return Number.isInteger(x) ? String(x) : x.toFixed(2);
};
/** 81500 -> "81,500" (bill style in the TOTAL / BALANCE box). */
export const grouped = (v: unknown) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Number(v) || 0);

/**
 * Rows of the item table exactly as printed (PDF and live preview share this):
 *   trip lines   Vehicle | Container | Size | Weight | Rate | Amount
 *   charges      Halting | 25.11.2026 – 01.12.2026 | | 3500 /day | 3500 X 7 | 24500
 *   advance      Advance | Received | | | | (-) 46000
 * plus summary rows under the table (only when discount / GST / round-off exist).
 */
export function invoiceRows(d: any) {
  const rows: { cells: string[]; sub?: string }[] = [];
  const many = (d.lines || []).length > 1;
  for (const l of d.lines || []) {
    const sub = [l.description, (many || l.description) && (l.from || l.to) ? `${l.from || ''} → ${l.to || ''}` : ''].filter(Boolean).join('  ·  ');
    rows.push({ cells: [l.vehicleNo || '', l.containerNo || '', String(l.size ?? ''), l.weight || '', `${plain(l.rate)}${Number(l.qty ?? 1) !== 1 ? ` X ${l.qty}` : ''}`, plain(l.amount)], sub });
  }
  for (const c of d.charges || []) {
    if (!c.label && !Number(c.amount)) continue;
    const hasRate = Number(c.rate) > 0;
    const q = Number(c.qty);
    rows.push({ cells: [c.label || '', c.detail || '', '', hasRate && c.unit ? `${plain(c.rate)} /${c.unit}` : '',
      hasRate ? (q && q !== 1 ? `${plain(c.rate)} X ${q}` : plain(c.rate)) : '', plain(c.amount)] });
  }
  const t = d.totals || {};
  if (Number(t.advance) > 0) rows.push({ cells: ['Advance', 'Received', '', '', '', `(-) ${plain(t.advance)}`] });

  const extra: [string, number | null][] = [];
  const rate = Number(d.tax?.rate) || 0;
  if (Number(t.discount) || Number(t.taxTotal) || Number(t.roundOff)) extra.push(['Sub Total', Number(t.lines) + Number(t.charges)]);
  if (Number(t.discount)) extra.push(['Less: Discount', -t.discount]);
  if (Number(t.taxTotal) && Number(t.discount)) extra.push(['Taxable Value', t.taxable]);
  if (Number(t.cgst)) extra.push([`CGST @ ${rate / 2}%`, t.cgst]);
  if (Number(t.sgst)) extra.push([`SGST @ ${rate / 2}%`, t.sgst]);
  if (Number(t.igst)) extra.push([`IGST @ ${rate}%`, t.igst]);
  if (d.tax?.reverseCharge && Number(t.taxTotal)) extra.push(['Tax payable by recipient (reverse charge) — not included', null]);
  if (Number(t.roundOff)) extra.push(['Round off', t.roundOff]);
  return { rows, extra };
}
