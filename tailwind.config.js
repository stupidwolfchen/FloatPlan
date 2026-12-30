/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--bg-canvas)',
        surface: {
          DEFAULT: 'var(--bg-surface)',
          elevated: 'var(--bg-surface-elevated)',
          sunken: 'var(--bg-surface-sunken)',
        },
        border: {
          subtle: 'var(--border-subtle)',
          hairline: 'var(--border-hairline)',
          focus: 'var(--border-focus)',
          DEFAULT: 'var(--border-default)',
          strong: 'var(--border-strong)',
        },
        ink: {
          primary: 'var(--text-primary)',
          secondary: 'var(--text-secondary)',
          tertiary: 'var(--text-tertiary)',
        },
        brand: {
          DEFAULT: 'var(--brand-primary)',
          hover: 'var(--brand-hover)',
          active: 'var(--brand-active)',
          subtle: 'var(--brand-subtle-bg)',
          wash: 'var(--accent-wash)',
          text: 'var(--brand-text)',
          on: 'var(--text-on-brand)',
        },
        accent: {
          DEFAULT: 'var(--accent-secondary)',
          subtle: 'var(--accent-secondary-bg)',
        },
        status: {
          success: 'var(--status-success)',
          'success-bg': 'var(--status-success-bg)',
          warning: 'var(--status-warning)',
          'warning-bg': 'var(--status-warning-bg)',
          danger: 'var(--status-danger)',
          'danger-bg': 'var(--status-danger-bg)',
          info: 'var(--status-info)',
          'info-bg': 'var(--status-info-bg)',
        },
        prio: {
          p0: 'var(--prio-p0)',
          'p0-bg': 'var(--prio-p0-bg)',
          p1: 'var(--prio-p1)',
          'p1-bg': 'var(--prio-p1-bg)',
          p2: 'var(--prio-p2)',
          'p2-bg': 'var(--prio-p2-bg)',
          p3: 'var(--prio-p3)',
          'p3-bg': 'var(--prio-p3-bg)',
        },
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
