import type { Config } from 'tailwindcss';
import colors from 'tailwindcss/colors';

const config: Config = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#e6f4ff',
          100: '#bae0ff',
          200: '#91caff',
          300: '#69b1ff',
          400: '#4096ff',
          500: '#1677ff',
          600: '#0958d9',
          700: '#003eb3',
          800: '#002c8c',
          900: '#001d66',
        },
        success: {
          50: '#f6ffed',
          500: '#52c41a',
          600: '#389e0d',
        },
        warning: {
          50: '#fffbe6',
          500: '#faad14',
          600: '#d48806',
        },
        danger: {
          50: '#fff2f0',
          500: '#ff4d4f',
          600: '#cf1322',
        },
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          '"Helvetica Neue"',
          'Arial',
          '"Noto Sans"',
          'sans-serif',
          '"Apple Color Emoji"',
          '"Segoe UI Emoji"',
        ],
      },
      spacing: {
        '18': '4.5rem',
        '88': '22rem',
        '112': '28rem',
        '128': '32rem',
      },
    },
  },
  // Prefix to avoid conflicts with Ant Design
  prefix: 'tw-',
  // Don't use preflight to avoid conflicts with Ant Design CSS reset
  corePlugins: {
    preflight: false,
  },
  plugins: [],
};

export default config;
