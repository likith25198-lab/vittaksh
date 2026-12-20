/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        navy: {
          950: '#060a12',
          900: '#0b1120',
          850: '#0f172a',
          800: '#131d33',
          700: '#1e293b',
          600: '#2d3b54',
        },
        ignite: {
          400: '#fbbf24',
          500: '#f59e0b',
          600: '#d97706',
        },
      },
      keyframes: {
        ticker: {
          '0%': { transform: 'translateX(0%)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        flashUp: {
          '0%': { backgroundColor: 'rgba(16, 185, 129, 0.28)' },
          '100%': { backgroundColor: 'transparent' },
        },
        flashDown: {
          '0%': { backgroundColor: 'rgba(239, 68, 68, 0.28)' },
          '100%': { backgroundColor: 'transparent' },
        },
      },
      animation: {
        ticker: 'ticker 40s linear infinite',
        'flash-up': 'flashUp 0.9s ease-out',
        'flash-down': 'flashDown 0.9s ease-out',
      },
    },
  },
  plugins: [],
};
