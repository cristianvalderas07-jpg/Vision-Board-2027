import { GoalMeter } from '../components/goals/GoalProgress'
import { useMemo, useState } from 'react'
import { Search, SlidersHorizontal, LayoutGrid, List, X, Check, CalendarDays, Pin, StickyNote as NoteIcon, Move, Maximize2, Trash2, EyeOff, Eye } from 'lucide-react'
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, useSortable, rectSortingStrategy, sortableKeyboardCoordinates, arrayMove } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useData } from '../store/data'
import { useObjectiveActions } from '../store/objectives'
import { StoredImage, EmptyState, Avatar, AutoText, useConfirm } from '../components/ui'
import { Lightbox, type LightboxImage } from '../components/Lightbox'
import { useFileDrop, DropOverlay } from '../components/DropZone'
import { useGoalImages } from '../store/imageActions'
import { Stamp, Sticker, ThemeOrnament } from '../components/Illustrations'
import { StatusPill } from '../components/ObjectiveFields'
import { STATUSES, STATUS_LABEL, PRIORITY_LABEL, type Board, type Objective, type ObjectiveImage, type Priority, type Status, type StickyNote, type NoteColor } from '../lib/types'
import { between, cx, fmtDate } from '../lib/utils'

export const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
type Focus = 'all' | 'inspiration' | 'active' | 'paused' | 'completed'
const FOCUS: { v: Focus; l: string }[] = [
  { v: 'all', l: 'Everything' },
  { v: 'inspiration', l: 'Inspiration' },
  { v: 'active', l: 'Active' },
  { v: 'paused', l: 'Paused' },
  { v: 'completed', l: 'Completed' },
]
const matchFocus = (o: Objective, f: Focus) =>
  f === 'all' ||
  (f === 'inspiration' ? o.status === 'dreaming' : f === 'active' ? ['planned', 'in_progress'].includes(o.status) : f === 'paused' ? o.status === 'on_hold' : o.status === 'completed')

const NOTE_BG: Record<NoteColor, string> = { yellow: 'bg-[#FBEFB8]', blue: 'bg-[#D9E6F5]', green: 'bg-[#DDEBCF]', pink: 'bg-[#F6DCD6]' }

export function useImagesByGoal() {
  const { db } = useData()
  return useMemo(() => {
    const m = new Map<string, ObjectiveImage[]>()
    for (const im of [...db.objective_images].sort((a, b) => a.position - b.position)) {
      if (!m.has(im.objective_id)) m.set(im.objective_id, [])
      m.get(im.objective_id)!.push(im)
    }
    return m
  }, [db.objective_images])
}

export function PinView({ board, objectives, onOpen, onAdd }: { board: Board; objectives: Objective[]; onOpen: (id: string) => void; onAdd: () => void }) {
  const { db, insert, update, missing } = useData()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [status, setStatus] = useState<Status | ''>('')
  const [prio, setPrio] = useState<Priority | ''>('')
  const [focus, setFocus] = useState<Focus>('all')
  const [hideDone, setHideDoneState] = useState(() => localStorage.getItem('vb27-hide-done') === '1')
  const [showFilters, setShowFilters] = useState(false)
  const [arranging, setArranging] = useState(false)
  const [viewer, setViewer] = useState<{ images: LightboxImage[]; index: number } | null>(null)
  const [layout, setLayoutState] = useState<'masonry' | 'list'>(() => (localStorage.getItem('vb27-layout') as any) || 'masonry')
  const persist = (k: string, v: string) => {
    try {
      localStorage.setItem(k, v)
    } catch {}
  }
  const setLayout = (l: 'masonry' | 'list') => (setLayoutState(l), persist('vb27-layout', l))
  const setHideDone = (h: boolean) => (setHideDoneState(h), persist('vb27-hide-done', h ? '1' : '0'))

  const cats = db.categories.filter((c) => c.board_id === board.id).sort((a, b) => a.position - b.position)
  const imagesBy = useImagesByGoal()
  const notes = db.sticky_notes.filter((n) => n.board_id === board.id)

  const filtered = objectives.filter((o) => {
    if (cat && o.category_id !== cat) return false
    if (status && o.status !== status) return false
    if (prio && o.priority !== prio) return false
    if (!matchFocus(o, focus)) return false
    if (hideDone && o.status === 'completed' && focus !== 'completed') return false
    if (q) {
      const hay = `${o.title} ${o.description ?? ''} ${o.notes ?? ''} ${cats.find((c) => c.id === o.category_id)?.name ?? ''}`.toLowerCase()
      if (!hay.includes(q.toLowerCase())) return false
    }
    return true
  })
  const narrowed = !!(q || cat || status || prio || focus !== 'all')
  const featured = filtered.filter((o) => o.featured)
  const rest = filtered.filter((o) => !o.featured)
  // sticky notes live in the same order as goals; hidden while searching/filtering
  type Item = { kind: 'goal'; o: Objective; pos: number } | { kind: 'note'; n: StickyNote; pos: number }
  const flow: Item[] = [...rest.map((o) => ({ kind: 'goal' as const, o, pos: o.position })), ...(narrowed ? [] : notes.map((n) => ({ kind: 'note' as const, n, pos: n.position })))].sort((a, b) => a.pos - b.pos)
  const activeFilters = [cat, status, prio].filter(Boolean).length
  const clear = () => {
    setCat('')
    setStatus('')
    setPrio('')
    setFocus('all')
    setQ('')
  }

  const addNote = async () => {
    const max = Math.max(0, ...objectives.map((o) => o.position), ...notes.map((n) => n.position))
    await insert('sticky_notes', { board_id: board.id, text: '', color: (['yellow', 'blue', 'green', 'pink'] as const)[notes.length % 4], position: max + 1 })
  }
  const openImages = (o: Objective, index = 0) => {
    const imgs = imagesBy.get(o.id) ?? []
    setViewer({ images: imgs.map((im) => ({ path: im.path, caption: im.caption, note: im.note, title: o.title, goalId: o.id })), index })
  }

  const card = (o: Objective, i: number) => (
    <PinCard key={o.id} o={o} images={imagesBy.get(o.id) ?? []} category={cats.find((c) => c.id === o.category_id)?.name} onOpen={() => onOpen(o.id)} onImage={(k) => openImages(o, k)} index={i} />
  )

  return (
    <div>
      {/* toolbar */}
      <div className="mb-3 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input className="field rounded-full pl-9" placeholder="Search goals…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search goals" />
        </div>
        <button className={cx('chip relative min-h-[44px] px-3.5', showFilters && 'chip-on')} onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters} aria-label="Filters">
          <SlidersHorizontal size={15} />
          <span className="hidden sm:inline">Filters</span>
          {activeFilters > 0 && <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-stamp text-[10px] text-white">{activeFilters}</span>}
        </button>
        <div className="flex shrink-0 rounded-full border border-line bg-card p-1">
          <button className={cx('rounded-full p-2', layout === 'masonry' ? 'bg-ink text-card' : 'text-ink-soft')} onClick={() => setLayout('masonry')} aria-label="Visual board">
            <LayoutGrid size={16} />
          </button>
          <button className={cx('rounded-full p-2', layout === 'list' ? 'bg-ink text-card' : 'text-ink-soft')} onClick={() => setLayout('list')} aria-label="Compact list">
            <List size={16} />
          </button>
        </div>
      </div>
      <div className="-mx-4 mb-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:px-0">
        {FOCUS.map((f) => (
          <button key={f.v} className={cx('chip shrink-0', focus === f.v && 'chip-on')} onClick={() => setFocus(f.v)}>
            {f.l}
          </button>
        ))}
        <span className="mx-1 h-5 w-px shrink-0 bg-line" />
        <button className={cx('chip shrink-0', hideDone && 'chip-on')} onClick={() => setHideDone(!hideDone)} aria-pressed={hideDone}>
          {hideDone ? <EyeOff size={13} /> : <Eye size={13} />} Hide completed
        </button>
        <button className={cx('chip shrink-0', arranging && 'chip-on')} onClick={() => setArranging((a) => !a)}>
          {arranging ? <Check size={13} /> : <Move size={13} />} {arranging ? 'Done' : 'Arrange'}
        </button>
        {!missing.has('sticky_notes') && (
          <button className="chip shrink-0" onClick={addNote}>
            <NoteIcon size={13} /> Sticky note
          </button>
        )}
      </div>

      {showFilters && (
        <div className="card-paper mb-5 grid animate-rise gap-3 rounded-sm p-4 sm:grid-cols-3">
          <div>
            <label className="label">Category</label>
            <select className="field" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">All categories</option>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Status</label>
            <select className="field" value={status} onChange={(e) => setStatus(e.target.value as Status | '')}>
              <option value="">Any status</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Priority</label>
            <select className="field" value={prio} onChange={(e) => setPrio(e.target.value as Priority | '')}>
              <option value="">Any priority</option>
              {(Object.keys(PRIORITY_LABEL) as Priority[]).map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABEL[p]}
                </option>
              ))}
            </select>
          </div>
          {(activeFilters > 0 || focus !== 'all' || q) && (
            <button className="flex items-center gap-1 text-xs text-ink-soft hover:text-ink sm:col-span-3" onClick={clear}>
              <X size={13} /> Clear all filters
            </button>
          )}
        </div>
      )}

      {arranging ? (
        <ArrangeGrid items={[...objectives.map((o) => ({ id: o.id, pos: o.position, kind: 'goal' as const, o })), ...notes.map((n) => ({ id: n.id, pos: n.position, kind: 'note' as const, n }))].sort((a, b) => a.pos - b.pos)} imagesBy={imagesBy} onMove={(kind, id, pos) => update(kind === 'goal' ? 'objectives' : 'sticky_notes', id, { position: pos })} />
      ) : !objectives.length && !notes.length ? (
        <EmptyState
          art={<ThemeOrnament theme={board.theme} size={64} />}
          title="A blank page, full of possibility"
          body="Pin your first 2027 goal — a place to go, a habit to build, a moment to have."
          action={
            <button className="btn-accent" onClick={onAdd}>
              Add the first goal
            </button>
          }
        />
      ) : !filtered.length && narrowed ? (
        <EmptyState
          title="Nothing matches"
          body="Try a different search or clear the filters."
          action={
            <button className="btn-ghost" onClick={clear}>
              Clear filters
            </button>
          }
        />
      ) : layout === 'masonry' ? (
        <>
          {featured.length > 0 && (
            <section className="mb-6">
              <h3 className="hand mb-2 flex items-center gap-1.5 text-2xl text-stamp">
                <Pin size={16} className="rotate-45" /> pinned to the top
              </h3>
              <div className="masonry">{featured.map(card)}</div>
            </section>
          )}
          <div className="masonry">{flow.map((it, i) => (it.kind === 'goal' ? card(it.o, i) : <NoteCard key={it.n.id} note={it.n} />))}</div>
        </>
      ) : (
        <ul className="card-paper divide-y divide-line/70 rounded-sm">
          {[...featured, ...rest].map((o) => (
            <ListRow key={o.id} o={o} image={imagesBy.get(o.id)?.[0]} category={cats.find((c) => c.id === o.category_id)?.name} onOpen={() => onOpen(o.id)} />
          ))}
        </ul>
      )}
      <Lightbox images={viewer?.images ?? []} index={viewer ? viewer.index : null} onClose={() => setViewer(null)} onOpenGoal={onOpen} />
    </div>
  )
}

// ------------------------------------------------------------------ cards
function PinCard({ o, images, category, onOpen, onImage, index }: { o: Objective; images: ObjectiveImage[]; category?: string; onOpen: () => void; onImage: (i: number) => void; index: number }) {
  const { db } = useData()
  const { toggleFeatured } = useObjectiveActions()
  const goalImages = useGoalImages()
  const drop = useFileDrop({ onFiles: (files) => goalImages.add(o, files) })
  const h = hash(o.id)
  const done = o.status === 'completed'
  const tilt = ['rotate-0', 'rotate-[0.5deg]', '-rotate-[0.4deg]', 'rotate-0'][h % 4]
  const creator = db.profiles.find((p) => p.id === o.created_by)
  const ratio = (im: ObjectiveImage) => Math.min(1.5, Math.max(0.62, (im.height ?? 4) / (im.width ?? 4)))
  const polaroid = images.length === 1 && h % 3 === 1
  const img = (k: number, cls = '', r?: number) => (
    <button type="button" className={cx('group/img relative block w-full overflow-hidden', cls)} onClick={(e) => (e.stopPropagation(), onImage(k))} aria-label="View photo full screen">
      <StoredImage path={images[k].path} ratio={r} className={cx('h-full transition duration-700 group-hover/img:scale-[1.03]', done && 'saturate-[.7]')} />
      {k === 0 && <Maximize2 size={15} className="absolute bottom-2 right-2 rounded-full bg-black/35 p-1 text-white opacity-0 transition group-hover/img:opacity-100" />}
    </button>
  )

  return (
    <article
      {...drop.handlers}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), onOpen())}
      tabIndex={0}
      role="button"
      aria-label={o.title}
      className={cx('group relative cursor-pointer animate-rise outline-none transition duration-300 hover:z-10 hover:-translate-y-1 hover:rotate-0 focus-visible:ring-2 focus-visible:ring-accent', tilt, polaroid ? 'bg-[rgb(var(--polaroid))] p-2.5 pb-1 shadow-polaroid' : 'overflow-hidden rounded-[3px] bg-card shadow-paper hover:shadow-lift')}
      style={{ animationDelay: `${Math.min(index, 12) * 35}ms` }}
    >
      {h % 4 === 0 && <span className="tape -top-3 left-1/2 z-10 -translate-x-1/2 rotate-[-3deg]" />}
      {drop.over && <DropOverlay multiple label={images.length ? 'Drop to add to this goal' : 'Drop to add a photo'} />}
      <button
        type="button"
        onClick={(e) => (e.stopPropagation(), toggleFeatured(o))}
        aria-label={o.featured ? 'Unpin from top' : 'Pin to top'}
        aria-pressed={o.featured}
        className={cx('absolute left-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full transition', o.featured ? 'bg-stamp text-white shadow' : 'bg-card/85 text-ink-soft opacity-0 backdrop-blur-sm group-hover:opacity-100 max-md:opacity-0 focus:opacity-100')}
      >
        <Pin size={15} className="rotate-45" />
      </button>

      {images.length === 1 && img(0, '', ratio(images[0]))}
      {images.length === 2 && (
        <div className="grid grid-cols-2 gap-[3px]">
          {img(0, '', 1.35)}
          {img(1, '', 1.35)}
        </div>
      )}
      {images.length >= 3 && (
        <div className="grid grid-cols-3 grid-rows-2 gap-[3px]" style={{ aspectRatio: '1 / .82' }}>
          {img(0, 'col-span-2 row-span-2 h-full')}
          {img(1, 'h-full')}
          <div className="relative h-full">
            {img(2, 'h-full')}
            {images.length > 3 && <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40 text-sm font-medium text-white">+{images.length - 3}</div>}
          </div>
        </div>
      )}
      {images.length === 0 && (
        <div className="relative flex flex-col justify-end overflow-hidden bg-soft/60 p-4" style={{ aspectRatio: `1 / ${[0.62, 0.8, 0.95, 0.7][h % 4]}` }}>
          <div className="dot-grid absolute inset-0 opacity-60" />
          {o.sticker ? <Sticker name={o.sticker} size={44} className="absolute right-4 top-4 text-accent/70" /> : <ThemeOrnament theme={db.boards.find((b) => b.id === o.board_id)?.theme ?? 'shared'} size={40} className="absolute right-4 top-4 text-accent/60" />}
          <p className="hand relative text-[29px] leading-[0.95] text-ink/85">{o.title}</p>
        </div>
      )}

      {done && (
        <div className="pointer-events-none absolute right-2.5 top-2.5 text-stamp">
          <div className="rounded-full bg-card/85 p-0.5 backdrop-blur-sm">
            <Stamp size={54} />
          </div>
        </div>
      )}

      <div className={cx(polaroid ? 'px-1 pb-2 pt-2' : 'p-4 pt-3')}>
        {polaroid ? (
          <p className="hand text-center text-[24px] leading-tight text-[#3a332c]">{images[0].caption || o.title}</p>
        ) : (
          <>
            {category && <div className="mb-1 text-[10.5px] font-medium tracking-wide text-accent">{category}</div>}
            {images.length > 0 && <h3 className={cx('h-display text-[19px] leading-snug', done && 'text-ink-soft')}>{o.title}</h3>}
            {o.description && <p className="mt-1.5 line-clamp-3 text-[13px] leading-relaxed text-ink-soft">{o.description}</p>}
            {o.notes && <p className="hand mt-2 line-clamp-2 text-[19px] leading-tight text-accent2">{o.notes}</p>}
            <GoalMeter o={o} className="mt-3" />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <StatusPill status={o.status} />
              {o.target_date && (
                <span className="inline-flex items-center gap-1 text-[11px] text-ink-soft">
                  <CalendarDays size={12} /> {fmtDate(o.target_date, { day: 'numeric', month: 'short' })}
                </span>
              )}
              {o.priority && <PriorityMark p={o.priority} />}
              {creator && (
                <span className="ml-auto">
                  <Avatar name={creator.display_name} theme={creator.theme} size={20} />
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </article>
  )
}

function PriorityMark({ p }: { p: Priority }) {
  const bars = p === 'high' ? 3 : p === 'medium' ? 2 : 1
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-ink-soft" title={`${PRIORITY_LABEL[p]} priority`}>
      <span className="flex items-end gap-[2px]" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className={cx('w-[3px] rounded-sm', i <= bars ? (p === 'high' ? 'bg-stamp' : 'bg-accent') : 'bg-ink/15')} style={{ height: 4 + i * 3 }} />
        ))}
      </span>
      <span className="sr-only sm:not-sr-only">{PRIORITY_LABEL[p]}</span>
    </span>
  )
}

function NoteCard({ note }: { note: StickyNote }) {
  const { update, removeWithUndo } = useData()
  const confirm = useConfirm()
  const h = hash(note.id)
  return (
    <div className={cx('note-paper group relative p-4 pb-3 shadow-paper', NOTE_BG[note.color])} style={{ transform: `rotate(${[-2, 1.5, -1, 2.2][h % 4]}deg)` }}>
      <span className="absolute -top-2 left-1/2 h-4 w-12 -translate-x-1/2 rotate-[-2deg] bg-white/50" />
      <AutoText value={note.text} onSave={(v) => update('sticky_notes', note.id, { text: v })} multiline rows={3} placeholder="Write a note…" className="hand min-h-[84px] w-full resize-none bg-transparent text-[23px] leading-[1.05] text-[#3a332c] outline-none placeholder:text-[#3a332c]/40" ariaLabel="Sticky note" />
      <div className="mt-1 flex items-center gap-1.5 opacity-70 transition group-focus-within:opacity-100 group-hover:opacity-100">
        {(['yellow', 'blue', 'green', 'pink'] as NoteColor[]).map((c) => (
          <button key={c} aria-label={`${c} note`} onClick={() => update('sticky_notes', note.id, { color: c })} className={cx('h-6 w-6 rounded-full border border-black/15', NOTE_BG[c], note.color === c && 'ring-2 ring-black/30')} />
        ))}
        <button
          className="ml-auto flex h-8 w-8 items-center justify-center rounded-full text-[#3a332c]/70 hover:bg-black/5"
          aria-label="Delete note"
          onClick={async () => (await confirm({ title: 'Delete this note?', confirm: 'Delete', danger: true })) && removeWithUndo('sticky_notes', note, { label: 'Note' })}
        >
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  )
}

function ListRow({ o, image, category, onOpen }: { o: Objective; image?: ObjectiveImage; category?: string; onOpen: () => void }) {
  const { toggleComplete } = useObjectiveActions()
  const done = o.status === 'completed'
  return (
    <li className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
      <button
        onClick={() => toggleComplete(o)}
        aria-label={done ? 'Mark as not done' : 'Mark as completed'}
        className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px] transition', done ? 'border-accent bg-accent text-white' : 'border-ink/30 hover:border-accent')}
      >
        {done && <Check size={15} strokeWidth={2.5} />}
      </button>
      <button onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        {image ? (
          <StoredImage path={image.path} className="h-11 w-11 shrink-0 rounded-sm" />
        ) : (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm bg-soft text-accent">
            <Sticker name={o.sticker ?? 'sparkles'} size={18} />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className={cx('flex items-center gap-1.5 truncate font-serif text-[16px]', done && 'text-ink-soft line-through decoration-ink/30')}>
            {o.featured && <Pin size={12} className="shrink-0 rotate-45 text-stamp" />}
            {o.title}
          </span>
          <span className="block truncate text-[11.5px] text-ink-soft">
            {[category, o.target_date && `by ${fmtDate(o.target_date, { day: 'numeric', month: 'short' })}`, o.priority && `${PRIORITY_LABEL[o.priority]} priority`].filter(Boolean).join(' · ')}
          </span>
          <GoalMeter o={o} className="mt-1.5 max-w-[260px]" />
        </span>
        <StatusPill status={o.status} className="hidden shrink-0 sm:inline-flex" />
      </button>
    </li>
  )
}

// ------------------------------------------------------------------ drag & drop arrange
type ArrangeItem = { id: string; pos: number; kind: 'goal'; o: Objective } | { id: string; pos: number; kind: 'note'; n: StickyNote }

function ArrangeGrid({ items, imagesBy, onMove }: { items: ArrangeItem[]; imagesBy: Map<string, ObjectiveImage[]>; onMove: (kind: 'goal' | 'note', id: string, pos: number) => void }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    const from = items.findIndex((x) => x.id === e.active.id)
    const to = items.findIndex((x) => x.id === e.over!.id)
    const next = arrayMove(items, from, to)
    onMove(items[from].kind, String(e.active.id), between(next[to - 1]?.pos, next[to + 1]?.pos))
  }
  return (
    <div>
      <p className="mb-3 text-center text-xs text-ink-soft">Drag to reorder the board (press and hold on a phone). Pinned goals always stay at the top.</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={items.map((i) => i.id)} strategy={rectSortingStrategy}>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {items.map((it) => (
              <SortableTile key={it.id} it={it} path={it.kind === 'goal' ? imagesBy.get(it.o.id)?.[0]?.path : undefined} />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  )
}

function SortableTile({ it, path }: { it: ArrangeItem; path?: string }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: it.id })
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      style={{ transform: CSS.Transform.toString(transform), transition, touchAction: 'none' }}
      className={cx('relative flex aspect-[4/5] cursor-grab flex-col justify-end overflow-hidden p-2 shadow-paper active:cursor-grabbing', it.kind === 'note' ? NOTE_BG[it.n.color] : 'bg-card', isDragging && 'z-20 scale-105 shadow-lift')}
    >
      {path && (
        <div className="absolute inset-0">
          <StoredImage path={path} className="h-full w-full" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
        </div>
      )}
      {it.kind === 'goal' && it.o.featured && <Pin size={13} className="absolute left-1.5 top-1.5 rotate-45 text-stamp" />}
      <span className={cx('relative line-clamp-3 text-[11.5px] leading-tight', it.kind === 'note' ? 'hand text-[17px] text-[#3a332c]' : path ? 'font-serif text-white' : 'font-serif')}>{it.kind === 'goal' ? it.o.title : it.n.text || 'Sticky note'}</span>
    </div>
  )
}

// ------------------------------------------------------------------ moodboard mode
export function MoodboardView({ objectives, onOpen }: { objectives: Objective[]; onOpen: (id: string) => void }) {
  const imagesBy = useImagesByGoal()
  const [hideDone, setHideDone] = useState(false)
  const [index, setIndex] = useState<number | null>(null)
  const ordered = [...objectives.filter((o) => o.featured), ...objectives.filter((o) => !o.featured)].filter((o) => !hideDone || o.status !== 'completed')
  const all: (LightboxImage & { w: number; h: number; done: boolean })[] = ordered.flatMap((o) =>
    (imagesBy.get(o.id) ?? []).map((im) => ({ path: im.path, caption: im.caption, note: im.note, title: o.title, goalId: o.id, w: im.width ?? 4, h: im.height ?? 4, done: o.status === 'completed' })),
  )
  if (!all.length)
    return <EmptyState title="The moodboard is waiting for photos" body="Add inspiration images to your goals and they’ll gather here as one big visual wall." />
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <button className={cx('chip', hideDone && 'chip-on')} onClick={() => setHideDone((h) => !h)}>
          {hideDone ? <EyeOff size={13} /> : <Eye size={13} />} Hide completed
        </button>
      </div>
      <div className="[column-gap:6px] [columns:2_140px] sm:[columns:3_200px] lg:[columns:5_200px]">
        {all.map((im, i) => (
          <MoodTile key={im.path + i} im={im} goal={ordered.find((o) => o.id === im.goalId)!} onClick={() => setIndex(i)} />
        ))}
      </div>
      <Lightbox images={all} index={index} onClose={() => setIndex(null)} onOpenGoal={onOpen} />
    </div>
  )
}

function MoodTile({ im, goal, onClick }: { im: LightboxImage & { w: number; h: number; done: boolean }; goal: Objective; onClick: () => void }) {
  const goalImages = useGoalImages()
  const drop = useFileDrop({ onFiles: (files) => goalImages.add(goal, files) })
  return (
    <button {...drop.handlers} onClick={onClick} className="group relative mb-[6px] block w-full break-inside-avoid overflow-hidden" aria-label={`${im.title} — view photo`}>
      <StoredImage path={im.path} ratio={Math.min(1.6, Math.max(0.6, im.h / im.w))} className={cx('transition duration-700 group-hover:scale-[1.04]', im.done && 'saturate-[.75]')} />
      <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-2.5 pt-8 text-left font-serif text-sm text-white opacity-0 transition group-hover:opacity-100">{im.title}</span>
      {drop.over && <DropOverlay multiple compact label={`Add to “${goal.title}”`} />}
    </button>
  )
}
