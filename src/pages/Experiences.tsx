import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Plus, Check, Trash2, Repeat, ChevronDown } from 'lucide-react'
import { useData } from '../store/data'
import { play } from '../lib/sound'
import { AutoText, EmptyState, useConfirm, fireConfetti } from '../components/ui'
import { Leaf, Football } from '../components/Illustrations'
import type { SharedExperience } from '../lib/types'
import { MONTHS_2027, monthName, fmtDate, cx } from '../lib/utils'

export default function Experiences() {
  const { db, insert, log, missing } = useData()
  const [title, setTitle] = useState('')
  const [recurring, setRecurring] = useState(true)
  const monthly = db.shared_experiences.filter((e) => e.recurring).sort((a, b) => a.position - b.position)
  const once = db.shared_experiences.filter((e) => !e.recurring).sort((a, b) => Number(a.done) - Number(b.done) || a.position - b.position)

  return (
    <div data-theme="shared" className="relative min-h-[100dvh]">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <header className="relative mx-auto max-w-4xl px-5 pb-6 pt-6 md:px-8 md:pt-10">
        <Link to="/vision/shared" className="mb-4 inline-flex min-h-[40px] items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
          <ArrowLeft size={15} /> Our Vision
        </Link>
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className="eyebrow text-accent">Together · 2027</div>
            <h1 className="h-display text-[44px] leading-[.92] md:text-6xl">Shared experiences</h1>
            <p className="hand mt-2 text-2xl text-ink-soft">Small things, often. That’s the secret.</p>
          </div>
          <div className="flex shrink-0 items-end gap-1">
            <Football size={26} className="text-navy/50" />
            <Leaf size={40} className="text-forest/60" />
          </div>
        </div>
      </header>
      <div className="relative mx-auto max-w-4xl space-y-10 px-5 md:px-8">
        {missing.has('shared_experiences') ? (
          <EmptyState title="One small database step" body="This section needs migration 004_phase2.sql. Run it in Supabase → SQL Editor, then reload." />
        ) : (
          <>
            <form
              className="flex flex-col gap-2 bg-card p-3 shadow-paper sm:flex-row"
              onSubmit={async (e) => {
                e.preventDefault()
                const t = title.trim()
                if (!t) return
                setTitle('')
                const r = await insert('shared_experiences', { title: t, recurring, done: false, position: Math.max(0, ...db.shared_experiences.map((x) => x.position)) + 1 })
                if (r) log('added', 'experience', recurring ? `started a monthly challenge: “${t}”` : `added an experience: “${t}”`, r.id, 'shared')
              }}
            >
              <input className="field flex-1" placeholder="e.g. A different date every month" value={title} onChange={(e) => setTitle(e.target.value)} />
              <div className="flex gap-2">
                <button type="button" className={cx('chip min-h-[44px] flex-1 justify-center px-4', recurring && 'chip-on')} onClick={() => setRecurring((r) => !r)} aria-pressed={recurring}>
                  <Repeat size={14} /> Every month
                </button>
                <button className="btn-accent shrink-0" disabled={!title.trim()}>
                  <Plus size={16} /> Add
                </button>
              </div>
            </form>

            <section>
              <h2 className="h-display mb-1 text-3xl">Monthly challenges</h2>
              <p className="mb-4 text-sm text-ink-soft">Tap a month to tick it off. Each one gets a little note.</p>
              {monthly.length ? (
                <ul className="space-y-4">
                  {monthly.map((e) => (
                    <MonthlyRow key={e.id} e={e} />
                  ))}
                </ul>
              ) : (
                <p className="hand text-xl text-ink-soft">No monthly challenges yet — try “a new recipe every month”.</p>
              )}
            </section>

            <section>
              <h2 className="h-display mb-4 text-3xl">Once this year</h2>
              {once.length ? (
                <ul className="divide-y divide-dashed divide-line bg-card shadow-paper">
                  {once.map((e) => (
                    <OnceRow key={e.id} e={e} />
                  ))}
                </ul>
              ) : (
                <p className="hand text-xl text-ink-soft">Watch a sunset somewhere special. Discover a new place. Add them above.</p>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}

function MonthlyRow({ e }: { e: SharedExperience }) {
  const { db, insert, update, removeWithUndo, log, user, nameOf } = useData()
  const confirm = useConfirm()
  const [open, setOpen] = useState(false)
  const logs = db.experience_logs.filter((l) => l.experience_id === e.id)
  const now = new Date().toISOString().slice(0, 7)
  const toggle = async (m: string) => {
    const existing = logs.find((l) => l.month === m)
    if (existing) return removeWithUndo('experience_logs', existing, { message: `${monthName(m)} unticked` })
    await insert('experience_logs', { experience_id: e.id, month: m, done_by: user?.id ?? null })
    play('complete')
      fireConfetti()
    log('completed', 'experience', `ticked off “${e.title}” for ${monthName(m)}`, e.id, 'shared')
  }
  return (
    <li className="bg-card p-4 shadow-paper md:p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <AutoText value={e.title} onSave={(v) => v.trim() && update('shared_experiences', e.id, { title: v.trim() })} className="h-display w-full bg-transparent text-xl outline-none" ariaLabel="Challenge" />
          <div className="text-xs text-ink-soft">
            {logs.length} of 12 months
          </div>
        </div>
        <button className="btn-icon h-9 w-9" aria-label="Notes" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <ChevronDown size={16} className={cx('transition', open && 'rotate-180')} />
        </button>
        <button
          className="btn-icon h-9 w-9 hover:text-burgundy"
          aria-label="Delete challenge"
          onClick={async () => (await confirm({ title: `Delete “${e.title}”?`, body: 'Its monthly ticks go too.', confirm: 'Delete', danger: true })) && removeWithUndo('shared_experiences', e, { label: 'Challenge', children: [{ table: 'experience_logs', rows: logs }] })}
        >
          <Trash2 size={15} />
        </button>
      </div>
      <div className="mt-3 grid grid-cols-6 gap-1.5 sm:grid-cols-12">
        {MONTHS_2027.map((m) => {
          const done = logs.some((l) => l.month === m)
          return (
            <button
              key={m}
              onClick={() => toggle(m)}
              aria-pressed={done}
              aria-label={`${monthName(m)}${done ? ' — done' : ''}`}
              className={cx(
                'flex min-h-[44px] flex-col items-center justify-center rounded-sm border text-[11px] font-medium transition',
                done ? 'border-stamp bg-stamp text-white' : m === now ? 'border-accent text-accent' : 'border-line text-ink-soft hover:border-ink/30',
              )}
            >
              {done ? <Check size={14} strokeWidth={2.5} /> : null}
              {monthName(m, 'short')}
            </button>
          )
        })}
      </div>
      {open && (
        <ul className="mt-4 space-y-2 border-t border-dashed border-line pt-3">
          {logs
            .slice()
            .sort((a, b) => a.month.localeCompare(b.month))
            .map((l) => (
              <li key={l.id} className="grid grid-cols-[80px_1fr] items-start gap-2">
                <span className="pt-2 text-xs font-medium">{monthName(l.month)}</span>
                <div>
                  <AutoText value={l.note} onSave={(v) => update('experience_logs', l.id, { note: v || null })} placeholder="What did we do?" className="field py-2 text-sm" />
                  <span className="text-[10.5px] text-ink-soft">ticked by {nameOf(l.done_by)}</span>
                </div>
              </li>
            ))}
          {!logs.length && <li className="text-sm text-ink-soft">Tick a month and you can write what you did here.</li>}
        </ul>
      )}
    </li>
  )
}

function OnceRow({ e }: { e: SharedExperience }) {
  const { update, removeWithUndo, log, user, nameOf } = useData()
  const confirm = useConfirm()
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <button
        aria-label={e.done ? 'Mark as not done' : 'Mark as done'}
        onClick={() => {
          const done = !e.done
          update('shared_experiences', e.id, { done, done_at: done ? new Date().toISOString() : null, done_by: done ? user?.id ?? null : null })
          if (done) {
            play('complete')
      fireConfetti()
            log('completed', 'experience', `did “${e.title}”`, e.id, 'shared')
          }
        }}
        className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border-[1.5px] transition', e.done ? 'rotate-[-4deg] border-stamp bg-stamp text-white' : 'border-ink/30')}
      >
        {e.done && <Check size={16} strokeWidth={2.5} />}
      </button>
      <div className="min-w-0 flex-1">
        <AutoText value={e.title} onSave={(v) => v.trim() && update('shared_experiences', e.id, { title: v.trim() })} className={cx('w-full bg-transparent py-1.5 font-serif text-[17px] outline-none', e.done && 'text-ink-soft line-through decoration-stamp/40')} ariaLabel="Experience" />
        {e.done && e.done_at && <div className="hand -mt-1 text-lg text-stamp">done · {fmtDate(e.done_at, { day: 'numeric', month: 'short' })} · {nameOf(e.done_by)}</div>}
      </div>
      <button className="btn-icon h-9 w-9 hover:text-burgundy" aria-label="Delete" onClick={async () => (await confirm({ title: `Delete “${e.title}”?`, confirm: 'Delete', danger: true })) && removeWithUndo('shared_experiences', e, { label: 'Experience' })}>
        <Trash2 size={15} />
      </button>
    </li>
  )
}
