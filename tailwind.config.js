/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        slateMist: '#343A46',
        iceBlue: {
          DEFAULT: '#7DD3FC',
          bright: '#38BDF8',
          soft: '#BAE6FD',
          deep: '#0C4A6E',
          text: '#E0F2FE',
        },
        silverMist: '#E2E8F0',
        coralRose: {
          DEFAULT: '#FDA4AF',
          strong: '#E11D48',
        },
        crimsonAlert: {
          DEFAULT: '#FCA5A5',
          strong: '#DC2626',
        },
      },
      fontFamily: {
        display: ['"Wix Madefor Display"', '"PingFang SC"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
        sans: ['"Instrument Sans"', '"PingFang SC"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
        mono: ['"Red Hat Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      transitionTimingFunction: {
        'surface-enter': 'cubic-bezier(0.2, 0, 0, 1)',
        'surface-exit': 'cubic-bezier(0.3, 0, 1, 1)',
      },
    },
  },
  plugins: [],
};
