import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';
import Hero from './Hero';

const NAV: { to: string; label: string; icon: string; end?: boolean; admin?: boolean }[] = [
  { to: '/', label: 'Dashboard', icon: '📊', end: true },
  { to: '/trips', label: 'Trips', icon: '🚚' },
  { to: '/billing', label: 'Billing', icon: '🧾', admin: true },
  { to: '/services', label: 'Service Expenses', icon: '🔧' },
  { to: '/settings', label: 'Settings', icon: '⚙️' },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const { mode, toggle } = useTheme();
  const navigate = useNavigate();
  const nav = NAV.filter((n) => !n.admin || user?.role === 'admin');
  const doLogout = async () => { await logout(); navigate('/login'); };

  return (
    <div className="min-h-screen">
      <Hero />
      <div className="mx-auto flex max-w-[1500px] gap-4 p-3 md:p-5">
        <aside className="card sticky top-5 hidden h-[calc(100vh-2.5rem)] w-60 shrink-0 flex-col p-4 md:flex">
          <div className="mb-6 flex items-center gap-2 px-1">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-gold-500 font-black text-night-900">SMT</div>
            <div>
              <div className="text-sm font-bold">SMT Transport</div>
              <div className="text-[11px]" style={{ color: 'var(--muted)' }}>Management System</div>
            </div>
          </div>
          <nav className="flex flex-col gap-1">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-gold-500/15 text-gold-400' : 'hover:bg-white/5'}`}>
                <span>{n.icon}</span> {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto space-y-2 border-t pt-3" style={{ borderColor: 'var(--glass-brd)' }}>
            <button className="btn-ghost w-full" onClick={toggle}>{mode === 'dark' ? '☀ Light mode' : '🌙 Dark mode'}</button>
            <div className="px-1 text-xs" style={{ color: 'var(--muted)' }}>Signed in as</div>
            <div className="px-1 text-sm font-semibold">{user?.name}</div>
            <div className="mb-1 px-1 text-[11px] uppercase text-gold-500">{user?.role}</div>
            <button className="btn-ghost w-full" onClick={doLogout}>Log out</button>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <div className="mb-3 flex items-center justify-between md:hidden">
            <div className="flex items-center gap-2">
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-gold-500 text-sm font-black text-night-900">SMT</div>
              <span className="font-bold">SMT Transport</span>
            </div>
            <div className="flex gap-2">
              <button className="btn-ghost px-3 py-1.5 text-xs" onClick={toggle}>{mode === 'dark' ? '☀' : '🌙'}</button>
              <button className="btn-ghost px-3 py-1.5 text-xs" onClick={doLogout}>Log out</button>
            </div>
          </div>
          <div className="mb-3 flex gap-2 overflow-x-auto md:hidden">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={({ isActive }) => `whitespace-nowrap rounded-xl px-3 py-2 text-sm ${isActive ? 'bg-gold-500/15 text-gold-400' : 'bg-white/5'}`}>
                {n.icon} {n.label}
              </NavLink>
            ))}
          </div>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
