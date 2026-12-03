import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, getError } from '../lib/api';
import { parseAmount, toInput } from '../lib/numeric';
import { Field, Spinner } from './ui';
import NumberInput from './NumberInput';
import type { Company } from '../lib/billing';

/** Resize an uploaded logo in the browser so it stays small (PNG, or JPEG if still large). */
async function shrinkImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, 360 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    let out = c.toDataURL('image/png');
    if (out.length > 200000) out = c.toDataURL('image/jpeg', 0.85);
    if (out.length > 200000) throw new Error('Logo is too large even after resizing — use a smaller image.');
    return out;
  } finally { URL.revokeObjectURL(url); }
}

type F = Omit<Company, 'defaultPaymentTermsDays'> & { defaultPaymentTermsDays: string; nextInvoiceNo: string; address: string };

export default function CompanySettingsForm() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['company'], queryFn: async () => (await api.get('/api/settings/company')).data as { settings: Company; nextInvoiceNo: number } });
  const [f, setF] = useState<F | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    const s = data.settings;
    setF({ ...s, bank: { ...s.bank }, address: (s.addressLines || []).join('\n'), defaultPaymentTermsDays: toInput(s.defaultPaymentTermsDays || ''), nextInvoiceNo: String(data.nextInvoiceNo) });
  }, [data]);

  if (isLoading || !f) return <div className="grid h-32 place-items-center"><Spinner /></div>;
  const set = (k: keyof F, v: unknown) => setF((s) => (s ? { ...s, [k]: v } : s));
  const setBank = (k: string, v: string) => setF((s) => (s ? { ...s, bank: { ...s.bank, [k]: v } } : s));

  const save = async () => {
    setMsg(''); setBusy(true);
    try {
      const next = parseAmount(f.nextInvoiceNo);
      const { address, nextInvoiceNo: _n, ...rest } = f;
      const body = {
        ...rest, addressLines: address.split('\n').map((x) => x.trim()).filter(Boolean),
        defaultPaymentTermsDays: parseAmount(f.defaultPaymentTermsDays) ?? 0,
        ...(next && next !== data?.nextInvoiceNo ? { nextInvoiceNo: next } : {}),
      };
      const r = await api.put('/api/settings/company', body);
      qc.setQueryData(['company'], r.data);
      setMsg('Saved.');
    } catch (e) { setMsg(getError(e)); } finally { setBusy(false); }
  };

  const txt = (k: keyof F, label: string, hint?: string) => (
    <Field label={label} hint={hint}><input className="input" value={String(f[k] ?? '')} onChange={(e) => set(k, e.target.value)} /></Field>
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        {txt('name', 'Company name')}
        {txt('tagline', 'Tagline', 'e.g. (FLEET OWNER & TRANSPORT CONTRACTOR)')}
        <div className="col-span-2"><Field label="Address" hint="one line per row"><textarea className="input" rows={2} value={f.address} onChange={(e) => set('address', e.target.value)} /></Field></div>
        {txt('phones', 'Phone numbers')}
        {txt('stateName', 'State')}
        {txt('gstLabel', 'GST label', 'printed before the number')}
        {txt('gstin', 'GSTIN')}
        {txt('pan', 'PAN')}
        {txt('signatoryLabel', 'Signature caption')}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Bank account name"><input className="input" value={f.bank.accountName || ''} onChange={(e) => setBank('accountName', e.target.value)} /></Field>
        <Field label="Account number"><input className="input" value={f.bank.accountNo || ''} onChange={(e) => setBank('accountNo', e.target.value)} /></Field>
        <Field label="IFSC"><input className="input" value={f.bank.ifsc || ''} onChange={(e) => setBank('ifsc', e.target.value.toUpperCase())} /></Field>
        <Field label="Bank name"><input className="input" value={f.bank.bankName || ''} onChange={(e) => setBank('bankName', e.target.value)} /></Field>
        <Field label="Branch" hint="optional"><input className="input" value={f.bank.branch || ''} onChange={(e) => setBank('branch', e.target.value)} /></Field>
        <Field label="Logo" hint="PNG/JPEG">
          <div className="flex items-center gap-2">
            {f.logoDataUrl && <img src={f.logoDataUrl} alt="logo" className="h-10 w-10 rounded bg-white object-contain" />}
            <input type="file" accept="image/png,image/jpeg" className="text-xs" onChange={async (e) => {
              const file = e.target.files?.[0]; if (!file) return;
              try { set('logoDataUrl', await shrinkImage(file)); } catch (er) { setMsg(getError(er) || String(er)); }
            }} />
            {f.logoDataUrl && <button className="text-xs text-red-300" onClick={() => set('logoDataUrl', '')}>Remove</button>}
          </div>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {(['signatureDataUrl', 'stampDataUrl'] as const).map((k) => (
          <Field key={k} label={k === 'signatureDataUrl' ? 'Signature' : 'Stamp / seal'} hint="PNG with transparent background">
            <div className="flex items-center gap-2">
              {f[k] && <img src={f[k]} alt={k} className="h-10 w-16 rounded bg-white object-contain" />}
              <input type="file" accept="image/png,image/jpeg" className="text-xs" onChange={async (e) => {
                const file = e.target.files?.[0]; if (!file) return;
                try { set(k, await shrinkImage(file)); } catch (er) { setMsg(getError(er) || String(er)); }
              }} />
              {f[k] && <button className="text-xs text-red-300" onClick={() => set(k, '')}>Remove</button>}
            </div>
          </Field>
        ))}
        <label className="col-span-2 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={Boolean(f.printSignature)} onChange={(e) => set('printSignature', e.target.checked)} />
          <span>Print signature &amp; stamp on invoices<br /><span className="text-xs" style={{ color: 'var(--muted)' }}>Drafts still show the DRAFT watermark. Anyone with an admin login can download a signed bill — keep the admin password safe.</span></span>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Next invoice / bill no" hint="continues the Bill No column">
          <NumberInput value={f.nextInvoiceNo} onChange={(v) => set('nextInvoiceNo', v)} />
        </Field>
        {txt('invoicePrefix', 'Number prefix', 'optional, e.g. SMT/')}
        <Field label="Default payment terms (days)"><NumberInput value={f.defaultPaymentTermsDays} onChange={(v) => set('defaultPaymentTermsDays', v)} /></Field>
        {txt('defaultRemarks', 'Default remarks')}
        <div className="col-span-2">{txt('defaultPaymentInstructions', 'Default payment instructions')}</div>
      </div>
      {msg && <div className="text-xs" style={{ color: 'var(--muted)' }}>{msg}</div>}
      <button className="btn-gold w-full" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save invoice details'}</button>
    </div>
  );
}
