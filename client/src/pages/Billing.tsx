import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { api, downloadExport, getError } from '../lib/api';
import { inr2, shortDate } from '../lib/format';
import { Spinner } from '../components/ui';
import { STATUS_STYLE, type Invoice, type DisplayStatus } from '../lib/billing';

const STATUSES: DisplayStatus[] = ['Draft', 'Issued', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled'];
const fyText = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
const currentFy = () => { const d = new Date(); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; };

export function InvoiceBadge({ s }: { s: DisplayStatus }) {
  return <span className={`badge ${STATUS_STYLE[s] || 'bg-white/10'}`}>{s}</span>;
}

export default function Billing() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [fy, setFy] = useState<string>(String(currentFy()));
  const [status, setStatus] = useState('');
  const [err, setErr] = useState('');

  const { data: years } = useQuery({ queryKey: ['years'], queryFn: async () => (await api.get('/api/trips/years')).data.years as number[] });
  const { data, isLoading, error } = useQuery({
    queryKey: ['invoices', q, fy, status],
    queryFn: async () => {
      const p = new URLSearchParams();
      if (q) p.set('q', q); if (fy) p.set('fy', fy); if (status) p.set('status', status);
      return (await api.get(`/api/invoices?${p}`)).data as { items: Invoice[]; summary: { billed: number; paid: number; outstanding: number } };
    },
  });
  const fyOptions = [...new Set([currentFy(), ...(years || [])])].sort((a, b) => b - a);

  const pdf = async (inv: Invoice) => {
    setErr('');
    try { await downloadExport(`/api/invoices/${inv._id}/pdf?download=1`, `Invoice ${inv.invoiceNo || 'DRAFT'}.pdf`); } catch (e) { setErr(getError(e)); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Billing</h1>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>Customer invoices · saved centrally, open from any computer</p>
        </div>
        <Link to="/billing/new" className="btn-gold">+ Create Invoice</Link>
      </div>

      {data && (
        <div className="grid grid-cols-3 gap-3">
          {[['Billed (issued)', data.summary.billed], ['Received', data.summary.paid], ['Outstanding', data.summary.outstanding]].map(([k, v]) => (
            <div key={k as string} className="card p-4">
              <div className="text-[11px] uppercase tracking-wide" style={{ color: 'var(--muted)' }}>{k}</div>
              <div className="mt-1 text-lg font-bold md:text-2xl">{inr2(v as number)}</div>
            </div>
          ))}
        </div>
      )}

      <div className="card grid grid-cols-2 gap-2 p-3 md:grid-cols-4">
        <input className="input col-span-2" placeholder="Search invoice no, customer, vehicle, container…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" value={fy} onChange={(e) => setFy(e.target.value)} aria-label="Financial year">
          <option value="">All years</option>
          {fyOptions.map((y) => <option key={y} value={y}>FY {fyText(y)}</option>)}
        </select>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">All status</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      {(err || error) && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err || getError(error)}</div>}

      <div className="card overflow-hidden">
        {isLoading ? <div className="grid h-48 place-items-center"><Spinner /></div> : (
          <>
            {/* table on desktop */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase" style={{ color: 'var(--muted)', background: 'rgba(255,255,255,0.04)' }}>
                  <tr>{['Invoice No', 'Customer', 'Date', 'Total', 'Paid', 'Balance', 'Status', ''].map((h) => <th key={h} className="px-3 py-2.5 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {data?.items.map((i) => (
                    <tr key={i._id} className="cursor-pointer border-t hover:bg-white/5" style={{ borderColor: 'var(--glass-brd)' }} onClick={() => navigate(`/billing/${i._id}`)}>
                      <td className="px-3 py-2.5 font-semibold">{i.invoiceNo || (i.requestedNo ? <>{i.requestedNo} <span className="text-xs font-normal" style={{ color: 'var(--muted)' }}>draft</span></> : <span style={{ color: 'var(--muted)' }}>Draft</span>)}</td>
                      <td className="px-3 py-2.5">{i.billTo?.name || i.partyName || '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">{shortDate(i.invoiceDate)}</td>
                      <td className="px-3 py-2.5">{inr2(i.totals?.total)}</td>
                      <td className="px-3 py-2.5">{i.status === 'Issued' ? inr2(i.amountPaid) : '—'}</td>
                      <td className="px-3 py-2.5">{i.status === 'Issued' ? <span className={i.balance > 0 ? 'text-amber-400' : ''}>{inr2(i.balance)}</span> : '—'}</td>
                      <td className="px-3 py-2.5"><InvoiceBadge s={i.displayStatus} /></td>
                      <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-2">
                          <Link to={`/billing/${i._id}`} className="rounded-lg bg-white/5 px-2.5 py-1 text-xs hover:bg-white/10">{i.status === 'Draft' ? 'Edit' : 'View'}</Link>
                          <button onClick={() => pdf(i)} className="rounded-lg bg-white/5 px-2.5 py-1 text-xs hover:bg-white/10">PDF</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* cards on mobile */}
            <div className="divide-y md:hidden" style={{ borderColor: 'var(--glass-brd)' }}>
              {data?.items.map((i) => (
                <Link key={i._id} to={`/billing/${i._id}`} className="flex items-center justify-between gap-2 p-3">
                  <div>
                    <div className="font-semibold">{i.invoiceNo || (i.requestedNo ? `${i.requestedNo} (draft)` : 'Draft')} · {i.billTo?.name || i.partyName || '—'}</div>
                    <div className="text-xs" style={{ color: 'var(--muted)' }}>{shortDate(i.invoiceDate)} · {inr2(i.totals?.total)}{i.status === 'Issued' && i.balance > 0 ? ` · due ${inr2(i.balance)}` : ''}</div>
                  </div>
                  <InvoiceBadge s={i.displayStatus} />
                </Link>
              ))}
            </div>
            {!data?.items.length && <div className="px-4 py-10 text-center text-sm" style={{ color: 'var(--muted)' }}>No invoices yet. Create one from your trips.</div>}
          </>
        )}
      </div>
    </div>
  );
}
