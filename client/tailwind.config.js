/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        night: { 900: '#0b0f17', 800: '#111725', 700: '#182031', 600: '#1f2a40' },
        gold: { 400: '#f2d680', 500: '#e6c25c', 600: '#c9a13f' },
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      boxShadow: { card: '0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.35)' },
    },
  },
  plugins: [],
};
