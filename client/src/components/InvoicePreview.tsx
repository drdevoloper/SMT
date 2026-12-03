import type { BillTo, Charge, Company, InvoiceLine, Totals } from '../lib/billing';
import { amountInWords } from '../lib/invoiceCalc';
import { dotDate } from '../lib/format';

export interface PreviewData {
  invoiceNo?: string;
  invoiceDate: string;
  dueDate?: string | null;
  billTo: BillTo;
  from: string; to: string; sName: string; refNo: string;
  remarks: string; paymentInstructions: string;
  lines: InvoiceLine[]; charges: Charge[];
  tax: { mode: string; rate: number | string | null; reverseCharge: boolean };
  totals: Totals;
  company: Partial<Company>;
  watermark?: string;
}

const money = (v: unknown) => {
  const x = Math.round((Number(v) || 0) * 100) / 100;
  return Number.isInteger(x) ? String(x) : x.toFixed(2);
};

/**
 * Paper-style live preview — same structure as the server PDF (utils/invoicePdf.js)
 * and the client's bill template. Always printed black-on-white regardless of theme.
 */
export default function InvoicePreview({ d }: { d: PreviewData }) {
  const c = d.company || {};
  const t = d.totals;
  const rate = Number(d.tax?.rate) || 0;
  const hasExtras = d.charges.some((x) => Number(x.amount)) || t.discount || t.taxTotal || t.roundOff;
  const extra: [string, number | null][] = [];
  if (hasExtras) extra.push(['Sub Total', t.lines]);
  d.charges.forEach((ch) => Number(ch.amount) && extra.push([ch.label || 'Additional charge', Number(ch.amount)]));
  if (t.discount) extra.push(['Less: Discount', -t.discount]);
  if (hasExtras && (t.taxTotal || t.discount || d.charges.length)) extra.push(['Taxable Value', t.taxable]);
  if (t.cgst) extra.push([`CGST @ ${rate / 2}%`, t.cgst]);
  if (t.sgst) extra.push([`SGST @ ${rate / 2}%`, t.sgst]);
  if (t.igst) extra.push([`IGST @ ${rate}%`, t.igst]);
  if (d.tax?.reverseCharge && t.taxTotal) extra.push(['Tax payable by recipient (reverse charge) — not included', null]);
  if (t.roundOff) extra.push(['Round off', t.roundOff]);
  const b = c.bank || {};
  const box = 'border border-black';

  return (
    <div className="relative mx-auto w-full max-w-[720px] overflow-hidden bg-white p-5 text-[11px] leading-snug text-black shadow-lg" style={{ fontFamily: 'DejaVu Sans, Verdana, Arial, sans-serif' }}>
      {d.watermark && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="-rotate-[35deg] select-none text-[90px] font-black tracking-widest text-black/[0.07]">{d.watermark}</span>
        </div>
      )}
      {/* header */}
      <div className={`${box} flex min-h-[150px]`}>
        <div className="grid w-[150px] shrink-0 place-items-center border-r border-black p-2">
          {c.logoDataUrl ? <img src={c.logoDataUrl} alt="logo" className="max-h-[120px] max-w-[130px] object-contain" /> : <span className="text-[10px] text-black/30">logo</span>}
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-0.5 p-2 text-center font-bold">
          {c.name ? <div className="text-[18px]">★ {c.name.toUpperCase()} ★</div> : <div className="text-[13px] font-normal text-red-600">Company name missing — Settings → Invoice details</div>}
          {c.tagline && <div className="text-[12px]">{c.tagline}</div>}
          {(c.addressLines || []).filter(Boolean).map((l, i) => <div key={i} className="text-[13px]">{l}</div>)}
          {c.phones && <div className="text-[13px]">Phone: {c.phones}</div>}
          {(c.gstin || c.pan) && <div className="mt-2 text-[11px]">{c.gstin && `${c.gstLabel || 'GSTIN'}: ${c.gstin}`}&nbsp;&nbsp;&nbsp;{c.pan && `PAN.NO: ${c.pan}`}</div>}
        </div>
      </div>

      {/* to / invoice no */}
      <div className={`${box} mt-3 grid grid-cols-[56%_44%]`}>
        <div className="min-h-[72px] border-r border-black p-2">
          <div className="font-bold">TO:</div>
          <div className="whitespace-pre-line pl-2">
            {[d.billTo.name, d.billTo.address, d.billTo.gstin && `GSTIN: ${d.billTo.gstin}`, d.billTo.stateName && `State: ${d.billTo.stateName}`, d.billTo.phone && `Ph: ${d.billTo.phone}`].filter(Boolean).join('\n')}
          </div>
        </div>
        <div className="p-2 font-bold">
          <div>INVOICE NO: {d.invoiceNo || 'DRAFT'}</div>
          <div className="mt-3">DATE: {dotDate(d.invoiceDate)}</div>
          {d.dueDate && <div className="text-[10px] font-normal">Due date: {dotDate(d.dueDate)}</div>}
        </div>
      </div>
      <div className={`${box} grid grid-cols-[56%_44%] border-t-0`}>
        <div className="border-r border-black px-2 py-1"><b>From:</b> {d.from}</div>
        <div className="px-2 py-1"><b>To:</b> {d.to}</div>
      </div>
      <div className={`${box} grid grid-cols-[56%_44%] border-t-0`}>
        <div className="border-r border-black px-2 py-1"><b>S Name:</b> {d.sName}</div>
        <div className="px-2 py-1"><b>Ref. No:</b> {d.refNo}</div>
      </div>

      {/* items */}
      <table className="mt-3 w-full border-collapse text-center">
        <thead>
          <tr className="bg-[#f2f2f2] font-bold">
            {['Vehicle No', 'Container No', 'Size', 'Weight', 'Rate', 'Amount'].map((h) => <th key={h} className={`${box} px-1 py-1.5`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {d.lines.map((l, i) => (
            <tr key={l._id || i} className="align-top">
              <td className={`${box} border-y-0 px-1 py-1.5`}>{l.vehicleNo}
                {(l.description || (d.lines.length > 1 && (l.tripDate || l.from || l.to))) && (
                  <div className="text-left text-[9px] text-black/60">{[l.description, l.tripDate && dotDate(l.tripDate), (l.from || l.to) && `${l.from} → ${l.to}`].filter(Boolean).join(' · ')}</div>
                )}
              </td>
              <td className={`${box} border-y-0 px-1 py-1.5`}>{l.containerNo}</td>
              <td className={`${box} border-y-0 px-1 py-1.5`}>{l.size}</td>
              <td className={`${box} border-y-0 px-1 py-1.5`}>{l.weight}</td>
              <td className={`${box} border-y-0 px-1 py-1.5`}>{money(l.rate)}{Number(l.qty ?? 1) !== 1 ? ` × ${l.qty}` : ''}</td>
              <td className={`${box} border-y-0 px-1 py-1.5`}>{money(l.amount)}</td>
            </tr>
          ))}
          <tr className="h-10">{Array.from({ length: 6 }).map((_, i) => <td key={i} className={`${box} border-t-0`} />)}</tr>
          {extra.map(([label, v], i) => (
            <tr key={i}>
              <td colSpan={5} className={`${box} px-2 py-1 text-right`}>{label}</td>
              <td className={`${box} px-1 py-1`}>{v === null ? '' : money(v)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className={`${box} mt-3 px-2 py-1.5`}><b>Remarks:</b> {d.remarks}</div>

      <div className={`${box} mt-3 grid grid-cols-[60%_40%] font-bold`}>
        <div className="border-r border-black px-2 py-2.5">RUPEES: {amountInWords(t.total)}</div>
        <div className="px-2 py-2.5">TOTAL AMOUNT: ₹ {money(t.total)}</div>
      </div>

      <div className={`${box} mt-3 grid min-h-[120px] grid-cols-[60%_40%]`}>
        <div className="whitespace-pre-line border-r border-black p-2">
          {'A/C DETAILS:\n\n'}
          {[b.accountName, b.accountNo && `A/C NO: ${b.accountNo}`, b.ifsc && `IFSC CODE: ${b.ifsc}`, b.bankName && `Bank: ${b.bankName}`, b.branch && `Branch: ${b.branch}`].filter(Boolean).join('\n')}
          {d.paymentInstructions && `\n\n${d.paymentInstructions}`}
        </div>
        <div className="relative flex flex-col items-center justify-between p-2 font-bold">
          <div>For: {(c.name || '').toUpperCase()}</div>
          {c.printSignature && c.stampDataUrl && <img src={c.stampDataUrl} alt="stamp" className="absolute right-2 top-5 h-[76px] w-[84px] object-contain" />}
          {c.printSignature && c.signatureDataUrl && <img src={c.signatureDataUrl} alt="signature" className="absolute bottom-7 left-3 h-[44px] w-[110px] object-contain" />}
          <div>{c.signatoryLabel || 'Authorised Signature'}</div>
        </div>
      </div>
    </div>
  );
}
