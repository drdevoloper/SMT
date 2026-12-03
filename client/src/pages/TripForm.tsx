import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, getError } from '../lib/api';
import { computeTrip, bataFromMode, round } from '../lib/calc';
import { inr2, inputDate, today } from '../lib/format';
import { parseAmount, toInput } from '../lib/numeric';
import { Field, Spinner } from '../components/ui';
import NumberInput from '../components/NumberInput';
import { TRIP_STATUSES, type Trip } from '../lib/types';

// Every amount lives in the form as TEXT while editing (see lib/numeric.ts).
const AMOUNT_KEYS = [
  'size', 'partyFreight', 'vehicleFreight', 'advanceReceived', 'driverAdvance', 'loadingExp', 'unloadingExp',
  'rBalance', 'halting', 'fuelLitres', 'fuelRate', 'fuelAmount', 'driverHalting', 'toll', 'vehicleExpense',
  'otherExpense', 'kmBefore', 'kmAfter', 'remainingReceived', 'repairCost',
  'driverBataOverride', 'driverExpOverride', 'vehicleBalanceOverride', 'bataPercent', 'bataPerDay', 'bataDays',
] as const;
type AmountKey = (typeof AMOUNT_KEYS)[number];
const TEXT_KEYS = ['bataMode', 'date', 'billNo', 'vehicleNo', 'driverName', 'containerNo', 'partyName', 'from', 'to', 'weight', 'imEx', 'remarks', 'status'] as const;
type Form = Record<AmountKey | (typeof TEXT_KEYS)[number], string>;

const LABEL: Record<AmountKey, string> = {
  size: 'Size', partyFreight: 'Party Freight', vehicleFreight: 'Vehicle Freight', advanceReceived: 'Party Advance',
  driverAdvance: 'Driver Advance', loadingExp: 'Loading', unloadingExp: 'Unloading', rBalance: 'R.Balance',
  halting: 'Party Halting', fuelLitres: 'Diesel Litres', fuelRate: 'Fuel Rate', fuelAmount: 'Fuel Amount',
  driverHalting: 'Driver Halting', toll: 'Toll', vehicleExpense: 'Vehicle Expense', otherExpense: 'Other Expense',
  kmBefore: 'KM Before', kmAfter: 'KM After', remainingReceived: 'Remaining Received', repairCost: 'Repair Cost',
  driverBataOverride: 'Driver Bata', driverExpOverride: 'Driver Expense', vehicleBalanceOverride: 'Vehicle Balance',
  bataPercent: 'Bata %', bataPerDay: 'Bata per day', bataDays: 'Bata days',
};

const blankForm = (): Form => {
  const f = Object.fromEntries([...AMOUNT_KEYS, ...TEXT_KEYS].map((k) => [k, ''])) as Form;
  f.date = today(); f.size = '40'; f.imEx = 'IM'; f.status = 'Booking'; f.bataMode = 'auto';
  return f;
};

const fromTrip = (t: Trip): Form => {
  const f = blankForm();
  for (const k of TEXT_KEYS) f[k] = String((t as unknown as Record<string, unknown>)[k] ?? '');
  for (const k of AMOUNT_KEYS) f[k] = toInput((t as unknown as Record<string, unknown>)[k]);
  f.date = inputDate(t.date);
  // Older trips: a typed bata without a calculator mode is a fixed amount.
  if (!t.bataMode) f.bataMode = t.driverBataOverride != null ? 'fixed' : 'auto';
  return f;
};

export default function TripForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const editing = Boolean(id);
  const [f, setF] = useState<Form>(blankForm);
  const [loaded, setLoaded] = useState(!editing);
  const [linkedInvoice, setLinkedInvoice] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // Fuel amount is filled from litres × rate only until the user types an amount themselves.
  const [fuelManual, setFuelManual] = useState(false);

  const list = (path: string, key: string) => async () => (await api.get(path)).data[key] as string[];
  const { data: parties } = useQuery({ queryKey: ['parties'], queryFn: list('/api/trips/parties', 'parties') });
  const { data: vehicles } = useQuery({ queryKey: ['tripVehicles'], queryFn: list('/api/trips/vehicles', 'vehicles') });
  const { data: drivers } = useQuery({ queryKey: ['tripDrivers'], queryFn: list('/api/trips/drivers', 'drivers') });
  const { data: lastTrip } = useQuery({
    queryKey: ['last', f.vehicleNo],
    queryFn: async () => (await api.get(`/api/trips/last?vehicleNo=${encodeURIComponent(f.vehicleNo.trim())}`)).data.trip as Trip | null,
    enabled: f.vehicleNo.trim().length >= 4 && !editing,
  });

  useEffect(() => {
    if (!editing) return;
    api.get(`/api/trips/${id}`).then((r) => {
      const t: Trip = r.data.trip;
      setF(fromTrip(t));
      setLinkedInvoice(t.invoiceId || null);
      const auto = (t.fuelLitres ?? 0) * (t.fuelRate ?? 0);
      setFuelManual(t.fuelAmount != null && !(auto > 0 && Math.abs(round(auto) - (t.fuelAmount ?? 0)) < 0.01));
      setLoaded(true);
    }).catch((e) => { setErr(getError(e)); setLoaded(true); });
  }, [id, editing]);

  const set = (k: keyof Form, v: string) => setF((s) => {
    const next = { ...s, [k]: v };
    // Bata calculator: keep the bata amount in step with the chosen method.
    if (['bataMode', 'vehicleFreight', 'bataPercent', 'bataPerDay', 'bataDays'].includes(k) && next.bataMode !== 'fixed') {
      const b = bataFromMode(next);
      next.driverBataOverride = b === null ? '' : String(b);
    }
    if ((k === 'fuelLitres' || k === 'fuelRate') && !fuelManual) {
      const l = parseAmount(next.fuelLitres), r = parseAmount(next.fuelRate);
      if (typeof l === 'number' && typeof r === 'number' && l > 0 && r > 0) next.fuelAmount = String(round(l * r));
    }
    return next;
  });

  const calc = useMemo(() => computeTrip(f), [f]);
  const invalid = useMemo(() => AMOUNT_KEYS.filter((k) => parseAmount(f[k]) === undefined), [f]);

  const driverExpManual = f.driverExpOverride !== '';

  const copyPrevious = () => {
    if (!lastTrip) return;
    setF((s) => ({
      ...s, partyName: lastTrip.partyName, from: lastTrip.from, to: lastTrip.to, driverName: lastTrip.driverName,
      weight: lastTrip.weight, size: toInput(lastTrip.size), imEx: lastTrip.imEx,
      partyFreight: toInput(lastTrip.partyFreight), vehicleFreight: toInput(lastTrip.vehicleFreight),
      kmBefore: toInput(lastTrip.kmAfter),
    }));
  };

  const save = async (statusOverride?: string) => {
    setErr('');
    if (!f.date) return setErr('Trip date is required.');
    if (!f.vehicleNo.trim()) return setErr('Vehicle number is required.');
    if (invalid.length) return setErr(`Please correct: ${invalid.map((k) => LABEL[k]).join(', ')}`);
    const payload: Record<string, unknown> = {};
    for (const k of TEXT_KEYS) payload[k] = typeof f[k] === 'string' ? f[k].trim() : f[k];
    for (const k of AMOUNT_KEYS) payload[k] = parseAmount(f[k]); // '' -> null
    if (linkedInvoice) delete payload.billNo; // bill no is controlled by the invoice
    if (statusOverride) payload.status = statusOverride;
    setBusy(true);
    try {
      if (editing) await api.put(`/api/trips/${id}`, payload);
      else await api.post('/api/trips', payload);
      qc.invalidateQueries({ queryKey: ['trips'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      navigate('/trips');
    } catch (e) { setErr(getError(e)); } finally { setBusy(false); }
  };

  if (!loaded) return <div className="grid h-64 place-items-center"><Spinner /></div>;

  const amt = (k: AmountKey, label: string, hint?: string, extra?: Partial<React.ComponentProps<typeof NumberInput>>) => (
    <Field label={label} hint={hint}>
      <NumberInput value={f[k]} onChange={(v) => set(k, v)} invalid={invalid.includes(k)} ariaLabel={label} {...extra} />
    </Field>
  );
  const txt = (k: (typeof TEXT_KEYS)[number], label: string, opts: { list?: string; upper?: boolean; placeholder?: string; hint?: string; readOnly?: boolean } = {}) => (
    <Field label={label} hint={opts.hint}>
      <input className={`input ${opts.readOnly ? 'opacity-70' : ''}`} list={opts.list} value={f[k]} placeholder={opts.placeholder} readOnly={opts.readOnly}
        onChange={(e) => set(k, opts.upper ? e.target.value.toUpperCase() : e.target.value)} />
    </Field>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">{editing ? 'Update Trip' : 'New Trip'}</h1>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>
            One record per trip — Booking → In Transit → Delivered → Completed. Only date and vehicle are required.
          </p>
        </div>
        <button className="btn-ghost" onClick={() => navigate(-1)}>← Back</button>
      </div>
      {err && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</div>}

      <datalist id="vehicles-list">{vehicles?.map((v) => <option key={v} value={v} />)}</datalist>
      <datalist id="drivers-list">{drivers?.map((v) => <option key={v} value={v} />)}</datalist>
      <datalist id="parties-list">{parties?.map((v) => <option key={v} value={v} />)}</datalist>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Section title="A · Booking">
            <Field label="Trip Date"><input type="date" className="input" value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
            {txt('vehicleNo', 'Vehicle Number', { list: 'vehicles-list', upper: true, placeholder: 'TN88K6979' })}
            {txt('driverName', 'Driver Name', { list: 'drivers-list', placeholder: 'Type any name' })}
            {txt('partyName', 'Party / Customer', { list: 'parties-list' })}
            {txt('from', 'From')}
            {txt('to', 'To')}
            {txt('containerNo', 'Container Number', { upper: true })}
            {txt('weight', 'Weight (M.TON)', { placeholder: '24+' })}
            {amt('size', 'Size')}
            <Field label="IM / EX">
              <select className="input" value={f.imEx} onChange={(e) => set('imEx', e.target.value)}>
                <option value="IM">IM</option><option value="EX">EX</option><option value="">—</option>
              </select>
            </Field>
            {txt('billNo', 'Bill No', { hint: linkedInvoice ? 'Set by invoice' : 'Optional', readOnly: Boolean(linkedInvoice) })}
            <Field label="Status">
              <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>{TRIP_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
            </Field>
            {amt('partyFreight', 'Party Freight', '1st FERIGHT · income')}
            {amt('vehicleFreight', 'Vehicle Freight', '2nd FERIGHT · driver a/c')}
            {amt('advanceReceived', 'Party Advance')}
            {amt('driverAdvance', 'Driver Advance')}
          </Section>

          <Section title="B · Party accounting">
            {amt('loadingExp', 'Loading Expense', 'EXP')}
            {amt('unloadingExp', 'Unloading Expense', 'EXP')}
            {amt('rBalance', 'R.Balance')}
            {amt('halting', 'Party Halting')}
            <Readout label="Party Balance" value={inr2(calc.partyBalance)} hint="Freight + Halting − Advance − EXP − R.Balance" />
            <Readout label="Brokerage (P.balance)" value={inr2(calc.brokerage)} hint="Party Freight − Vehicle Freight" />
          </Section>

          <Section title="C · Vehicle & fuel">
            {amt('fuelLitres', 'Diesel Litres')}
            {amt('fuelRate', 'Fuel Rate (₹/L)')}
            <Field label="Fuel Amount" hint={fuelManual ? 'Manual' : 'Litres × Rate'}>
              <NumberInput value={f.fuelAmount} invalid={invalid.includes('fuelAmount')} ariaLabel="Fuel Amount"
                onChange={(v) => { setFuelManual(v !== ''); set('fuelAmount', v); }} />
            </Field>
            {amt('toll', 'Toll Expense')}
            {amt('vehicleExpense', 'Vehicle Expense', 'v.exp')}
            {amt('otherExpense', 'Other Expense')}
            {amt('kmBefore', 'KM Before')}
            {amt('kmAfter', 'KM After')}
            <Readout label="Total KM" value={String(calc.totalKM)} />
            <Readout label="Mileage" value={`${calc.mileage} km/L`} />
            <Readout label="Total Trip Expense" value={inr2(calc.tripExpense)} hint="EXP + Fuel + Toll + Bata + v.exp + Other" />
            {f.vehicleBalanceOverride !== '' ? (
              <Field label="Vehicle Balance" hint="Typed value from workbook">
                <div className="flex gap-2">
                  <NumberInput value={f.vehicleBalanceOverride} allowNegative onChange={(v) => set('vehicleBalanceOverride', v)} invalid={invalid.includes('vehicleBalanceOverride')} />
                  <button type="button" className="btn-ghost px-2 text-xs" onClick={() => set('vehicleBalanceOverride', '')}>Use formula</button>
                </div>
              </Field>
            ) : <Readout label="Vehicle Balance" value={inr2(calc.vehicleBalance)} hint="Vehicle Freight − Total" />}
          </Section>

          <Section title="D · Driver">
            {amt('driverHalting', 'Driver Halting')}
            <div className="col-span-2 md:col-span-3 rounded-xl border p-3" style={{ borderColor: 'var(--glass-brd)' }}>
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <span className="label mb-0 mr-1">Driver Bata</span>
                {([['auto', '12% of freight'], ['percent', 'Custom %'], ['perDay', 'Per day'], ['fixed', 'Fixed amount']] as const).map(([m, l]) => (
                  <button key={m} type="button" onClick={() => set('bataMode', m)}
                    className={`rounded-lg px-2.5 py-1 text-xs ${f.bataMode === m ? 'bg-gold-500 text-night-900' : 'bg-white/5 hover:bg-white/10'}`}>{l}</button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {f.bataMode === 'percent' && amt('bataPercent', 'Percent of vehicle freight', '%')}
                {f.bataMode === 'perDay' && amt('bataPerDay', 'Bata per day', '₹')}
                {f.bataMode === 'perDay' && amt('bataDays', 'Days')}
                {f.bataMode === 'fixed'
                  ? amt('driverBataOverride', 'Bata amount', 'typed')
                  : <Readout label="Bata amount" value={inr2(calc.driverBata)}
                      hint={f.bataMode === 'percent' ? `${f.bataPercent || 0}% × ${inr2(parseAmount(f.vehicleFreight) ?? 0)}`
                        : f.bataMode === 'perDay' ? `${f.bataPerDay || 0} × ${f.bataDays || 0} days` : `12% × ${inr2(parseAmount(f.vehicleFreight) ?? 0)}`} />}
              </div>
            </div>
            <Field label="Driver Expense" hint={driverExpManual ? 'Manual' : 'Halting + Bata + v.exp'}>
              <div className="flex gap-2">
                <NumberInput
                  ariaLabel="Driver Expense"
                  value={driverExpManual ? f.driverExpOverride : toInput(calc.driverExp)}
                  invalid={invalid.includes('driverExpOverride')}
                  onChange={(v) => set('driverExpOverride', v)}
                />
                {driverExpManual && <button type="button" className="btn-ghost px-2 text-xs" title="Back to formula" onClick={() => set('driverExpOverride', '')}>Auto</button>}
              </div>
            </Field>
            <Readout label="Driver Advance" value={inr2(parseAmount(f.driverAdvance) ?? 0)} hint="Entered in Booking" />
            <Readout label="Driver Balance" value={inr2(calc.driverBalance)} hint="Driver Expense − Driver Advance" />
          </Section>

          <Section title="E · Completion">
            {amt('remainingReceived', 'Remaining Received')}
            <Readout label="Pending Balance" value={inr2(calc.pendingBalance)} hint={calc.pendingBalance < 0 ? 'Overpaid / credit' : 'Party Balance − Received'} />
            {amt('repairCost', 'Repair Cost')}
            <div className="col-span-2 md:col-span-3">
              <Field label="Remarks"><textarea className="input" rows={2} value={f.remarks} onChange={(e) => set('remarks', e.target.value)} /></Field>
            </div>
          </Section>
        </div>

        {/* Right rail */}
        <div className="space-y-4">
          {linkedInvoice && (
            <section className="card p-4 text-sm">
              This trip is on an invoice. <Link className="text-gold-400 hover:underline" to={`/billing/${linkedInvoice}`}>Open invoice →</Link>
            </section>
          )}
          {!editing && lastTrip && (
            <section className="card p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gold-400">Last · {lastTrip.vehicleNo}</h3>
                <button className="rounded-lg bg-gold-500/15 px-2.5 py-1 text-xs text-gold-400 hover:bg-gold-500/25" onClick={copyPrevious}>Copy Previous</button>
              </div>
              <dl className="space-y-1.5 text-sm">
                <Row k="Route" v={`${lastTrip.from} → ${lastTrip.to}`} />
                <Row k="Party" v={lastTrip.partyName} />
                <Row k="Party Freight" v={inr2(lastTrip.partyFreight)} />
                <Row k="Vehicle Freight" v={inr2(lastTrip.vehicleFreight)} />
                <Row k="KM After" v={String(lastTrip.kmAfter ?? '—')} />
              </dl>
            </section>
          )}

          <section className="card p-5 lg:sticky lg:top-5">
            <h3 className="mb-3 text-sm font-semibold text-gold-400">Live Summary</h3>
            <dl className="space-y-1.5 text-sm">
              <Row k="Party Balance" v={inr2(calc.partyBalance)} />
              <Row k="Driver Bata" v={inr2(calc.driverBata)} />
              <Row k="Total Trip Expense" v={inr2(calc.tripExpense)} />
              <Row k="Vehicle Balance" v={inr2(calc.vehicleBalance)} />
              <Row k="Driver Expense" v={inr2(calc.driverExp)} />
              <Row k="Driver Balance" v={inr2(calc.driverBalance)} />
              <Row k="Total KM / Mileage" v={`${calc.totalKM} · ${calc.mileage} km/L`} />
              <Row k="Brokerage (P.balance)" v={inr2(calc.brokerage)} />
              <div className="mt-2 flex justify-between border-t pt-2" style={{ borderColor: 'var(--glass-brd)' }}>
                <span style={{ color: 'var(--muted)' }}>Profit <span className="text-[10px]">(Party Freight − Total)</span></span>
                <span className="font-semibold text-gold-400">{inr2(calc.profit)}</span>
              </div>
              <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Net Profit <span className="text-[10px]">(− Repair)</span></span><span className="font-bold text-gold-400">{inr2(calc.netProfit)}</span></div>
            </dl>
            <div className="mt-4 flex flex-col gap-2">
              <button className={editing ? 'btn-ghost' : 'btn-gold'} disabled={busy} onClick={() => save()}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save Trip'}</button>
              {editing && f.status !== 'Completed' && <button className="btn-gold" disabled={busy} onClick={() => save('Completed')}>Mark Completed ✓</button>}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card p-5">
      <h3 className="mb-4 text-sm font-semibold text-gold-400">{title}</h3>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">{children}</div>
    </section>
  );
}

function Readout({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <div className="input flex items-center font-semibold" style={{ background: 'transparent' }}>{value}</div>
    </Field>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-3"><dt style={{ color: 'var(--muted)' }}>{k}</dt><dd className="text-right font-medium">{v}</dd></div>
);
