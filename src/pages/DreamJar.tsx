import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Shuffle, Trash2, ListPlus, Loader2, Target, CalendarDays, Check, BookHeart, ArrowRight, Compass } from 'lucide-react'
import { useData } from '../store/data'
import { useFutureActions } from '../store/future'
import { useToast } from '../store/toast'
import { useHas008 } from '../store/goals'
import { useObjectiveActions } from '../store/objectives'
import { PageHeader, ScopeChips } from '../components/PageHeader'
import { Sheet, StoredImage, EmptyState, useConfirm, Avatar, fireConfetti } from '../components/ui'
import { Jar, Dragonfly } from '../components/Illustrations'
import { SingleImageField } from '../components/ImageFields'
import type { DreamItem, DreamStatus, Theme } from '../lib/types'
import { cx, fmtDate } from '../lib/utils'

const SLIP = ['bg-[#FBF1CF]', 'bg-[#E3ECD9]', 'bg-[#DCE6F2]', 'bg-[#F3DDD6]', 'bg-[#EFE7DA]'].map((c) => `${c} note-paper text-[#2a2620] [--ink:42_38_32] [--ink-soft:96_88_78]`)
const STATUS: { v: DreamStatus; l: string; tab: string }[] = [
  { v: 'saved', l: 'In the jar', tab: 'In the jar' },
  { v: 'planned', l: 'Planned', tab: 'Planned' },
  { v: 'completed', l: 'Lived', tab: 'Lived' },
]
export const dreamStatus = (d: DreamItem): DreamStatus => d.status ?? 'saved'
export const dreamScope = (d: DreamItem): Theme => d.scope ?? 'shared'
const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function DreamJar() {
  const { db, update, insert, log } = useData()
  const has008 = useHas008()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [shaking, setShaking] = useState(false)
  const [picked, setPicked] = useState<DreamItem | null>(null)
  const [edit, setEdit] = useState<DreamItem | 'new' | null>(null)
  const [tab, setTab] = useState<DreamStatus>('saved')
  const [cat, setCat] = useState<string | null>(null)
  const [scope, setScope] = useState<Theme | 'all'>('all')

  // deep link from a goal or memory: /dream-jar?dream=<id>
  useEffect(() => {
    const id = params.get('dream')
    const d = id && db.dream_jar_items.find((x) => x.id === id)
    if (d) {
      setTab(dreamStatus(d))
      setEdit(d)
      setParams({}, { replace: true })
    }
  }, [params, db.dream_jar_items, setParams])

  const all = [...db.dream_jar_items].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const count = (s: DreamStatus) => all.filter((d) => dreamStatus(d) === s).length
  const cats = useMemo(() => [...new Set(all.map((d) => d.category).filter(Boolean) as string[])].sort(), [all])
  const matches = (d: DreamItem) => (!cat || d.category === cat) && (scope === 'all' || dreamScope(d) === scope)
  const shown = all.filter((d) => (has008 ? dreamStatus(d) === tab : true) && matches(d))
  const pool = all.filter((d) => dreamStatus(d) === 'saved' && matches(d))

  const pick = () => {
    if (!pool.length) return
    setShaking(true)
    setTimeout(() => {
      const choices = pool.length > 1 ? pool.filter((d) => d.id !== picked?.id) : pool
      const d = choices[Math.floor(Math.random() * choices.length)]
      setShaking(false)
      setPicked(d)
      update('dream_jar_items', d.id, { picked_at: new Date().toISOString() })
    }, 650)
  }

  return (
    <div data-theme="green" className="relative min-h-[100dvh] bg-paper">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <PageHeader eyebrow="Little wishes, big & small" title="Dream Jar" sub="Things we’d love to live one day. When we decide to go for one, it becomes a goal." art={<Dragonfly size={46} className="rotate-12 text-forest/60" />} />

      <div className="relative mx-auto max-w-5xl px-5 pb-16 md:px-8">
        <div className="card-paper flex flex-col items-center gap-6 rounded-sm p-6 sm:flex-row sm:p-10">
          <div className={cx('w-40 shrink-0 sm:w-48', shaking && 'animate-wobble')}>
            <Jar count={count('saved')} className="w-full" />
          </div>
          <div className="flex-1 text-center sm:text-left">
            <div className="h-display text-5xl tabular-nums">{count('saved')}</div>
            <div className="text-sm text-ink-soft">
              dream{count('saved') === 1 ? '' : 's'} in the jar
              {has008 && (count('planned') || count('completed')) ? ` · ${count('planned')} planned · ${count('completed')} lived` : ''}
            </div>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <button className="btn min-h-[52px] bg-[#2F5A3C] px-6 text-[13px] tracking-[0.2em] text-white hover:brightness-110" onClick={pick} disabled={!pool.length || shaking}>
                <Shuffle size={17} /> PICK A RANDOM DREAM
              </button>
              <button className="btn-ghost min-h-[52px]" onClick={() => setEdit('new')}>
                <Plus size={16} /> Add a dream
              </button>
            </div>
            {(cat || scope !== 'all') && <p className="mt-2 text-xs text-ink-soft">The pick comes from the dreams shown by your filters.</p>}
          </div>
        </div>

        {has008 && (
          <div className="mt-8 flex flex-wrap gap-1.5" role="tablist" aria-label="Dreams by status">
            {STATUS.map((s) => (
              <button key={s.v} role="tab" aria-selected={tab === s.v} className={cx('chip px-4', tab === s.v && 'chip-on')} onClick={() => setTab(s.v)}>
                {s.tab} <span className="tabular-nums opacity-70">{count(s.v)}</span>
              </button>
            ))}
          </div>
        )}
        <div className={cx('flex flex-wrap gap-1.5', has008 ? 'mt-3' : 'mt-8')}>
          {has008 && <ScopeChips value={scope} onChange={setScope} />}
          {cats.map((c) => (
            <button key={c} className={cx('chip', cat === c && 'chip-on')} aria-pressed={cat === c} onClick={() => setCat(cat === c ? null : c)}>
              {c}
            </button>
          ))}
        </div>

        {!shown.length ? (
          <EmptyState
            title={!all.length ? 'The jar is empty' : tab === 'planned' ? 'Nothing planned yet' : tab === 'completed' ? 'No dreams lived yet' : 'Nothing here'}
            body={!all.length ? 'Anything goes: a recipe to try, a road trip, a lazy Sunday idea.' : tab === 'planned' ? 'Open a dream and choose “Planned”, or turn it into a goal.' : tab === 'completed' ? 'When you live one, mark it as lived — it lands here.' : 'Try another filter.'}
          />
        ) : (
          <div className="masonry mt-6">
            {shown.map((d, i) => (
              <DreamCard key={d.id} d={d} i={i} onOpen={() => setEdit(d)} />
            ))}
          </div>
        )}
      </div>

      {/* reveal */}
      <Sheet open={!!picked} onClose={() => setPicked(null)} theme="green" variant="dialog" eyebrow="From the jar…">
        {picked && (
          <div className="animate-rise pb-2 text-center">
            <div className="note-paper mx-auto max-w-sm rotate-[-1.5deg] bg-[#FBF1CF] p-6 text-[#2a2620] shadow-lift [--ink-soft:96_88_78]">
              {picked.image_path && <StoredImage path={picked.image_path} ratio={0.65} className="mb-4" />}
              {picked.category && <div className="eyebrow mb-2">{picked.category}</div>}
              <div className="hand text-[40px] leading-[0.95]">{picked.title}</div>
              {picked.description && <p className="mt-3 text-sm text-ink-soft">{picked.description}</p>}
              <Who id={picked.created_by} center />
            </div>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <button className="btn-ghost" onClick={pick}>
                <Shuffle size={15} /> Pick another
              </button>
              <button
                className={has008 ? 'btn-ghost' : 'btn-accent'}
                onClick={async () => {
                  const max = Math.max(0, ...db.bucket_list_items.map((i) => i.position))
                  await insert('bucket_list_items', { title: picked.title, notes: picked.description, position: max + 1, done: false })
                  log('added', 'bucket', `moved “${picked.title}” from the dream jar to the bucket list`, null, 'shared')
                  fireConfetti()
                  toast.show('Added to the bucket list')
                  setPicked(null)
                }}
              >
                <ListPlus size={16} /> {has008 ? 'Add to bucket list' : 'Let’s do it — add to bucket list'}
              </button>
              {has008 && (
                <button className="btn-accent" onClick={() => (setEdit(picked), setPicked(null))}>
                  <Target size={16} /> Let’s do it — plan it
                </button>
              )}
            </div>
          </div>
        )}
      </Sheet>
      <DreamSheet value={edit} onClose={() => setEdit(null)} />
    </div>
  )
}

function DreamCard({ d, i, onOpen }: { d: DreamItem; i: number; onOpen: () => void }) {
  const { db } = useData()
  const goal = db.objectives.find((o) => o.dream_id === d.id)
  const st = dreamStatus(d)
  return (
    <button onClick={onOpen} className={cx('relative w-full p-4 text-left shadow-paper transition hover:-translate-y-0.5 hover:shadow-lift', SLIP[i % SLIP.length], st === 'completed' && 'saturate-[.85]')} style={{ transform: `rotate(${[-1.2, 0.8, -0.4, 1.1][i % 4]}deg)` }}>
      {d.image_path && <StoredImage path={d.image_path} ratio={0.7} className="-mx-1 -mt-1 mb-3" />}
      {d.category && <div className="eyebrow mb-1 text-[10px]">{d.category}</div>}
      <div className={cx('hand text-[26px] leading-[1]', st === 'completed' && 'line-through decoration-[#2a2620]/30')}>{d.title}</div>
      {d.description && <p className="mt-2 text-[13px] text-ink-soft">{d.description}</p>}
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-soft">
        {st === 'completed' && d.completed_at && (
          <span className="inline-flex items-center gap-1">
            <Check size={12} /> Lived {fmtDate(d.completed_at.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
        )}
        {st !== 'completed' && d.target_date && (
          <span className="inline-flex items-center gap-1">
            <CalendarDays size={12} /> {fmtDate(d.target_date, { day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
        )}
        {goal && (
          <span className="inline-flex items-center gap-1">
            <Target size={12} /> Goal
          </span>
        )}
      </div>
      <Who id={d.created_by} />
    </button>
  )
}

function Who({ id, center }: { id: string | null; center?: boolean }) {
  const { db, nameOf } = useData()
  const p = db.profiles.find((x) => x.id === id)
  return (
    <div className={cx('mt-3 flex items-center gap-1.5 text-[11px] text-ink-soft', center && 'justify-center')}>
      <Avatar name={p?.display_name ?? '?'} theme={p?.theme} size={18} /> added by {nameOf(id)}
    </div>
  )
}

function DreamSheet({ value, onClose }: { value: DreamItem | 'new' | null; onClose: () => void }) {
  const { db } = useData()
  // always show the live row, so status changes made here are reflected straight away
  const d = value === 'new' || value === null ? null : db.dream_jar_items.find((x) => x.id === value.id) ?? value
  return (
    <Sheet open={value !== null} onClose={onClose} theme="green" variant="dialog" title={d ? 'Dream' : 'Into the jar'} eyebrow="Dream jar">
      {value !== null && (
        <>
          {d && <DreamJourney d={d} onClose={onClose} />}
          <DreamForm key={d?.id ?? 'new'} d={d} onDone={onClose} />
        </>
      )}
    </Sheet>
  )
}

/** Status, goal and memory links for an existing dream. */
function DreamJourney({ d, onClose }: { d: DreamItem; onClose: () => void }) {
  const { db, update, insert, user, log, board, ownerOf, missing } = useData()
  const has008 = useHas008()
  const { createObjective } = useObjectiveActions()
  const navigate = useNavigate()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  if (!has008) return null
  const st = dreamStatus(d)
  const goal = db.objectives.find((o) => o.dream_id === d.id)
  const goalTheme = goal ? db.boards.find((b) => b.id === goal.board_id)?.theme : null
  const memory = db.memories.find((m) => m.dream_id === d.id)
  const experience = db.bucket_list_items.find((e) => e.dream_id === d.id)
  const futureReady = !missing.has('experience_categories')
  const { dreamToExperience } = useFutureActions()
  const myTheme: Theme = ownerOf('blue')?.id === user?.id ? 'blue' : 'green'

  const setStatus = (s: DreamStatus) => {
    if (s === st) return
    update('dream_jar_items', d.id, s === 'completed' ? { status: s, completed_at: new Date().toISOString(), completed_by: user?.id ?? null } : { status: s, completed_at: null, completed_by: null })
    if (s === 'completed') {
      fireConfetti()
      log('completed', 'dream', `lived a dream: “${d.title}”`, d.id, dreamScope(d))
    }
  }

  const makeGoal = async (theme: Theme) => {
    const b = board(theme)
    if (!b) return
    setBusy(true)
    try {
      const row = await createObjective(b.id, { title: d.title, description: d.description, target_date: d.target_date ?? null, status: 'planned', dream_id: d.id })
      if (!row) return
      if (st === 'saved') update('dream_jar_items', d.id, { status: 'planned' })
      toast.show('It’s a goal now — the dream stays in the jar, linked to it.')
      onClose()
      navigate(`/vision/${theme}?o=${row.id}`)
    } finally {
      setBusy(false)
    }
  }

  const makeMemory = async () => {
    setBusy(true)
    try {
      const date = d.completed_at ? d.completed_at.slice(0, 10) : todayISO()
      // a new text memory linked to the dream; the dream's picture is not shared, so deleting one never removes the other's file
      const row = await insert('memories', { path: null, title: d.title, caption: d.description, memory_date: date, scope: dreamScope(d), tags: [], in_wrapped: false, favorite: false, dream_id: d.id })
      if (row) {
        log('added', 'memory', `saved “${d.title}” as a memory`, row.id, dreamScope(d))
        onClose()
        navigate(`/memories?memory=${row.id}`)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mb-5 space-y-3 rounded-md border border-line bg-card/60 p-3">
      <div role="radiogroup" aria-label="Status" className="grid grid-cols-3 gap-1.5">
        {STATUS.map((s) => (
          <button key={s.v} type="button" role="radio" aria-checked={st === s.v} onClick={() => setStatus(s.v)} className={cx('min-h-[44px] rounded-md border px-2 text-[13px] font-medium transition', st === s.v ? 'border-accent bg-accent/10 text-ink' : 'border-line text-ink-soft hover:border-ink/30')}>
            {s.l}
          </button>
        ))}
      </div>
      {st === 'completed' && d.completed_at && <p className="text-xs text-ink-soft">Lived on {fmtDate(d.completed_at.slice(0, 10), { day: 'numeric', month: 'long', year: 'numeric' })}.</p>}

      {goal ? (
        <Link to={`/vision/${goalTheme ?? 'shared'}?o=${goal.id}`} onClick={onClose} className="flex items-center gap-2 rounded-md px-1 py-1.5 text-sm hover:bg-soft/50">
          <Target size={16} className="shrink-0 text-accent" /> <span className="min-w-0 flex-1">Goal: <b className="font-medium">{goal.title}</b></span> <ArrowRight size={15} />
        </Link>
      ) : (
        st !== 'completed' && (
          <div>
            <p className="mb-1.5 text-xs text-ink-soft">Decided to go for it? Turn it into a goal on…</p>
            <div className="flex flex-wrap gap-1.5">
              {(dreamScope(d) === 'shared' ? (['shared', myTheme] as Theme[]) : ([dreamScope(d), 'shared'] as Theme[])).map((t) => (
                <button key={t} type="button" disabled={busy} className="chip" onClick={() => makeGoal(t)}>
                  <Target size={13} /> {t === 'shared' ? 'Our board' : t === myTheme ? 'My board' : `${ownerOf(t)?.display_name ?? 'Their'}’s board`}
                </button>
              ))}
            </div>
          </div>
        )
      )}

      {futureReady && (experience ? (
        <Link to={`/future/experiences/${experience.id}`} onClick={onClose} className="flex items-center gap-2 rounded-md px-1 py-1.5 text-sm hover:bg-soft/50">
          <Compass size={16} className="shrink-0 text-accent" /> <span className="min-w-0 flex-1">Experience: <b className="font-medium">{experience.title}</b></span> <ArrowRight size={15} />
        </Link>
      ) : st !== 'completed' && (
        <button type="button" className="chip" disabled={busy} onClick={async () => {
          setBusy(true)
          const e = await dreamToExperience(d.id)
          setBusy(false)
          if (e) (toast.show('It’s an experience now — the dream stays in the jar, linked to it.'), onClose(), navigate(`/future/experiences/${e.id}`))
        }}>
          <Compass size={13} /> Plan it as an experience
        </button>
      ))}

      {memory ? (
        <Link to={`/memories?memory=${memory.id}`} onClick={onClose} className="flex items-center gap-2 rounded-md px-1 py-1.5 text-sm hover:bg-soft/50">
          <BookHeart size={16} className="shrink-0 text-accent" /> <span className="min-w-0 flex-1">On the Memory Wall</span> <ArrowRight size={15} />
        </Link>
      ) : (
        st === 'completed' && (
          <button type="button" className="btn-ghost w-full" disabled={busy} onClick={makeMemory}>
            <BookHeart size={16} /> Save it as a memory
          </button>
        )
      )}
    </div>
  )
}

function DreamForm({ d, onDone }: { d: DreamItem | null; onDone: () => void }) {
  const { db, insert, update, removeWithUndo, log } = useData()
  const has008 = useHas008()
  const confirm = useConfirm()
  const [title, setTitle] = useState(d?.title ?? '')
  const [description, setDescription] = useState(d?.description ?? '')
  const [category, setCategory] = useState(d?.category ?? '')
  const [image, setImage] = useState<string | null>(d?.image_path ?? null)
  const [scope, setScope] = useState<Theme>(d ? dreamScope(d) : 'shared')
  const [targetDate, setTargetDate] = useState(d?.target_date ?? '')
  const [busy, setBusy] = useState(false)
  const cats = [...new Set(['Travel', 'Adventures', 'Food', 'Dates', 'Learning', 'At home', 'Someday', ...(db.dream_jar_items.map((x) => x.category).filter(Boolean) as string[])])]

  const save = async () => {
    if (!title.trim()) return
    const row = {
      title: title.trim(),
      description: description.trim() || null,
      category: category.trim() || null,
      image_path: image,
      ...(has008 ? { scope, target_date: targetDate || null } : {}),
    }
    if (d) await update('dream_jar_items', d.id, row)
    else {
      const r = await insert('dream_jar_items', { ...row, ...(has008 ? { status: 'saved' as const } : {}) })
      if (r) log('added', 'dream', `put “${r.title}” in the dream jar`, r.id, has008 ? scope : 'shared')
    }
    onDone()
  }
  return (
    <form className="space-y-4 pt-1" onSubmit={(e) => { e.preventDefault(); save() }}>
      <div>
        <label className="label" htmlFor="dream-title">Dream</label>
        <input id="dream-title" className="field" autoFocus={!d} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Midnight swim" />
      </div>
      <div>
        <label className="label" htmlFor="dream-desc">A few words</label>
        <textarea id="dream-desc" className="field" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="dream-cat">Category</label>
          <input id="dream-cat" className="field" list="dream-cats" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Travel, Food, Learning…" />
          <datalist id="dream-cats">
            {cats.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        {has008 && (
          <div>
            <label className="label" htmlFor="dream-date">Someday by (optional)</label>
            <input id="dream-date" type="date" className="field" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </div>
        )}
      </div>
      {has008 && (
        <div>
          <span className="label">Whose dream</span>
          <ScopeChips value={scope} onChange={setScope} includeAll={false} />
        </div>
      )}
      <div>
        <span className="label">Image (optional)</span>
        <SingleImageField value={image} onChange={setImage} folder="dreams" label="Dream jar" onBusy={setBusy} />
      </div>
      {d && <p className="text-xs text-ink-soft">Added {fmtDate(d.created_at.slice(0, 10), { day: 'numeric', month: 'long', year: 'numeric' })}</p>}
      <div className="flex gap-2 pt-2">
        {d && (
          <button
            type="button"
            className="btn-icon hover:text-burgundy"
            aria-label="Delete dream"
            onClick={async () => {
              const linked = db.objectives.some((o) => o.dream_id === d.id) || db.memories.some((m) => m.dream_id === d.id)
              if (!(await confirm({ title: `Delete “${d.title}”?`, body: linked ? 'Its goal and memory stay where they are — they just won’t point back to this dream.' : undefined, confirm: 'Delete', danger: true }))) return
              removeWithUndo('dream_jar_items', d, { label: 'Dream', files: d.image_path ? [d.image_path] : [] })
              onDone()
            }}
          >
            <Trash2 size={18} />
          </button>
        )}
        <button className="btn-accent flex-1" disabled={busy || !title.trim()}>
          {busy && <Loader2 size={15} className="animate-spin" />} {d ? 'Save' : 'Drop it in the jar'}
        </button>
      </div>
    </form>
  )
}
