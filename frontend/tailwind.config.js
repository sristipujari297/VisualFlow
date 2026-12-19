/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        burgundy: '#7A1E3A',
        rose: '#A94463',
        blush: '#F4D6DD',
        'slate-blue': '#8CA3B8',
        sand: '#E7D5C4',
        'sky-mist': '#D8E3EE',
        lavender: '#E7DCEB',
        background: '#F2EFF7',
        card: '#F8F7FB',
        ink: '#1F1F27',
        muted: '#5B5B66',
        line: '#E2E2E8',
      },
      fontFamily: {
        serif: ['"Playfair Display"', 'Georgia', 'serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 8px 28px -6px rgba(31, 31, 39, 0.06), 0 2px 8px -2px rgba(31, 31, 39, 0.04)',
        tile: '0 4px 14px -3px rgba(31, 31, 39, 0.06), 0 1px 3px rgba(31, 31, 39, 0.03)',
        pill: '0 6px 18px -4px rgba(122, 30, 58, 0.28)',
      },
    },
  },
  plugins: [],
};
