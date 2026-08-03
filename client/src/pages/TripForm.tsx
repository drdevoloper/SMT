import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { api, getError } from '../lib/api';
import { computeTrip } from '../lib/calc';
import { inr, inputDate } from '../lib/format';
import { Field, Spinner } from '../components/ui';
import type { Trip } from '../lib/types';

type FormState = Record<string, any>;

const EMPTY: FormState = {
  date: inputDate(new Date().toISOString()), vehicleNo: '', driverName: '', partyName: '',
  from: '', to: '', containerNo: '', weight: 0, size: 40, imEx: 'im',
  freight: 0, advanceReceived: 0, exp: 0, halting: 0, driverAdvance: 0,
  adblueLitre: 0, adblueAmount: 0, dieselLitres: 0, dieselAmount: 0, toll: 0,
  driverBata: 0, vehicleExpense: 0, otherExpense: 0, startKM: 0, endKM: 0,
  finalPayment: 0, remarks: '',
};

const numKeys = new Set([
  'weight','size','freight','advanceReceived','exp','halting','driverAdvance','adblueLitre','adblueAmount',
  'dieselLitres','dieselAmount','toll','driverBata','vehicleExpense','otherExpense','startKM','endKM','finalPayment',
]);

export default function TripForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const editing = Boolean(id);
  const [f, setF] = useState<FormState>(EMPTY);
  const [status, setStatus] = useState<'RUNNING' | 'COMPLETED'>('RUNNING');
  const [loaded, setLoaded] = useState(!editing);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // Party autocomplete + last-trip smart panel
  const { data: parties } = useQuery({ queryKey: ['parties'], queryFn: async () => (await api.get('/api/trips/parties')).data.parties as string[] });
  const { data: vehicles } = useQuery({ queryKey: ['vehicles'], queryFn: async () => (await api.get('/api/trips/vehicles')).data.vehicles as string[] });

  const { data: lastTrip } = useQuery({
    queryKey: ['last', f.vehicleNo],
    queryFn: async () => (await api.get(`/api/trips/last?vehicleNo=${encodeURIComponent(f.vehicleNo)}`)).data.trip as Trip | null,
    enabled: f.vehicleNo.length >= 4 && !editing,
  });

  // Load existing trip for editing
  useEffect(() => {
    if (!editing) return;
    api.get(`/api/trips/${id}`).then((r) => {
      const t: Trip = r.data.trip;
      setF({ ...EMPTY, ...t, date: inputDate(t.date) });
      setStatus(t.status);
      setLoaded(true);
    }).catch((e) => { setErr(getError(e)); setLoaded(true); });
  }, [id, editing]);

  const set = (k: string, v: any) => setF((s) => ({ ...s, [k]: numKeys.has(k) ? Number(v) : v }));

  const calc = useMemo(() => computeTrip(f), [f]);

  const copyPrevious = () => {
    if (!lastTrip) return;
    setF((s) => ({
      ...s,
      partyName: lastTrip.partyName, from: lastTrip.from, to: lastTrip.to,
      driverName: lastTrip.driverName, weight: lastTrip.weight, size: lastTrip.size,
      imEx: lastTrip.imEx, freight: lastTrip.freight, startKM: lastTrip.endKM || 0,
    }));
  };

  const submit = async (markComplete: boolean) => {
    setErr(''); setBusy(true);
    try {
      const payload = { ...f, status: markComplete ? 'COMPLETED' : status };
      if (editing) await api.put(`/api/trips/${id}`, payload);
      else await api.post('/api/trips', f);
      navigate('/trips');
    } catch (e) {
      setErr(getError(e));
    } finally {
      setBusy(false);
    }
  };

  if (!loaded) return <div className="grid h-64 place-items-center"><Spinner /></div>;
  const showStage2 = editing; // stage 2 fields appear when updating the same record

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">{editing ? (status === 'RUNNING' ? 'Complete Trip' : 'Edit Trip') : 'New Trip'}</h1>
          <p className="text-sm text-gray-400">{editing ? 'Update the same record — no duplicates' : 'Stage 1 · saved as Running'}</p>
        </div>
        <button className="btn-ghost" onClick={() => navigate(-1)}>← Back</button>
      </div>
      {err && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {/* Stage 1 */}
          <section className="card p-5">
            <h3 className="mb-4 text-sm font-semibold text-gold-400">Trip Details</h3>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <Field label="Date"><input type="date" className="input" value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
              <Field label="Vehicle No">
                <input className="input" list="vehicles" value={f.vehicleNo} onChange={(e) => set('vehicleNo', e.target.value.toUpperCase())} placeholder="AP26TF4877" />
                <datalist id="vehicles">{vehicles?.map((v) => <option key={v} value={v} />)}</datalist>
              </Field>
              <Field label="Driver Name"><input className="input" value={f.driverName} onChange={(e) => set('driverName', e.target.value)} /></Field>
              <Field label="Party Name">
                <input className="input" list="parties" value={f.partyName} onChange={(e) => set('partyName', e.target.value)} />
                <datalist id="parties">{parties?.map((p) => <option key={p} value={p} />)}</datalist>
              </Field>
              <Field label="From"><input className="input" value={f.from} onChange={(e) => set('from', e.target.value)} /></Field>
              <Field label="To"><input className="input" value={f.to} onChange={(e) => set('to', e.target.value)} /></Field>
              <Field label="Container No"><input className="input" value={f.containerNo} onChange={(e) => set('containerNo', e.target.value.toUpperCase())} /></Field>
              <Field label="Weight (M.TON)"><input type="number" className="input" value={f.weight} onChange={(e) => set('weight', e.target.value)} /></Field>
              <Field label="Size"><input type="number" className="input" value={f.size} onChange={(e) => set('size', e.target.value)} /></Field>
            </div>
          </section>

          {/* Money in */}
          <section className="card p-5">
            <h3 className="mb-4 text-sm font-semibold text-gold-400">Freight &amp; Advances</h3>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <Field label="Freight Amount"><input type="number" className="input" value={f.freight} onChange={(e) => set('freight', e.target.value)} /></Field>
              <Field label="Advance Received"><input type="number" className="input" value={f.advanceReceived} onChange={(e) => set('advanceReceived', e.target.value)} /></Field>
              <Field label="Halting"><input type="number" className="input" value={f.halting} onChange={(e) => set('halting', e.target.value)} /></Field>
              <Field label="Load Expense (EXP)"><input type="number" className="input" value={f.exp} onChange={(e) => set('exp', e.target.value)} /></Field>
              <Field label="Driver Advance"><input type="number" className="input" value={f.driverAdvance} onChange={(e) => set('driverAdvance', e.target.value)} /></Field>
            </div>
          </section>

          {/* Stage 2 */}
          {showStage2 && (
            <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card p-5">
              <h3 className="mb-4 text-sm font-semibold text-gold-400">Trip Closure (Stage 2)</h3>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                <Field label="Diesel Litres"><input type="number" className="input" value={f.dieselLitres} onChange={(e) => set('dieselLitres', e.target.value)} /></Field>
                <Field label="Diesel Amount"><input type="number" className="input" value={f.dieselAmount} onChange={(e) => set('dieselAmount', e.target.value)} /></Field>
                <Field label="AdBlue Amount"><input type="number" className="input" value={f.adblueAmount} onChange={(e) => set('adblueAmount', e.target.value)} /></Field>
                <Field label="Toll"><input type="number" className="input" value={f.toll} onChange={(e) => set('toll', e.target.value)} /></Field>
                <Field label="Driver Bata"><input type="number" className="input" value={f.driverBata} onChange={(e) => set('driverBata', e.target.value)} /></Field>
                <Field label="Vehicle Expense"><input type="number" className="input" value={f.vehicleExpense} onChange={(e) => set('vehicleExpense', e.target.value)} /></Field>
                <Field label="Other Expense"><input type="number" className="input" value={f.otherExpense} onChange={(e) => set('otherExpense', e.target.value)} /></Field>
                <Field label="Start KM"><input type="number" className="input" value={f.startKM} onChange={(e) => set('startKM', e.target.value)} /></Field>
                <Field label="End KM"><input type="number" className="input" value={f.endKM} onChange={(e) => set('endKM', e.target.value)} /></Field>
                <Field label="Final Payment"><input type="number" className="input" value={f.finalPayment} onChange={(e) => set('finalPayment', e.target.value)} /></Field>
              </div>
              <div className="mt-3"><Field label="Remarks"><textarea className="input" rows={2} value={f.remarks} onChange={(e) => set('remarks', e.target.value)} /></Field></div>
            </motion.section>
          )}
        </div>

        {/* Right rail: smart panel + live calc */}
        <div className="space-y-4">
          {!editing && lastTrip && (
            <section className="card p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gold-400">Last trip · {lastTrip.vehicleNo}</h3>
                <button className="rounded-lg bg-gold-500/15 px-2.5 py-1 text-xs text-gold-400 hover:bg-gold-500/25" onClick={copyPrevious}>Copy Previous</button>
              </div>
              <dl className="space-y-1.5 text-sm">
                <Row k="Route" v={`${lastTrip.from} → ${lastTrip.to}`} />
                <Row k="Party" v={lastTrip.partyName} />
                <Row k="Freight" v={inr(lastTrip.freight)} />
                <Row k="Diesel" v={`${lastTrip.dieselLitres || 0} L · ${inr(lastTrip.dieselAmount)}`} />
                <Row k="Mileage" v={`${lastTrip.mileage || 0} km/L`} />
                <Row k="End KM" v={String(lastTrip.endKM || '—')} />
              </dl>
            </section>
          )}

          <section className="card p-5">
            <h3 className="mb-3 text-sm font-semibold text-gold-400">Live Summary</h3>
            <dl className="space-y-1.5 text-sm">
              <Row k="Total KM" v={String(calc.totalKM)} />
              <Row k="Mileage" v={`${calc.mileage} km/L`} />
              <Row k="Total Expense" v={inr(calc.totalExpense)} />
              <Row k="Driver Balance" v={inr(calc.driverBalance)} />
              <Row k="Remaining Balance" v={inr(calc.remainingBalance)} />
              <div className="mt-2 flex justify-between border-t border-white/10 pt-2">
                <span className="text-gray-400">Profit</span>
                <span className="font-bold text-gold-400">{inr(calc.profit)}</span>
              </div>
            </dl>
          </section>

          <div className="flex flex-col gap-2">
            {!editing && <button className="btn-gold" disabled={busy} onClick={() => submit(false)}>{busy ? 'Saving…' : 'Save as Running'}</button>}
            {editing && (
              <>
                <button className="btn-ghost" disabled={busy} onClick={() => submit(false)}>Save changes</button>
                {status === 'RUNNING' && <button className="btn-gold" disabled={busy} onClick={() => submit(true)}>{busy ? 'Saving…' : 'Mark Completed ✓'}</button>}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-3"><dt className="text-gray-400">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
);
