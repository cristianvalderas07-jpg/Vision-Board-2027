import { cx } from '../../lib/utils'

/** A quiet sealed envelope with the CP monogram on the wax. Purely decorative. */
export function Envelope({ size = 'md', open = false, tone = 'sealed', className }: { size?: 'sm' | 'md' | 'lg'; open?: boolean; tone?: 'sealed' | 'draft' | 'open'; className?: string }) {
  const w = size === 'sm' ? 72 : size === 'lg' ? 240 : 120
  return (
    <div className={cx('envelope relative shrink-0', open && 'envelope-open', className)} style={{ width: w, height: w * 0.66 }} aria-hidden="true">
      <svg viewBox="0 0 120 80" className="absolute inset-0 h-full w-full overflow-visible">
        <rect x="1" y="1" width="118" height="78" rx="4" className={cx('fill-card stroke-line', tone === 'draft' && '[stroke-dasharray:4_3]')} strokeWidth="1.5" />
        <path d="M2 76 L50 40 M118 76 L70 40" className="stroke-line" strokeWidth="1.2" fill="none" />
        <path d="M2 3 L60 46 L118 3" className="envelope-flap fill-soft stroke-line" strokeWidth="1.5" strokeLinejoin="round" />
        {tone !== 'draft' && (
          <g className="envelope-seal">
            <circle cx="60" cy="46" r="10.5" className={tone === 'open' ? 'fill-[#9a8f84]' : 'fill-[#8A1F3B]'} />
            <circle cx="60" cy="46" r="8" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth=".8" />
            <text x="60" y="49.5" textAnchor="middle" fontSize="8.5" fontFamily="Georgia, serif" fill="#fff" fillOpacity=".92" letterSpacing=".5">CP</text>
          </g>
        )}
      </svg>
    </div>
  )
}
