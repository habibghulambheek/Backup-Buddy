/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Segoe UI"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['"Cascadia Code"', 'Consolas', '"Courier New"', 'monospace'],
      },
      colors: {
        brand: {
          50: '#eefbf6',
          100: '#d6f5e8',
          200: '#b0ead4',
          300: '#7cd8b9',
          400: '#45be98',
          500: '#22a37e',
          600: '#158366',
          700: '#126953',
          800: '#115443',
          900: '#0f4538',
        },
      },
    },
  },
  plugins: [],
};
