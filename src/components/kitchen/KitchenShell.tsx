import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { BookOpen, CalendarCheck, ShoppingCart, Archive, BarChart3, CloudOff } from 'lucide-react'
import { useData } from '../../store/data'
import { EmptyState } from '../ui'
import { cx } from '../../lib/utils'

export const KITCHEN_TABS = [
  { to: '/kitchen/recipes', l: 'Recipes', icon: BookOpen },
  { to: '/kitchen/plan', l: 'Planner', icon: CalendarCheck },
  { to: '/kitchen/shopping', l: 'Shopping', icon: ShoppingCart },
  { to: '/kitchen/pantry', l: 'Pantry', icon: Archive },
  { to: '/kitchen/insights', l: 'Insights', icon: BarChart3 },
]

/** Header + the five Our Kitchen tabs, shared by every kitchen page. */
export function KitchenShell({ title, eyebrow, actions, children, wide }: { title: ReactNode; eyebrow?: string; actions?: ReactNode; children: ReactNode; wide?: boolean }) {
  const { missing, pendingOffline } = useData()
  const notReady = missing.has('recipes') || missing.has('planned_meals')
  return (
    <div data-theme="home" className="relative min-h-[100dvh]">
      <header className={cx('relative mx-auto px-5 pt-7 md:px-8 md:pt-10', wide ? 'max-w-7xl' : 'max-w-6xl')}>
        <div className="eyebrow">{eyebrow ?? 'Our Kitchen'}</div>
        <div className="mt-1 flex flex-wrap items-end gap-3">
          <h1 className="h-display flex-1 text-[38px] leading-[.95] md:text-[54px]">{title}</h1>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {/* on computers the app's own Our Kitchen bar (under the top menu) does this job */}
        <nav className="-mx-5 mt-5 flex gap-1 overflow-x-auto border-b border-line px-5 no-scrollbar md:hidden" aria-label="Our Kitchen sections">
          {KITCHEN_TABS.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              className={({ isActive }) => cx('-mb-px flex min-h-[46px] shrink-0 items-center gap-1.5 border-b-2 px-3 text-[13.5px] font-medium transition', isActive ? 'border-accent text-ink' : 'border-transparent text-ink-soft hover:text-ink')}
            >
              <t.icon size={15} />
              {t.l}
            </NavLink>
          ))}
        </nav>
        {pendingOffline > 0 && (
          <p role="status" className="mt-3 flex items-center gap-2 rounded-md border border-line bg-card/70 px-3 py-2 text-sm text-ink-soft">
            <CloudOff size={15} /> {pendingOffline} change{pendingOffline > 1 ? 's' : ''} saved on this phone — {pendingOffline > 1 ? 'they’ll' : 'it’ll'} sync when you’re back online.
          </p>
        )}
      </header>
      <div className={cx('relative mx-auto px-5 pb-16 pt-5 md:px-8', wide ? 'max-w-7xl' : 'max-w-6xl')}>
        {notReady ? <EmptyState title="One database step first" body="Our Kitchen needs migration 010_kitchen.sql. Make a backup, run it in Supabase → SQL Editor, then reload. Nothing existing is changed." /> : children}
      </div>
    </div>
  )
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-md border border-line bg-card/70 px-4 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">{label}</div>
      <div className="mt-1 font-serif text-2xl">{value}</div>
      {sub && <div className="text-xs text-ink-soft">{sub}</div>}
    </div>
  )
}

export const money = (n: number, currency: string) => {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(n)
  } catch {
    return n.toFixed(2)
  }
}
