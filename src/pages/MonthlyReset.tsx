import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Lock, PencilLine, Check, ArrowRight, CalendarCheck2, Sparkles } from 'lucide-react'
import { useData } from '../store/data'
import { useHas008 } from '../store/goals'
import { PageHeader, ScopeChips } from '../components/PageHeader'
import { AutoText } from '../components/ui'
import { Wildflower } from '../components/Illustrations'
import { monthStats, goalScope, shiftMonth, fmtNum, goalProgress } from '../lib/goals'
import type { MonthlyReflection, Theme } from '../lib/types'
import { MONTHS_2027, monthName, timeAgo, cx } from '../lib/utils'

/*
 * One reset per month (per person, or together). Each month holds:
 *   Looking ahead — the plan, written at the start of the month
 *   In numbers    — what really happened, counted from the app (nothing estimated)
 *   Looking back  — the review, written once the month is over
 * Months before the current one open read-only, so browsing history never
 * overwrites it by accident; "Edit" unlocks them on purpose.
 */

type TextKey = 'achieve' | 'focus' | 'excited' | 'habits' | 'important_dates' | 'accomplished' | 'proud' | 'struggled' | 'learned' | 'favourite_memory' | 'improve'
interface Prompt {
  key: TextKey
  q: string
  hint: string
  /** needs migration 008 */
  v8?: boolean
}
const AHEAD: Prompt[] = [
  { key: 'achieve', q: 'Our main priorities this month', hint: 'Two or three is plenty' },
  { key: 'focus', q: 'One word for the month', hint: 'Calm, brave, together…' },
  { key: 'excited', q: 'Things we want to experience', hint: 'Plans, places, little joys' },
  { key: 'habits', q: 'Habits we want to improve', hint: 'Sleep, steps, phones away at dinner…', v8: true },
  { key: 'important_dates', q: 'Important dates', hint: 'Birthdays, trips, deadlines', v8: true },
]
const BACK: Prompt[] = [
  { key: 'accomplished', q: 'Our biggest achievements', hint: 'Celebrate it, however small' },
  { key: 'proud', q: 'What we’re most proud of', hint: '', v8: true },
  { key: 'struggled', q: 'What we struggled with', hint: 'Gently', v8: true },
  { key: 'learned', q: 'What we learned', hint: '', v8: true },
  { key: 'favourite_memory', q: 'Our favourite memory', hint: 'Pick one from the wall below, or write it', v8: true },
  { key: 'improve', q: 'What we’d do differently', hint: 'Next time…' },
]

const thisMonth = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function MonthlyReset() {
  const { db, insert, update, nameOf, user } = useData()
  const has008 = useHas008()
  const now = thisMonth()
  const [month, setMonth] = useState(MONTHS_2027.includes(now) ? now : MONTHS_2027[0])
  const [scope, setScope] = useState<Theme>('shared')
  const [unlocked, setUnlocked] = useState<string | null>(null) // `${month}|${scope}` opened for editing
  const row = db.monthly_reflections.find((r) => r.month === month && r.scope === scope)
  const creating = useRef<Promise<MonthlyReflection | null> | null>(null)
  const ahead = AHEAD.filter((p) => has008 || !p.v8)
  const back = BACK.filter((p) => has008 || !p.v8)

  const past = month < now
  const closed = !!row?.closed_at
  const key = `${month}|${scope}`
  const readOnly = (past || closed) && unlocked !== key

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

  const filledCount = (r: MonthlyReflection | undefined, ps: Prompt[]) => (r ? ps.filter((p) => (r[p.key] ?? '').toString().trim()).length : 0)
  const hasAny = (m: string) => {
    const r = db.monthly_reflections.find((x) => x.month === m && x.scope === scope)
    return !!r && ([...AHEAD, ...BACK].some((p) => (r[p.key] ?? '').toString().trim()) || (r.focus_goal_ids?.length ?? 0) > 0)
  }
  const isDone = (m: string) => !!db.monthly_reflections.find((x) => x.month === m && x.scope === scope)?.closed_at

  const stats = useMemo(() => monthStats(db, month, scope), [db, month, scope])
  const prev = shiftMonth(now, -1)
  const showResetBanner = month === now && new Date().getDate() <= 10 && MONTHS_2027.includes(prev) && !isDone(prev)

  const history = MONTHS_2027.filter((m) => m < now && hasAny(m)).reverse()

  return (
    <div data-theme={scope === 'shared' ? 'shared' : scope} className="relative min-h-[100dvh] bg-paper">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <PageHeader eyebrow="Look back · plan ahead" title="Monthly Reset" sub="A quiet check-in, once a month" art={<Wildflower size={44} className="text-accent/70" />} />
      <div className="relative mx-auto max-w-5xl px-5 pb-16 md:px-8">
        <div className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-2 no-scrollbar md:mx-0 md:flex-wrap md:px-0" role="tablist" aria-label="Month">
          {MONTHS_2027.map((m) => (
            <button key={m} role="tab" aria-selected={m === month} onClick={() => setMonth(m)} className={cx('chip relative shrink-0 px-4', m === month && 'chip-on', m === now && m !== month && 'border-accent')}>
              {monthName(m, 'short')}
              {isDone(m) ? (
                <Check size={12} className={cx('absolute -right-0.5 -top-1 rounded-full p-[1px]', m === month ? 'bg-sunflower text-[#2a2006]' : 'bg-accent text-white')} aria-label="done" />
              ) : (
                hasAny(m) && <span className={cx('absolute -top-0.5 right-0 h-2 w-2 rounded-full', m === month ? 'bg-sunflower' : 'bg-accent')} aria-label="started" />
              )}
            </button>
          ))}
        </div>
        <div className="mt-3">
          <ScopeChips value={scope} onChange={setScope} includeAll={false} />
        </div>

        {showResetBanner && (
          <div className="mt-5 flex flex-col gap-3 rounded-md border border-accent/40 bg-accent/10 p-4 sm:flex-row sm:items-center">
            <CalendarCheck2 className="shrink-0 text-accent" aria-hidden />
            <p className="flex-1 text-sm">
              <b className="font-semibold">Reset time.</b> Look back on {monthName(prev)}, then plan {monthName(now)}.
            </p>
            <button className="btn-accent" onClick={() => (setMonth(prev), setUnlocked(`${prev}|${scope}`))}>
              Review {monthName(prev, 'short')} <ArrowRight size={15} />
            </button>
          </div>
        )}

        <article className="card-paper relative mt-6 overflow-hidden rounded-sm">
          <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-6 py-5 md:px-10">
            <div>
              <div className="eyebrow">{scope === 'shared' ? 'Our reset' : 'Personal reset'}</div>
              <h2 className="h-display text-4xl">
                {monthName(month)} <span className="italic text-stamp">{month.slice(0, 4)}</span>
              </h2>
              {row && (
                <p className="mt-1 text-xs text-ink-soft">
                  Last written by {nameOf(row.updated_by)} · {timeAgo(row.updated_at)}
                  {closed && ' · marked done'}
                </p>
              )}
            </div>
            {readOnly ? (
              <button className="btn-ghost" onClick={() => setUnlocked(key)}>
                <PencilLine size={15} /> Edit {past ? 'this past month' : ''}
              </button>
            ) : (
              (past || closed) && (
                <button className="btn-ghost" onClick={() => setUnlocked(null)}>
                  <Lock size={15} /> Done editing
                </button>
              )
            )}
          </header>
          {readOnly && <p className="flex items-center gap-2 border-b border-line bg-soft/40 px-6 py-2 text-xs text-ink-soft md:px-10"><Lock size={12} /> Read-only so nothing changes by accident.</p>}

          <Section n={1} title="Looking ahead" sub={`The plan for ${monthName(month)}`} done={filledCount(row, ahead)} total={ahead.length}>
            {ahead.map((p) => (
              <Field key={p.key + key} p={p} value={row?.[p.key]} readOnly={readOnly} onSave={(v) => save({ [p.key]: v || null })} />
            ))}
            {has008 && <FocusGoals month={month} scope={scope} ids={row?.focus_goal_ids ?? []} readOnly={readOnly} onChange={(focus_goal_ids) => save({ focus_goal_ids })} />}
          </Section>

          <Section n={2} title={`${monthName(month)} in numbers`} sub={month > now ? 'Fills in as the month happens' : month === now ? 'So far this month — counted from what you’ve recorded' : 'Counted from what you recorded'}>
            <Stats stats={stats} scope={scope} />
          </Section>

          <Section n={3} title="Looking back" sub={month < now ? `How ${monthName(month)} went` : `Best written once ${monthName(month)} is over`} done={filledCount(row, back)} total={back.length}>
            {back.map((p) => (
              <Field key={p.key + key} p={p} value={row?.[p.key]} readOnly={readOnly} onSave={(v) => save({ [p.key]: v || null })}>
                {p.key === 'favourite_memory' && !readOnly && <MemoryChips month={month} scope={scope} onPick={(t) => save({ favourite_memory: t })} />}
              </Field>
            ))}
          </Section>

          {has008 && !readOnly && (
            <footer className="flex flex-col items-center gap-2 border-t border-line px-6 py-5 text-center">
              {closed ? (
                <button className="btn-ghost" onClick={() => save({ closed_at: null })}>
                  Reopen this reset
                </button>
              ) : (
                <button className="btn-accent" onClick={() => (save({ closed_at: new Date().toISOString() }), setUnlocked(null))}>
                  <Check size={16} /> Mark this reset as done
                </button>
              )}
              <p className="text-xs text-ink-soft">Done resets open read-only, so history is safe.</p>
            </footer>
          )}
        </article>
        <p className="mt-3 text-center text-xs text-ink-soft">Saves automatically as you write.</p>

        {history.length > 0 && (
          <section className="mt-12" aria-labelledby="hist">
            <h2 id="hist" className="eyebrow mb-3">
              Past resets
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {history.map((m) => {
                const r = db.monthly_reflections.find((x) => x.month === m && x.scope === scope)!
                const s = monthStats(db, m, scope)
                const line = r.accomplished || r.proud || r.achieve || r.excited || ''
                return (
                  <li key={m}>
                    <button className="card-paper w-full rounded-sm p-4 text-left transition hover:-translate-y-0.5 hover:shadow-lift" onClick={() => (setMonth(m), setUnlocked(null), window.scrollTo({ top: 0, behavior: 'smooth' }))}>
                      <span className="flex items-center justify-between">
                        <span className="h-display text-xl">{monthName(m)}</span>
                        {r.closed_at && <Check size={16} className="text-accent" aria-label="done" />}
                      </span>
                      {line && <span className="hand mt-1 line-clamp-2 block text-[20px] leading-tight text-ink-soft">{line}</span>}
                      <span className="mt-2 block text-xs text-ink-soft">
                        {[s.goalsCompleted.length && `${s.goalsCompleted.length} goal${s.goalsCompleted.length > 1 ? 's' : ''} completed`, s.memoriesAdded && `${s.memoriesAdded} memor${s.memoriesAdded > 1 ? 'ies' : 'y'}`, s.dreamsCompleted.length && `${s.dreamsCompleted.length} dream${s.dreamsCompleted.length > 1 ? 's' : ''} lived`]
                          .filter(Boolean)
                          .join(' · ') || 'Reflection written'}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}

function Section({ n, title, sub, done, total, children }: { n: number; title: string; sub: string; done?: number; total?: number; children: React.ReactNode }) {
  return (
    <section className="border-b border-line last:border-b-0" aria-labelledby={`sec-${n}`}>
      <div className="flex items-baseline justify-between gap-3 px-6 pb-1 pt-6 md:px-10">
        <div>
          <h3 id={`sec-${n}`} className="font-serif text-2xl">
            <span className="mr-2 text-sm text-ink-soft">{String(n).padStart(2, '0')}</span>
            {title}
          </h3>
          <p className="text-xs text-ink-soft">{sub}</p>
        </div>
        {total !== undefined && (
          <span className="shrink-0 text-xs tabular-nums text-ink-soft" aria-label={`${done} of ${total} answered`}>
            {done}/{total}
          </span>
        )}
      </div>
      <div className="divide-y divide-dashed divide-line">{children}</div>
    </section>
  )
}

function Field({ p, value, readOnly, onSave, children }: { p: Prompt; value: string | null | undefined; readOnly: boolean; onSave: (v: string) => void; children?: React.ReactNode }) {
  return (
    <div className="grid gap-2 px-6 py-4 md:grid-cols-[1fr_2fr] md:gap-8 md:px-10">
      <h4 className="font-serif text-lg leading-snug">{p.q}</h4>
      <div>
        {readOnly ? (
          <p className={cx('whitespace-pre-wrap font-hand text-[23px] leading-[32px]', !value && 'text-ink-soft/50')}>{value || '—'}</p>
        ) : (
          <AutoText value={value} onSave={onSave} multiline rows={2} placeholder={p.hint || 'Write here…'} className="ruled w-full resize-y bg-transparent pt-[3px] font-hand text-[23px] leading-[32px] outline-none placeholder:text-ink-soft/40" ariaLabel={p.q} />
        )}
        {children}
      </div>
    </div>
  )
}

function FocusGoals({ scope, ids, readOnly, onChange }: { month: string; scope: Theme; ids: string[]; readOnly: boolean; onChange: (ids: string[]) => void }) {
  const { db } = useData()
  // personal resets pick from that person's board + shared goals; the shared reset from shared goals
  const goals = db.objectives.filter((o) => {
    const s = goalScope(o, db)
    return (s === scope || (scope !== 'shared' && s === 'shared')) && (o.status !== 'completed' || ids.includes(o.id))
  })
  const chosen = ids.map((id) => db.objectives.find((o) => o.id === id)).filter(Boolean) as typeof goals
  const missingCount = ids.length - chosen.length
  return (
    <div className="grid gap-2 px-6 py-4 md:grid-cols-[1fr_2fr] md:gap-8 md:px-10">
      <h4 className="font-serif text-lg leading-snug">
        Goals to focus on
        <span className="block font-sans text-xs text-ink-soft">{scope === 'shared' ? 'Shared goals' : 'Personal and shared goals'}</span>
      </h4>
      <div>
        {readOnly ? (
          chosen.length ? (
            <ul className="space-y-1.5">
              {chosen.map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-3 text-sm">
                  <span>{g.title}</span>
                  <span className="shrink-0 text-xs text-ink-soft">{g.status === 'completed' ? 'Completed' : goalProgress(g, db).label}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-soft/50">—</p>
          )
        ) : goals.length ? (
          <div className="flex flex-wrap gap-1.5">
            {goals.map((g) => {
              const on = ids.includes(g.id)
              return (
                <button key={g.id} type="button" aria-pressed={on} className={cx('chip max-w-full', on && 'chip-on')} onClick={() => onChange(on ? ids.filter((x) => x !== g.id) : [...ids, g.id])}>
                  {on && <Check size={13} />}
                  <span className="truncate">{g.title}</span>
                </button>
              )
            })}
          </div>
        ) : (
          <p className="text-sm text-ink-soft">
            No open goals here yet — <Link className="underline" to={`/vision/${scope}`}>add one on the board</Link>.
          </p>
        )}
        {missingCount > 0 && <p className="mt-1 text-xs text-ink-soft">{missingCount} chosen goal{missingCount > 1 ? 's were' : ' was'} deleted since.</p>}
      </div>
    </div>
  )
}

function MemoryChips({ month, scope, onPick }: { month: string; scope: Theme; onPick: (t: string) => void }) {
  const { db } = useData()
  const mems = db.memories.filter((m) => m.memory_date.slice(0, 7) === month && (m.scope === scope || scope === 'shared')).slice(0, 8)
  if (!mems.length) return null
  return (
    <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Memories from this month">
      {mems.map((m) => {
        const t = m.title || m.caption || 'A memory'
        return (
          <button key={m.id} type="button" className="chip text-xs" onClick={() => onPick(t)}>
            <Sparkles size={12} /> <span className="max-w-[180px] truncate">{t}</span>
          </button>
        )
      })}
    </div>
  )
}

function Stats({ stats: s, scope }: { stats: ReturnType<typeof monthStats>; scope: Theme }) {
  const tiles: { n: number; l: string }[] = [
    { n: s.goalsCompleted.length, l: 'goals completed' },
    { n: s.goalsInProgress, l: 'goals in progress' },
    { n: s.stepsCompleted, l: 'steps ticked off' },
    { n: s.memoriesAdded, l: 'memories' },
    { n: s.dreamsCompleted.length, l: 'dreams lived' },
    ...(scope === 'shared' ? [{ n: s.experiencesLogged, l: 'shared experiences' }] : []),
  ]
  return (
    <div className="px-6 py-5 md:px-10">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map((t) => (
          <div key={t.l} className="rounded-md border border-line bg-card/60 px-3 py-2.5">
            <dt className="text-xs text-ink-soft">{t.l}</dt>
            <dd className="font-serif text-3xl tabular-nums">{t.n}</dd>
          </div>
        ))}
      </dl>
      {s.numericProgress.length > 0 && (
        <div className="mt-4">
          <h4 className="label">Progress recorded</h4>
          <ul className="space-y-1 text-sm">
            {s.numericProgress.map((p) => (
              <li key={p.id} className="flex justify-between gap-3">
                <span className="truncate">{p.title}</span>
                <span className="shrink-0 tabular-nums text-accent">
                  {p.delta > 0 ? '+' : '−'}
                  {fmtNum(Math.abs(p.delta))}
                  {p.unit ? ` ${p.unit}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {s.goalsCompleted.length > 0 && (
        <p className="mt-3 text-sm text-ink-soft">
          Completed: <span className="text-ink">{s.goalsCompleted.map((g) => g.title).join(' · ')}</span>
        </p>
      )}
      <p className="mt-3 text-[11px] text-ink-soft">Only things with a date in the app are counted. Habits aren’t tracked in OURS yet, so they don’t appear here.</p>
    </div>
  )
}
