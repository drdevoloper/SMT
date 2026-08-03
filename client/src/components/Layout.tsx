import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import Highway from './Highway';

const nav = [
  { to: '/', label: 'Dashboard', icon: '📊', end: true },
  { to: '/trips', label: 'Trips', icon: '🚚' },
  { to: '/repairs', label: 'Vehicle Repairs', icon: '🔧' },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen">
      <Highway />
      <div className="mx-auto flex max-w-[1400px] gap-4 p-3 md:p-5">
        {/* Sidebar */}
        <aside className="card sticky top-5 hidden h-[calc(100vh-2.5rem)] w-60 shrink-0 flex-col p-4 md:flex">
          <div className="mb-6 flex items-center gap-2 px-1">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-gold-500 font-black text-night-900">SMT</div>
            <div>
              <div className="text-sm font-bold">SMT Transport</div>
              <div className="text-[11px] text-gray-400">Management System</div>
            </div>
          </div>
          <nav className="flex flex-col gap-1">
            {nav.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    isActive ? 'bg-gold-500/15 text-gold-400' : 'text-gray-300 hover:bg-white/5'
                  }`
                }
              >
                <span>{n.icon}</span> {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto border-t border-white/5 pt-3">
            <div className="px-1 text-xs text-gray-400">Signed in as</div>
            <div className="px-1 text-sm font-semibold">{user?.name}</div>
            <div className="mb-2 px-1 text-[11px] uppercase text-gold-500">{user?.role}</div>
            <button className="btn-ghost w-full" onClick={async () => { await logout(); navigate('/login'); }}>
              Log out
            </button>
          </div>
        </aside>

        {/* Main */}
        <main className="min-w-0 flex-1">
          {/* Mobile top nav */}
          <div className="mb-3 flex items-center justify-between md:hidden">
            <div className="flex items-center gap-2">
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-gold-500 text-sm font-black text-night-900">SMT</div>
              <span className="font-bold">SMT Transport</span>
            </div>
            <button className="btn-ghost px-3 py-1.5 text-xs" onClick={async () => { await logout(); navigate('/login'); }}>Log out</button>
          </div>
          <div className="mb-3 flex gap-2 overflow-x-auto md:hidden">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={({ isActive }) => `whitespace-nowrap rounded-xl px-3 py-2 text-sm ${isActive ? 'bg-gold-500/15 text-gold-400' : 'bg-white/5 text-gray-300'}`}>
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
