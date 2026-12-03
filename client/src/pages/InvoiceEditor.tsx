import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, downloadExport, getError } from '../lib/api';
import { computeInvoiceTotals, dueDateFor, lineFromTrip } from '../lib/invoiceCalc';
import { inputDate, inr2, shortDate, today } from '../lib/format';
import { parseAmount, toInput } from '../lib/numeric';
import { Field, Spinner } from '../components/ui';
import NumberInput from '../components/NumberInput';
import InvoicePreview, { type PreviewData } from '../components/InvoicePreview';
import { InvoiceBadge } from './Billing';
import { PAYMENT_METHODS, requestId, type AuditEntry, type Company, type Invoice, type Payment } from '../lib/billing';
import type { Trip } from '../lib/types';

// Form state keeps every amount as typed text (see lib/numeric.ts).
interface LineF { _id?: string; _adv?: number; tripId?: string | null; tripDate?: string | null; description: string; vehicleNo: string; containerNo: string; size: string; weight: string; from: string; to: string; rate: string; qty: string }
interface ChargeF { label: string; detail: string; unit: string; rate: string; qty: string; amount: string }
const blankCharge = (): ChargeF => ({ label: '', detail: '', unit: '', rate: '', qty: '', amount: '' });
interface FormF {
  requestedNo: string; invoiceDate: string; movementDate: string; paymentTermsDays: string; partyName: string;
  billTo: { name: string; address: string; gstin: string; stateName: string; phone: string };
  from: string; to: string; sName: string; refNo: string; remarks: string; paymentInstructions: string;
  lines: LineF[]; charges: ChargeF[]; discount: string; advance: string;
  tax: { mode: 'none' | 'cgst_sgst' | 'igst'; rate: string; reverseCharge: boolean };
  roundToRupee: boolean;
}

const emptyForm = (c?: Partial<Company>): FormF => ({
  requestedNo: '', invoiceDate: today(), movementDate: '', paymentTermsDays: toInput(c?.defaultPaymentTermsDays || ''), partyName: '',
  billTo: { name: '', address: '', gstin: '', stateName: '', phone: '' },
  from: '', to: '', sName: '', refNo: '', remarks: c?.defaultRemarks || '', paymentInstructions: c?.defaultPaymentInstructions || '',
  lines: [], charges: [], discount: '', advance: '', tax: { mode: 'none', rate: '', reverseCharge: false }, roundToRupee: true,
});

const fromInvoice = (i: Invoice): FormF => ({
  requestedNo: i.requestedNo || '', invoiceDate: inputDate(i.invoiceDate), movementDate: inputDate(i.movementDate || undefined), paymentTermsDays: toInput(i.paymentTermsDays || ''), partyName: i.partyName || '',
  billTo: { name: i.billTo?.name || '', address: i.billTo?.address || '', gstin: i.billTo?.gstin || '', stateName: i.billTo?.stateName || '', phone: i.billTo?.phone || '' },
  from: i.from || '', to: i.to || '', sName: i.sName || '', refNo: i.refNo || '', remarks: i.remarks || '', paymentInstructions: i.paymentInstructions || '',
  lines: i.lines.map((l) => ({ ...l, tripId: l.tripId || null, tripDate: l.tripDate || null, rate: toInput(l.rate), qty: toInput(l.qty ?? 1) })),
  charges: i.charges.map((c) => ({ label: c.label || '', detail: c.detail || '', unit: c.unit || '', rate: toInput(c.rate), qty: toInput(c.qty), amount: toInput(c.amount) })),
  advance: toInput(i.advance || ''),
  discount: toInput(i.discount || ''), tax: { mode: i.tax?.mode || 'none', rate: toInput(i.tax?.rate || ''), reverseCharge: Boolean(i.tax?.reverseCharge) },
  roundToRupee: i.roundToRupee !== false,
});

/** Form -> API body (numbers parsed; invalid ones reported). */
function toBody(f: FormF) {
  const bad: string[] = [];
  const num = (label: string, v: string, fallback: number | null = null) => {
    const x = parseAmount(v);
    if (x === undefined) { bad.push(label); return fallback; }
    return x ?? fallback;
  };
  const body = {
    ...f,
    paymentTermsDays: num('Payment terms', f.paymentTermsDays, 0),
    charges: f.charges.filter((c) => c.label || c.amount || c.rate).map((c, i) => ({
      label: c.label, detail: c.detail, unit: c.unit,
      rate: num(`Charge ${i + 1} rate`, c.rate, null), qty: num(`Charge ${i + 1} qty`, c.qty, null), amount: num(`Charge ${i + 1}`, c.amount, 0),
    })),
    advance: num('Advance', f.advance, 0),
    movementDate: f.movementDate || null,
    lines: f.lines.map(({ _adv, ...l }, i) => ({ ...l, rate: num(`Rate (line ${i + 1})`, l.rate, 0), qty: num(`Qty (line ${i + 1})`, l.qty, 1) || 1 })),
    discount: num('Discount', f.discount, 0),
    tax: { ...f.tax, rate: num('Tax rate', f.tax.rate, 0) },
  };
  return { body, bad };
}

export default function InvoiceEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isNew = !id;
  const [form, setForm] = useState<FormF>(emptyForm());
  const [inv, setInv] = useState<Invoice | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [history, setHistory] = useState<AuditEntry[]>([]);
  const [loaded, setLoaded] = useState(isNew);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const createKey = useRef(requestId());
  const [showPreview, setShowPreview] = useState(false); // mobile toggle
  // Advance follows the trips' party advance until the user types an amount.
  const [advanceManual, setAdvanceManual] = useState(false);

  const { data: companyRes } = useQuery({ queryKey: ['company'], queryFn: async () => (await api.get('/api/settings/company')).data as { settings: Company; nextInvoiceNo: number } });
  const company = companyRes?.settings;

  const load = async () => {
    if (!id) return;
    try {
      const r = await api.get(`/api/invoices/${id}`);
      setInv(r.data.invoice); setPayments(r.data.payments); setHistory(r.data.history);
      setForm(fromInvoice(r.data.invoice)); setDirty(false); setAdvanceManual(true);
    } catch (e) { setErr(getError(e)); } finally { setLoaded(true); }
  };
  useEffect(() => { setLoaded(isNew); setInv(null); if (id) load(); /* eslint-disable-next-line */ }, [id]);
  useEffect(() => { if (isNew && company) setForm((f) => (f.lines.length || f.remarks ? f : emptyForm(company))); }, [isNew, company]);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const editable = isNew || inv?.status === 'Draft';
  const upd = (fn: (f: FormF) => FormF) => { setForm(fn); setDirty(true); };
  const set = <K extends keyof FormF>(k: K, v: FormF[K]) => upd((f) => ({ ...f, [k]: v }));

  const live = useMemo(() => {
    const { body } = toBody(form);
    const { lines, charges, totals } = computeInvoiceTotals(body);
    return { lines, charges, totals, dueDate: dueDateFor(form.invoiceDate, body.paymentTermsDays) };
  }, [form]);

  const preview: PreviewData | null = useMemo(() => {
    if (inv?.issuedSnapshot) {
      const s = inv.issuedSnapshot;
      return { ...s, dueDate: s.dueDate || null, company: s.company, watermark: inv.status === 'Cancelled' ? 'CANCELLED' : '' };
    }
    return {
      ...form, invoiceNo: form.requestedNo || '', dueDate: live.dueDate ? live.dueDate.toISOString() : null,
      movementDate: form.movementDate || null, lines: live.lines, charges: live.charges, tax: { ...form.tax, rate: Number(parseAmount(form.tax.rate)) || 0 },
      totals: live.totals, company: company || {}, watermark: 'DRAFT',
    };
  }, [inv, form, live, company]);

  /* ---------------- trip picker (drafts) ---------------- */
  const [pickParty, setPickParty] = useState('');
  const { data: parties } = useQuery({ queryKey: ['parties'], enabled: editable, queryFn: async () => (await api.get('/api/trips/parties')).data.parties as string[] });
  const party = pickParty || form.partyName;
  const { data: eligible, isFetching: loadingTrips } = useQuery({
    queryKey: ['eligible', party, id],
    enabled: editable && Boolean(party),
    queryFn: async () => {
      const p = new URLSearchParams({ party, ...(id ? { invoiceId: id } : {}) });
      return (await api.get(`/api/invoices/eligible-trips?${p}`)).data.trips as Trip[];
    },
  });
  const onInvoice = new Set(form.lines.map((l) => l.tripId).filter(Boolean));
  const addTrip = (t: Trip) => upd((f) => {
    const l = lineFromTrip(t);
    const line: LineF = { ...l, tripId: t._id, tripDate: t.date, rate: toInput(l.rate), qty: '1' };
    const charges = [...f.charges];
    if (Number(t.halting) > 0) charges.push({ ...blankCharge(), label: 'Halting', unit: 'day', amount: toInput(t.halting) });
    const adv = Number(t.advanceReceived) || 0;
    line._adv = adv;
    return {
      ...f, lines: [...f.lines, line], charges,
      // The trip's Bill No becomes the invoice number.
      requestedNo: f.requestedNo || (t.billNo || '').trim(),
      advance: advanceManual ? f.advance : toInput([...f.lines, line].reduce((a, x) => a + (x._adv || 0), 0) || ''),
      movementDate: f.movementDate || inputDate(t.date),
      partyName: f.partyName || t.partyName,
      billTo: { ...f.billTo, name: f.billTo.name || t.partyName },
      from: f.from || t.from, to: f.to || t.to,
    };
  });
  const removeLine = (i: number) => upd((f) => {
    const lines = f.lines.filter((_, j) => j !== i);
    return { ...f, lines, advance: advanceManual ? f.advance : toInput(lines.reduce((a, x) => a + (x._adv || 0), 0) || '') };
  });
  const setCharge = (i: number, k: keyof ChargeF, v: string) => set('charges', form.charges.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const setLine = (i: number, k: keyof LineF, v: string) => upd((f) => ({ ...f, lines: f.lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)) }));
  const addBlankLine = () => upd((f) => ({ ...f, lines: [...f.lines, { tripId: null, tripDate: null, description: '', vehicleNo: '', containerNo: '', size: '', weight: '', from: '', to: '', rate: '', qty: '1' }] }));

  /* ---------------- actions ---------------- */
  const save = async (): Promise<string | null> => {
    setErr(''); setMsg('');
    const { body, bad } = toBody(form);
    if (bad.length) { setErr(`Please correct: ${bad.join(', ')}`); return null; }
    setBusy('save');
    try {
      if (isNew) {
        const r = await api.post('/api/invoices', { ...body, clientRequestId: createKey.current });
        setDirty(false);
        qc.invalidateQueries({ queryKey: ['invoices'] });
        navigate(`/billing/${r.data.invoice._id}`, { replace: true });
        return r.data.invoice._id;
      }
      const r = await api.put(`/api/invoices/${id}`, body);
      setInv(r.data.invoice); setForm(fromInvoice(r.data.invoice)); setDirty(false); setMsg('Draft saved.');
      qc.invalidateQueries({ queryKey: ['invoices'] });
      return id!;
    } catch (e) { setErr(getError(e)); return null; } finally { setBusy(''); }
  };

  const act = async (label: string, fn: () => Promise<unknown>, okMsg?: string) => {
    setErr(''); setMsg(''); setBusy(label);
    try { await fn(); if (okMsg) setMsg(okMsg); qc.invalidateQueries({ queryKey: ['invoices'] }); } catch (e) { setErr(getError(e)); } finally { setBusy(''); }
  };

  const issue = async () => {
    const no = form.requestedNo || `${companyRes?.nextInvoiceNo ?? 'next'} (next in series)`;
    if (!confirm(`Issue this invoice as Bill No ${no}? The invoice will be locked. Later changes need "Revise".`)) return;
    const savedId = dirty || isNew ? await save() : id;
    if (!savedId) return;
    await act('issue', async () => { await api.post(`/api/invoices/${savedId}/issue`); if (savedId === id) await load(); else navigate(`/billing/${savedId}`); }, 'Invoice issued.');
  };

  const pdf = async (download: boolean) => {
    let target = id;
    if (editable && (dirty || isNew)) { target = (await save()) || undefined; if (!target) return; }
    await act('pdf', () => downloadExport(`/api/invoices/${target}/pdf${download ? '?download=1' : ''}`, 'invoice.pdf', !download));
  };

  const withReason = (label: string, path: string, after: (r: { data: { invoice: Invoice } }) => void) => {
    const reason = prompt(`${label} — reason (kept in the invoice history):`);
    if (!reason || reason.trim().length < 3) return;
    act(label, async () => { const r = await api.post(path, { reason }); after(r); });
  };

  /* ---------------- payments ---------------- */
  const [pay, setPay] = useState({ date: today(), amount: '', method: 'Bank Transfer', reference: '', notes: '' });
  const payKey = useRef(requestId());
  const addPayment = () => {
    const amount = parseAmount(pay.amount);
    if (typeof amount !== 'number' || amount <= 0) { setErr('Enter a valid payment amount.'); return; }
    act('pay', async () => {
      await api.post(`/api/invoices/${id}/payments`, { ...pay, amount, clientRequestId: payKey.current });
      payKey.current = requestId();
      setPay({ date: today(), amount: '', method: 'Bank Transfer', reference: '', notes: '' });
      await load();
    }, 'Payment recorded.');
  };
  const voidPayment = (p: Payment) => {
    const reason = prompt(`Void payment of ${inr2(p.amount)}? Reason:`);
    if (!reason || reason.trim().length < 3) return;
    act('void', async () => { await api.post(`/api/invoices/${id}/payments/${p._id}/void`, { reason }); await load(); }, 'Payment voided.');
  };

  if (!loaded) return <div className="grid h-64 place-items-center"><Spinner /></div>;
  if (!isNew && !inv) return <div className="card p-6 text-sm">{err || 'Invoice not found.'} <Link className="text-gold-400" to="/billing">Back to Billing</Link></div>;

  const advanceOnTrips = (eligible || []).filter((t) => onInvoice.has(t._id)).reduce((a, t) => a + (Number(t.advanceReceived) || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            {inv?.invoiceNo ? `Invoice ${inv.invoiceNo}` : form.requestedNo ? `Invoice ${form.requestedNo}` : isNew ? 'New Invoice' : 'Draft Invoice'}
            {inv && <InvoiceBadge s={inv.displayStatus} />}
            {dirty && <span className="text-xs font-normal text-amber-400">· unsaved changes</span>}
          </h1>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>
            {editable ? 'Edit, preview, save. The Bill No is taken from the trip (or the next number) and locked when you issue.' : inv?.status === 'Cancelled' ? `Cancelled ${inv.cancelledAt ? shortDate(inv.cancelledAt) : ''} — ${inv.cancelReason}` : `Issued ${inv?.issuedAt ? shortDate(inv.issuedAt) : ''} · locked`}
            {inv?.revisionOf && <> · <Link className="text-gold-400" to={`/billing/${inv.revisionOf}`}>previous version</Link></>}
            {inv?.revisedBy && <> · <Link className="text-gold-400" to={`/billing/${inv.revisedBy}`}>revised version →</Link></>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => navigate('/billing')}>← Billing</button>
          <button className="btn-ghost lg:hidden" onClick={() => setShowPreview((v) => !v)}>{showPreview ? 'Edit' : 'Preview'}</button>
          {!isNew && <button className="btn-ghost" disabled={!!busy} onClick={() => pdf(false)}>View PDF</button>}
          {!isNew && <button className="btn-ghost" disabled={!!busy} onClick={() => pdf(true)}>⬇ PDF</button>}
          {editable && <button className="btn-ghost" disabled={!!busy} onClick={save}>{busy === 'save' ? 'Saving…' : 'Save draft'}</button>}
          {editable && <button className="btn-gold" disabled={!!busy} onClick={issue}>Issue invoice</button>}
          {inv?.status === 'Issued' && <button className="btn-ghost" disabled={!!busy} onClick={() => withReason('Revise', `/api/invoices/${id}/revise`, (r) => navigate(`/billing/${r.data.invoice._id}`))}>Revise</button>}
          {inv?.status === 'Issued' && <button className="btn-ghost text-red-300" disabled={!!busy} onClick={() => withReason('Cancel invoice', `/api/invoices/${id}/cancel`, () => load())}>Cancel</button>}
          {inv?.status === 'Draft' && <button className="btn-ghost text-red-300" disabled={!!busy} onClick={() => confirm('Delete this draft? Its trips become available again.') && act('delete', async () => { await api.delete(`/api/invoices/${id}`); navigate('/billing'); })}>Delete</button>}
        </div>
      </div>
      {err && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</div>}
      {msg && <div className="rounded-lg bg-emerald-500/15 px-3 py-2 text-sm text-emerald-300">{msg}</div>}
      {company && !company.name && <div className="rounded-lg bg-amber-500/15 px-3 py-2 text-sm text-amber-300">Company details are empty. Fill them in under <Link className="underline" to="/settings">Settings → Invoice details</Link> before issuing.</div>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* ---------------- left: form / payments ---------------- */}
        <div className={`space-y-4 ${showPreview ? 'hidden lg:block' : ''}`}>
          {editable && (
            <>
              <section className="card p-5">
                <h3 className="mb-3 text-sm font-semibold text-gold-400">1 · Customer & trips</h3>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Party (from trips)">
                    <select className="input" value={party} onChange={(e) => { setPickParty(e.target.value); if (!form.lines.length) set('partyName', e.target.value); }}>
                      <option value="">Select party…</option>
                      {parties?.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </Field>
                </div>
                {party && (
                  <div className="mt-3 max-h-64 overflow-auto rounded-xl border" style={{ borderColor: 'var(--glass-brd)' }}>
                    {loadingTrips ? <div className="grid h-16 place-items-center"><Spinner /></div> : (
                      <table className="w-full text-xs">
                        <thead style={{ color: 'var(--muted)' }}><tr>{['Date', 'Vehicle', 'Container', 'Route', 'Party Freight', 'Bill', ''].map((h) => <th key={h} className="px-2 py-1.5 text-left font-medium">{h}</th>)}</tr></thead>
                        <tbody>
                          {eligible?.map((t) => (
                            <tr key={t._id} className="border-t" style={{ borderColor: 'var(--glass-brd)' }}>
                              <td className="whitespace-nowrap px-2 py-1.5">{shortDate(t.date)}</td>
                              <td className="px-2 py-1.5">{t.vehicleNo}</td>
                              <td className="px-2 py-1.5">{t.containerNo || '—'}</td>
                              <td className="px-2 py-1.5">{t.from} → {t.to}</td>
                              <td className="px-2 py-1.5">{inr2(t.partyFreight)}</td>
                              <td className="px-2 py-1.5">{t.billNo || '—'}</td>
                              <td className="px-2 py-1.5 text-right">
                                {onInvoice.has(t._id) ? <span className="text-emerald-400" title="On this invoice">✓</span>
                                  : <button className="rounded bg-gold-500/15 px-2 py-0.5 text-gold-400 hover:bg-gold-500/25" onClick={() => addTrip(t)}>Add</button>}
                              </td>
                            </tr>
                          ))}
                          {!eligible?.length && <tr><td colSpan={7} className="px-2 py-4 text-center" style={{ color: 'var(--muted)' }}>No unbilled trips for this party.</td></tr>}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </section>

              <section className="card p-5">
                <h3 className="mb-3 text-sm font-semibold text-gold-400">2 · Bill to & details</h3>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Customer name (TO)"><input className="input" value={form.billTo.name} onChange={(e) => set('billTo', { ...form.billTo, name: e.target.value })} /></Field>
                  <Field label="Customer GSTIN" hint="optional"><input className="input" value={form.billTo.gstin} onChange={(e) => set('billTo', { ...form.billTo, gstin: e.target.value.toUpperCase() })} /></Field>
                  <div className="col-span-2"><Field label="Address" hint="optional"><textarea className="input" rows={2} value={form.billTo.address} onChange={(e) => set('billTo', { ...form.billTo, address: e.target.value })} /></Field></div>
                  <Field label="State" hint="optional"><input className="input" value={form.billTo.stateName} onChange={(e) => set('billTo', { ...form.billTo, stateName: e.target.value })} /></Field>
                  <Field label="Phone" hint="optional"><input className="input" value={form.billTo.phone} onChange={(e) => set('billTo', { ...form.billTo, phone: e.target.value })} /></Field>
                  <Field label="Invoice / Bill No" hint={form.requestedNo ? 'from trip / typed' : `blank = next (${companyRes?.nextInvoiceNo ?? '…'})`}>
                    <input className="input" value={form.requestedNo} placeholder={companyRes?.nextInvoiceNo ? String(companyRes.nextInvoiceNo) : ''}
                      onChange={(e) => set('requestedNo', e.target.value.replace(/[^A-Za-z0-9\-/]/g, ''))} />
                  </Field>
                  <Field label="Invoice date"><input type="date" className="input" value={form.invoiceDate} onChange={(e) => set('invoiceDate', e.target.value)} /></Field>
                  <Field label="Movement date" hint="optional"><input type="date" className="input" value={form.movementDate} onChange={(e) => set('movementDate', e.target.value)} /></Field>
                  <Field label="Payment terms (days)" hint={live.dueDate ? `due ${shortDate(live.dueDate.toISOString())}` : 'no due date'}>
                    <NumberInput value={form.paymentTermsDays} onChange={(v) => set('paymentTermsDays', v)} />
                  </Field>
                  <Field label="From"><input className="input" value={form.from} onChange={(e) => set('from', e.target.value)} /></Field>
                  <Field label="To"><input className="input" value={form.to} onChange={(e) => set('to', e.target.value)} /></Field>
                  <Field label="S Name"><input className="input" value={form.sName} onChange={(e) => set('sName', e.target.value)} /></Field>
                  <Field label="Ref. No"><input className="input" value={form.refNo} onChange={(e) => set('refNo', e.target.value)} /></Field>
                </div>
              </section>

              <section className="card p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gold-400">3 · Lines</h3>
                  <button className="text-xs text-gold-400 hover:underline" onClick={addBlankLine}>+ manual line</button>
                </div>
                <div className="space-y-3">
                  {form.lines.map((l, i) => (
                    <div key={i} className="rounded-xl border p-3" style={{ borderColor: 'var(--glass-brd)' }}>
                      <div className="mb-2 flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
                        <span>Line {i + 1}{l.tripId ? ` · trip ${l.tripDate ? shortDate(l.tripDate) : ''}` : ' · manual'}</span>
                        <button className="text-red-300 hover:underline" onClick={() => removeLine(i)}>Remove</button>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <input className="input" placeholder="Vehicle No" value={l.vehicleNo} onChange={(e) => setLine(i, 'vehicleNo', e.target.value.toUpperCase())} />
                        <input className="input" placeholder="Container No" value={l.containerNo} onChange={(e) => setLine(i, 'containerNo', e.target.value.toUpperCase())} />
                        <input className="input" placeholder="Size" value={l.size} onChange={(e) => setLine(i, 'size', e.target.value)} />
                        <input className="input" placeholder="Weight" value={l.weight} onChange={(e) => setLine(i, 'weight', e.target.value)} />
                        <div className="col-span-2"><input className="input" placeholder="Description (optional)" value={l.description} onChange={(e) => setLine(i, 'description', e.target.value)} /></div>
                        <NumberInput ariaLabel="Rate" placeholder="Rate" value={l.rate} onChange={(v) => setLine(i, 'rate', v)} invalid={parseAmount(l.rate) === undefined} />
                        <NumberInput ariaLabel="Qty" placeholder="Qty" value={l.qty} onChange={(v) => setLine(i, 'qty', v)} />
                      </div>
                      <div className="mt-1 text-right text-xs">Amount: <b>{inr2(live.lines[i]?.amount)}</b></div>
                    </div>
                  ))}
                  {!form.lines.length && <div className="text-sm" style={{ color: 'var(--muted)' }}>Pick a party above and add trips, or add a manual line.</div>}
                </div>
              </section>

              <section className="card p-5">
                <h3 className="mb-3 text-sm font-semibold text-gold-400">4 · Charges, discount & tax</h3>
                <div className="space-y-2">
                  {form.charges.map((c, i) => (
                    <div key={i} className="rounded-xl border p-2" style={{ borderColor: 'var(--glass-brd)' }}>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                        <input className="input sm:col-span-2" placeholder="Label (e.g. Halting)" value={c.label} onChange={(e) => setCharge(i, 'label', e.target.value)} />
                        <input className="input sm:col-span-4" placeholder="Detail (e.g. 25.11.2026 – 01.12.2026 / place)" value={c.detail} onChange={(e) => setCharge(i, 'detail', e.target.value)} />
                        <NumberInput ariaLabel="Charge rate" placeholder="Rate" value={c.rate} onChange={(v) => setCharge(i, 'rate', v)} />
                        <NumberInput ariaLabel="Charge qty" placeholder="Qty / days" value={c.qty} onChange={(v) => setCharge(i, 'qty', v)} />
                        <input className="input" placeholder="Unit (day)" value={c.unit} onChange={(e) => setCharge(i, 'unit', e.target.value)} />
                        {parseAmount(c.rate)
                          ? <div className="input col-span-2 flex items-center justify-end font-semibold" style={{ background: 'transparent' }}>{inr2(Math.round((parseAmount(c.rate) || 0) * ((parseAmount(c.qty) as number) > 0 ? (parseAmount(c.qty) as number) : 1) * 100) / 100)}</div>
                          : <div className="col-span-2"><NumberInput ariaLabel="Charge amount" placeholder="Amount" allowNegative value={c.amount} onChange={(v) => setCharge(i, 'amount', v)} /></div>}
                        <button className="text-xs text-red-300 hover:underline" aria-label="Remove charge" onClick={() => set('charges', form.charges.filter((_, j) => j !== i))}>Remove</button>
                      </div>
                    </div>
                  ))}
                  <p className="text-[11px]" style={{ color: 'var(--muted)' }}>With a rate the amount is rate × qty (e.g. 3500 /day × 7 = 24500); without a rate, type the amount.</p>
                  <button className="text-xs text-gold-400 hover:underline" onClick={() => set('charges', [...form.charges, blankCharge()])}>+ additional charge</button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Field label="Advance received" hint={advanceManual ? 'manual' : 'from trips'}>
                    <div className="flex gap-1">
                      <NumberInput value={form.advance} onChange={(v) => { setAdvanceManual(true); set('advance', v); }} />
                      {advanceManual && advanceOnTrips > 0 && <button className="btn-ghost px-2 text-[10px]" title="Use the party advance recorded on the trips" onClick={() => { setAdvanceManual(false); set('advance', toInput(advanceOnTrips)); }}>Trips</button>}
                    </div>
                  </Field>
                  <Field label="Discount"><NumberInput value={form.discount} onChange={(v) => set('discount', v)} /></Field>
                  <Field label="GST">
                    <select className="input" value={form.tax.mode} onChange={(e) => set('tax', { ...form.tax, mode: e.target.value as FormF['tax']['mode'] })}>
                      <option value="none">No tax</option><option value="cgst_sgst">CGST + SGST</option><option value="igst">IGST</option>
                    </select>
                  </Field>
                  {form.tax.mode !== 'none' && <Field label="GST rate %"><NumberInput value={form.tax.rate} onChange={(v) => set('tax', { ...form.tax, rate: v })} /></Field>}
                  {form.tax.mode !== 'none' && (
                    <label className="mt-6 flex items-center gap-2 text-xs"><input type="checkbox" checked={form.tax.reverseCharge} onChange={(e) => set('tax', { ...form.tax, reverseCharge: e.target.checked })} /> Reverse charge</label>
                  )}
                  <label className="col-span-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={form.roundToRupee} onChange={(e) => set('roundToRupee', e.target.checked)} /> Round total to the nearest rupee</label>
                </div>
              </section>

              <section className="card p-5">
                <h3 className="mb-3 text-sm font-semibold text-gold-400">5 · Remarks & payment instructions</h3>
                <div className="space-y-3">
                  <Field label="Remarks"><textarea className="input" rows={2} value={form.remarks} onChange={(e) => set('remarks', e.target.value)} /></Field>
                  <Field label="Payment instructions" hint="printed under bank details"><textarea className="input" rows={2} value={form.paymentInstructions} onChange={(e) => set('paymentInstructions', e.target.value)} /></Field>
                </div>
              </section>
            </>
          )}

          {/* totals */}
          <section className="card p-5">
            <h3 className="mb-3 text-sm font-semibold text-gold-400">Totals</h3>
            {(() => {
              const t = editable ? live.totals : inv!.totals;
              return (
                <dl className="space-y-1 text-sm">
                  <Row k="Lines" v={inr2(t.lines)} />
                  {t.charges !== 0 && <Row k="Charges" v={inr2(t.charges)} />}
                  {t.discount !== 0 && <Row k="Discount" v={`− ${inr2(t.discount)}`} />}
                  {t.taxTotal !== 0 && <Row k="GST" v={inr2(t.taxTotal)} />}
                  {t.roundOff !== 0 && <Row k="Round off" v={inr2(t.roundOff)} />}
                  <div className="flex justify-between border-t pt-1 font-bold" style={{ borderColor: 'var(--glass-brd)' }}><span>Invoice total</span><span className="text-gold-400">{inr2(t.total)}</span></div>
                  {Number(t.advance) > 0 && <><Row k="Less: advance received" v={`− ${inr2(t.advance)}`} /><div className="flex justify-between font-bold"><span>Balance amount</span><span>{inr2(t.balanceDue)}</span></div></>}
                  {inv?.status === 'Issued' && <><Row k="Received" v={inr2(inv.amountPaid)} /><Row k="Outstanding" v={inr2(inv.balance)} /></>}
                </dl>
              );
            })()}
          </section>

          {inv && inv.status !== 'Draft' && (
            <section className="card p-5">
              <h3 className="mb-3 text-sm font-semibold text-gold-400">Payments</h3>
              <div className="space-y-2">
                {payments.map((p) => (
                  <div key={p._id} className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm ${p.isVoided ? 'opacity-50 line-through' : ''}`} style={{ background: 'rgba(255,255,255,0.04)' }}>
                    <span>{shortDate(p.date)} · {p.method}{p.reference ? ` · ${p.reference}` : ''}{p.isVoided ? ` (void: ${p.voidReason})` : ''}</span>
                    <span className="flex items-center gap-3"><b>{inr2(p.amount)}</b>{!p.isVoided && <button className="text-xs text-red-300 no-underline hover:underline" onClick={() => voidPayment(p)}>Void</button>}</span>
                  </div>
                ))}
                {!payments.length && <div className="text-sm" style={{ color: 'var(--muted)' }}>No payments yet.</div>}
              </div>
              {inv.status === 'Issued' && inv.balance > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Field label="Date"><input type="date" className="input" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></Field>
                  <Field label="Amount" hint={`max ${inr2(inv.balance)}`}><NumberInput value={pay.amount} onChange={(v) => setPay({ ...pay, amount: v })} /></Field>
                  <Field label="Method"><select className="input" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
                  <Field label="Reference / UTR"><input className="input" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
                  <Field label="Notes"><input className="input" value={pay.notes} onChange={(e) => setPay({ ...pay, notes: e.target.value })} /></Field>
                  <div className="flex items-end gap-2">
                    <button className="btn-ghost flex-1 text-xs" onClick={() => setPay({ ...pay, amount: toInput(inv.balance) })}>Full</button>
                    <button className="btn-gold flex-1" disabled={busy === 'pay'} onClick={addPayment}>{busy === 'pay' ? '…' : 'Record'}</button>
                  </div>
                </div>
              )}
            </section>
          )}

          {history.length > 0 && (
            <section className="card p-5">
              <h3 className="mb-3 text-sm font-semibold text-gold-400">History</h3>
              <ul className="space-y-1 text-xs" style={{ color: 'var(--muted)' }}>
                {history.map((h) => (
                  <li key={h._id}>{new Date(h.createdAt).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata' })} · <b className="text-[color:var(--text)]">{h.action.replace(/_/g, ' ').toLowerCase()}</b>{h.username ? ` · ${h.username}` : ''}{h.meta?.reason ? ` · ${String(h.meta.reason)}` : ''}{h.meta?.amount ? ` · ${inr2(Number(h.meta.amount))}` : ''}</li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* ---------------- right: live preview ---------------- */}
        <div className={`${showPreview ? '' : 'hidden lg:block'}`}>
          <div className="lg:sticky lg:top-5">
            <div className="mb-2 text-xs" style={{ color: 'var(--muted)' }}>{editable ? 'Live preview — the PDF is generated from the saved draft' : 'Issued copy (frozen at issue)'}</div>
            <div className="max-h-[calc(100vh-6rem)] overflow-auto rounded-xl">{preview && <InvoicePreview d={preview} />}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-3"><dt style={{ color: 'var(--muted)' }}>{k}</dt><dd className="text-right font-medium">{v}</dd></div>
);
