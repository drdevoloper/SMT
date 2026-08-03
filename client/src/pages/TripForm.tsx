import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { api, getError } from '../lib/api';
import { computeTrip } from '../lib/calc';
import { inr, inputDate } from '../lib/format';
import { Field, Spinner } from '../components/ui';
import { TRIP_STATUSES, type Trip } from '../lib/types';

type F = Record<string, any>;
const EMPTY: F = {
  date: inputDate(new Date().toISOString()), vehicleNo: '', driverName: '', containerNo: '', partyName: '',
  from: '', to: '', weight: '', size: 40, imEx: 'IM',
  partyFreight: 0, vehicleFreight: 0, advanceReceived: 0, driverAdvance: 0,
  loadingExp: 0, unloadingExp: 0, rBalance: 0, halting: 0,
  fuelLitres: 0, fuelRate: 0, fuelAmount: 0, driverHalting: 0, toll: 0, vehicleExpense: 0, otherExpense: 0,
  kmBefore: 0, kmAfter: 0, remainingReceived: 0, repairCost: 0, remarks: '', status: 'Booking',
};
const numKeys = new Set(['size','partyFreight','vehicleFreight','advanceReceived','driverAdvance','loadingExp','unloadingExp','rBalance','halting','fuelLitres','fuelRate','fuelAmount','driverHalting','toll','vehicleExpense','otherExpense','kmBefore','kmAfter','remainingReceived','repairCost']);

export default function TripForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const editing = Boolean(id);
  const [f, setF] = useState<F>(EMPTY);
  const [loaded, setLoaded] = useState(!editing);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const { data: parties } = useQuery({ queryKey: ['parties'], queryFn: async () => (await api.get('/api/trips/parties')).data.parties as string[] });
  const { data: vehicles } = useQuery({ queryKey: ['vehicles'], queryFn: async () => (await api.get('/api/vehicles')).data.items as { vehicleNo: string }[] });
  const { data: drivers } = useQuery({ queryKey: ['drivers'], queryFn: async () => (await api.get('/api/drivers')).data.items as { name: string }[] });
  const { data: lastTrip } = useQuery({
    queryKey: ['last', f.vehicleNo],
    queryFn: async () => (await api.get(`/api/trips/last?vehicleNo=${encodeURIComponent(f.vehicleNo)}`)).data.trip as Trip | null,
    enabled: f.vehicleNo.length >= 4 && !editing,
  });

  useEffect(() => {
    if (!editing) return;
    api.get(`/api/trips/${id}`).then((r) => {
      const t: Trip = r.data.trip;
      setF({ ...EMPTY, ...t, date: inputDate(t.date) });
      setLoaded(true);
    }).catch((e) => { setErr(getError(e)); setLoaded(true); });
  }, [id, editing]);

  const set = (k: string, v: any) => setF((s) => {
    const next = { ...s, [k]: numKeys.has(k) ? Number(v) : v };
    if (k === 'fuelLitres' || k === 'fuelRate') next.fuelAmount = Math.round(Number(next.fuelLitres) * Number(next.fuelRate)) || next.fuelAmount;
    return next;
  });
  const calc = useMemo(() => computeTrip(f), [f]);

  const copyPrevious = () => {
    if (!lastTrip) return;
    setF((s) => ({ ...s, partyName: lastTrip.partyName, from: lastTrip.from, to: lastTrip.to, driverName: lastTrip.driverName,
      weight: lastTrip.weight, size: lastTrip.size, imEx: lastTrip.imEx, partyFreight: lastTrip.partyFreight,
      vehicleFreight: lastTrip.vehicleFreight, kmBefore: lastTrip.kmAfter || 0 }));
  };

  const save = async (statusOverride?: string) => {
    setErr(''); setBusy(true);
    try {
      const payload = { ...f, ...(statusOverride ? { status: statusOverride } : {}) };
      if (editing) await api.put(`/api/trips/${id}`, payload);
      else await api.post('/api/trips', payload);
      navigate('/trips');
    } catch (e) { setErr(getError(e)); } finally { setBusy(false); }
  };

  if (!loaded) return <div className="grid h-64 place-items-center"><Spinner /></div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">{editing ? 'Update Trip' : 'New Booking'}</h1>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>{editing ? 'Same record · no duplicates' : 'Stage 1 · Booking'}</p>
        </div>
        <button className="btn-ghost" onClick={() => navigate(-1)}>← Back</button>
      </div>
      {err && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {/* Stage 1 */}
          <section className="card p-5">
            <h3 className="mb-4 text-sm font-semibold text-gold-400">Stage 1 · Booking</h3>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <Field label="Date"><input type="date" className="input" value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
              <Field label="Vehicle No">
                <select className="input" value={f.vehicleNo} onChange={(e) => set('vehicleNo', e.target.value)}>
                  <option value="">— select vehicle —</option>
                  {vehicles?.map((v) => <option key={v.vehicleNo} value={v.vehicleNo}>{v.vehicleNo}</option>)}
                </select>
              </Field>
              <Field label="Driver Name">
                <input className="input" list="drv" value={f.driverName} onChange={(e) => set('driverName', e.target.value)} placeholder="Search driver…" />
                <datalist id="drv">{drivers?.map((v) => <option key={v.name} value={v.name} />)}</datalist>
              </Field>
              <Field label="Container No"><input className="input" value={f.containerNo} onChange={(e) => set('containerNo', e.target.value.toUpperCase())} /></Field>
              <Field label="Party Name">
                <input className="input" list="pty" value={f.partyName} onChange={(e) => set('partyName', e.target.value)} />
                <datalist id="pty">{parties?.map((v) => <option key={v} value={v} />)}</datalist>
              </Field>
              <Field label="From"><input className="input" value={f.from} onChange={(e) => set('from', e.target.value)} /></Field>
              <Field label="To"><input className="input" value={f.to} onChange={(e) => set('to', e.target.value)} /></Field>
              <Field label="Weight (M.TON)"><input className="input" value={f.weight} onChange={(e) => set('weight', e.target.value)} placeholder="24+" /></Field>
              <Field label="Size"><input type="number" className="input" value={f.size} onChange={(e) => set('size', e.target.value)} /></Field>
              <Field label="IM / EX">
                <select className="input" value={f.imEx} onChange={(e) => set('imEx', e.target.value)}><option>IM</option><option>EX</option></select>
              </Field>
              <Field label="Party Freight (income)"><input type="number" className="input" value={f.partyFreight} onChange={(e) => set('partyFreight', e.target.value)} /></Field>
              <Field label="Vehicle Freight (cost)"><input type="number" className="input" value={f.vehicleFreight} onChange={(e) => set('vehicleFreight', e.target.value)} /></Field>
              <Field label="Advance Received"><input type="number" className="input" value={f.advanceReceived} onChange={(e) => set('advanceReceived', e.target.value)} /></Field>
              <Field label="Driver Advance"><input type="number" className="input" value={f.driverAdvance} onChange={(e) => set('driverAdvance', e.target.value)} /></Field>
              <Field label="Status">
                <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>{TRIP_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
              </Field>
            </div>
          </section>

          {editing && (
            <>
              <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card p-5">
                <h3 className="mb-4 text-sm font-semibold text-gold-400">Stage 2 · Vehicle Started / In Transit</h3>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  <Field label="Diesel Litres"><input type="number" className="input" value={f.fuelLitres} onChange={(e) => set('fuelLitres', e.target.value)} /></Field>
                  <Field label="Fuel Rate"><input type="number" className="input" value={f.fuelRate} onChange={(e) => set('fuelRate', e.target.value)} /></Field>
                  <Field label="Fuel Amount"><input type="number" className="input" value={f.fuelAmount} onChange={(e) => set('fuelAmount', e.target.value)} /></Field>
                  <Field label="Driver Halting"><input type="number" className="input" value={f.driverHalting} onChange={(e) => set('driverHalting', e.target.value)} /></Field>
                  <Field label="Toll"><input type="number" className="input" value={f.toll} onChange={(e) => set('toll', e.target.value)} /></Field>
                  <Field label="Loading Expense"><input type="number" className="input" value={f.loadingExp} onChange={(e) => set('loadingExp', e.target.value)} /></Field>
                  <Field label="Unloading Expense"><input type="number" className="input" value={f.unloadingExp} onChange={(e) => set('unloadingExp', e.target.value)} /></Field>
                  <Field label="Vehicle Expense"><input type="number" className="input" value={f.vehicleExpense} onChange={(e) => set('vehicleExpense', e.target.value)} /></Field>
                  <Field label="Other Expense"><input type="number" className="input" value={f.otherExpense} onChange={(e) => set('otherExpense', e.target.value)} /></Field>
                  <Field label="KM Before"><input type="number" className="input" value={f.kmBefore} onChange={(e) => set('kmBefore', e.target.value)} /></Field>
                  <Field label="KM After"><input type="number" className="input" value={f.kmAfter} onChange={(e) => set('kmAfter', e.target.value)} /></Field>
                </div>
              </motion.section>

              <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card p-5">
                <h3 className="mb-4 text-sm font-semibold text-gold-400">Stage 3 · Completion</h3>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  <Field label="Remaining Received"><input type="number" className="input" value={f.remainingReceived} onChange={(e) => set('remainingReceived', e.target.value)} /></Field>
                  <Field label="Repair Cost"><input type="number" className="input" value={f.repairCost} onChange={(e) => set('repairCost', e.target.value)} /></Field>
                </div>
                <div className="mt-3"><Field label="Remarks"><textarea className="input" rows={2} value={f.remarks} onChange={(e) => set('remarks', e.target.value)} /></Field></div>
              </motion.section>
            </>
          )}
        </div>

        {/* Right rail */}
        <div className="space-y-4">
          {!editing && lastTrip && (
            <section className="card p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gold-400">Last · {lastTrip.vehicleNo}</h3>
                <button className="rounded-lg bg-gold-500/15 px-2.5 py-1 text-xs text-gold-400 hover:bg-gold-500/25" onClick={copyPrevious}>Copy Previous</button>
              </div>
              <dl className="space-y-1.5 text-sm">
                <Row k="Route" v={`${lastTrip.from} → ${lastTrip.to}`} />
                <Row k="Party" v={lastTrip.partyName} />
                <Row k="Party Freight" v={inr(lastTrip.partyFreight)} />
                <Row k="Vehicle Freight" v={inr(lastTrip.vehicleFreight)} />
                <Row k="Diesel" v={`${lastTrip.fuelLitres || 0} L`} />
                <Row k="Mileage" v={`${lastTrip.mileage || 0} km/L`} />
                <Row k="KM After" v={String(lastTrip.kmAfter || '—')} />
              </dl>
            </section>
          )}

          <section className="card p-5">
            <h3 className="mb-3 text-sm font-semibold text-gold-400">Live Summary</h3>
            <dl className="space-y-1.5 text-sm">
              <Row k="Driver Bata (12%)" v={inr(calc.driverBata)} />
              <Row k="Party Balance" v={inr(calc.partyBalance)} />
              <Row k="Trip Expense" v={inr(calc.tripExpense)} />
              <Row k="Vehicle Balance" v={inr(calc.vehicleBalance)} />
              <Row k="Driver Exp" v={inr(calc.driverExp)} />
              <Row k="Driver Balance" v={inr(calc.driverBalance)} />
              <Row k="Total KM" v={String(calc.totalKM)} />
              <Row k="Mileage" v={`${calc.mileage} km/L`} />
              <Row k="Brokerage" v={inr(calc.brokerage)} />
              <div className="mt-2 flex justify-between border-t pt-2" style={{ borderColor: 'var(--glass-brd)' }}>
                <span style={{ color: 'var(--muted)' }}>Profit</span><span className="font-semibold text-gold-400">{inr(calc.profit)}</span>
              </div>
              <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Net Profit</span><span className="font-bold text-gold-400">{inr(calc.netProfit)}</span></div>
            </dl>
          </section>

          <div className="flex flex-col gap-2">
            {!editing ? <button className="btn-gold" disabled={busy} onClick={() => save()}>{busy ? 'Saving…' : 'Save Booking'}</button> : (
              <>
                <button className="btn-ghost" disabled={busy} onClick={() => save()}>Save changes</button>
                {f.status !== 'Completed' && <button className="btn-gold" disabled={busy} onClick={() => save('Completed')}>{busy ? 'Saving…' : 'Mark Completed ✓'}</button>}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-3"><dt style={{ color: 'var(--muted)' }}>{k}</dt><dd className="text-right font-medium">{v}</dd></div>
);
