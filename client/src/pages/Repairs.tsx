import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, getError } from '../lib/api';
import { inr, shortDate, inputDate } from '../lib/format';
import { Field, Spinner } from '../components/ui';
import { useAuth } from '../lib/auth';
import type { Repair } from '../lib/types';

const EMPTY = { date: inputDate(new Date().toISOString()), vehicleNo: '', repairType: '', description: '', amount: 0, remarks: '' };
const TYPES = ['Service', 'Tyre', 'Engine', 'Insurance', 'Body', 'Electrical', 'Due', 'Other'];

export default function Repairs() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [f, setF] = useState<any>(EMPTY);
  const [err, setErr] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['repairs'],
    queryFn: async () => (await api.get('/api/repairs')).data as { items: Repair[]; total: number },
  });

  const create = useMutation({
    mutationFn: () => api.post('/api/repairs', f),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['repairs'] }); setF(EMPTY); },
    onError: (e) => setErr(getError(e)),
  });
  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/api/repairs/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repairs'] }),
    onError: (e) => setErr(getError(e)),
  });

  const set = (k: string, v: any) => setF((s: any) => ({ ...s, [k]: k === 'amount' ? Number(v) : v }));
  const total = data?.items.reduce((a, r) => a + r.amount, 0) ?? 0;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Vehicle Repairs</h1>
        <p className="text-sm text-gray-400">Repair &amp; maintenance costs — included in dashboard profit</p>
      </div>
      {err && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card h-fit p-5">
          <h3 className="mb-4 text-sm font-semibold text-gold-400">Add Repair</h3>
          <div className="space-y-3">
            <Field label="Date"><input type="date" className="input" value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
            <Field label="Vehicle No"><input className="input" value={f.vehicleNo} onChange={(e) => set('vehicleNo', e.target.value.toUpperCase())} placeholder="AP26TF4877" /></Field>
            <Field label="Repair Type">
              <select className="input" value={f.repairType} onChange={(e) => set('repairType', e.target.value)}>
                <option value="">Select…</option>
                {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Description"><input className="input" value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
            <Field label="Amount"><input type="number" className="input" value={f.amount} onChange={(e) => set('amount', e.target.value)} /></Field>
            <Field label="Remarks"><input className="input" value={f.remarks} onChange={(e) => set('remarks', e.target.value)} /></Field>
            <button className="btn-gold w-full" disabled={create.isPending || !f.vehicleNo || !f.repairType || !f.amount} onClick={() => { setErr(''); create.mutate(); }}>
              {create.isPending ? 'Saving…' : 'Add Repair'}
            </button>
          </div>
        </section>

        <section className="card overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between p-4">
            <h3 className="text-sm font-semibold">Repair History</h3>
            <span className="text-sm text-gray-400">Total: <span className="font-semibold text-gold-400">{inr(total)}</span></span>
          </div>
          {isLoading ? <div className="grid h-40 place-items-center"><Spinner /></div> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-white/5 text-left text-xs uppercase text-gray-400">
                  <tr>{['Date', 'Vehicle', 'Type', 'Description', 'Amount', ''].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {data?.items.map((r) => (
                    <tr key={r._id} className="border-t border-white/5 hover:bg-white/5">
                      <td className="whitespace-nowrap px-4 py-2.5">{shortDate(r.date)}</td>
                      <td className="px-4 py-2.5 font-medium">{r.vehicleNo}</td>
                      <td className="px-4 py-2.5">{r.repairType}</td>
                      <td className="px-4 py-2.5 text-gray-300">{r.description || '—'}</td>
                      <td className="px-4 py-2.5">{inr(r.amount)}</td>
                      <td className="px-4 py-2.5 text-right">
                        {user?.role === 'admin' && (
                          <button onClick={() => confirm('Delete repair?') && del.mutate(r._id)} className="rounded-lg bg-red-500/10 px-2.5 py-1 text-xs text-red-300 hover:bg-red-500/20">Del</button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!data?.items.length && <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-500">No repairs recorded</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
