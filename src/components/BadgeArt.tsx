import type { BadgeDef } from '../lib/achievements'
import { cx } from '../lib/utils'

const PALETTE: Record<BadgeDef['art'], [string, string]> = {
  star: ['#E3B23C', '#8A5A12'],
  line: ['#2648A0', '#14254A'],
  half: ['#9BB08F', '#2F5A3C'],
  five: ['#8A1F3B', '#4E1022'],
  heart: ['#C98B7D', '#7A3B33'],
  ten: ['#4F6D8A', '#233548'],
  house: ['#2F5A3C', '#163222'],
  calendar: ['#D6E2F0', '#2648A0'],
  sun: ['#F3D27A', '#B07A12'],
  camera: ['#EEE6D6', '#5E4632'],
  jar: ['#DCE5D0', '#3F6B4A'],
  compass: ['#E8D9A8', '#6B4F1D'],
}

function Glyph({ art, c }: { art: BadgeDef['art']; c: string }) {
  const s = { fill: 'none', stroke: c, strokeWidth: 3, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  switch (art) {
    case 'star':
      return <path d="M50 30l6 12 13 2-9.5 9 2.3 13L50 60l-11.8 6 2.3-13-9.5-9 13-2z" {...s} fill={c} fillOpacity=".15" />
    case 'line':
      return (
        <g {...s}>
          {[34, 50, 66].map((x) => (
            <rect key={x} x={x - 6} y="44" width="12" height="12" rx="2" fill={c} fillOpacity=".25" />
          ))}
          <path d="M24 50h52" strokeWidth="2.5" />
        </g>
      )
    case 'half':
      return (
        <g {...s}>
          <circle cx="50" cy="50" r="17" />
          <path d="M50 33a17 17 0 010 34z" fill={c} />
        </g>
      )
    case 'five':
    case 'ten':
      return (
        <text x="50" y="62" textAnchor="middle" fontFamily="Fraunces, serif" fontSize={art === 'ten' ? 30 : 36} fontStyle="italic" fill={c}>
          {art === 'ten' ? '10' : '5'}
        </text>
      )
    case 'heart':
      return <path d="M50 66S32 55 32 43a9 9 0 0118-2 9 9 0 0118 2c0 12-18 23-18 23z" {...s} fill={c} fillOpacity=".2" />
    case 'house':
      return <path d="M34 50l16-14 16 14M38 47v18h24V47M46 65v-9h8v9" {...s} />
    case 'calendar':
      return (
        <g {...s}>
          <rect x="34" y="36" width="32" height="30" rx="3" />
          <path d="M34 45h32M42 32v7M58 32v7" />
          <text x="50" y="62" textAnchor="middle" fontFamily="DM Sans" fontSize="12" fontWeight="600" fill={c} stroke="none">
            1
          </text>
        </g>
      )
    case 'sun':
      return (
        <g {...s}>
          <circle cx="50" cy="50" r="9" fill={c} fillOpacity=".25" />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i * Math.PI) / 4
            return <path key={i} d={`M${50 + Math.cos(a) * 14} ${50 + Math.sin(a) * 14}L${50 + Math.cos(a) * 20} ${50 + Math.sin(a) * 20}`} />
          })}
        </g>
      )
    case 'camera':
      return (
        <g {...s}>
          <rect x="32" y="40" width="36" height="24" rx="3" />
          <path d="M42 40l3-5h10l3 5" />
          <circle cx="50" cy="52" r="7" />
        </g>
      )
    case 'jar':
      return (
        <g {...s}>
          <path d="M42 34h16M40 38h20M41 38c-5 3-7 7-7 13v10c0 4 3 6 7 6h18c4 0 7-2 7-6V51c0-6-2-10-7-13" />
          <path d="M42 56h6M52 52h6M45 61h8" strokeWidth="2.5" />
        </g>
      )
    case 'compass':
      return (
        <g {...s}>
          <circle cx="50" cy="50" r="17" />
          <path d="M57 43l-4 10-10 4 4-10z" fill={c} fillOpacity=".3" />
        </g>
      )
  }
}

export function BadgeArt({ art, unlocked, size = 72, className = '' }: { art: BadgeDef['art']; unlocked: boolean; size?: number; className?: string }) {
  const [bg, fg] = PALETTE[art]
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={cx(className, !unlocked && 'opacity-45 grayscale')} aria-hidden>
      {/* scalloped rosette */}
      <g>
        {Array.from({ length: 16 }, (_, i) => (
          <circle key={i} cx={50 + Math.cos((i * Math.PI) / 8) * 40} cy={50 + Math.sin((i * Math.PI) / 8) * 40} r="8" fill={unlocked ? bg : 'none'} stroke={unlocked ? 'none' : '#9A9086'} strokeDasharray={unlocked ? undefined : '2 2'} />
        ))}
        <circle cx="50" cy="50" r="40" fill={unlocked ? bg : '#F2ECE0'} stroke={unlocked ? 'none' : '#9A9086'} strokeDasharray={unlocked ? undefined : '3 3'} />
        <circle cx="50" cy="50" r="31" fill="#FFFCF5" stroke={unlocked ? fg : '#9A9086'} strokeWidth="1.2" strokeDasharray="1 3" />
      </g>
      <Glyph art={art} c={unlocked ? fg : '#9A9086'} />
    </svg>
  )
}
