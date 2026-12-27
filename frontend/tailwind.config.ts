import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      beton: 'var(--c-beton)',
      blanc: 'var(--c-blanc)',
      encre: 'var(--c-encre)',
      doux: 'var(--c-doux)',
      trait: 'var(--c-trait)',
      chantier: { DEFAULT: 'var(--c-chantier)', fonce: 'var(--c-chantier-fonce)', pale: 'var(--c-chantier-pale)' },
      riziere: { DEFAULT: 'var(--c-riziere)', pale: 'var(--c-riziere-pale)' },
      ocre: { DEFAULT: 'var(--c-ocre)', pale: 'var(--c-ocre-pale)' },
      brique: { DEFAULT: 'var(--c-brique)', pale: 'var(--c-brique-pale)' },
    },
    fontFamily: {
      display: ['Archivo', 'system-ui', 'sans-serif'],
      sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
      mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
    },
    fontSize: {
      xs: ['0.75rem', { lineHeight: '1rem' }],
      sm: ['0.875rem', { lineHeight: '1.25rem' }],
      base: ['1rem', { lineHeight: '1.5rem' }],
      xl: ['1.25rem', { lineHeight: '1.75rem', letterSpacing: '-0.01em' }],
      '3xl': ['1.75rem', { lineHeight: '2.125rem', letterSpacing: '-0.02em' }],
      '5xl': ['2.75rem', { lineHeight: '2.75rem', letterSpacing: '-0.03em' }],
    },
    borderRadius: { none: '0', DEFAULT: '2px', sm: '2px', md: '4px', full: '9999px' },
    extend: {
      screens: { xs: '480px' },
      minHeight: { touch: '44px' },
      minWidth: { touch: '44px' },
      transitionDuration: { DEFAULT: '150ms' },
    },
  },
  plugins: [],
} satisfies Config