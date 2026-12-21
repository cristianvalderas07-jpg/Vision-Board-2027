import { MARK, WORDMARK, BRAND } from './marks'
import { cx } from '../../lib/utils'

interface MarkProps {
  /** Rendered height in px (width follows). */
  size?: number
  className?: string
  /** "mono": one colour (currentColor). "duo": C and P in two colours (the app-icon look). */
  tone?: 'mono' | 'duo'
  /** Colours for the duo tone; default ivory C + soft-blue P. */
  c?: string
  p?: string
  /** Accessible name; omit when a visible "OURS" label sits next to it. */
  title?: string
}

/** The CP monogram. Inherits text colour unless tone="duo". */
export function Monogram({ size = 28, className, tone = 'mono', c, p, title }: MarkProps) {
  const [bx, by, bw, bh] = MARK.box
  const cColor = tone === 'duo' ? c ?? BRAND.colors.ivory : 'currentColor'
  const pColor = tone === 'duo' ? p ?? BRAND.colors.softBlue : 'currentColor'
  return (
    <svg
      viewBox={`${bx} ${by} ${bw} ${bh}`}
      height={size}
      width={(size * bw) / bh}
      className={cx('shrink-0', className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <g fill="none" strokeWidth={MARK.stroke} strokeLinecap="round" strokeLinejoin="round">
        <path d={MARK.c} stroke={cColor} />
        <path d={MARK.stem} stroke={pColor} />
        <path d={MARK.bowl} stroke={pColor} />
        <path d={MARK.front} stroke={cColor} />
      </g>
    </svg>
  )
}

/** "OURS" wordmark as outlines (no font needed). */
export function Wordmark({ size = 14, className, title }: { size?: number; className?: string; title?: string }) {
  const [x, y, w, h] = WORDMARK.box
  return (
    <svg
      viewBox={`${x} ${y} ${w} ${h}`}
      height={size}
      width={(size * w) / h}
      className={cx('shrink-0', className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <path d={WORDMARK.d} fill="currentColor" />
    </svg>
  )
}

/** Full logo: monogram + OURS. `markSize` is the monogram height; the wordmark scales with it. */
export function Logo({ markSize = 30, className, tone = 'mono', withTagline = false }: { markSize?: number; className?: string; tone?: 'mono' | 'duo'; withTagline?: boolean }) {
  return (
    <span className={cx('inline-flex items-center gap-2.5', className)} role="img" aria-label={BRAND.name}>
      <Monogram size={markSize} tone={tone} />
      <span className="flex flex-col justify-center gap-1">
        <Wordmark size={Math.round(markSize * 0.42)} />
        {withTagline && <span className="text-[11px] font-medium leading-none tracking-wide text-ink-soft">{BRAND.tagline}</span>}
      </span>
    </span>
  )
}
