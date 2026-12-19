import type { SVGProps } from 'react'
import {
  Plane, Home, Heart, BookOpen, Coins, Briefcase, Car, Mountain, Moon, Palette, Tent, Star, ChefHat, Waves,
  Footprints, ShoppingBasket, Camera, Music, GraduationCap, Dumbbell, Globe, Sparkles, Sun, Baby, Bike, Coffee,
} from 'lucide-react'

type P = SVGProps<SVGSVGElement> & { size?: number }
const base = (size = 24, p: P) => ({
  width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, ...p,
})

// ---------------------------------------------------------------- football
export const Football = ({ size, ...p }: P) => (
  <svg viewBox="0 0 24 24" {...base(size, p)}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M12 8.2l3.2 2.3-1.2 3.8h-4l-1.2-3.8z" fill="currentColor" fillOpacity=".9" />
    <path d="M12 8.2V3.6M15.2 10.5l4.2-1.6M14 14.3l2.6 3.6M10 14.3l-2.6 3.6M8.8 10.5L4.6 8.9" />
  </svg>
)

export const Ticket = ({ size = 120, label = 'MATCHDAY', sub = 'SEASON 2027', ...p }: P & { label?: string; sub?: string }) => (
  <svg viewBox="0 0 120 56" width={size} height={(size * 56) / 120} {...p}>
    <path d="M6 2h108a4 4 0 004 4v14a8 8 0 000 16v14a4 4 0 00-4 4H6a4 4 0 00-4-4V36a8 8 0 000-16V6a4 4 0 004-4z" fill="#FBF7EE" stroke="#14254A" strokeWidth="1.2" />
    <path d="M86 6v44" stroke="#14254A" strokeDasharray="2 3" strokeWidth="1" />
    <rect x="8" y="8" width="5" height="40" fill="#2648A0" />
    <rect x="13" y="8" width="5" height="40" fill="#8A1F3B" />
    <text x="24" y="25" fontFamily="Fraunces, serif" fontSize="10" fontWeight="600" fill="#14254A" letterSpacing=".6" textLength={label.length > 7 ? 58 : undefined} lengthAdjust="spacingAndGlyphs">{label}</text>
    <text x="24" y="38" fontFamily="DM Sans, sans-serif" fontSize="5.5" fill="#14254A" letterSpacing="1" opacity=".7" textLength={sub.length > 10 ? 58 : undefined} lengthAdjust="spacingAndGlyphs">{sub}</text>
    <text x="93" y="25" fontFamily="DM Sans, sans-serif" fontSize="6" fill="#14254A" opacity=".7">ROW</text>
    <text x="93" y="38" fontFamily="Fraunces, serif" fontSize="12" fill="#14254A">27</text>
  </svg>
)

export const PitchLines = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" className={className} fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden>
    <rect x="10" y="10" width="380" height="240" />
    <path d="M200 10v240" />
    <circle cx="200" cy="130" r="36" />
    <circle cx="200" cy="130" r="2" fill="currentColor" />
    <rect x="10" y="70" width="56" height="120" />
    <rect x="10" y="100" width="20" height="60" />
    <rect x="334" y="70" width="56" height="120" />
    <rect x="370" y="100" width="20" height="60" />
    <path d="M66 108a24 24 0 010 44M334 108a24 24 0 000 44" />
  </svg>
)

// ---------------------------------------------------------------- nature
export const Dragonfly = ({ size, ...p }: P) => (
  <svg viewBox="0 0 48 48" {...base(size, p)}>
    <ellipse cx="15" cy="17" rx="11" ry="4.2" transform="rotate(-18 15 17)" fill="currentColor" fillOpacity=".08" />
    <ellipse cx="33" cy="17" rx="11" ry="4.2" transform="rotate(18 33 17)" fill="currentColor" fillOpacity=".08" />
    <ellipse cx="15.5" cy="24" rx="9.5" ry="3.4" transform="rotate(14 15.5 24)" fill="currentColor" fillOpacity=".08" />
    <ellipse cx="32.5" cy="24" rx="9.5" ry="3.4" transform="rotate(-14 32.5 24)" fill="currentColor" fillOpacity=".08" />
    <circle cx="24" cy="12" r="2.6" fill="currentColor" />
    <path d="M24 14.5v30" strokeWidth="2.2" />
    <path d="M22.6 30h2.8M22.6 34h2.8M22.6 38h2.8" strokeWidth="1" />
  </svg>
)

export const Sunflower = ({ size, ...p }: P) => (
  <svg viewBox="0 0 48 48" width={size ?? 24} height={size ?? 24} {...p}>
    <path d="M24 30v16" stroke="#4E7A45" strokeWidth="2" strokeLinecap="round" />
    <path d="M24 40c-6 0-9-4-9-4s5-2 9 2" fill="#7C9A5E" />
    {Array.from({ length: 14 }, (_, i) => (
      <ellipse key={i} cx="24" cy="9" rx="3" ry="7" fill="#E3B23C" stroke="#B9862A" strokeWidth=".6" transform={`rotate(${i * (360 / 14)} 24 18)`} />
    ))}
    <circle cx="24" cy="18" r="6.5" fill="#6B4423" />
    <circle cx="24" cy="18" r="6.5" fill="none" stroke="#3E2814" strokeDasharray="1 1.6" strokeWidth="2" opacity=".5" />
  </svg>
)

export const Frog = ({ size, ...p }: P) => (
  <svg viewBox="0 0 48 48" {...base(size, p)}>
    <path d="M9 30c0-8 6.5-13 15-13s15 5 15 13c0 6-6.5 9-15 9S9 36 9 30z" fill="currentColor" fillOpacity=".12" />
    <circle cx="16" cy="17" r="5" fill="#FBF7EE" />
    <circle cx="32" cy="17" r="5" fill="#FBF7EE" />
    <circle cx="16.5" cy="17.5" r="1.8" fill="currentColor" />
    <circle cx="31.5" cy="17.5" r="1.8" fill="currentColor" />
    <path d="M17 29c4 3 10 3 14 0" />
    <path d="M7 40c2-2 5-2 7 0M34 40c2-2 5-2 7 0" />
    <circle cx="14" cy="28" r="1.4" fill="#E79C8A" stroke="none" />
    <circle cx="34" cy="28" r="1.4" fill="#E79C8A" stroke="none" />
  </svg>
)

export const Leaf = ({ size, ...p }: P) => (
  <svg viewBox="0 0 24 24" {...base(size, p)}>
    <path d="M4 20C4 10 10 4 20 4c0 10-6 16-16 16z" fill="currentColor" fillOpacity=".12" />
    <path d="M4 20L15 9M8.5 15.5l-.2-4M11.5 12.5l-.1-3.4M8.5 15.5l4 .2M11.5 12.5l3.4.1" />
  </svg>
)

export const Wildflower = ({ size, ...p }: P) => (
  <svg viewBox="0 0 24 24" {...base(size, p)}>
    <path d="M12 12v10M12 18c-2.5 0-4-2-4-2s2.5-1 4 1" />
    {[0, 72, 144, 216, 288].map((r) => (
      <ellipse key={r} cx="12" cy="5.5" rx="2.2" ry="3.4" transform={`rotate(${r} 12 9)`} fill="currentColor" fillOpacity=".15" />
    ))}
    <circle cx="12" cy="9" r="1.6" fill="currentColor" />
  </svg>
)

export const Sprig = ({ className = '', ...p }: P) => (
  <svg viewBox="0 0 80 160" className={className} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" {...p}>
    <path d="M40 158C38 110 44 60 40 4" />
    {[20, 40, 60, 80, 100, 120].map((y, i) => (
      <g key={y}>
        <path d={i % 2 ? `M41 ${y + 10}c10-4 22-2 28 4-8 6-20 4-28-4z` : `M40 ${y + 10}c-10-4-22-2-28 4 8 6 20 4 28-4z`} fill="currentColor" fillOpacity=".1" />
      </g>
    ))}
  </svg>
)

// ---------------------------------------------------------------- shared
export const TwoHearts = ({ size, ...p }: P) => (
  <svg viewBox="0 0 48 48" {...base(size, p)}>
    <path d="M18 36S6 28.5 6 20a6 6 0 0112-1 6 6 0 0112 1" style={{ stroke: 'rgb(var(--c-royal))' }} />
    <path d="M30 40s12-7.5 12-16a6 6 0 00-12-1 6 6 0 00-12 1c0 8.5 12 16 12 16z" style={{ stroke: 'rgb(var(--c-forest))' }} fill="#9BB08F" fillOpacity=".2" />
  </svg>
)

export const Stamp = ({ text = 'DONE · 2027 · DONE · 2027 ·', size = 84, color = 'currentColor', className = '' }: { text?: string; size?: number; color?: string; className?: string }) => {
  const id = `st-${text.length}-${size}`
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden>
      <defs>
        <path id={id} d="M50 50m-34 0a34 34 0 1168 0a34 34 0 11-68 0" />
      </defs>
      <g fill="none" stroke={color} opacity=".9">
        <circle cx="50" cy="50" r="46" strokeWidth="2.5" />
        <circle cx="50" cy="50" r="42" strokeWidth="1" />
        <circle cx="50" cy="50" r="26" strokeWidth="1" />
      </g>
      <text fontFamily="DM Sans, sans-serif" fontSize="9.5" fontWeight="600" letterSpacing="2.2" fill={color}>
        <textPath href={`#${id}`}>{text}</textPath>
      </text>
      <path d="M38 51l8 8 16-18" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export const Jar = ({ count = 0, className = '' }: { count?: number; className?: string }) => {
  const slips = Math.min(count, 18)
  const colors = ['#E3B23C', '#9BB08F', '#2648A0', '#C98B7D', '#F3E3B8', '#7E9A76', '#8A1F3B', '#D6E2F0']
  return (
    <svg viewBox="0 0 160 200" className={className} aria-hidden>
      <rect x="44" y="10" width="72" height="18" rx="3" fill="#B9907A" />
      <rect x="40" y="26" width="80" height="8" rx="2" fill="#8A6352" />
      <path d="M44 34c-18 10-26 26-26 52v76c0 18 12 28 30 28h64c18 0 30-10 30-28V86c0-26-8-42-26-52z" fill="#EAF2F4" fillOpacity=".55" stroke="#5E7489" strokeWidth="2" />
      <g>
        {Array.from({ length: slips }, (_, i) => {
          const row = Math.floor(i / 4)
          const col = i % 4
          const x = 34 + col * 24 + (row % 2) * 10
          const y = 168 - row * 14
          return <rect key={i} x={x} y={y} width="26" height="11" rx="1.5" fill={colors[i % colors.length]} transform={`rotate(${((i * 37) % 40) - 20} ${x + 13} ${y + 5})`} opacity=".95" />
        })}
      </g>
      <path d="M34 70c-4 14-4 40-2 70" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".7" fill="none" />
    </svg>
  )
}

export const HomeArch = ({ size, ...p }: P) => (
  <svg viewBox="0 0 48 48" {...base(size, p)} stroke="#2B2E33">
    <path d="M8 44V22L24 8l16 14v22z" fill="#F7F1E5" />
    <path d="M18 44V32a6 6 0 0112 0v12" fill="#D6E2F0" />
    <path d="M24 26v.01" strokeWidth="3" />
    <path d="M36 44c0-6 2-9 5-11-1 4 0 7-2 11M36 44c-1-5-4-7-7-8 2 3 2 6 4 8" stroke="#2F5A3C" fill="#9BB08F" fillOpacity=".5" />
  </svg>
)

// ---------------------------------------------------------------- stickers
export const STICKERS: Record<string, { label: string; C: (p: P) => JSX.Element }> = {
  football: { label: 'Football', C: Football },
  ticket: { label: 'Ticket', C: (p) => <Ticket size={p.size ? p.size * 1.6 : 38} label="GAME" sub="2027" /> },
  sunflower: { label: 'Sunflower', C: Sunflower },
  dragonfly: { label: 'Dragonfly', C: Dragonfly },
  frog: { label: 'Frog', C: Frog },
  leaf: { label: 'Leaf', C: Leaf },
  flower: { label: 'Wildflower', C: Wildflower },
  heart: { label: 'Heart', C: (p) => <Heart {...(p as any)} /> },
  home: { label: 'Home', C: (p) => <Home {...(p as any)} /> },
  plane: { label: 'Travel', C: (p) => <Plane {...(p as any)} /> },
  book: { label: 'Book', C: (p) => <BookOpen {...(p as any)} /> },
  study: { label: 'Study', C: (p) => <GraduationCap {...(p as any)} /> },
  coins: { label: 'Money', C: (p) => <Coins {...(p as any)} /> },
  briefcase: { label: 'Career', C: (p) => <Briefcase {...(p as any)} /> },
  car: { label: 'Road trip', C: (p) => <Car {...(p as any)} /> },
  mountain: { label: 'Mountain', C: (p) => <Mountain {...(p as any)} /> },
  tent: { label: 'Camping', C: (p) => <Tent {...(p as any)} /> },
  wave: { label: 'Ocean', C: (p) => <Waves {...(p as any)} /> },
  run: { label: 'Running', C: (p) => <Footprints {...(p as any)} /> },
  gym: { label: 'Fitness', C: (p) => <Dumbbell {...(p as any)} /> },
  bike: { label: 'Cycling', C: (p) => <Bike {...(p as any)} /> },
  chef: { label: 'Cooking', C: (p) => <ChefHat {...(p as any)} /> },
  coffee: { label: 'Coffee', C: (p) => <Coffee {...(p as any)} /> },
  basket: { label: 'Market', C: (p) => <ShoppingBasket {...(p as any)} /> },
  palette: { label: 'Art', C: (p) => <Palette {...(p as any)} /> },
  camera: { label: 'Photo', C: (p) => <Camera {...(p as any)} /> },
  music: { label: 'Music', C: (p) => <Music {...(p as any)} /> },
  globe: { label: 'World', C: (p) => <Globe {...(p as any)} /> },
  moon: { label: 'Rest', C: (p) => <Moon {...(p as any)} /> },
  sun: { label: 'Sun', C: (p) => <Sun {...(p as any)} /> },
  star: { label: 'Star', C: (p) => <Star {...(p as any)} /> },
  sparkles: { label: 'Magic', C: (p) => <Sparkles {...(p as any)} /> },
  family: { label: 'Family', C: (p) => <Baby {...(p as any)} /> },
}

export function Sticker({ name, size = 22, className = '' }: { name: string | null | undefined; size?: number; className?: string }) {
  const s = STICKERS[name ?? ''] ?? null
  if (!s) return null
  const C = s.C
  return (
    <span className={className}>
      <C size={size} strokeWidth={1.5} />
    </span>
  )
}

// Theme-appropriate ornaments
export function ThemeOrnament({ theme, size = 28, className = '' }: { theme: string; size?: number; className?: string }) {
  if (theme === 'blue') return <Football size={size} className={className} />
  if (theme === 'green') return <Dragonfly size={size} className={className} />
  return <TwoHearts size={size} className={className} />
}
