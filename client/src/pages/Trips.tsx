import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  useReactTable, getCoreRowModel, flexRender, createColumnHelper,
} from '@tanstack/react-table';
import { Link } from 'react-router-dom';
import { api, getError } from '../lib/api';
import { inr, shortDate } from '../lib/format';
import { Spinner, StatusBadge } from '../components/ui';
import { useAuth } from '../lib/auth';
import type { Trip } from '../lib/types';

const col = createColumnHelper<Trip>();

export default function Trips() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [err, setErr] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['trips', q, status, page],
    queryFn: async () => {
      const p = new URLSearchParams();
      if (q) p.set('q', q);
      if (status) p.set('status', status);
      p.set('page', String(page));
      return (await api.get(`/api/trips?${p}`)).data as { items: Trip[]; total: number; pages: number };
    },
  });

  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/api/trips/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['trips'] }),
    onError: (e) => setErr(getError(e)),
  });

  const columns = useMemo(() => [
    col.accessor('date', { header: 'Date', cell: (c) => shortDate(c.getValue()) }),
    col.accessor('vehicleNo', { header: 'Vehicle', cell: (c) => <span className="font-medium">{c.getValue()}</span> }),
    col.accessor('partyName', { header: 'Party' }),
    col.display({ id: 'route', header: 'Route', cell: (c) => <span className="text-gray-300">{c.row.original.from} → {c.row.original.to}</span> }),
    col.accessor('driverName', { header: 'Driver', cell: (c) => c.getValue() || '—' }),
    col.accessor('freight', { header: 'Freight', cell: (c) => inr(c.getValue()) }),
    col.accessor('profit', { header: 'Profit', cell: (c) => c.row.original.status === 'COMPLETED' ? <span className="text-gold-400">{inr(c.getValue())}</span> : '—' }),
    col.accessor('status', { header: 'Status', cell: (c) => <StatusBadge status={c.getValue()} /> }),
    col.display({
      id: 'actions', header: '',
      cell: (c) => (
        <div className="flex justify-end gap-2">
          <Link to={`/trips/${c.row.original._id}`} className="rounded-lg bg-white/5 px-2.5 py-1 text-xs hover:bg-white/10">
            {c.row.original.status === 'RUNNING' ? 'Complete' : 'Edit'}
          </Link>
          {user?.role === 'admin' && (
            <button onClick={() => confirm('Delete this trip?') && del.mutate(c.row.original._id)}
              className="rounded-lg bg-red-500/10 px-2.5 py-1 text-xs text-red-300 hover:bg-red-500/20">Del</button>
          )}
        </div>
      ),
    }),
  ], [user, del]);

  const table = useReactTable({ data: data?.items ?? [], columns, getCoreRowModel: getCoreRowModel() });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Trips</h1>
          <p className="text-sm text-gray-400">{data?.total ?? 0} records</p>
        </div>
        <Link to="/trips/new" className="btn-gold">+ New Trip</Link>
      </div>

      <div className="card flex flex-wrap items-center gap-2 p-3">
        <input className="input flex-1 min-w-[200px]" placeholder="Search vehicle, driver, party, route, container…"
          value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select className="input w-40" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All status</option>
          <option value="RUNNING">Running</option>
          <option value="COMPLETED">Completed</option>
        </select>
      </div>
      {err && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</div>}

      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="grid h-48 place-items-center"><Spinner /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-white/5 text-left text-xs uppercase text-gray-400">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((h) => (
                      <th key={h.id} className="px-4 py-2.5 font-medium">
                        {flexRender(h.column.columnDef.header, h.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((r) => (
                  <tr key={r.id} className="border-t border-white/5 hover:bg-white/5">
                    {r.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="whitespace-nowrap px-4 py-2.5">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
                {!table.getRowModel().rows.length && (
                  <tr><td colSpan={columns.length} className="px-4 py-10 text-center text-gray-500">No trips found</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {data && data.pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button className="btn-ghost px-3 py-1.5" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
          <span className="text-sm text-gray-400">Page {page} / {data.pages}</span>
          <button className="btn-ghost px-3 py-1.5" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
