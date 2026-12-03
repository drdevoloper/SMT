import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, getError } from '../lib/api';
import ExportMenu from '../components/ExportMenu';
import { inr, shortDate } from '../lib/format';
import { Spinner, StatusBadge } from '../components/ui';
import { useAuth } from '../lib/auth';
import { TRIP_STATUSES, type Trip } from '../lib/types';

const MONTHS = [[3,'Apr'],[4,'May'],[5,'Jun'],[6,'Jul'],[7,'Aug'],[8,'Sep'],[9,'Oct'],[10,'Nov'],[11,'Dec'],[0,'Jan'],[1,'Feb'],[2,'Mar']] as const;

export default function Trips() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [flt, setFlt] = useState<Record<string, string>>({ q: '', status: '', fy: '', month: '', vehicleNo: '', driver: '', party: '', from: '', to: '', dateFrom: '', dateTo: '' });
  const [page, setPage] = useState(1);
  const [err, setErr] = useState('');
  const set = (k: string, v: string) => { setFlt((s) => ({ ...s, [k]: v })); setPage(1); };

  const { data: years } = useQuery({ queryKey: ['years'], queryFn: async () => (await api.get('/api/trips/years')).data.years as number[] });
  const { data, isLoading } = useQuery({
    queryKey: ['trips', flt, page],
    queryFn: async () => {
      const p = new URLSearchParams();
      Object.entries(flt).forEach(([k, v]) => v !== '' && p.set(k, v));
      p.set('page', String(page));
      return (await api.get(`/api/trips?${p}`)).data as { items: Trip[]; total: number; pages: number };
    },
  });
  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/api/trips/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['trips'] }),
    onError: (e) => setErr(getError(e)),
  });


  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Trips</h1>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>{data?.total ?? 0} records</p>
        </div>
        <div className="flex gap-2">
          <ExportMenu fy={flt.fy ? Number(flt.fy) : ''} />
          <Link to="/trips/new" className="btn-gold">+ New Trip</Link>
        </div>
      </div>

      <div className="card grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 lg:grid-cols-6">
        <input className="input col-span-2 sm:col-span-3 lg:col-span-2" placeholder="Search vehicle, driver, party, route, container…" value={flt.q} onChange={(e) => set('q', e.target.value)} />
        <select className="input" value={flt.fy} onChange={(e) => set('fy', e.target.value)}>
          <option value="">All FY</option>
          {years?.map((y) => <option key={y} value={y}>{y}-{String((y + 1) % 100).padStart(2, '0')}</option>)}
        </select>
        <select className="input" value={flt.month} onChange={(e) => set('month', e.target.value)}>
          <option value="">All months</option>
          {MONTHS.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
        </select>
        <select className="input" value={flt.status} onChange={(e) => set('status', e.target.value)}>
          <option value="">All status</option>
          {TRIP_STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <input className="input" placeholder="Vehicle" value={flt.vehicleNo} onChange={(e) => set('vehicleNo', e.target.value)} />
        <input className="input" placeholder="Driver" value={flt.driver} onChange={(e) => set('driver', e.target.value)} />
        <input className="input" placeholder="Party" value={flt.party} onChange={(e) => set('party', e.target.value)} />
        <input className="input" placeholder="From" value={flt.from} onChange={(e) => set('from', e.target.value)} />
        <input className="input" placeholder="To" value={flt.to} onChange={(e) => set('to', e.target.value)} />
        <input className="input" type="date" value={flt.dateFrom} onChange={(e) => set('dateFrom', e.target.value)} />
        <input className="input" type="date" value={flt.dateTo} onChange={(e) => set('dateTo', e.target.value)} />
      </div>
      {err && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</div>}

      <div className="card overflow-hidden">
        {isLoading ? <div className="grid h-48 place-items-center"><Spinner /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase" style={{ color: 'var(--muted)', background: 'rgba(255,255,255,0.04)' }}>
                <tr>{['Date','Bill','Vehicle','Driver','Party','Route','Party ₹','Vehicle ₹','Trip Exp','Profit','Pending','Status',''].map((h) => <th key={h} className="px-3 py-2.5 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {data?.items.map((t) => (
                  <tr key={t._id} className="border-t hover:bg-white/5" style={{ borderColor: 'var(--glass-brd)' }}>
                    <td className="whitespace-nowrap px-3 py-2.5">{shortDate(t.date)}</td>
                    <td className="px-3 py-2.5" style={{ color: 'var(--muted)' }}>{t.billNo || '—'}</td>
                    <td className="px-3 py-2.5 font-medium">{t.vehicleNo}</td>
                    <td className="px-3 py-2.5">{t.driverName || '—'}</td>
                    <td className="px-3 py-2.5">{t.partyName}</td>
                    <td className="px-3 py-2.5" style={{ color: 'var(--muted)' }}>{t.from} → {t.to}</td>
                    <td className="px-3 py-2.5">{inr(t.partyFreight)}</td>
                    <td className="px-3 py-2.5">{inr(t.vehicleFreight)}</td>
                    <td className="px-3 py-2.5">{inr(t.tripExpense)}</td>
                    <td className="px-3 py-2.5 text-gold-400">{inr(t.profit)}</td>
                    <td className="px-3 py-2.5">{t.pendingBalance > 0 ? <span className="text-amber-400">{inr(t.pendingBalance)}</span> : t.pendingBalance < 0 ? <span className="text-sky-300" title="Overpaid / credit">{inr(t.pendingBalance)}</span> : '—'}</td>
                    <td className="px-3 py-2.5"><StatusBadge status={t.status} /></td>
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end gap-2">
                        <Link to={`/trips/${t._id}`} className="rounded-lg bg-white/5 px-2.5 py-1 text-xs hover:bg-white/10">Edit</Link>
                        {user?.role === 'admin' && <button onClick={() => confirm('Delete this trip?') && del.mutate(t._id)} className="rounded-lg bg-red-500/10 px-2.5 py-1 text-xs text-red-300 hover:bg-red-500/20">Del</button>}
                      </div>
                    </td>
                  </tr>
                ))}
                {!data?.items.length && <tr><td colSpan={13} className="px-4 py-10 text-center" style={{ color: 'var(--muted)' }}>No trips found</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {data && data.pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button className="btn-ghost px-3 py-1.5" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
          <span className="text-sm" style={{ color: 'var(--muted)' }}>Page {page} / {data.pages}</span>
          <button className="btn-ghost px-3 py-1.5" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
