/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: v('paper'),
        card: v('card'),
        ink: v('ink'),
        'ink-soft': v('ink-soft'),
        accent: v('accent'),
        accent2: v('accent2'),
        soft: v('soft'),
        line: v('line'),
        stamp: v('stamp'),
        // decorative brand colours: deeper in light mode, softer/brighter at night
        navy: v('c-navy'),
        royal: v('c-royal'),
        dusk: v('c-dusk'),
        sky: '#D6E2F0',
        burgundy: v('c-burgundy'),
        sage: '#9BB08F',
        forest: v('c-forest'),
        cream: '#F7F1E5',
        sunflower: '#E3B23C',
      },
      fontFamily: {
        serif: ['Fraunces', 'Georgia', 'serif'],
        sans: ['"DM Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        hand: ['Caveat', 'cursive'],
      },
      boxShadow: {
        paper: '0 1px 1px rgba(40,30,20,.04), 0 6px 18px -8px rgba(40,30,20,.18)',
        lift: '0 2px 3px rgba(40,30,20,.06), 0 18px 36px -14px rgba(40,30,20,.30)',
        polaroid: '0 1px 2px rgba(0,0,0,.08), 0 10px 24px -10px rgba(0,0,0,.35)',
      },
      borderRadius: { sm: '3px', DEFAULT: '5px', md: '8px', lg: '12px' },
      keyframes: {
        stamp: { '0%': { transform: 'scale(2.2) rotate(-18deg)', opacity: 0 }, '60%': { transform: 'scale(.92) rotate(-10deg)', opacity: 1 }, '100%': { transform: 'scale(1) rotate(-12deg)', opacity: 1 } },
        rise: { '0%': { transform: 'translateY(8px)', opacity: 0 }, '100%': { transform: 'translateY(0)', opacity: 1 } },
        fade: { '0%': { opacity: 0 }, '100%': { opacity: 1 } },
        sheet: { '0%': { transform: 'translateY(100%)' }, '100%': { transform: 'translateY(0)' } },
        drawer: { '0%': { transform: 'translateX(100%)' }, '100%': { transform: 'translateX(0)' } },
        draw: { '0%': { strokeDashoffset: 400 }, '100%': { strokeDashoffset: 0 } },
        wobble: { '0%,100%': { transform: 'rotate(0)' }, '25%': { transform: 'rotate(-4deg)' }, '75%': { transform: 'rotate(4deg)' } },
        upload: { '0%': { transform: 'translateX(-100%)' }, '100%': { transform: 'translateX(220%)' } },
        'drop-bob': { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-3px)' } },
        'record-out': { '0%': { transform: 'translateX(-45%)' }, '100%': { transform: 'translateX(0)' } },
      },
      animation: {
        stamp: 'stamp .45s cubic-bezier(.2,.8,.2,1) both',
        rise: 'rise .35s ease-out both',
        fade: 'fade .25s ease-out both',
        sheet: 'sheet .3s cubic-bezier(.2,.8,.2,1) both',
        drawer: 'drawer .3s cubic-bezier(.2,.8,.2,1) both',
        draw: 'draw 1.6s ease-in-out infinite alternate',
        wobble: 'wobble .6s ease-in-out',
      },
    },
  },
  plugins: [],
}
