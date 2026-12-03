import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, getError, downloadExport } from '../lib/api';
import { inr, shortDate, inputDate } from '../lib/format';
import { Field, Spinner } from '../components/ui';
import NumberInput from '../components/NumberInput';
import { parseAmount } from '../lib/numeric';
import { useAuth } from '../lib/auth';
import { SERVICE_TYPES, type Service } from '../lib/types';

// Amounts are kept as text while typing (see lib/numeric.ts) — no forced 0.
const EMPTY = () => ({ date: inputDate(new Date()), vehicleNo: '', serviceType: '', description: '', amount: '', odometer: '', remarks: '' });

export default function Services() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [f, setF] = useState<Record<string, string>>(EMPTY);
  const [err, setErr] = useState('');

  const { data, isLoading } = useQuery({ queryKey: ['services'], queryFn: async () => (await api.get('/api/services')).data as { items: Service[] } });
  const create = useMutation({ mutationFn: () => api.post('/api/services', { ...f, vehicleNo: f.vehicleNo.trim(), amount: parseAmount(f.amount), odometer: parseAmount(f.odometer) }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['services'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); setF(EMPTY()); }, onError: (e) => setErr(getError(e)) });
  const del = useMutation({ mutationFn: (id: string) => api.delete(`/api/services/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['services'] }), onError: (e) => setErr(getError(e)) });

  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  const amountOk = typeof parseAmount(f.amount) === 'number' && (parseAmount(f.amount) as number) > 0;
  const odoOk = parseAmount(f.odometer) !== undefined;
  const total = data?.items.reduce((a, r) => a + r.amount, 0) ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Service Expenses</h1>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>Tyre, engine, insurance, FC, permit… — kept separate from trip expenses</p>
        </div>
        <button className="btn-ghost" onClick={() => downloadExport('/api/export/service-register').catch((e) => setErr(getError(e)))}>⬇ Excel</button>
      </div>
      {err && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card h-fit p-5">
          <h3 className="mb-4 text-sm font-semibold text-gold-400">Add Service Expense</h3>
          <div className="space-y-3">
            <Field label="Date"><input type="date" className="input" value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
            <Field label="Vehicle No"><input className="input" value={f.vehicleNo} onChange={(e) => set('vehicleNo', e.target.value.toUpperCase())} /></Field>
            <Field label="Service Type">
              <select className="input" value={f.serviceType} onChange={(e) => set('serviceType', e.target.value)}>
                <option value="">Select…</option>{SERVICE_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Description"><input className="input" value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
            <Field label="Amount"><NumberInput value={f.amount} onChange={(v) => set('amount', v)} invalid={f.amount !== '' && !amountOk} /></Field>
            <Field label="Odometer (KM)"><NumberInput value={f.odometer} onChange={(v) => set('odometer', v)} invalid={!odoOk} /></Field>
            <button className="btn-gold w-full" disabled={create.isPending || !f.vehicleNo.trim() || !f.serviceType || !amountOk || !odoOk} onClick={() => { setErr(''); create.mutate(); }}>
              {create.isPending ? 'Saving…' : 'Add Service'}
            </button>
          </div>
        </section>

        <section className="card overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between p-4">
            <h3 className="text-sm font-semibold">Service History</h3>
            <span className="text-sm" style={{ color: 'var(--muted)' }}>Total: <span className="font-semibold text-gold-400">{inr(total)}</span></span>
          </div>
          {isLoading ? <div className="grid h-40 place-items-center"><Spinner /></div> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase" style={{ color: 'var(--muted)', background: 'rgba(255,255,255,0.04)' }}>
                  <tr>{['Date','Vehicle','Type','Description','Amount',''].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {data?.items.map((r) => (
                    <tr key={r._id} className="border-t hover:bg-white/5" style={{ borderColor: 'var(--glass-brd)' }}>
                      <td className="whitespace-nowrap px-4 py-2.5">{shortDate(r.date)}</td>
                      <td className="px-4 py-2.5 font-medium">{r.vehicleNo}</td>
                      <td className="px-4 py-2.5">{r.serviceType}</td>
                      <td className="px-4 py-2.5" style={{ color: 'var(--muted)' }}>{r.description || '—'}</td>
                      <td className="px-4 py-2.5">{inr(r.amount)}</td>
                      <td className="px-4 py-2.5 text-right">{user?.role === 'admin' && <button onClick={() => confirm('Delete?') && del.mutate(r._id)} className="rounded-lg bg-red-500/10 px-2.5 py-1 text-xs text-red-300 hover:bg-red-500/20">Del</button>}</td>
                    </tr>
                  ))}
                  {!data?.items.length && <tr><td colSpan={6} className="px-4 py-10 text-center" style={{ color: 'var(--muted)' }}>No service records</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
