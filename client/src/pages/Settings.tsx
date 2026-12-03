import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, getError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';
import { Field, Spinner } from '../components/ui';
import type { User } from '../lib/types';
import CompanySettingsForm from '../components/CompanySettingsForm';

export default function Settings() {
  const { user } = useAuth();
  const { mode, toggle } = useTheme();
  const qc = useQueryClient();
  const isAdmin = user?.role === 'admin';

  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [pwMsg, setPwMsg] = useState('');
  const [nu, setNu] = useState({ name: '', username: '', password: '', role: 'staff' });
  const [msg, setMsg] = useState('');

  const { data: users, isLoading } = useQuery({ queryKey: ['users'], enabled: isAdmin, queryFn: async () => (await api.get('/api/auth/users')).data.users as User[] });

  const changePw = useMutation({ mutationFn: () => api.post('/api/auth/change-password', pw), onSuccess: () => { setPwMsg('Password updated.'); setPw({ currentPassword: '', newPassword: '' }); }, onError: (e) => setPwMsg(getError(e)) });
  const addUser = useMutation({ mutationFn: () => api.post('/api/auth/users', nu), onSuccess: () => { setMsg('User created.'); setNu({ name: '', username: '', password: '', role: 'staff' }); qc.invalidateQueries({ queryKey: ['users'] }); }, onError: (e) => setMsg(getError(e)) });

  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-bold">Settings</h1><p className="text-sm" style={{ color: 'var(--muted)' }}>Account, appearance, user access & invoice company details</p></div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h3 className="mb-4 text-sm font-semibold text-gold-400">Account</h3>
          <dl className="mb-4 space-y-1.5 text-sm">
            <div className="flex justify-between"><dt style={{ color: 'var(--muted)' }}>Name</dt><dd className="font-medium">{user?.name}</dd></div>
            <div className="flex justify-between"><dt style={{ color: 'var(--muted)' }}>Username</dt><dd className="font-medium">{user?.username}</dd></div>
            <div className="flex justify-between"><dt style={{ color: 'var(--muted)' }}>Role</dt><dd className="font-medium uppercase text-gold-500">{user?.role}</dd></div>
          </dl>
          <div className="flex items-center justify-between rounded-xl p-3" style={{ background: 'rgba(255,255,255,0.04)' }}>
            <span className="text-sm">Theme</span>
            <button className="btn-ghost px-3 py-1.5 text-sm" onClick={toggle}>{mode === 'dark' ? '☀ Light' : '🌙 Dark'}</button>
          </div>
        </section>

        <section className="card p-5">
          <h3 className="mb-4 text-sm font-semibold text-gold-400">Change Password</h3>
          <div className="space-y-3">
            <Field label="Current Password"><input type="password" className="input" value={pw.currentPassword} onChange={(e) => setPw((s) => ({ ...s, currentPassword: e.target.value }))} /></Field>
            <Field label="New Password"><input type="password" className="input" value={pw.newPassword} onChange={(e) => setPw((s) => ({ ...s, newPassword: e.target.value }))} /></Field>
            {pwMsg && <div className="text-xs" style={{ color: 'var(--muted)' }}>{pwMsg}</div>}
            <button className="btn-gold w-full" disabled={changePw.isPending || !pw.currentPassword || pw.newPassword.length < 8} onClick={() => { setPwMsg(''); changePw.mutate(); }}>{changePw.isPending ? 'Saving…' : 'Update Password'}</button>
          </div>
        </section>

        {isAdmin && (
          <section className="card p-5 lg:col-span-2">
            <h3 className="mb-1 text-sm font-semibold text-gold-400">Invoice details</h3>
            <p className="mb-4 text-xs" style={{ color: 'var(--muted)' }}>Printed on every customer invoice. Issued invoices keep the details they were issued with.</p>
            <CompanySettingsForm />
          </section>
        )}

        {isAdmin && (
          <section className="card p-5">
            <h3 className="mb-4 text-sm font-semibold text-gold-400">Add Staff / Admin</h3>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Name"><input className="input" value={nu.name} onChange={(e) => setNu((s) => ({ ...s, name: e.target.value }))} /></Field>
              <Field label="Username"><input className="input" value={nu.username} onChange={(e) => setNu((s) => ({ ...s, username: e.target.value }))} /></Field>
              <Field label="Password"><input type="password" className="input" value={nu.password} onChange={(e) => setNu((s) => ({ ...s, password: e.target.value }))} /></Field>
              <Field label="Role"><select className="input" value={nu.role} onChange={(e) => setNu((s) => ({ ...s, role: e.target.value }))}><option value="staff">staff</option><option value="admin">admin</option></select></Field>
            </div>
            {msg && <div className="mt-2 text-xs" style={{ color: 'var(--muted)' }}>{msg}</div>}
            <button className="btn-gold mt-3 w-full" disabled={addUser.isPending || !nu.name || nu.username.length < 3 || nu.password.length < 8} onClick={() => { setMsg(''); addUser.mutate(); }}>{addUser.isPending ? 'Creating…' : 'Create User'}</button>
          </section>
        )}

        {isAdmin && (
          <section className="card overflow-hidden">
            <div className="p-4"><h3 className="text-sm font-semibold">Users</h3></div>
            {isLoading ? <div className="grid h-32 place-items-center"><Spinner /></div> : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase" style={{ color: 'var(--muted)', background: 'rgba(255,255,255,0.04)' }}>
                  <tr>{['Name','Username','Role'].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {users?.map((u) => (
                    <tr key={u._id} className="border-t" style={{ borderColor: 'var(--glass-brd)' }}>
                      <td className="px-4 py-2.5 font-medium">{u.name}</td>
                      <td className="px-4 py-2.5">{u.username}</td>
                      <td className="px-4 py-2.5 uppercase text-gold-500">{u.role}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
