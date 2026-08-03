import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend,
} from 'recharts';
import { Link } from 'react-router-dom';
import { api, downloadExport, getError } from '../lib/api';
import { inr } from '../lib/format';
import { Spinner, StatusBadge } from '../components/ui';
import type { Trip } from '../lib/types';

interface DashData {
  fy: { startYear: number; label: string };
  cards: { income: number; tripExpenses: number; serviceExpenses: number; netProfit: number };
  series: { month: string; income: number; expense: number; netProfit: number }[];
  vehicleUtil: { vehicleNo: string; trips: number; income: number }[];
  driverRanking: { name: string; trips: number; earning: number }[];
  recent: Trip[];
}

const GOLD = '#e6c25c';
const MONTHS = ['', 'Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar'];
const tip = { background: 'var(--glass)', border: '1px solid var(--glass-brd)', borderRadius: 12, fontSize: 12, color: 'var(--text)' } as const;
const EXPORTS = [
  { label: 'Full Trip Register', path: '/api/export/trips' },
  { label: 'Driver Statement', path: '/api/export/drivers' },
  { label: 'Vehicle Service Register', path: '/api/export/service-register' },
];

export default function Dashboard() {
  const [fy, setFy] = useState<number | ''>('');
  const [month, setMonth] = useState('');
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  const { data: years } = useQuery({ queryKey: ['years'], queryFn: async () => (await api.get('/api/trips/years')).data.years as number[] });
  const { data, isLoading } = useQuery<DashData>({
    queryKey: ['dashboard', fy, month],
    queryFn: async () => {
      const p = new URLSearchParams();
      if (fy) p.set('fy', String(fy));
      if (month !== '') p.set('month', month);
      return (await api.get(`/api/dashboard?${p}`)).data;
    },
  });

  const runExport = async (path: string, label: string) => {
    setErr(''); setBusy(label); setMenu(false);
    try { await downloadExport(fy ? `${path}?fy=${fy}` : path); } catch (e) { setErr(getError(e)); } finally { setBusy(''); }
  };

  if (isLoading || !data) return <div className="grid h-64 place-items-center"><Spinner /></div>;
  const c = data.cards;
  const cards = [
    { t: 'Income', s: 'Party Freight received', v: inr(c.income), gold: true },
    { t: 'Trip Expenses', s: 'Diesel, toll, bata, advance…', v: inr(c.tripExpenses) },
    { t: 'Service Expenses', s: 'Tyre, engine, insurance…', v: inr(c.serviceExpenses) },
    { t: 'Net Profit', s: 'Income − Trip − Service', v: inr(c.netProfit), gold: true },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Dashboard</h1>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>Financial Year {data.fy.label}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input w-32" value={fy} onChange={(e) => setFy(e.target.value ? Number(e.target.value) : '')}>
            <option value="">Current FY</option>
            {years?.map((y) => <option key={y} value={y}>{y}-{String((y + 1) % 100).padStart(2, '0')}</option>)}
          </select>
          <select className="input w-28" value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">All months</option>
            {[3,4,5,6,7,8,9,10,11,0,1,2].map((m) => <option key={m} value={m}>{MONTHS[m + 1]}</option>)}
          </select>
          <div className="relative">
            <button className="btn-ghost" onClick={() => setMenu((v) => !v)}>{busy || '⬇ Export ▾'}</button>
            {menu && (
              <div className="card absolute right-0 z-20 mt-1 w-56 p-1.5">
                {EXPORTS.map((x) => <button key={x.path} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white/5" onClick={() => runExport(x.path, x.label)}>{x.label}</button>)}
              </div>
            )}
          </div>
          <Link to="/trips/new" className="btn-gold">+ New Trip</Link>
        </div>
      </div>
      {err && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</div>}

      {/* 4 stat cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((k, i) => (
          <motion.div key={k.t} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
            className={`card p-5 ${k.gold ? 'ring-1 ring-gold-500/25' : ''}`}>
            <div className="text-[11px] uppercase tracking-wide" style={{ color: 'var(--muted)' }}>{k.t}</div>
            <div className={`mt-1 text-2xl font-bold ${k.gold ? 'text-gold-400' : ''}`}>{k.v}</div>
            <div className="mt-0.5 text-[11px]" style={{ color: 'var(--muted)' }}>{k.s}</div>
          </motion.div>
        ))}
      </div>

      {/* Monthly line chart */}
      <div className="card p-4">
        <h3 className="mb-3 text-sm font-semibold">Monthly Income · Expense · Net Profit</h3>
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={data.series}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--grid)" />
            <XAxis dataKey="month" stroke="var(--muted)" fontSize={11} />
            <YAxis stroke="var(--muted)" fontSize={11} tickFormatter={(v) => `${v / 1000}k`} />
            <Tooltip contentStyle={tip} formatter={(v: number) => inr(v)} />
            <Legend />
            <Line type="monotone" dataKey="income" name="Income" stroke={GOLD} strokeWidth={2.5} dot={{ r: 2 }} />
            <Line type="monotone" dataKey="expense" name="Expense" stroke="#5b6b8c" strokeWidth={2} dot={{ r: 2 }} />
            <Line type="monotone" dataKey="netProfit" name="Net Profit" stroke="#34d399" strokeWidth={2} dot={{ r: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {/* Vehicle utilization */}
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold">Vehicle Utilization</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={data.vehicleUtil} layout="vertical" margin={{ left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--grid)" />
              <XAxis type="number" stroke="var(--muted)" fontSize={11} allowDecimals={false} />
              <YAxis type="category" dataKey="vehicleNo" stroke="var(--muted)" fontSize={11} width={96} />
              <Tooltip contentStyle={tip} />
              <Bar dataKey="trips" name="Trips" fill={GOLD} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Driver ranking */}
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold">Driver Ranking</h3>
          <div className="space-y-2">
            {data.driverRanking.length ? data.driverRanking.map((d, i) => (
              <div key={d.name} className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2">
                  <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ${i < 3 ? 'bg-gold-500/20 text-gold-400' : ''}`} style={{ color: i < 3 ? undefined : 'var(--muted)' }}>{i + 1}</span>
                  {d.name}
                </span>
                <span className="text-right"><span className="font-medium">{d.trips} trips</span> <span className="text-xs" style={{ color: 'var(--muted)' }}>· {inr(d.earning)}</span></span>
              </div>
            )) : <div className="text-sm" style={{ color: 'var(--muted)' }}>No data</div>}
          </div>
        </div>
      </div>

      {/* Recent trips */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between p-4">
          <h3 className="text-sm font-semibold">Recent Trips</h3>
          <Link to="/trips" className="text-xs text-gold-400 hover:underline">View all →</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase" style={{ color: 'var(--muted)', background: 'rgba(255,255,255,0.04)' }}>
              <tr>{['Date','Vehicle','Party','Route','Income','Status'].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {data.recent.map((t) => (
                <tr key={t._id} className="border-t hover:bg-white/5" style={{ borderColor: 'var(--glass-brd)' }}>
                  <td className="whitespace-nowrap px-4 py-2.5">{new Date(t.date).toLocaleDateString('en-GB')}</td>
                  <td className="px-4 py-2.5 font-medium">{t.vehicleNo}</td>
                  <td className="px-4 py-2.5">{t.partyName}</td>
                  <td className="px-4 py-2.5" style={{ color: 'var(--muted)' }}>{t.from} → {t.to}</td>
                  <td className="px-4 py-2.5">{inr(t.partyFreight)}</td>
                  <td className="px-4 py-2.5"><StatusBadge status={t.status} /></td>
                </tr>
              ))}
              {!data.recent.length && <tr><td colSpan={6} className="px-4 py-8 text-center" style={{ color: 'var(--muted)' }}>No trips yet</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
