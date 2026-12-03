import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

export const getError = (e: unknown): string => {
  if (axios.isAxiosError(e)) return e.response?.data?.error || e.message;
  return 'Something went wrong';
};

// Generic Excel download for any /api/export/* endpoint.
export async function downloadExport(path: string, fallbackName = 'export.xlsx', open = false) {
  const res = await api.get(path, { responseType: 'blob' });
  const cd: string = res.headers['content-disposition'] || '';
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  const plain = /filename="?([^";]+)"?/i.exec(cd);
  const name = star ? decodeURIComponent(star[1]) : plain ? plain[1] : fallbackName;
  const url = URL.createObjectURL(res.data);
  if (open) { window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60_000); return; }
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
