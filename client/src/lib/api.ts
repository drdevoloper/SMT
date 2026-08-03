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
export async function downloadExport(path: string, fallbackName = 'export.xlsx') {
  const res = await api.get(path, { responseType: 'blob' });
  const cd = res.headers['content-disposition'] || '';
  const match = /filename="?([^"]+)"?/.exec(cd);
  const name = match ? match[1] : fallbackName;
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}
