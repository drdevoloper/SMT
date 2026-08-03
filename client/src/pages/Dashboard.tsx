import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, CartesianGrid, Legend,
} from 'recharts';
import { Link } from 'react-router-dom';
import { api, downloadWorkbook, getError } from '../lib/api';
import { inr } from '../lib/format';
import { Spinner, StatusBadge } from '../components/ui';
import type { DashboardData } from '../lib/types';

const GOLD = '#e6c25c';
const PIE = ['#e6c25c', '#60a5fa', '#34d399', '#f472b6', '#a78bfa', '#f87171'];
const YEARS = [2022, 2023, 2024, 2025, 2026];

const card = (title: string, value: string, sub?: string, accent = false) => ({ title, value, sub, accent });

export default function Dashboard() {
  const [year, setYear] = useState(2022);
  const [exporting, setExporting] = useState(false);
  const [err, setErr] = useState('');

  const { data, isLoading } = useQuery<DashboardData>({
    queryKey: ['dashboard', year],
    queryFn: async () => (await api.get(`/api/dashboard?year=${year}`)).data,
  });

  const doExport = async () => {
    setErr(''); setExporting(true);
    try { await downloadWorkbook(year); } catch (e) { setErr(getError(e)); } finally { setExporting(false); }
  };

  if (isLoading || !data) return <div className="grid h-64 place-items-center"><Spinner /></div>;
  const c = data.cards;

  const cards = [
    card('Revenue', inr(c.revenue), 'Freight + Halting', true),
    card('Expense', inr(c.expense), 'Incl. repairs'),
    card('Profit', inr(c.profit), 'Revenue − Expense', true),
    card('Pending Balance', inr(c.pendingBalance), 'Yet to collect'),
    card('Running Trips', String(c.running), 'In progress'),
    card('Completed Trips', String(c.completed), 'Closed'),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Dashboard</h1>
          <p className="text-sm text-gray-400">Fleet performance overview</p>
        </div>
        <div className="flex items-center gap-2">
          <select className="input w-28" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <button className="btn-ghost" onClick={doExport} disabled={exporting}>
            {exporting ? 'Exporting…' : '⬇ Export Excel'}
          </button>
          <Link to="/trips/new" className="btn-gold">+ New Trip</Link>
        </div>
      </div>
      {err && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</div>}

      {/* Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {cards.map((k, i) => (
          <motion.div key={k.title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
            className={`card p-4 ${k.accent ? 'ring-1 ring-gold-500/25' : ''}`}>
            <div className="text-[11px] uppercase tracking-wide text-gray-400">{k.title}</div>
            <div className={`mt-1 text-xl font-bold ${k.accent ? 'text-gold-400' : ''}`}>{k.value}</div>
            <div className="text-[11px] text-gray-500">{k.sub}</div>
          </motion.div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-3 lg:grid-cols-3">
        <div className="card p-4 lg:col-span-2">
          <h3 className="mb-3 text-sm font-semibold">Revenue vs Expense</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={data.series}>
              <CartesianGrid strokeDasharray="3 3" stroke="#243049" />
              <XAxis dataKey="month" stroke="#93a0b8" fontSize={11} />
              <YAxis stroke="#93a0b8" fontSize={11} tickFormatter={(v) => `${v / 1000}k`} />
              <Tooltip contentStyle={tip} formatter={(v: number) => inr(v)} />
              <Legend />
              <Bar dataKey="revenue" name="Revenue" fill={GOLD} radius={[4, 4, 0, 0]} />
              <Bar dataKey="expense" name="Expense" fill="#5b6b8c" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold">Expense Breakdown</h3>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={data.expenseBreakdown} dataKey="value" nameKey="name" innerRadius={45} outerRadius={90} paddingAngle={2}>
                {data.expenseBreakdown.map((_, i) => <Cell key={i} fill={PIE[i % PIE.length]} />)}
              </Pie>
              <Tooltip contentStyle={tip} formatter={(v: number) => inr(v)} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card p-4">
        <h3 className="mb-3 text-sm font-semibold">Profit Trend</h3>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={data.series}>
            <CartesianGrid strokeDasharray="3 3" stroke="#243049" />
            <XAxis dataKey="month" stroke="#93a0b8" fontSize={11} />
            <YAxis stroke="#93a0b8" fontSize={11} tickFormatter={(v) => `${v / 1000}k`} />
            <Tooltip contentStyle={tip} formatter={(v: number) => inr(v)} />
            <Line type="monotone" dataKey="profit" name="Profit" stroke={GOLD} strokeWidth={2.5} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Recent trips */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between p-4">
          <h3 className="text-sm font-semibold">Recent Trips</h3>
          <Link to="/trips" className="text-xs text-gold-400 hover:underline">View all →</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-white/5 text-left text-xs uppercase text-gray-400">
              <tr>{['Date', 'Vehicle', 'Party', 'Route', 'Freight', 'Profit', 'Status'].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {data.recent.map((t) => (
                <tr key={t._id} className="border-t border-white/5 hover:bg-white/5">
                  <td className="whitespace-nowrap px-4 py-2.5">{new Date(t.date).toLocaleDateString('en-GB')}</td>
                  <td className="px-4 py-2.5 font-medium">{t.vehicleNo}</td>
                  <td className="px-4 py-2.5">{t.partyName}</td>
                  <td className="px-4 py-2.5 text-gray-300">{t.from} → {t.to}</td>
                  <td className="px-4 py-2.5">{inr(t.freight)}</td>
                  <td className="px-4 py-2.5 text-gold-400">{t.status === 'COMPLETED' ? inr(t.profit) : '—'}</td>
                  <td className="px-4 py-2.5"><StatusBadge status={t.status} /></td>
                </tr>
              ))}
              {!data.recent.length && <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-500">No trips yet</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const tip = { background: '#111725', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, fontSize: 12 } as const;
