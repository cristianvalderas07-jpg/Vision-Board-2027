import type { ReactNode } from 'react'
import { useData } from '../store/data'
import type { Theme } from '../lib/types'
import { cx } from '../lib/utils'

export function PageHeader({ eyebrow, title, sub, actions, art }: { eyebrow: string; title: ReactNode; sub?: ReactNode; actions?: ReactNode; art?: ReactNode }) {
  return (
    <header className="relative mx-auto max-w-5xl px-5 pb-6 pt-8 md:px-8 md:pt-12">
      {art && <div className="pointer-events-none absolute right-5 top-6 md:right-10 md:top-10">{art}</div>}
      <div className="eyebrow">{eyebrow}</div>
      <h1 className="h-display mt-1 pr-16 text-[42px] leading-[.95] md:text-6xl">{title}</h1>
      {sub && <p className="hand mt-2 text-2xl text-ink-soft">{sub}</p>}
      <div className="mt-5 flex items-center gap-2 text-line" aria-hidden>
        <span className="h-px w-10 bg-stamp/60" />
        <span className="h-1 w-1 rotate-45 bg-stamp/60" />
        <span className="h-px flex-1 bg-line/70" />
      </div>
      {actions && <div className="mt-5 flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

/** Whose is it? Filter chips: all / blue person / green person / together */
export function ScopeChips({ value, onChange, includeAll = true }: { value: Theme | 'all'; onChange: (v: any) => void; includeAll?: boolean }) {
  const { ownerOf, user } = useData()
  const label = (t: Theme) => {
    if (t === 'shared') return 'Together'
    const o = ownerOf(t)
    return o?.id === user?.id ? 'Me' : o?.display_name ?? (t === 'green' ? 'Paige' : 'Me')
  }
  const opts: (Theme | 'all')[] = includeAll ? ['all', 'shared', 'blue', 'green'] : ['shared', 'blue', 'green']
  return (
    <div className="flex flex-wrap gap-1.5">
      {opts.map((o) => (
        <button key={o} type="button" className={cx('chip', value === o && 'chip-on')} onClick={() => onChange(o)}>
          {o !== 'all' && <span className={cx('h-2 w-2 rounded-full', o === 'blue' ? 'bg-[#2648A0]' : o === 'green' ? 'bg-[#2F5A3C]' : 'bg-gradient-to-r from-royal to-forest')} />}
          {o === 'all' ? 'Everything' : label(o)}
        </button>
      ))}
    </div>
  )
}

export function useScopeLabel() {
  const { ownerOf, user } = useData()
  return (t: Theme) => {
    if (t === 'shared') return 'Together'
    const o = ownerOf(t)
    return o?.id === user?.id ? 'Me' : o?.display_name ?? ''
  }
}
