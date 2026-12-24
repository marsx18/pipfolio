/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navyBg: '#0E1B2A',
        navySidebar: '#0A1522',
        navyCard: '#162435',
        navyHover: '#1B2D42',
        navyLine: '#23364C',
        mint: '#52D1B8',
        mintDark: '#3AB8A0',
        profit: '#4ADE80',
        loss: '#F87171',
        info: '#60A5FA',
        violetSoft: '#A78BFA',
      },
    },
  },
  plugins: [],
};
