import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeInvoiceTotals, invoiceRows, effectiveStatus, balanceOf, amountInWords, indianWords, lineFromTrip, dueDateFor, formatInvoiceNo } from '../src/utils/invoiceCalc.js';
import { renderInvoicePdf, money } from '../src/utils/invoicePdf.js';
import { invoiceSchema, paymentSchema, companySettingsSchema } from '../src/utils/validators.js';

test('bill 2812: one line, no tax -> total 50000, "Fifty Thousand Only"', () => {
  const { totals, lines } = computeInvoiceTotals({ lines: [{ rate: 50000 }], tax: { mode: 'none' } });
  assert.equal(lines[0].amount, 50000);
  assert.equal(totals.total, 50000);
  assert.equal(totals.taxTotal, 0);
  assert.equal(amountInWords(totals.total), 'Fifty Thousand Only');
});

test('multiple trips + charges + discount + CGST/SGST', () => {
  const { totals } = computeInvoiceTotals({
    lines: [{ rate: 60000 }, { rate: 60000 }], charges: [{ label: 'Halting', amount: 1500 }], discount: 500,
    tax: { mode: 'cgst_sgst', rate: 5 },
  });
  assert.deepEqual(totals, { lines: 120000, charges: 1500, discount: 500, taxable: 121000, cgst: 3025, sgst: 3025, igst: 0, taxTotal: 6050, roundOff: 0, total: 127050, advance: 0, balanceDue: 127050 });
});

test('IGST, paise and round-off to the rupee', () => {
  const { totals } = computeInvoiceTotals({ lines: [{ rate: 1234.55 }], tax: { mode: 'igst', rate: 12 } });
  assert.equal(totals.igst, 148.15);       // 1234.55 × 12% = 148.146 -> 148.15
  assert.equal(totals.total, 1383);        // 1382.70 -> 1383
  assert.equal(totals.roundOff, 0.3);
  const exact = computeInvoiceTotals({ lines: [{ rate: 1234.55 }], tax: { mode: 'igst', rate: 12 }, roundToRupee: false }).totals;
  assert.equal(exact.total, 1382.7);
});

test('reverse charge: tax shown but not added to the total', () => {
  const { totals } = computeInvoiceTotals({ lines: [{ rate: 10000 }], tax: { mode: 'cgst_sgst', rate: 5, reverseCharge: true } });
  assert.equal(totals.taxTotal, 500);
  assert.equal(totals.total, 10000);
});

test('no floating-point drift on many small amounts', () => {
  const { totals } = computeInvoiceTotals({ lines: Array.from({ length: 10 }, () => ({ rate: 0.1 })), roundToRupee: false });
  assert.equal(totals.total, 1);
});

test('discount can never make the invoice negative; qty multiplies the rate', () => {
  assert.equal(computeInvoiceTotals({ lines: [{ rate: 100 }], discount: 999 }).totals.total, 0);
  assert.equal(computeInvoiceTotals({ lines: [{ rate: 25000, qty: 2 }] }).totals.total, 50000);
});

test('status rules: Paid / Partially Paid / Overdue / Issued / Draft / Cancelled', () => {
  const base = { status: 'Issued', totals: { total: 50000 }, amountPaid: 0, dueDate: null };
  const now = new Date('2026-12-03T06:00:00Z');
  assert.equal(effectiveStatus(base, now), 'Issued');
  assert.equal(effectiveStatus({ ...base, amountPaid: 20000 }, now), 'Partially Paid');
  assert.equal(effectiveStatus({ ...base, amountPaid: 50000 }, now), 'Paid');
  assert.equal(effectiveStatus({ ...base, dueDate: new Date('2026-12-02T00:00:00Z') }, now), 'Overdue');
  assert.equal(effectiveStatus({ ...base, dueDate: new Date('2026-12-03T00:00:00Z') }, now), 'Issued'); // due today is not overdue
  assert.equal(effectiveStatus({ ...base, amountPaid: 50000, dueDate: new Date('2026-01-01') }, now), 'Paid');
  assert.equal(effectiveStatus({ ...base, status: 'Draft' }, now), 'Draft');
  assert.equal(effectiveStatus({ ...base, status: 'Cancelled' }, now), 'Cancelled');
  assert.equal(balanceOf({ ...base, amountPaid: 12345.67 }), 37654.33);
});

test('due date = invoice date + terms; 0 days = no due date', () => {
  assert.equal(dueDateFor(new Date('2026-10-02'), 0), null);
  assert.equal(dueDateFor(new Date('2026-10-02T00:00:00Z'), 15).toISOString().slice(0, 10), '2026-10-17');
});

test('amount in words (Indian system)', () => {
  assert.equal(indianWords(127050), 'One Lakh Twenty Seven Thousand Fifty');
  assert.equal(amountInWords(127050), 'One Lakh Twenty Seven Thousand Fifty Only');
  assert.equal(amountInWords(10000000), 'One Crore Only');
  assert.equal(amountInWords(1234.5), 'One Thousand Two Hundred Thirty Four and Fifty Paise Only');
  assert.equal(amountInWords(0), 'Zero Only');
  assert.equal(amountInWords(115), 'One Hundred Fifteen Only');
});

test('invoice line from a trip uses PARTY freight (1st FERIGHT) as the rate', () => {
  const l = lineFromTrip({ _id: 'x', date: new Date('2026-10-02'), vehicleNo: 'TN88K7504', containerNo: 'TIIU7860966', size: 40, weight: '14+', from: 'ECCT', to: 'KALASHIPALAYA', partyFreight: 50000, vehicleFreight: 49000 });
  assert.equal(l.rate, 50000);
  assert.equal(l.size, '40');
});

test('invoice numbers: plain bill numbers by default, optional prefix', () => {
  assert.equal(formatInvoiceNo('', 2865), '2865');
  assert.equal(formatInvoiceNo('SMT/', 2865), 'SMT/2865');
});

test('PDF renders for an issued snapshot and a draft', async () => {
  const company = { name: 'Test Transport', addressLines: ['Line 1'], bank: { accountNo: '123' } };
  const { lines, totals } = computeInvoiceTotals({ lines: [{ vehicleNo: 'TN88K7504', rate: 50000 }] });
  const pdf = await renderInvoicePdf({ invoiceNo: '2812', invoiceDate: new Date('2026-10-02'), billTo: { name: 'SLB Transport' }, lines, totals, company });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 5000);
  const draft = await renderInvoicePdf({ invoiceDate: new Date(), lines: [], totals: {}, company: {}, watermark: 'DRAFT' });
  assert.equal(draft.subarray(0, 5).toString(), '%PDF-');
  assert.equal(money(50000), '50000');
  assert.equal(money(1234.5), '1234.50');
});

test('invoice validation: GSTIN format, negative rate, unknown fields stripped', () => {
  const ok = invoiceSchema.parse({ invoiceDate: '2026-10-02', lines: [{ rate: '50000' }], billTo: { name: 'SLB', gstin: '33egaps4876n1zp' }, totals: { total: 1 }, status: 'Issued', invoiceNo: '1' });
  assert.equal(ok.billTo.gstin, '33EGAPS4876N1ZP');
  assert.equal(ok.status, undefined);      // cannot set status / number / totals from the client
  assert.equal(ok.invoiceNo, undefined);
  assert.equal(ok.totals, undefined);
  assert.equal(invoiceSchema.safeParse({ invoiceDate: '2026-10-02', billTo: { gstin: 'BAD' } }).success, false);
  assert.equal(invoiceSchema.safeParse({ invoiceDate: '2026-10-02', lines: [{ rate: -1 }] }).success, false);
  assert.equal(invoiceSchema.safeParse({ invoiceDate: '2026-10-02', lines: [{ rate: 'abc' }] }).success, false);
});

test('payment validation: positive amount and an idempotency key are required', () => {
  assert.equal(paymentSchema.safeParse({ date: '2026-10-10', amount: '0' , clientRequestId: 'abcdefgh1' }).success, false);
  assert.equal(paymentSchema.safeParse({ date: '2026-10-10', amount: '100' }).success, false);
  assert.equal(paymentSchema.parse({ date: '2026-10-10', amount: '20000.50', clientRequestId: 'abcdefgh1' }).amount, 20000.5);
});

test('company settings: logo must be PNG/JPEG data URL (no SVG), PAN format', () => {
  assert.equal(companySettingsSchema.safeParse({ logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }).success, false);
  assert.equal(companySettingsSchema.safeParse({ logoDataUrl: 'data:image/png;base64,iVBORw0KGgo=' }).success, true);
  assert.equal(companySettingsSchema.safeParse({ pan: 'egaps4876n' }).data.pan, 'EGAPS4876N');
  assert.equal(companySettingsSchema.safeParse({ pan: '123' }).success, false);
});

test('bill 2864: freight + halting 3500/day x 7 + empty container, advance 46000 -> total 81500, balance 35500', () => {
  const inv = {
    lines: [{ vehicleNo: 'AP26 TF4877', containerNo: 'CSNU7294083', size: '40', weight: '25+', rate: 56000 }],
    charges: [{ label: 'Halting', detail: '25.11.2026 – 01.12.2026', unit: 'day', rate: 3500, qty: 7 }, { label: 'Empty Container', detail: 'Katupalli(apollo cfs)', amount: 1000 }],
    advance: 46000,
  };
  const r = computeInvoiceTotals(inv);
  assert.equal(r.charges[0].amount, 24500);
  assert.equal(r.totals.total, 81500);
  assert.equal(r.totals.advance, 46000);
  assert.equal(r.totals.balanceDue, 35500);
  assert.equal(amountInWords(r.totals.total), 'Eighty One Thousand Five Hundred Only');
  const { rows, extra } = invoiceRows({ ...inv, ...r });
  assert.deepEqual(rows.map((x) => x.cells), [
    ['AP26 TF4877', 'CSNU7294083', '40', '25+', '56000', '56000'],
    ['Halting', '25.11.2026 – 01.12.2026', '', '3500 /day', '3500 X 7', '24500'],
    ['Empty Container', 'Katupalli(apollo cfs)', '', '', '', '1000'],
    ['Advance', 'Received', '', '', '', '(-) 46000'],
  ]);
  assert.deepEqual(extra, []);
});

test('advance counts as received: balance, status and payment limit', () => {
  const inv = { status: 'Issued', totals: { total: 81500, advance: 46000 }, amountPaid: 0 };
  assert.equal(balanceOf(inv), 35500);
  assert.equal(effectiveStatus(inv), 'Partially Paid');
  assert.equal(effectiveStatus({ ...inv, amountPaid: 35500 }), 'Paid');
  assert.equal(computeInvoiceTotals({ lines: [{ rate: 1000 }], advance: 5000 }).totals.advance, 1000); // capped at total
});

test('requested bill no: letters, digits, - and / only', () => {
  assert.equal(invoiceSchema.parse({ invoiceDate: '2026-12-03', requestedNo: '2865' }).requestedNo, '2865');
  assert.equal(invoiceSchema.parse({ invoiceDate: '2026-12-03', requestedNo: 'SMT/2865' }).requestedNo, 'SMT/2865');
  assert.equal(invoiceSchema.parse({ invoiceDate: '2026-12-03' }).requestedNo, '');
  assert.equal(invoiceSchema.safeParse({ invoiceDate: '2026-12-03', requestedNo: '28 65$' }).success, false);
});
