import { useEffect, useMemo, useState } from 'react'
import { Plus, Check, Settings2, PencilRuler, X, Search, Trash2, Grid3x3, Sparkles } from 'lucide-react'
import { DndContext, PointerSensor, TouchSensor, KeyboardSensor, useSensor, useSensors, useDraggable, useDroppable, type DragEndEvent } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { useData } from '../store/data'
import { useToast } from '../store/toast'
import { StoredImage, Sheet, EmptyState, useConfirm } from '../components/ui'
import { Stamp, Sticker, ThemeOrnament } from '../components/Illustrations'
import { BadgeArt } from '../components/BadgeArt'
import { NewObjective } from '../components/NewObjective'
import { useFileDrop, DropOverlay } from '../components/DropZone'
import { useGoalImages } from '../store/imageActions'
import { cardState, boardCards, centerSlot, emptySlots, type CardState } from '../lib/bingo'
import { cx } from '../lib/utils'
import type { Board, BingoCard, Objective } from '../lib/types'

export function BingoView({ board, objectives, onOpen }: { board: Board; objectives: Objective[]; onOpen: (id: string) => void }) {
  const { db, missing } = useData()
  const cards = boardCards(db, board.id)
  const storeKey = `vb27-card-${board.id}`
  const [activeId, setActiveId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(storeKey)
    } catch {
      return null
    }
  })
  const [creating, setCreating] = useState(false)
  const active = cards.find((c) => c.id === activeId) ?? cards[0]
  useEffect(() => {
    try {
      if (active) localStorage.setItem(storeKey, active.id)
    } catch {}
  }, [active, storeKey])

  if (missing.has('bingo_cards'))
    return <EmptyState title="One small database step" body="Multiple bingo cards need migration 004_phase2.sql. Run it in Supabase → SQL Editor (it keeps your current bingo), then reload." />

  return (
    <div>
      {/* card tabs */}
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:flex-wrap sm:px-0">
        {cards.map((c) => {
          const st = cardState(db, c)
          return (
            <button key={c.id} onClick={() => setActiveId(c.id)} className={cx('chip min-h-[42px] shrink-0 px-4', c.id === active?.id && 'chip-on')}>
              {st.lines.length > 0 && <Sparkles size={13} className={c.id === active?.id ? 'text-sunflower' : 'text-stamp'} />}
              {c.title}
              <span className="tabular-nums opacity-60">
                {st.doneCount}/{st.total}
              </span>
            </button>
          )
        })}
        <button className="chip min-h-[42px] shrink-0 border-dashed px-4" onClick={() => setCreating(true)}>
          <Plus size={14} /> New card
        </button>
      </div>

      {active ? (
        <CardView key={active.id} card={active} board={board} objectives={objectives} onOpen={onOpen} />
      ) : (
        <EmptyState
          art={<ThemeOrnament theme={board.theme} size={56} />}
          title="No bingo cards yet"
          body="Make a card, choose which goals go on it, and see the lines fill up through the year."
          action={
            <button className="btn-accent" onClick={() => setCreating(true)}>
              Create a bingo card
            </button>
          }
        />
      )}
      <CardSheet board={board} open={creating} onClose={() => setCreating(false)} onCreated={setActiveId} />
    </div>
  )
}

// ------------------------------------------------------------------ one card
function CardView({ card, board, objectives, onOpen }: { card: BingoCard; board: Board; objectives: Objective[]; onOpen: (id: string) => void }) {
  const { db, insert, update, removeWithUndo, log } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const [editing, setEditing] = useState(false)
  const [settings, setSettings] = useState(false)
  const [pickSlot, setPickSlot] = useState<number | null>(null)
  const st = cardState(db, card)
  const n = st.n
  const lineCells = new Set(st.lines.flat())
  const items = db.bingo_card_items.filter((i) => i.card_id === card.id)
  const onCardIds = new Set(st.cells.filter(Boolean).map((o) => o!.id))
  const unassigned = objectives.filter((o) => !onCardIds.has(o.id))

  const firstImage = (o: Objective) => db.objective_images.filter((i) => i.objective_id === o.id).sort((a, b) => a.position - b.position)[0]

  const place = async (o: Objective, slot?: number) => {
    const target = slot ?? emptySlots(st)[0]
    if (target === undefined) return toast.show('This card is full — remove a square first, or make the grid bigger.')
    const existing = items.find((i) => i.objective_id === o.id)
    if (existing) await update('bingo_card_items', existing.id, { slot: target })
    else await insert('bingo_card_items', { card_id: card.id, objective_id: o.id, slot: target })
    log('bingo', 'bingo', `put “${o.title}” on ${card.title}`, card.id, board.theme)
  }
  const takeOff = (o: Objective) => {
    const it = items.find((i) => i.objective_id === o.id)
    if (it) removeWithUndo('bingo_card_items', it, { message: `“${o.title}” taken off ${card.title}` })
  }
  const move = (fromSlot: number, toSlot: number) => {
    if (fromSlot === toSlot || toSlot === st.free) return
    const a = items.find((i) => i.slot === fromSlot && st.cells[fromSlot]?.id === i.objective_id)
    const b = items.find((i) => i.slot === toSlot && st.cells[toSlot]?.id === i.objective_id)
    if (!a) return
    update('bingo_card_items', a.id, { slot: toSlot })
    if (b) update('bingo_card_items', b.id, { slot: fromSlot })
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  )
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over) return
    move(Number(String(e.active.id).split(':')[1]), Number(String(e.over.id).split(':')[1]))
  }

  const grid = (
    <div className="grid gap-1.5 sm:gap-2.5" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
      {st.cells.map((o, i) => {
        if (i === st.free) return <FreeSquare key="free" label={card.center_label} n={n} theme={board.theme} />
        if (editing)
          return (
            <Slot key={i} slot={i}>
              {o ? (
                <DragSquare slot={i} o={o} n={n} imagePath={firstImage(o)?.path} onRemove={() => takeOff(o)} />
              ) : (
                <EmptySquare n={n} onClick={() => setPickSlot(i)} />
              )}
            </Slot>
          )
        return o ? (
          <Square key={o.id} o={o} n={n} inLine={lineCells.has(i)} imagePath={firstImage(o)?.path} onClick={() => onOpen(o.id)} />
        ) : (
          <EmptySquare key={`e${i}`} n={n} onClick={() => setPickSlot(i)} />
        )
      })}
    </div>
  )

  return (
    <div>
      {/* toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button className={cx('chip min-h-[42px] px-4', editing && 'chip-on')} onClick={() => setEditing((e) => !e)}>
          {editing ? <Check size={14} /> : <PencilRuler size={14} />} {editing ? 'Done' : 'Choose & arrange'}
        </button>
        <button className="btn-icon" aria-label="Card settings" onClick={() => setSettings(true)}>
          <Settings2 size={18} />
        </button>
        <div className="ml-auto flex items-center gap-1" aria-label="Card achievements">
          {(
            [
              ['line', st.lines.length > 0, 'A line'],
              ['half', st.half, 'Half way'],
              ['house', st.full, 'Full house'],
            ] as const
          ).map(([art, on, t]) => (
            <span key={art} title={`${t}${on ? ' — unlocked' : ''}`}>
              <BadgeArt art={art} unlocked={on} size={30} />
            </span>
          ))}
        </div>
      </div>

      {/* the card */}
      <div className="relative mx-auto max-w-[720px] bg-card p-2.5 shadow-lift sm:p-5" style={{ border: '1px solid rgb(var(--line))' }}>
        <div className="paper-grain pointer-events-none absolute inset-0" />
        <div className="relative mb-3 flex items-center justify-between gap-2 border-b border-dashed border-line pb-2.5 sm:mb-4 sm:pb-3">
          <span className="text-accent">
            <ThemeOrnament theme={board.theme} size={24} />
          </span>
          <div className="min-w-0 text-center">
            <div className="text-[9px] font-semibold uppercase tracking-[0.5em] text-ink-soft sm:text-[10px]">Bingo</div>
            <div className="h-display truncate text-lg leading-tight sm:text-2xl">{card.title}</div>
          </div>
          <div className="hand text-xl text-stamp sm:text-2xl">2027</div>
        </div>
        <div className="relative">
          {editing ? (
            <DndContext sensors={sensors} onDragEnd={onDragEnd}>
              {grid}
            </DndContext>
          ) : (
            grid
          )}
        </div>
        <div className="relative mt-3 flex items-center justify-between text-[11px] text-ink-soft">
          <span className="tabular-nums">
            {st.doneCount}/{st.total} squares
          </span>
          {st.lines.length > 0 ? (
            <span className="hand text-xl text-stamp">
              {st.lines.length} bingo{st.lines.length > 1 ? 's' : ''}!
            </span>
          ) : (
            <span>
              {n}×{n}
              {st.free >= 0 ? ' · free centre' : ''}
            </span>
          )}
        </div>
      </div>
      {editing && <p className="mt-3 text-center text-xs text-ink-soft">Drag a square onto another to swap them. Tap × to take a goal off this card — the goal itself is kept.</p>}

      {/* not on this card */}
      <section className="mx-auto mt-8 max-w-[720px]">
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="h-display text-xl">Not on this card</h3>
          <span className="text-xs text-ink-soft">{unassigned.length} goal{unassigned.length === 1 ? '' : 's'}</span>
        </div>
        {unassigned.length ? (
          <ul className="flex flex-wrap gap-2">
            {unassigned.map((o) => (
              <li key={o.id} className="flex items-center overflow-hidden rounded-full border border-line bg-card text-[13px]">
                <button className="flex min-h-[40px] items-center gap-2 py-1 pl-1.5 pr-3 hover:text-accent" onClick={() => onOpen(o.id)}>
                  <Thumb o={o} path={firstImage(o)?.path} />
                  <span className={cx('max-w-[180px] truncate', o.status === 'completed' && 'text-ink-soft line-through')}>{o.title}</span>
                </button>
                <button className="flex min-h-[40px] items-center border-l border-line px-3 text-accent hover:bg-accent/10" aria-label={`Add ${o.title} to the card`} onClick={() => place(o)}>
                  <Plus size={15} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hand text-xl text-ink-soft">Every goal on this board is on the card.</p>
        )}
      </section>

      <SlotPicker
        open={pickSlot !== null}
        onClose={() => setPickSlot(null)}
        board={board}
        options={unassigned}
        onPick={async (o) => {
          await place(o, pickSlot ?? undefined)
          setPickSlot(null)
        }}
        onCreated={async (id) => {
          const slot = pickSlot
          setPickSlot(null)
          if (slot !== null) {
            await insert('bingo_card_items', { card_id: card.id, objective_id: id, slot })
          }
        }}
      />
      <CardSheet board={board} card={card} state={st} open={settings} onClose={() => setSettings(false)} confirmFn={confirm} />
    </div>
  )
}

function Thumb({ o, path }: { o: Objective; path?: string }) {
  return path ? (
    <StoredImage path={path} className="h-7 w-7 shrink-0 rounded-full" />
  ) : (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-soft text-accent">
      <Sticker name={o.sticker ?? 'sparkles'} size={14} />
    </span>
  )
}

// ------------------------------------------------------------------ squares
const titleSize = (n: number) => (n === 3 ? 'text-[14px] sm:text-lg' : n === 4 ? 'text-[11.5px] sm:text-[15px]' : 'text-[9.5px] sm:text-[13px]')

function SquareFace({ o, n, imagePath, inLine }: { o: Objective; n: number; imagePath?: string; inLine?: boolean }) {
  const done = o.status === 'completed'
  const inset = n === 3 && !!imagePath
  return (
    <>
      {imagePath && !inset && (
        <>
          <div className={cx('absolute inset-0 transition duration-700', done && 'opacity-55 saturate-[.6]')}>
            <StoredImage path={imagePath} className="h-full w-full" />
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        </>
      )}
      {!imagePath && <div className={cx('dot-grid absolute inset-0 transition', done ? 'bg-soft/80 opacity-100' : 'opacity-40')} />}
      {inset && (
        <div className={cx('relative mb-1.5 aspect-[4/3] w-full overflow-hidden bg-white p-1 shadow-sm', done && 'opacity-60 saturate-[.6]')}>
          <StoredImage path={imagePath} className="h-full w-full" />
        </div>
      )}
      {o.sticker && !inset && (
        <Sticker name={o.sticker} size={n === 5 ? 13 : n === 4 ? 16 : 20} className={cx('absolute left-1.5 top-1.5 sm:left-2 sm:top-2', imagePath ? 'text-white drop-shadow' : 'text-accent/80')} />
      )}
      {o.status === 'in_progress' && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-sunflower ring-2 ring-card sm:right-2 sm:top-2" title="In progress" />}
      <div
        className={cx(
          'relative mt-auto line-clamp-3 font-serif font-medium leading-[1.15]',
          titleSize(n),
          imagePath && !inset ? 'text-white [text-shadow:0_1px_2px_rgba(0,0,0,.45)]' : done ? 'text-ink-soft' : 'text-ink',
        )}
      >
        {o.title}
      </div>
      {done && (
        <div className={cx('pointer-events-none absolute -right-1 -top-1 sm:right-0.5 sm:top-0.5', imagePath && !inset ? 'text-white' : 'text-stamp')}>
          <div className="animate-stamp">
            <Stamp size={n === 3 ? 60 : n === 4 ? 42 : 30} />
          </div>
        </div>
      )}
      {inLine && <div className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-stamp/60" />}
    </>
  )
}

function Square({ o, n, imagePath, inLine, onClick }: { o: Objective; n: number; imagePath?: string; inLine: boolean; onClick: () => void }) {
  const done = o.status === 'completed'
  const goalImages = useGoalImages()
  // dropping a photo on a square gives that goal an image (it becomes the square's picture if it's the first)
  const drop = useFileDrop({ onFiles: (files) => goalImages.add(o, files) })
  return (
    <button
      {...drop.handlers}
      onClick={onClick}
      className={cx(
        'group relative flex aspect-square flex-col overflow-hidden p-1.5 text-left transition duration-200 hover:z-10 hover:-translate-y-0.5 hover:shadow-paper active:scale-[.98] sm:p-2.5',
        done ? 'border border-stamp/25 bg-soft/50' : 'border border-line/80 bg-card',
      )}
      aria-label={`${o.title}${done ? ' — completed' : ''}. Open goal`}
    >
      <SquareFace o={o} n={n} imagePath={imagePath} inLine={inLine} />
      {drop.over && <DropOverlay multiple compact label={n === 5 ? 'Add' : imagePath ? 'Add photo' : 'Drop photo'} />}
    </button>
  )
}

function EmptySquare({ n, onClick }: { n: number; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex aspect-square flex-col items-center justify-center gap-1 border border-dashed border-line text-ink-soft/70 transition hover:border-accent hover:bg-accent/5 hover:text-accent" aria-label="Choose a goal for this square">
      <Plus size={n === 5 ? 15 : 19} strokeWidth={1.5} />
      {n < 5 && <span className="hand text-[15px] leading-none sm:text-base">choose a goal</span>}
    </button>
  )
}

function FreeSquare({ label, n, theme }: { label: string | null; n: number; theme: string }) {
  return (
    <div className="relative flex aspect-square flex-col items-center justify-center overflow-hidden border border-stamp/30 bg-stamp/[.07] text-center text-stamp" aria-label="Free centre square">
      <ThemeOrnament theme={theme} size={n === 5 ? 18 : 24} className="opacity-80" />
      <div className="mt-1 px-1 font-serif text-[9px] font-semibold uppercase leading-tight tracking-[0.18em] sm:text-[11px]">{label || 'Free'}</div>
      <div className="hand text-[13px] leading-none sm:text-base">2027</div>
    </div>
  )
}

function Slot({ slot, children }: { slot: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot:${slot}` })
  return (
    <div ref={setNodeRef} className={cx('relative transition', isOver && 'scale-[1.03] ring-2 ring-accent')}>
      {children}
    </div>
  )
}

function DragSquare({ slot, o, n, imagePath, onRemove }: { slot: number; o: Objective; n: number; imagePath?: string; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `item:${slot}` })
  return (
    <div className="relative">
      <div
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        style={{ transform: CSS.Translate.toString(transform), touchAction: 'none' }}
        className={cx('relative flex aspect-square cursor-grab flex-col overflow-hidden border border-line/80 bg-card p-1.5 active:cursor-grabbing sm:p-2.5', isDragging && 'z-30 scale-105 opacity-90 shadow-lift')}
      >
        <SquareFace o={o} n={n} imagePath={imagePath} />
      </div>
      <button onClick={onRemove} aria-label={`Take ${o.title} off the card`} className="absolute -right-1.5 -top-1.5 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-ink text-card shadow-paper">
        <X size={14} />
      </button>
    </div>
  )
}

// ------------------------------------------------------------------ pick a goal for a square
function SlotPicker({ open, onClose, board, options, onPick, onCreated }: { open: boolean; onClose: () => void; board: Board; options: Objective[]; onPick: (o: Objective) => void; onCreated: (id: string) => void }) {
  const { db } = useData()
  const [q, setQ] = useState('')
  const [newOpen, setNewOpen] = useState(false)
  const list = options.filter((o) => o.title.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <Sheet open={open && !newOpen} onClose={onClose} theme={board.theme} eyebrow="Fill this square" title="Choose a goal" variant="dialog">
        <div className="relative mb-3">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input className="field pl-9" placeholder="Search this board’s goals…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button className="btn-accent mb-3 w-full" onClick={() => setNewOpen(true)}>
          <Plus size={16} /> Create a new goal for this square
        </button>
        <ul className="divide-y divide-line/70">
          {list.map((o) => {
            const img = db.objective_images.filter((i) => i.objective_id === o.id).sort((a, b) => a.position - b.position)[0]
            return (
              <li key={o.id}>
                <button className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left hover:text-accent" onClick={() => onPick(o)}>
                  <Thumb o={o} path={img?.path} />
                  <span className="flex-1 font-serif text-[16px]">{o.title}</span>
                  {o.status === 'completed' && <Check size={15} className="text-accent" />}
                </button>
              </li>
            )
          })}
          {!list.length && <li className="py-6 text-center text-sm text-ink-soft">{options.length ? 'No matches.' : 'Every goal is already on this card.'}</li>}
        </ul>
      </Sheet>
      <NewObjective
        board={board}
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={(id) => {
          setNewOpen(false)
          onCreated(id)
        }}
      />
    </>
  )
}

// ------------------------------------------------------------------ create / edit a card
function CardSheet({
  board, card, state, open, onClose, onCreated, confirmFn,
}: {
  board: Board
  card?: BingoCard
  state?: CardState
  open: boolean
  onClose: () => void
  onCreated?: (id: string) => void
  confirmFn?: ReturnType<typeof useConfirm>
}) {
  return (
    <Sheet open={open} onClose={onClose} theme={board.theme} eyebrow={card ? 'Card settings' : 'New bingo card'} title={card ? card.title : 'A new bingo card'} variant="dialog">
      {open && <CardForm board={board} card={card} state={state} onDone={onClose} onCreated={onCreated} confirmFn={confirmFn} />}
    </Sheet>
  )
}

function CardForm({ board, card, state, onDone, onCreated, confirmFn }: { board: Board; card?: BingoCard; state?: CardState; onDone: () => void; onCreated?: (id: string) => void; confirmFn?: ReturnType<typeof useConfirm> }) {
  const { db, insert, update, removeWithUndo, log } = useData()
  const confirm = useConfirm()
  const ask = confirmFn ?? confirm
  const [title, setTitle] = useState(card?.title ?? '')
  const [size, setSize] = useState<3 | 4 | 5>(card?.grid_size ?? 4)
  const [free, setFree] = useState(card?.free_center ?? false)
  const [label, setLabel] = useState(card?.center_label ?? '')
  const [fill, setFill] = useState<'empty' | 'all' | string>('empty')
  const cats = db.categories.filter((c) => c.board_id === board.id)
  const items = card ? db.bingo_card_items.filter((i) => i.card_id === card.id) : []
  const suggestions = board.theme === 'blue' ? ['Fitness Bingo', 'Football & Lifestyle Bingo'] : board.theme === 'green' ? ['Education & Growth Bingo', 'Personal Experiences Bingo'] : ['Travel Bingo', 'Our First Home Bingo']

  /** Remap squares when the grid size or the free centre changes, keeping rows/columns where possible. */
  const plan = useMemo(() => {
    if (!card || !state) return null
    const oldN = card.grid_size
    const freeSlot = size === 5 && free ? centerSlot(5) : -1
    const taken = new Set<number>()
    const moves: { id: string; slot: number }[] = []
    const overflow: string[] = []
    const ordered = items.filter((i) => i.slot < oldN * oldN).sort((a, b) => a.slot - b.slot)
    const rest: typeof ordered = []
    for (const it of ordered) {
      const r = Math.floor(it.slot / oldN)
      const c = it.slot % oldN
      const s = r * size + c
      if (r < size && c < size && s !== freeSlot && !taken.has(s)) {
        taken.add(s)
        if (s !== it.slot) moves.push({ id: it.id, slot: s })
      } else rest.push(it)
    }
    for (const it of rest) {
      let s = -1
      for (let k = 0; k < size * size; k++) if (k !== freeSlot && !taken.has(k)) ((s = k), (k = 99))
      if (s >= 0) {
        taken.add(s)
        moves.push({ id: it.id, slot: s })
      } else overflow.push(it.id)
    }
    return { moves, overflow }
  }, [card, state, size, free, items])

  const save = async () => {
    const t = title.trim() || suggestions[0]
    if (card) {
      if (plan?.overflow.length) {
        const ok = await ask({ title: `${plan.overflow.length} goal${plan.overflow.length > 1 ? 's' : ''} won’t fit`, body: 'They’ll be taken off this card (the goals themselves are kept and can be added back).', confirm: 'Continue' })
        if (!ok) return
      }
      for (const m of plan?.moves ?? []) await update('bingo_card_items', m.id, { slot: m.slot })
      for (const id of plan?.overflow ?? []) {
        const it = items.find((i) => i.id === id)
        if (it) await removeWithUndo('bingo_card_items', it, { label: 'Square' })
      }
      await update('bingo_cards', card.id, { title: t, grid_size: size, free_center: size === 5 && free, center_label: label.trim() || null })
    } else {
      const last = db.bingo_cards.filter((c) => c.board_id === board.id).sort((a, b) => a.position - b.position).at(-1)
      const row = await insert('bingo_cards', { board_id: board.id, title: t, grid_size: size, free_center: size === 5 && free, center_label: label.trim() || null, position: (last?.position ?? 0) + 1 })
      if (row) {
        if (fill !== 'empty') {
          const freeSlot = size === 5 && free ? 12 : -1
          const pool = db.objectives.filter((o) => o.board_id === board.id && (fill === 'all' || o.category_id === fill)).sort((a, b) => a.position - b.position)
          let slot = 0
          for (const o of pool) {
            if (slot === freeSlot) slot++
            if (slot >= size * size) break
            await insert('bingo_card_items', { card_id: row.id, objective_id: o.id, slot: slot++ })
          }
        }
        log('bingo', 'bingo', `created a new bingo card: “${t}”`, row.id, board.theme)
        onCreated?.(row.id)
      }
    }
    onDone()
  }

  return (
    <form className="space-y-5 pt-1" onSubmit={(e) => { e.preventDefault(); save() }}>
      <div>
        <label className="label">Name</label>
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={suggestions[0]} autoFocus={!card} />
        {!card && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button type="button" key={s} className="chip" onClick={() => setTitle(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
      <div>
        <span className="label">Grid size</span>
        <div className="flex gap-1.5">
          {([3, 4, 5] as const).map((s) => (
            <button type="button" key={s} className={cx('chip min-h-[42px] flex-1 justify-center', size === s && 'chip-on')} onClick={() => setSize(s)}>
              <Grid3x3 size={14} /> {s}×{s}
            </button>
          ))}
        </div>
      </div>
      {size === 5 && (
        <div className="rounded-sm border border-line bg-card/60 p-3">
          <label className="flex min-h-[40px] cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={free} onChange={(e) => setFree(e.target.checked)} />
            Special free centre square
          </label>
          {free && <input className="field mt-2" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Centre text, e.g. “Together” or “Free”" maxLength={24} />}
          <p className="mt-1 text-xs text-ink-soft">The centre counts as done for lines, like a classic bingo card.</p>
        </div>
      )}
      {!card && (
        <div>
          <label className="label">Start with</label>
          <select className="field" value={fill} onChange={(e) => setFill(e.target.value)}>
            <option value="empty">An empty card — I’ll choose the goals</option>
            <option value="all">This board’s goals, in order</option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                Goals from “{c.name}”
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="flex gap-2 pt-1">
        {card && (
          <button
            type="button"
            className="btn-icon hover:text-burgundy"
            aria-label="Delete this card"
            onClick={async () => {
              if (!(await ask({ title: `Delete “${card.title}”?`, body: 'Only the card goes — every goal stays on the board.', confirm: 'Delete card', danger: true }))) return
              removeWithUndo('bingo_cards', card, { label: 'Bingo card', children: [{ table: 'bingo_card_items', rows: items }] })
              onDone()
            }}
          >
            <Trash2 size={18} />
          </button>
        )}
        <button className="btn-accent flex-1">{card ? 'Save card' : 'Create card'}</button>
      </div>
    </form>
  )
}
