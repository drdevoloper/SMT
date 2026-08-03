import { createContext, useContext, useEffect, useState, ReactNode } from 'react';

type Mode = 'dark' | 'light';
const Ctx = createContext<{ mode: Mode; toggle: () => void }>({ mode: 'dark', toggle: () => {} });
export const useTheme = () => useContext(Ctx);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>(() => (typeof localStorage !== 'undefined' && localStorage.getItem('tms-theme') === 'light' ? 'light' : 'dark'));
  useEffect(() => {
    document.documentElement.classList.toggle('light', mode === 'light');
    try { localStorage.setItem('tms-theme', mode); } catch { /* ignore */ }
  }, [mode]);
  return <Ctx.Provider value={{ mode, toggle: () => setMode((m) => (m === 'dark' ? 'light' : 'dark')) }}>{children}</Ctx.Provider>;
}
