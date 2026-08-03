import axios from 'axios';

// Empty base in dev -> Vite proxy handles /api. In prod set VITE_API_URL to the Railway URL.
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

export const getError = (e: unknown): string => {
  if (axios.isAxiosError(e)) return e.response?.data?.error || e.message;
  return 'Something went wrong';
};

// Download the yearly workbook as a file.
export async function downloadWorkbook(year: number) {
  const res = await api.get(`/api/export/xlsx?year=${year}`, { responseType: 'blob' });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = `SMT-TRIP-${year}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
