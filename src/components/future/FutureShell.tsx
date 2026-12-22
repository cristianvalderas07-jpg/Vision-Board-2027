import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { Telescope, Compass, Mail, Gift } from 'lucide-react'
import { useData } from '../../store/data'
import { EmptyState } from '../ui'
import { cx } from '../../lib/utils'
import { EXPERIENCE_STATUS } from '../../lib/future'
import type { ExperienceStatus } from '../../lib/types'

export const FUTURE_TABS = [
  { to: '/future', l: 'Overview', icon: Telescope, end: true },
  { to: '/future/experiences', l: 'Experiences', icon: Compass },
  { to: '/future/letters', l: 'Letters', icon: Mail },
  { to: '/future/rewards', l: 'Rewards', icon: Gift },
]

export function FutureShell({ title, sub, actions, children, needs = true }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; needs?: boolean }) {
  const { missing } = useData()
  const notReady = needs && (missing.has('future_letters') || missing.has('experience_categories') || missing.has('rewards'))
  return (
    <div data-theme="home" className="relative min-h-[100dvh]">
      <header className="relative mx-auto max-w-6xl px-5 pt-7 md:px-8 md:pt-10">
        <div className="eyebrow">Our Future</div>
        <div className="mt-1 flex flex-wrap items-end gap-3">
          <h1 className="h-display flex-1 text-[38px] leading-[.95] md:text-[54px]">{title}</h1>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {sub && <p className="mt-2 max-w-2xl text-[15px] text-ink-soft">{sub}</p>}
        <nav className="-mx-5 mt-5 flex gap-1 overflow-x-auto border-b border-line px-5 no-scrollbar md:hidden" aria-label="Our Future sections">
          {FUTURE_TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => cx('-mb-px flex min-h-[46px] shrink-0 items-center gap-1.5 border-b-2 px-3 text-[13.5px] font-medium', isActive ? 'border-accent text-ink' : 'border-transparent text-ink-soft')}>
              <t.icon size={15} /> {t.l}
            </NavLink>
          ))}
        </nav>
      </header>
      <div className="relative mx-auto max-w-6xl px-5 pb-28 pt-5 md:px-8">
        {notReady ? (
          <EmptyState title="One database step first" body="Our Future needs migration 012_future.sql. Make a backup, run it in Supabase → SQL Editor, then reload. Nothing existing is changed — your Bucket List stays exactly as it is." />
        ) : children}
      </div>
    </div>
  )
}

export function StatusPill({ status, className }: { status: ExperienceStatus; className?: string }) {
  const m = EXPERIENCE_STATUS[status]
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', className)} style={{ background: `${m.color}22`, color: m.color }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.color }} />
      {m.label}
    </span>
  )
}

export function Section({ title, children, action, className }: { title: ReactNode; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <section className={cx('mt-8 first:mt-0', className)}>
      <div className="mb-3 flex items-center gap-2">
        <h2 className="flex-1 text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-soft">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
