import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, getError, downloadExport } from '../lib/api';
import { Field, Spinner } from '../components/ui';
import { useAuth } from '../lib/auth';
import type { Driver, Vehicle } from '../lib/types';

const EMPTY = { name: '', assignedVehicle: '', status: 'Active' };

export default function Drivers() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const qc = useQueryClient();
  const [f, setF] = useState<any>(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [nv, setNv] = useState({ vehicleNo: '', owner: '', vehicleType: '' });
  const [vMsg, setVMsg] = useState('');

  const { data, isLoading } = useQuery({ queryKey: ['drivers'], queryFn: async () => (await api.get('/api/drivers')).data.items as Driver[] });
  const { data: vehicles, isLoading: loadingV } = useQuery({ queryKey: ['vehicles'], queryFn: async () => (await api.get('/api/vehicles')).data.items as Vehicle[] });

  const reset = () => { setF(EMPTY); setEditId(null); };
  const save = useMutation({
    mutationFn: () => editId ? api.put(`/api/drivers/${editId}`, f) : api.post('/api/drivers', f),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['drivers'] }); reset(); },
    onError: (e) => setErr(getError(e)),
  });
  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/api/drivers/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['drivers'] }),
    onError: (e) => setErr(getError(e)),
  });
  const addVehicle = useMutation({
    mutationFn: () => api.post('/api/vehicles', nv),
    onSuccess: () => { setVMsg('Vehicle added.'); setNv({ vehicleNo: '', owner: '', vehicleType: '' }); qc.invalidateQueries({ queryKey: ['vehicles'] }); },
    onError: (e) => setVMsg(getError(e)),
  });
  const delVehicle = useMutation({
    mutationFn: (id: string) => api.delete(`/api/vehicles/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicles'] }),
    onError: (e) => setVMsg(getError(e)),
  });

  const set = (k: string, v: any) => setF((s: any) => ({ ...s, [k]: v }));
  const edit = (d: Driver) => { setEditId(d._id); setF({ name: d.name, assignedVehicle: d.assignedVehicle || '', status: d.status || 'Active' }); };
  const statement = (name: string) => downloadExport(`/api/export/drivers?name=${encodeURIComponent(name)}`).catch((e) => setErr(getError(e)));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Drivers &amp; Vehicles</h1>
        <p className="text-sm" style={{ color: 'var(--muted)' }}>Manage drivers and vehicles — both feed the trip entry dropdowns</p>
      </div>
      {err && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card h-fit p-5">
          <h3 className="mb-4 text-sm font-semibold text-gold-400">{editId ? 'Edit Driver' : 'Add Driver'}</h3>
          <div className="space-y-3">
            <Field label="Driver Name"><input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
            <Field label="Assigned Vehicle">
              <select className="input" value={f.assignedVehicle} onChange={(e) => set('assignedVehicle', e.target.value)}>
                <option value="">— Select vehicle —</option>
                {vehicles?.map((v) => <option key={v._id} value={v.vehicleNo}>{v.vehicleNo}</option>)}
              </select>
            </Field>
            <div className="flex gap-2">
              <button className="btn-gold flex-1" disabled={save.isPending || !f.name} onClick={() => { setErr(''); save.mutate(); }}>{save.isPending ? 'Saving…' : editId ? 'Update' : 'Add Driver'}</button>
              {editId && <button className="btn-ghost" onClick={reset}>Cancel</button>}
            </div>
            {!vehicles?.length && <p className="text-[11px]" style={{ color: 'var(--muted)' }}>No vehicles yet — add them in the Manage Vehicles panel below.</p>}
          </div>
        </section>

        <section className="card overflow-hidden lg:col-span-2">
          <div className="p-4"><h3 className="text-sm font-semibold">Drivers ({data?.length ?? 0})</h3></div>
          {isLoading ? <div className="grid h-40 place-items-center"><Spinner /></div> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase" style={{ color: 'var(--muted)', background: 'rgba(255,255,255,0.04)' }}>
                  <tr>{['Driver Name','Assigned Vehicle','Status','',''].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {data?.map((d) => (
                    <tr key={d._id} className="border-t hover:bg-white/5" style={{ borderColor: 'var(--glass-brd)' }}>
                      <td className="px-4 py-2.5 font-medium">{d.name}</td>
                      <td className="px-4 py-2.5">{d.assignedVehicle || '—'}</td>
                      <td className="px-4 py-2.5">{d.status}</td>
                      <td className="px-4 py-2.5"><button className="rounded-lg bg-gold-500/15 px-2.5 py-1 text-xs text-gold-400 hover:bg-gold-500/25" onClick={() => statement(d.name)}>Statement</button></td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-2">
                          <button className="rounded-lg bg-white/5 px-2.5 py-1 text-xs hover:bg-white/10" onClick={() => edit(d)}>Edit</button>
                          {isAdmin && <button className="rounded-lg bg-red-500/10 px-2.5 py-1 text-xs text-red-300 hover:bg-red-500/20" onClick={() => confirm(`Delete ${d.name}?`) && del.mutate(d._id)}>Del</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!data?.length && <tr><td colSpan={5} className="px-4 py-10 text-center" style={{ color: 'var(--muted)' }}>No drivers yet — add one on the left</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Manage Vehicles — add / remove masters. Deleting keeps all trips intact. */}
      <section className="card p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gold-400">Manage Vehicles</h3>
          <span className="text-xs" style={{ color: 'var(--muted)' }}>Auto-added from trips · deleting removes the master only, trips stay</span>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-3">
            <Field label="Vehicle No"><input className="input" value={nv.vehicleNo} onChange={(e) => setNv((s) => ({ ...s, vehicleNo: e.target.value.toUpperCase() }))} placeholder="TN88K6970" /></Field>
            <Field label="Owner"><input className="input" value={nv.owner} onChange={(e) => setNv((s) => ({ ...s, owner: e.target.value }))} /></Field>
            <Field label="Type"><input className="input" value={nv.vehicleType} onChange={(e) => setNv((s) => ({ ...s, vehicleType: e.target.value }))} placeholder="Trailer / Container" /></Field>
            {vMsg && <div className="text-xs" style={{ color: 'var(--muted)' }}>{vMsg}</div>}
            <button className="btn-gold w-full" disabled={addVehicle.isPending || nv.vehicleNo.length < 3} onClick={() => { setVMsg(''); addVehicle.mutate(); }}>{addVehicle.isPending ? 'Adding…' : '+ Add Vehicle'}</button>
          </div>
          <div className="md:col-span-2">
            {loadingV ? <div className="grid h-32 place-items-center"><Spinner /></div> : (
              <div className="max-h-72 overflow-y-auto rounded-xl" style={{ background: 'rgba(255,255,255,0.03)' }}>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase" style={{ color: 'var(--muted)' }}>
                    <tr>{['Vehicle','Owner','Type',''].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {vehicles?.map((v) => (
                      <tr key={v._id} className="border-t" style={{ borderColor: 'var(--glass-brd)' }}>
                        <td className="px-3 py-2 font-medium">{v.vehicleNo}</td>
                        <td className="px-3 py-2">{v.owner || '—'}</td>
                        <td className="px-3 py-2">{v.vehicleType || '—'}</td>
                        <td className="px-3 py-2 text-right">
                          {isAdmin && <button onClick={() => confirm(`Remove ${v.vehicleNo}? Trips are kept.`) && delVehicle.mutate(v._id)} className="rounded-lg bg-red-500/10 px-2.5 py-1 text-xs text-red-300 hover:bg-red-500/20">Remove</button>}
                        </td>
                      </tr>
                    ))}
                    {!vehicles?.length && <tr><td colSpan={4} className="px-3 py-8 text-center" style={{ color: 'var(--muted)' }}>No vehicles yet — they appear automatically after the first trip</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
