import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, downloadExport, getError } from '../lib/api';

type Kind = 'trips' | 'party' | 'drivers' | 'service-register' | 'expenses';
const ITEMS: { kind: Kind; label: string; note: string }[] = [
  { kind: 'trips', label: 'Full Trip Register', note: 'SMT TRIP workbook · 12 monthly sheets' },
  { kind: 'party', label: 'Party-wise Trips', note: 'One party, or every party on its own sheet' },
  { kind: 'drivers', label: 'Driver Statement', note: 'Vehicle freight only — no party freight' },
  { kind: 'service-register', label: 'Vehicle Service Register', note: 'Vehicle service & repair expenses' },
  { kind: 'expenses', label: 'All Expenses', note: 'Vehicle, office, salary, home, other' },
];

const fyText = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;

/** Export button + panel with financial year and party/driver pickers. */
export default function ExportMenu({ fy: initialFy }: { fy?: number | '' }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>('trips');
  const [fy, setFy] = useState<number | ''>(initialFy ?? '');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const { data: years } = useQuery({ queryKey: ['years'], queryFn: async () => (await api.get('/api/trips/years')).data.years as number[] });
  const { data: parties } = useQuery({ queryKey: ['parties'], enabled: open && kind === 'party', queryFn: async () => (await api.get('/api/trips/parties')).data.parties as string[] });
  const { data: drivers } = useQuery({ queryKey: ['tripDrivers'], enabled: open && kind === 'drivers', queryFn: async () => (await api.get('/api/trips/drivers')).data.drivers as string[] });

  const run = async () => {
    setErr(''); setBusy(true);
    try {
      const p = new URLSearchParams();
      if (fy) p.set('fy', String(fy));
      if ((kind === 'party' || kind === 'drivers') && name) p.set('name', name);
      await downloadExport(`/api/export/${kind}${p.toString() ? `?${p}` : ''}`);
      setOpen(false);
    } catch (e) { setErr(getError(e)); } finally { setBusy(false); }
  };

  const names = kind === 'party' ? parties : kind === 'drivers' ? drivers : undefined;

  return (
    <div className="relative">
      <button className="btn-ghost" onClick={() => setOpen((v) => !v)}>⬇ Export ▾</button>
      {open && (
        <div className="card absolute right-0 z-30 mt-1 w-80 space-y-3 p-3">
          <div className="space-y-1">
            {ITEMS.map((x) => (
              <label key={x.kind} className={`flex cursor-pointer gap-2 rounded-lg px-2 py-1.5 text-sm ${kind === x.kind ? 'bg-gold-500/15' : 'hover:bg-white/5'}`}>
                <input type="radio" name="export-kind" checked={kind === x.kind} onChange={() => { setKind(x.kind); setName(''); }} />
                <span><span className="font-medium">{x.label}</span><br /><span className="text-[11px]" style={{ color: 'var(--muted)' }}>{x.note}</span></span>
              </label>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select className="input" value={fy} onChange={(e) => setFy(e.target.value ? Number(e.target.value) : '')} aria-label="Financial year">
              <option value="">Current FY</option>
              {years?.map((y) => <option key={y} value={y}>{fyText(y)}</option>)}
            </select>
            {names && (
              <select className="input" value={name} onChange={(e) => setName(e.target.value)} aria-label={kind === 'party' ? 'Party' : 'Driver'}>
                <option value="">{kind === 'party' ? 'All parties' : 'All drivers'}</option>
                {names.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            )}
          </div>
          {err && <div className="text-xs text-red-300">{err}</div>}
          <button className="btn-gold w-full" disabled={busy} onClick={run}>{busy ? 'Preparing…' : 'Download Excel'}</button>
        </div>
      )}
    </div>
  );
}
