import { useState, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { LayoutDashboard, ArrowLeftRight, Landmark, PieChart, PiggyBank, Repeat, Users, FlaskConical, BarChart3, Plus, Lock, Users2, Layers, Settings2 } from 'lucide-react'
import { useData } from '../../store/data'
import { EmptyState } from '../ui'
import { cx, todayISO } from '../../lib/utils'
import { presetRange, type PresetRange, type Range, type Space } from '../../lib/finance'
import { TxEditor } from './TxEditor'
import { FinanceSettings } from './FinanceSettings'

export const FIN_TABS = [
  { to: '/finances', l: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/finances/transactions', l: 'Transactions', icon: ArrowLeftRight },
  { to: '/finances/accounts', l: 'Accounts', icon: Landmark },
  { to: '/finances/budgets', l: 'Budgets', icon: PieChart },
  { to: '/finances/savings', l: 'Savings', icon: PiggyBank },
  { to: '/finances/recurring', l: 'Recurring', icon: Repeat },
  { to: '/finances/splits', l: 'Splits', icon: Users },
  { to: '/finances/what-if', l: 'What If', icon: FlaskConical },
  { to: '/finances/insights', l: 'Insights', icon: BarChart3 },
]

const PRESETS: { v: PresetRange; l: string }[] = [
  { v: 'this_month', l: 'This month' },
  { v: 'last_month', l: 'Last month' },
  { v: 'this_year', l: 'This year' },
  { v: 'last_30', l: 'Last 30 days' },
  { v: 'last_90', l: 'Last 90 days' },
  { v: 'custom', l: 'Custom…' },
]

/** Personal / Shared / Combined and the period, remembered on this device. */
export function useFinView() {
  const [space, setSpaceRaw] = useState<Space>(() => (localStorage.getItem('ours-fin-space') as Space) || 'personal')
  const [preset, setPresetRaw] = useState<PresetRange>(() => (localStorage.getItem('ours-fin-range') as PresetRange) || 'this_month')
  const [custom, setCustomRaw] = useState<Range>(() => {
    try {
      return JSON.parse(localStorage.getItem('ours-fin-custom') || '') as Range
    } catch {
      return presetRange('this_month', todayISO())
    }
  })
  const setSpace = (s: Space) => (setSpaceRaw(s), localStorage.setItem('ours-fin-space', s))
  const setPreset = (p: PresetRange) => (setPresetRaw(p), localStorage.setItem('ours-fin-range', p))
  const setCustom = (r: Range) => (setCustomRaw(r), localStorage.setItem('ours-fin-custom', JSON.stringify(r)))
  const range = presetRange(preset, todayISO(), custom)
  return { space, setSpace, preset, setPreset, custom, setCustom, range }
}
export type FinView = ReturnType<typeof useFinView>

export const SPACE_META: Record<Space, { l: string; icon: typeof Lock; hint: string }> = {
  personal: { l: 'Personal', icon: Lock, hint: 'Only you can see this' },
  shared: { l: 'Shared', icon: Users2, hint: 'You both see this' },
  combined: { l: 'Combined', icon: Layers, hint: 'Your personal + shared (never the other person’s personal)' },
}

export function SpaceBadge({ vis, className }: { vis: 'personal' | 'shared'; className?: string }) {
  const M = vis === 'personal' ? { icon: Lock, l: 'Personal', c: 'text-ink-soft' } : { icon: Users2, l: 'Shared', c: 'text-accent' }
  return (
    <span className={cx('inline-flex items-center gap-0.5 text-[10.5px] font-medium uppercase tracking-wide', M.c, className)} title={vis === 'personal' ? 'Only you can see this' : 'You both see this'}>
      <M.icon size={10} /> {M.l}
    </span>
  )
}

export function FinanceShell({ title, view, actions, children, noRange, noSpace, spaces = ['personal', 'shared', 'combined'] }: { title: ReactNode; view?: FinView; actions?: ReactNode; children: ReactNode; noRange?: boolean; noSpace?: boolean; spaces?: Space[] }) {
  const { missing } = useData()
  const [adding, setAdding] = useState(false)
  const [settings, setSettings] = useState(false)
  const notReady = missing.has('fin_transactions') || missing.has('fin_accounts')
  return (
    <div data-theme="home" className="relative min-h-[100dvh]">
      <header className="relative mx-auto max-w-6xl px-5 pt-7 md:px-8 md:pt-10">
        <div className="eyebrow">Our Finances</div>
        <div className="mt-1 flex flex-wrap items-end gap-3">
          <h1 className="h-display flex-1 text-[38px] leading-[.95] md:text-[54px]">{title}</h1>
          <div className="flex flex-wrap items-center gap-2">
            {actions}
            <button className="btn-icon" aria-label="Finance settings" onClick={() => setSettings(true)}><Settings2 size={18} /></button>
          </div>
        </div>
        <nav className="-mx-5 mt-5 flex gap-1 overflow-x-auto border-b border-line px-5 no-scrollbar md:hidden" aria-label="Our Finances sections">
          {FIN_TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => cx('-mb-px flex min-h-[46px] shrink-0 items-center gap-1.5 border-b-2 px-3 text-[13.5px] font-medium', isActive ? 'border-accent text-ink' : 'border-transparent text-ink-soft')}>
              <t.icon size={15} /> {t.l}
            </NavLink>
          ))}
        </nav>
        {view && !notReady && (!noSpace || !noRange) && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {!noSpace && (
              <div className="inline-flex rounded-full border border-line bg-card p-0.5" role="radiogroup" aria-label="Which money">
                {spaces.map((s) => {
                  const M = SPACE_META[s]
                  return (
                    <button key={s} role="radio" aria-checked={view.space === s} title={M.hint} className={cx('flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition', view.space === s ? 'bg-ink text-card' : 'text-ink-soft hover:text-ink')} onClick={() => view.setSpace(s)}>
                      <M.icon size={13} /> {M.l}
                    </button>
                  )
                })}
              </div>
            )}
            {!noRange && (
              <>
                <select className="field w-auto rounded-full py-2 text-[13px]" aria-label="Period" value={view.preset} onChange={(e) => view.setPreset(e.target.value as PresetRange)}>
                  {PRESETS.map((p) => <option key={p.v} value={p.v}>{p.l}</option>)}
                </select>
                {view.preset === 'custom' && (
                  <span className="flex items-center gap-1 text-sm">
                    <input type="date" className="field w-auto py-1.5" aria-label="From" value={view.custom.start} onChange={(e) => e.target.value && view.setCustom({ ...view.custom, start: e.target.value })} />
                    –
                    <input type="date" className="field w-auto py-1.5" aria-label="To" value={view.custom.end} min={view.custom.start} onChange={(e) => e.target.value && view.setCustom({ ...view.custom, end: e.target.value })} />
                  </span>
                )}
              </>
            )}
            {!noSpace && <span className="text-xs text-ink-soft">{SPACE_META[view.space].hint}</span>}
          </div>
        )}
      </header>
      <div className="relative mx-auto max-w-6xl px-5 pb-28 pt-5 md:px-8">
        {notReady ? <EmptyState title="One database step first" body="Our Finances needs migration 011_finances.sql. Make a backup, run it in Supabase → SQL Editor, then reload. Nothing existing is changed." /> : children}
      </div>
      {!notReady && (
        <button className="fixed bottom-[calc(84px+env(safe-area-inset-bottom))] right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white shadow-lift transition hover:scale-105 md:bottom-8 md:right-8" aria-label="Add a movement" onClick={() => setAdding(true)}>
          <Plus size={26} />
        </button>
      )}
      {adding && <TxEditor tx={null} defaultSpace={view?.space === 'shared' ? 'shared' : 'personal'} onClose={() => setAdding(false)} />}
      {settings && <FinanceSettings onClose={() => setSettings(false)} />}
    </div>
  )
}

export function Card({ title, children, className, action }: { title?: ReactNode; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={cx('rounded-md border border-line bg-card/80 p-4 shadow-paper', className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center gap-2">
          {title && <h2 className="flex-1 text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-soft">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function Big({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-md border border-line bg-card/80 px-4 py-3 shadow-paper">
      <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">{label}</div>
      <div className={cx('mt-1 font-serif text-[26px] leading-tight tabular-nums', tone === 'good' && 'text-[#3f7a3b] dark:text-[#9fd19b]', tone === 'bad' && 'text-[#b8452f] dark:text-[#f0a08f]')}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-soft">{sub}</div>}
    </div>
  )
}
