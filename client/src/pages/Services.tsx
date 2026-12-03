import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, getError, downloadExport } from '../lib/api';
import { inr2, shortDate, inputDate } from '../lib/format';
import { Field, Spinner } from '../components/ui';
import NumberInput from '../components/NumberInput';
import { parseAmount } from '../lib/numeric';
import { useAuth } from '../lib/auth';
import { EXPENSE_CATEGORIES, EXPENSE_TYPES, type ExpenseCategory, type Service } from '../lib/types';

// Amounts are kept as text while typing (see lib/numeric.ts) — no forced 0.
const EMPTY = (category: ExpenseCategory = 'Vehicle') => ({
  date: inputDate(new Date()), category, vehicleNo: '', serviceType: '', description: '', amount: '', odometer: '', remarks: '',
});

const CAT_STYLE: Record<ExpenseCategory, string> = {
  Vehicle: 'bg-sky-500/15 text-sky-300', Office: 'bg-indigo-500/15 text-indigo-300', Salary: 'bg-amber-500/15 text-amber-300',
  Home: 'bg-pink-500/15 text-pink-300', Other: 'bg-white/10',
};

const currentFy = () => { const d = new Date(); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; };

export default function Services() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [f, setF] = useState<Record<string, string>>(() => EMPTY());
  const [err, setErr] = useState('');
  const [catFilter, setCatFilter] = useState<'' | ExpenseCategory>('');
  const [fy, setFy] = useState(String(currentFy()));
  const [q, setQ] = useState('');

  const { data: years } = useQuery({ queryKey: ['years'], queryFn: async () => (await api.get('/api/trips/years')).data.years as number[] });
  const { data: vehicles } = useQuery({ queryKey: ['tripVehicles'], queryFn: async () => (await api.get('/api/trips/vehicles')).data.vehicles as string[] });
  const { data, isLoading } = useQuery({
    queryKey: ['services', catFilter, fy, q],
    queryFn: async () => {
      const p = new URLSearchParams({ limit: '500' });
      if (catFilter) p.set('category', catFilter); if (fy) p.set('fy', fy); if (q) p.set('q', q);
      return (await api.get(`/api/services?${p}`)).data as { items: Service[]; sum: number; byCategory: Record<string, number> };
    },
  });
  const done = () => { qc.invalidateQueries({ queryKey: ['services'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); };
  const create = useMutation({
    mutationFn: () => api.post('/api/services', { ...f, vehicleNo: f.vehicleNo.trim(), amount: parseAmount(f.amount), odometer: parseAmount(f.odometer) }),
    onSuccess: () => { done(); setF(EMPTY(f.category as ExpenseCategory)); },
    onError: (e) => setErr(getError(e)),
  });
  const del = useMutation({ mutationFn: (id: string) => api.delete(`/api/services/${id}`), onSuccess: done, onError: (e) => setErr(getError(e)) });

  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v, ...(k === 'category' ? { serviceType: '' } : {}) }));
  const cat = f.category as ExpenseCategory;
  const isVehicle = cat === 'Vehicle';
  const amountOk = typeof parseAmount(f.amount) === 'number' && (parseAmount(f.amount) as number) > 0;
  const odoOk = parseAmount(f.odometer) !== undefined;
  const canSave = amountOk && odoOk && f.serviceType && (!isVehicle || f.vehicleNo.trim().length >= 3);
  const fyOptions = [...new Set([currentFy(), ...(years || [])])].sort((a, b) => b - a);

  const exportExcel = () => {
    const p = new URLSearchParams(); if (fy) p.set('fy', fy); if (catFilter) p.set('category', catFilter);
    downloadExport(`/api/export/expenses?${p}`).catch((e) => setErr(getError(e)));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Expenses</h1>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>Vehicle service, office, salary, home and other expenses — trip costs stay on the trip</p>
        </div>
        <button className="btn-ghost" onClick={exportExcel}>⬇ Excel</button>
      </div>
      {err && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</div>}

      {/* category totals (also act as filters) */}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        <button onClick={() => setCatFilter('')} className={`card p-3 text-left ${catFilter === '' ? 'ring-1 ring-gold-500/50' : ''}`}>
          <div className="text-[11px] uppercase" style={{ color: 'var(--muted)' }}>All</div>
          <div className="font-bold">{inr2(Object.values(data?.byCategory || {}).reduce((a, b) => a + b, 0))}</div>
        </button>
        {EXPENSE_CATEGORIES.map((c) => (
          <button key={c} onClick={() => setCatFilter(c)} className={`card p-3 text-left ${catFilter === c ? 'ring-1 ring-gold-500/50' : ''}`}>
            <div className="text-[11px] uppercase" style={{ color: 'var(--muted)' }}>{c}{c === 'Home' ? ' · personal' : ''}</div>
            <div className="font-bold">{inr2(catFilter === '' || catFilter === c ? data?.byCategory?.[c] : undefined)}</div>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card h-fit p-5">
          <h3 className="mb-4 text-sm font-semibold text-gold-400">Add Expense</h3>
          <div className="space-y-3">
            <Field label="Category">
              <div className="flex flex-wrap gap-1.5">
                {EXPENSE_CATEGORIES.map((c) => (
                  <button key={c} type="button" onClick={() => set('category', c)}
                    className={`rounded-lg px-2.5 py-1 text-xs ${cat === c ? 'bg-gold-500 text-night-900' : 'bg-white/5 hover:bg-white/10'}`}>{c}</button>
                ))}
              </div>
            </Field>
            <Field label="Date"><input type="date" className="input" value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
            {isVehicle && (
              <Field label="Vehicle No">
                <input className="input" list="exp-vehicles" value={f.vehicleNo} onChange={(e) => set('vehicleNo', e.target.value.toUpperCase())} />
                <datalist id="exp-vehicles">{vehicles?.map((v) => <option key={v} value={v} />)}</datalist>
              </Field>
            )}
            <Field label="Type">
              <select className="input" value={f.serviceType} onChange={(e) => set('serviceType', e.target.value)}>
                <option value="">Select…</option>{EXPENSE_TYPES[cat].map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Description"><input className="input" value={f.description} onChange={(e) => set('description', e.target.value)} placeholder={isVehicle ? 'e.g. 2 front tyres' : 'e.g. November rent'} /></Field>
            <Field label="Amount"><NumberInput value={f.amount} onChange={(v) => set('amount', v)} invalid={f.amount !== '' && !amountOk} /></Field>
            {isVehicle && <Field label="Odometer (KM)" hint="optional"><NumberInput value={f.odometer} onChange={(v) => set('odometer', v)} invalid={!odoOk} /></Field>}
            <Field label="Remarks" hint="optional"><input className="input" value={f.remarks} onChange={(e) => set('remarks', e.target.value)} /></Field>
            {cat === 'Home' && <p className="text-xs" style={{ color: 'var(--muted)' }}>Home expenses are personal: they are shown separately on the dashboard and do not reduce business Net Profit.</p>}
            <button className="btn-gold w-full" disabled={create.isPending || !canSave} onClick={() => { setErr(''); create.mutate(); }}>
              {create.isPending ? 'Saving…' : `Add ${cat} Expense`}
            </button>
          </div>
        </section>

        <section className="card overflow-hidden lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2 p-4">
            <h3 className="mr-auto text-sm font-semibold">{catFilter || 'All'} Expenses</h3>
            <input className="input w-44" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="input w-32" value={fy} onChange={(e) => setFy(e.target.value)} aria-label="Financial year">
              <option value="">All years</option>
              {fyOptions.map((y) => <option key={y} value={y}>FY {y}-{String((y + 1) % 100).padStart(2, '0')}</option>)}
            </select>
            <span className="text-sm" style={{ color: 'var(--muted)' }}>Total: <span className="font-semibold text-gold-400">{inr2(data?.sum)}</span></span>
          </div>
          {isLoading ? <div className="grid h-40 place-items-center"><Spinner /></div> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase" style={{ color: 'var(--muted)', background: 'rgba(255,255,255,0.04)' }}>
                  <tr>{['Date', 'Category', 'Type', 'Vehicle', 'Description', 'Amount', ''].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {data?.items.map((r) => {
                    const c = (r.category || 'Vehicle') as ExpenseCategory;
                    return (
                      <tr key={r._id} className="border-t hover:bg-white/5" style={{ borderColor: 'var(--glass-brd)' }}>
                        <td className="whitespace-nowrap px-4 py-2.5">{shortDate(r.date)}</td>
                        <td className="px-4 py-2.5"><span className={`badge ${CAT_STYLE[c]}`}>{c}</span></td>
                        <td className="px-4 py-2.5">{r.serviceType}</td>
                        <td className="px-4 py-2.5 font-medium">{r.vehicleNo || '—'}</td>
                        <td className="px-4 py-2.5" style={{ color: 'var(--muted)' }}>{r.description || '—'}</td>
                        <td className="px-4 py-2.5">{inr2(r.amount)}</td>
                        <td className="px-4 py-2.5 text-right">{user?.role === 'admin' && <button onClick={() => confirm('Delete this expense?') && del.mutate(r._id)} className="rounded-lg bg-red-500/10 px-2.5 py-1 text-xs text-red-300 hover:bg-red-500/20">Del</button>}</td>
                      </tr>
                    );
                  })}
                  {!data?.items.length && <tr><td colSpan={7} className="px-4 py-10 text-center" style={{ color: 'var(--muted)' }}>No expenses</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
