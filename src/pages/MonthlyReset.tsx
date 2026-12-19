import { useRef, useState } from 'react'
import { useData } from '../store/data'
import { PageHeader, ScopeChips } from '../components/PageHeader'
import { AutoText } from '../components/ui'
import { Wildflower } from '../components/Illustrations'
import type { MonthlyReflection, Theme } from '../lib/types'
import { MONTHS_2027, monthName, timeAgo, cx } from '../lib/utils'

const PROMPTS: { key: keyof Pick<MonthlyReflection, 'achieve' | 'excited' | 'focus' | 'accomplished' | 'improve'>; q: string; hint: string }[] = [
  { key: 'achieve', q: 'What do we want to achieve this month?', hint: 'Three things would be plenty…' },
  { key: 'excited', q: 'What are we excited about?', hint: 'Plans, people, little joys' },
  { key: 'focus', q: 'What should we focus on?', hint: 'One word is fine' },
  { key: 'accomplished', q: 'What did we accomplish last month?', hint: 'Celebrate it, however small' },
  { key: 'improve', q: 'What could we improve?', hint: 'Gently' },
]

export default function MonthlyReset() {
  const { db, insert, update, nameOf, user } = useData()
  const now = new Date().toISOString().slice(0, 7)
  const [month, setMonth] = useState(MONTHS_2027.includes(now) ? now : MONTHS_2027[0])
  const [scope, setScope] = useState<Theme>('shared')
  const row = db.monthly_reflections.find((r) => r.month === month && r.scope === scope)
  const creating = useRef<Promise<MonthlyReflection | null> | null>(null)

  const save = async (patch: Partial<MonthlyReflection>) => {
    const existing = db.monthly_reflections.find((r) => r.month === month && r.scope === scope)
    if (existing) return update('monthly_reflections', existing.id, patch)
    if (creating.current) {
      const r = await creating.current
      if (r) return update('monthly_reflections', r.id, patch)
    }
    creating.current = insert('monthly_reflections', { month, scope, updated_by: user?.id ?? null, ...patch })
    await creating.current
    creating.current = null
  }

  const filled = (m: string) => db.monthly_reflections.some((r) => r.month === m && (scope === r.scope) && PROMPTS.some((p) => r[p.key]))

  return (
    <div data-theme={scope === 'shared' ? 'shared' : scope} className="relative min-h-[100dvh] bg-paper">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <PageHeader eyebrow="Reflect · reset · begin again" title="Monthly Reset" sub="A quiet check-in, once a month" art={<Wildflower size={44} className="text-accent/70" />} />
      <div className="relative mx-auto max-w-5xl px-5 md:px-8">
        <div className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-2 no-scrollbar md:mx-0 md:flex-wrap md:px-0">
          {MONTHS_2027.map((m) => (
            <button key={m} onClick={() => setMonth(m)} className={cx('chip relative shrink-0 px-4', m === month && 'chip-on')}>
              {monthName(m, 'short')}
              {filled(m) && <span className={cx('absolute -top-0.5 right-0 h-2 w-2 rounded-full', m === month ? 'bg-sunflower' : 'bg-accent')} />}
            </button>
          ))}
        </div>
        <div className="mt-3">
          <ScopeChips value={scope} onChange={setScope} includeAll={false} />
        </div>

        <article className="card-paper relative mt-6 overflow-hidden rounded-sm">
          <div className="border-b border-line px-6 py-5 md:px-10">
            <div className="eyebrow">{scope === 'shared' ? 'Our reflection' : 'Personal reflection'}</div>
            <h2 className="h-display text-4xl">
              {monthName(month)} <span className="italic text-stamp">{month.slice(0, 4)}</span>
            </h2>
            {row && (
              <p className="mt-1 text-xs text-ink-soft">
                Last written by {nameOf(row.updated_by)} · {timeAgo(row.updated_at)}
              </p>
            )}
          </div>
          <div className="divide-y divide-dashed divide-line">
            {PROMPTS.map((p, i) => (
              <section key={p.key + month + scope} className="grid gap-2 px-6 py-5 md:grid-cols-[1fr_2fr] md:gap-8 md:px-10">
                <h3 className="font-serif text-lg leading-snug">
                  <span className="mr-2 text-sm text-ink-soft">{String(i + 1).padStart(2, '0')}</span>
                  {p.q}
                </h3>
                <AutoText
                  value={row?.[p.key]}
                  onSave={(v) => save({ [p.key]: v || null })}
                  multiline
                  rows={3}
                  placeholder={p.hint}
                  className="ruled w-full resize-y bg-transparent pt-[3px] font-hand text-[23px] leading-[32px] outline-none placeholder:text-ink-soft/40"
                  ariaLabel={p.q}
                />
              </section>
            ))}
          </div>
        </article>
        <p className="mt-3 text-center text-xs text-ink-soft">Saves automatically as you write.</p>
      </div>
    </div>
  )
}
