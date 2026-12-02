/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      colors: {
        navy: {
          DEFAULT: '#10243B',
          light: '#1B3657',
          dark: '#0A192A',
        },
        brand: {
          blue: '#2563EB',
          bg: '#F8FAFC',
          border: '#E2E8F0',
          text: '#0F172A',
          muted: '#64748B',
          success: '#16A34A',
          warning: '#D97706',
          error: '#DC2626',
        },
      },
    },
  },
  plugins: [],
};
