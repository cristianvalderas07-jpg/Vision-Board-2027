import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Flag, CalendarHeart, Trophy, Target, Trash2, X, Loader2 } from 'lucide-react'
import { useData } from '../store/data'
import { useToast } from '../store/toast'
import { PageHeader, ScopeChips, useScopeLabel } from '../components/PageHeader'
import { Sheet, StoredImage, UploadButton, EmptyState, useConfirm } from '../components/ui'
import { Leaf } from '../components/Illustrations'
import type { Theme, TimelineEvent } from '../lib/types'
import { fmtDate, monthName, todayISO, cx } from '../lib/utils'

type Entry =
  | { kind: 'event'; date: string; ev: TimelineEvent }
  | { kind: 'goal'; date: string; id: string; title: string; done: boolean; scope: Theme }

const KIND = {
  milestone: { label: 'Milestone', icon: Flag },
  date: { label: 'Important date', icon: CalendarHeart },
  achievement: { label: 'Achievement', icon: Trophy },
}

export default function Timeline() {
  const { db } = useData()
  const nav = useNavigate()
  const scopeLabel = useScopeLabel()
  const [scope, setScope] = useState<Theme | 'all'>('all')
  const [withGoals, setWithGoals] = useState(true)
  const [edit, setEdit] = useState<TimelineEvent | 'new' | null>(null)

  const entries = useMemo(() => {
    const out: Entry[] = db.timeline_events.map((ev) => ({ kind: 'event' as const, date: ev.event_date, ev }))
    if (withGoals)
      for (const o of db.objectives) {
        const b = db.boards.find((x) => x.id === o.board_id)
        if (!b) continue
        const date = o.completed_at ? o.completed_at.slice(0, 10) : o.target_date
        if (date) out.push({ kind: 'goal', date, id: o.id, title: o.title, done: o.status === 'completed', scope: b.theme })
      }
    return out
      .filter((e) => scope === 'all' || (e.kind === 'event' ? e.ev.scope : e.scope) === scope)
      .sort((a, b) => a.date.localeCompare(b.date))
  }, [db, scope, withGoals])

  const groups = useMemo(() => {
    const m = new Map<string, Entry[]>()
    for (const e of entries) {
      const k = e.date.slice(0, 7)
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(e)
    }
    return [...m.entries()]
  }, [entries])
  const today = todayISO()

  return (
    <div data-theme="shared" className="relative min-h-[100dvh]">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <PageHeader
        eyebrow="Our 2027"
        title="Timeline"
        sub="The milestones that shape our year"
        art={<Leaf size={46} className="rotate-12 text-forest/60" />}
        actions={
          <>
            <button className="btn-accent rounded-full" onClick={() => setEdit('new')}>
              <Plus size={16} /> Add a date
            </button>
            <label className="chip min-h-[44px] cursor-pointer px-4">
              <input type="checkbox" className="accent-[rgb(var(--accent))]" checked={withGoals} onChange={(e) => setWithGoals(e.target.checked)} />
              Show goals with dates
            </label>
          </>
        }
      />
      <div className="relative mx-auto max-w-5xl px-5 md:px-8">
        <ScopeChips value={scope} onChange={setScope} />

        {!groups.length ? (
          <EmptyState
            art={<CalendarHeart size={48} strokeWidth={1.2} />}
            title="Your year, in order"
            body="Add the dates that matter — moving in, the first trip, a savings target reached — and they’ll line up here."
            action={
              <button className="btn-accent" onClick={() => setEdit('new')}>
                Add the first date
              </button>
            }
          />
        ) : (
          <ol className="relative mt-8 border-l border-line pl-6 md:ml-28 md:pl-10">
            {groups.map(([month, items]) => (
              <li key={month} className="mb-10">
                <div className="relative -ml-6 mb-4 md:absolute md:-ml-[152px] md:w-24 md:text-right">
                  <div className="h-display pl-6 text-2xl md:pl-0">{monthName(month)}</div>
                  <div className="pl-6 text-xs text-ink-soft md:pl-0">{month.slice(0, 4)}</div>
                </div>
                <div className="space-y-3">
                  {items.map((e) => {
                    const past = e.date <= today
                    if (e.kind === 'goal')
                      return (
                        <button
                          key={'g' + e.id}
                          onClick={() => nav(`/vision/${e.scope}?o=${e.id}`)}
                          className="relative flex w-full items-center gap-3 rounded-sm border border-dashed border-line bg-card/50 px-4 py-2.5 text-left text-sm transition hover:bg-card"
                        >
                          <Dot scope={e.scope} filled={e.done} />
                          <Target size={15} className="shrink-0 text-ink-soft" />
                          <span className={cx('flex-1', e.done && 'text-ink-soft line-through decoration-ink/30')}>{e.title}</span>
                          <span className="shrink-0 text-xs text-ink-soft">
                            {e.done ? 'Done' : 'Target'} · {fmtDate(e.date, { day: 'numeric', month: 'short' })}
                          </span>
                        </button>
                      )
                    const ev = e.ev
                    const K = KIND[ev.kind]
                    return (
                      <article key={ev.id} onClick={() => setEdit(ev)} className="card-paper relative cursor-pointer rounded-sm p-4 transition hover:-translate-y-0.5 hover:shadow-lift">
                        <Dot scope={ev.scope} filled={ev.status === 'completed' || past} big />
                        <div className="flex items-start gap-3">
                          <div className="w-12 shrink-0 text-center">
                            <div className="h-display text-3xl leading-none">{fmtDate(ev.event_date, { day: 'numeric' })}</div>
                            <div className="text-[10px] uppercase tracking-widest text-ink-soft">{fmtDate(ev.event_date, { weekday: 'short' })}</div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="eyebrow flex items-center gap-1.5 text-[10px]">
                              <K.icon size={12} /> {K.label} · {scopeLabel(ev.scope)}
                              {ev.status === 'completed' && <span className="text-[#4E8A4A]">· Done</span>}
                            </div>
                            <h3 className="h-display mt-1 text-xl leading-snug">{ev.title}</h3>
                            {ev.notes && <p className="mt-1 text-sm text-ink-soft">{ev.notes}</p>}
                            {ev.image_paths.length > 0 && (
                              <div className="mt-3 flex gap-2">
                                {ev.image_paths.slice(0, 4).map((p, i) => (
                                  <div key={p} className="polaroid w-20 p-1 pb-3" style={{ transform: `rotate(${[-3, 2, -1, 3][i]}deg)` }}>
                                    <StoredImage path={p} ratio={1} />
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
      <EventSheet value={edit} onClose={() => setEdit(null)} />
    </div>
  )
}

function Dot({ scope, filled, big }: { scope: Theme; filled: boolean; big?: boolean }) {
  const c = scope === 'blue' ? 'border-royal bg-[#2648A0]' : scope === 'green' ? 'border-forest bg-[#2F5A3C]' : 'border-dusk bg-[#4F6D8A]'
  return (
    <span
      className={cx('absolute rounded-full border-2', big ? '-left-[31px] top-5 h-3.5 w-3.5 md:-left-[47px]' : '-left-[29px] top-1/2 h-2.5 w-2.5 -translate-y-1/2 md:-left-[45px]', c, !filled && 'bg-paper')}
    />
  )
}

function EventSheet({ value, onClose }: { value: TimelineEvent | 'new' | null; onClose: () => void }) {
  const open = value !== null
  const ev = value === 'new' ? null : value
  return (
    <Sheet open={open} onClose={onClose} theme="shared" title={ev ? 'Edit date' : 'A date to remember'} eyebrow="Timeline" variant="dialog">
      {open && <EventForm key={ev?.id ?? 'new'} ev={ev} onDone={onClose} />}
    </Sheet>
  )
}

function EventForm({ ev, onDone }: { ev: TimelineEvent | null; onDone: () => void }) {
  const { insert, update, upload, removeWithUndo, log } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const [f, setF] = useState({
    title: ev?.title ?? '',
    event_date: ev?.event_date ?? todayISO(),
    kind: ev?.kind ?? ('milestone' as TimelineEvent['kind']),
    status: ev?.status ?? ('expected' as TimelineEvent['status']),
    scope: ev?.scope ?? ('shared' as Theme),
    notes: ev?.notes ?? '',
    image_paths: ev?.image_paths ?? [],
  })
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))

  const save = async () => {
    if (!f.title.trim()) return
    const row = { ...f, title: f.title.trim(), notes: f.notes.trim() || null }
    if (ev) await update('timeline_events', ev.id, row)
    else {
      const r = await insert('timeline_events', row)
      if (r) log('added', 'timeline', `added “${r.title}” to the timeline`, r.id, r.scope)
    }
    onDone()
  }

  return (
    <form className="space-y-4 pt-1" onSubmit={(e) => { e.preventDefault(); save() }}>
      <div>
        <label className="label">Title</label>
        <input className="field" autoFocus={!ev} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Moving in together" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Date</label>
          <input type="date" className="field" value={f.event_date} onChange={(e) => set({ event_date: e.target.value })} required />
        </div>
        <div>
          <label className="label">Type</label>
          <select className="field" value={f.kind} onChange={(e) => set({ kind: e.target.value as any })}>
            {Object.entries(KIND).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label">Status</label>
        <div className="flex gap-1.5">
          {(['expected', 'completed'] as const).map((s) => (
            <button type="button" key={s} className={cx('chip flex-1 justify-center', f.status === s && 'chip-on')} onClick={() => set({ status: s })}>
              {s === 'expected' ? 'Expected' : 'Completed'}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="label">Whose milestone</label>
        <ScopeChips value={f.scope} onChange={(scope: Theme) => set({ scope })} includeAll={false} />
      </div>
      <div>
        <label className="label">Notes</label>
        <textarea className="field" rows={3} value={f.notes} onChange={(e) => set({ notes: e.target.value })} />
      </div>
      <div>
        <label className="label">Photos</label>
        <div className="flex flex-wrap items-center gap-2">
          {f.image_paths.map((p) => (
            <div key={p} className="relative h-16 w-16">
              <StoredImage path={p} className="h-full w-full rounded-sm" />
              <button type="button" aria-label="Remove photo" className="absolute right-0.5 top-0.5 rounded-full bg-black/55 p-0.5 text-white" onClick={() => set({ image_paths: f.image_paths.filter((x) => x !== p) })}>
                <X size={12} />
              </button>
            </div>
          ))}
          <UploadButton
            multiple
            busy={busy}
            onFiles={async (files) => {
              setBusy(true)
              try {
                const paths: string[] = []
                for (const file of files) paths.push((await upload(file, 'timeline')).path)
                setF((x) => ({ ...x, image_paths: [...x.image_paths, ...paths] }))
              } catch (e: any) {
                toast.show(e?.message ?? 'Upload failed', { tone: 'error' })
              } finally {
                setBusy(false)
              }
            }}
          />
        </div>
      </div>
      <div className="flex gap-2 pt-2">
        {ev && (
          <button
            type="button"
            className="btn-icon hover:text-burgundy"
            aria-label="Delete"
            onClick={async () => {
              if (!(await confirm({ title: `Delete “${ev.title}”?`, confirm: 'Delete', danger: true }))) return
              removeWithUndo('timeline_events', ev, { label: 'Date', files: ev.image_paths })
              onDone()
            }}
          >
            <Trash2 size={18} />
          </button>
        )}
        <button className="btn-accent flex-1" disabled={busy || !f.title.trim()}>
          {busy && <Loader2 size={15} className="animate-spin" />} {ev ? 'Save changes' : 'Add to timeline'}
        </button>
      </div>
    </form>
  )
}
