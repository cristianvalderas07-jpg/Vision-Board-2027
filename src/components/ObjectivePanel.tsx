import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, RefreshCw, Trash2, RotateCcw, Pin, Maximize2, Grid2x2 } from 'lucide-react'
import { Lightbox } from './Lightbox'
import { DropZone } from './DropZone'
import { useGoalImages } from '../store/imageActions'
import { ACCEPT } from '../lib/files'
import { boardCards, cardState, emptySlots } from '../lib/bingo'
import { useData } from '../store/data'
import { useObjectiveActions } from '../store/objectives'
import { useToast } from '../store/toast'
import { Sheet, StoredImage, UploadButton, AutoText, useConfirm, Avatar } from './ui'
import { StatusPicker, CategorySelect, StickerPicker } from './ObjectiveFields'
import { GoalProgressEditor } from './goals/GoalProgress'
import { Link } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { Stamp, Sticker } from './Illustrations'
import { PRIORITY_LABEL, type Objective, type ObjectiveImage, type Priority } from '../lib/types'
import { fmtDate, timeAgo, cx, between } from '../lib/utils'

export function ObjectivePanel({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { db } = useData()
  const o = db.objectives.find((x) => x.id === id)
  const theme = o ? db.boards.find((b) => b.id === o.board_id)?.theme : undefined
  return (
    <Sheet open={!!o} onClose={onClose} theme={theme} eyebrow={o ? <Eyebrow o={o} /> : null} footer={o ? <Footer o={o} onClose={onClose} /> : null}>
      {o && <PanelBody o={o} />}
    </Sheet>
  )
}

function Eyebrow({ o }: { o: Objective }) {
  const { db } = useData()
  const cat = db.categories.find((c) => c.id === o.category_id)
  return <span>{cat?.name ?? 'Objective'}</span>
}

function Footer({ o, onClose }: { o: Objective; onClose: () => void }) {
  const { toggleComplete, deleteObjective, toggleFeatured } = useObjectiveActions()
  const done = o.status === 'completed'
  return (
    <div className="flex items-center gap-2">
      <button
        className="btn-icon text-ink-soft hover:text-burgundy"
        aria-label="Delete goal"
        onClick={async () => {
          if (await deleteObjective(o)) onClose()
        }}
      >
        <Trash2 size={18} />
      </button>
      <button className={cx('btn-icon', o.featured && 'bg-stamp/10 text-stamp')} aria-label={o.featured ? 'Unpin from top of board' : 'Pin to top of board'} aria-pressed={o.featured} title={o.featured ? 'Pinned to the top' : 'Pin to the top'} onClick={() => toggleFeatured(o)}>
        <Pin size={18} className="rotate-45" />
      </button>
      <button className={cx('flex-1', done ? 'btn-ghost' : 'btn-accent')} onClick={() => toggleComplete(o)}>
        {done ? (
          <>
            <RotateCcw size={16} /> Mark as not done
          </>
        ) : (
          <>
            <Check size={17} /> Mark as completed
          </>
        )}
      </button>
    </div>
  )
}

function PanelBody({ o }: { o: Objective }) {
  const { update } = useData()
  const { setStatus } = useObjectiveActions()
  const [showStickers, setShowStickers] = useState(false)
  const save = (patch: Partial<Objective>) => update('objectives', o.id, patch)
  const done = o.status === 'completed'

  return (
    <div className="space-y-6 pt-1">
      <ImageManager o={o} />

      <div className="relative">
        {done && (
          <div className="pointer-events-none absolute -top-3 right-0 animate-stamp text-stamp">
            <Stamp size={86} />
          </div>
        )}
        <AutoText
          value={o.title}
          onSave={(v) => v.trim() && save({ title: v.replace(/\s*\n+\s*/g, ' ').trim() })}
          multiline
          rows={o.title.length > 22 ? 2 : 1}
          className="h-display w-full resize-none bg-transparent pr-20 text-[28px] leading-tight outline-none placeholder:text-ink-soft/50 focus:underline focus:decoration-accent/40 focus:decoration-2 focus:underline-offset-4"
          ariaLabel="Title"
        />
        <AutoText
          value={o.description}
          onSave={(v) => save({ description: v || null })}
          multiline
          rows={2}
          placeholder="What does this look like when it’s real?"
          className="mt-2 w-full resize-none bg-transparent pr-16 text-[15px] leading-relaxed text-ink-soft outline-none placeholder:text-ink-soft/50"
          ariaLabel="Description"
        />
      </div>

      <div>
        <span className="label">Status</span>
        <StatusPicker value={o.status} onChange={(s) => setStatus(o, s)} />
      </div>

      <GoalProgressEditor o={o} />
      <SavingsLink objectiveId={o.id} />
      <FutureLinks objectiveId={o.id} />
      <FromDream o={o} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <span className="label">Category</span>
          <CategorySelect boardId={o.board_id} value={o.category_id} onChange={(category_id) => save({ category_id })} />
        </div>
        <div>
          <label className="label" htmlFor="tdate">
            Target date
          </label>
          <input id="tdate" type="date" className="field" value={o.target_date ?? ''} min="2026-01-01" max="2028-12-31" onChange={(e) => save({ target_date: e.target.value || null })} />
        </div>
        <div>
          <label className="label" htmlFor="prio">
            Priority
          </label>
          <select id="prio" className="field" value={o.priority ?? ''} onChange={(e) => save({ priority: (e.target.value || null) as Priority | null })}>
            <option value="">None</option>
            {(Object.keys(PRIORITY_LABEL) as Priority[]).map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <button type="button" className="label flex items-center gap-2" onClick={() => setShowStickers((x) => !x)}>
          Sticker {o.sticker && <Sticker name={o.sticker} size={16} className="text-accent" />}
          <span className="font-normal normal-case tracking-normal text-accent">{showStickers ? 'close' : 'change'}</span>
        </button>
        {showStickers && <StickerPicker value={o.sticker} onChange={(sticker) => save({ sticker })} />}
      </div>

      <div>
        <span className="label">Personal notes</span>
        <AutoText
          value={o.notes}
          onSave={(v) => save({ notes: v || null })}
          multiline
          rows={5}
          placeholder="Ideas, steps, little reminders…"
          className="ruled w-full resize-y rounded-sm border border-line bg-card px-3 pt-[6px] font-hand text-[22px] leading-[32px] outline-none focus:border-accent"
          ariaLabel="Personal notes"
        />
      </div>

      <BingoMembership o={o} />

      <Meta o={o} />
    </div>
  )
}

function FromDream({ o }: { o: Objective }) {
  const { db } = useData()
  const d = o.dream_id ? db.dream_jar_items.find((x) => x.id === o.dream_id) : null
  if (!d) return null
  return (
    <Link to={`/dream-jar?dream=${d.id}`} className="flex items-center gap-2 rounded-md border border-dashed border-line px-3 py-2.5 text-sm text-ink-soft hover:bg-soft/50">
      <Sparkles size={16} className="shrink-0 text-accent" aria-hidden />
      <span className="min-w-0">
        Grew from a dream in the jar: <b className="font-medium text-ink">{d.title}</b>
      </span>
    </Link>
  )
}

function BingoMembership({ o }: { o: Objective }) {
  const { db, insert, removeWithUndo } = useData()
  const toast = useToast()
  const cards = boardCards(db, o.board_id)
  if (!cards.length) return null
  return (
    <div>
      <span className="label flex items-center gap-1.5">
        <Grid2x2 size={13} /> On bingo cards
      </span>
      <div className="flex flex-wrap gap-1.5">
        {cards.map((c) => {
          const st = cardState(db, c)
          const item = db.bingo_card_items.find((i) => i.card_id === c.id && i.objective_id === o.id && st.cells[i.slot]?.id === o.id)
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={!!item}
              className={cx('chip', item && 'chip-on')}
              onClick={async () => {
                if (item) return removeWithUndo('bingo_card_items', item, { message: `Taken off ${c.title}` })
                const slot = emptySlots(st)[0]
                if (slot === undefined) return toast.show(`${c.title} is full — make space on the card first.`)
                const stale = db.bingo_card_items.find((i) => i.card_id === c.id && i.objective_id === o.id)
                if (stale) await removeWithUndo('bingo_card_items', stale, { message: 'Moved' })
                insert('bingo_card_items', { card_id: c.id, objective_id: o.id, slot })
              }}
            >
              {item ? <Check size={13} /> : <span className="text-base leading-none">+</span>} {c.title}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Meta({ o }: { o: Objective }) {
  const { db, nameOf } = useData()
  const p = (id: string | null) => db.profiles.find((x) => x.id === id)
  const rows = [
    { k: 'Added', who: o.created_by, when: fmtDate(o.created_at) },
    { k: 'Last edited', who: o.updated_by, when: timeAgo(o.updated_at) },
    ...(o.completed_at ? [{ k: 'Completed', who: o.completed_by, when: fmtDate(o.completed_at) }] : []),
  ]
  return (
    <div className="space-y-2 border-t border-dashed border-line pt-4 text-xs text-ink-soft">
      {rows.map((r) => (
        <div key={r.k} className="flex items-center gap-2">
          <Avatar name={p(r.who)?.display_name ?? '?'} theme={p(r.who)?.theme} size={20} />
          <span>
            {r.k} by <b className="font-medium text-ink">{nameOf(r.who)}</b> · {r.when}
          </span>
        </div>
      ))}
    </div>
  )
}

// ------------------------------------------------------------------ images
function ImageManager({ o }: { o: Objective }) {
  const { db, update, removeWithUndo } = useData()
  const confirm = useConfirm()
  const imgs = db.objective_images.filter((i) => i.objective_id === o.id).sort((a, b) => a.position - b.position)
  const [sel, setSel] = useState(0)
  const [busy, setBusy] = useState(false)
  const [viewing, setViewing] = useState<number | null>(null)
  const replaceRef = useRef<HTMLInputElement>(null)
  const cur = imgs[Math.min(sel, imgs.length - 1)]
  const goalImages = useGoalImages()
  const add = async (files: File[]) => {
    setBusy(true)
    const before = imgs.length
    const r = await goalImages.add(o, files)
    if (r.ok) setSel(before)
    setBusy(false)
  }
  const replace = async (file: File, im: ObjectiveImage) => {
    setBusy(true)
    await goalImages.replace(o, im, file)
    setBusy(false)
  }

  const move = (im: ObjectiveImage, dir: -1 | 1) => {
    const i = imgs.indexOf(im)
    const j = i + dir
    if (j < 0 || j >= imgs.length) return
    const pos = dir === -1 ? between(imgs[j - 1]?.position, imgs[j].position) : between(imgs[j].position, imgs[j + 1]?.position)
    update('objective_images', im.id, { position: pos })
    setSel(j)
  }

  if (!imgs.length)
    return (
      <DropZone onFiles={add} multiple className="rounded-sm">
        <div className="flex flex-col items-center justify-center gap-3 rounded-sm border border-dashed border-line bg-card/60 px-4 py-8 text-center">
          <Sticker name={o.sticker ?? 'sparkles'} size={34} className="text-accent" />
          <p className="hand text-xl text-ink-soft">Pin some inspiration here</p>
          <UploadButton onFiles={add} multiple busy={busy}>
            Add photos
          </UploadButton>
          <p className="hidden text-[11px] text-ink-soft md:block">or drag photos here from your computer</p>
        </div>
      </DropZone>
    )

  return (
    <div>
      <div className="relative">
        <div className="polaroid rotate-[-0.6deg]">
          <DropZone onFiles={([f]) => replace(f, cur)} multiple={false} replace label="Drop to replace this photo">
            <button type="button" className="group relative block w-full" onClick={() => setViewing(imgs.indexOf(cur))} aria-label="View full screen">
              <StoredImage path={cur.path} ratio={Math.min(1.1, Math.max(0.6, (cur.height ?? 3) / (cur.width ?? 4)))} className="max-h-[52vh]" />
              <Maximize2 size={26} className="absolute bottom-2 right-2 rounded-full bg-black/40 p-1.5 text-white" />
            </button>
          </DropZone>
          <AutoText
            value={cur.caption}
            onSave={(v) => update('objective_images', cur.id, { caption: v || null })}
            placeholder="Add a caption…"
            className="mt-2 w-full bg-transparent text-center font-hand text-[22px] leading-none text-[#3a332c] outline-none placeholder:text-[#3a332c]/35"
            ariaLabel="Caption"
          />
        </div>
      </div>
      <AutoText
        value={cur.note}
        onSave={(v) => update('objective_images', cur.id, { note: v || null })}
        placeholder="A little note about this image (optional)"
        className="field mt-3 text-sm"
        ariaLabel="Image note"
      />
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <button className="btn-icon" aria-label="Move earlier" disabled={imgs.indexOf(cur) === 0} onClick={() => move(cur, -1)}>
          <ArrowLeft size={17} />
        </button>
        <button className="btn-icon" aria-label="Move later" disabled={imgs.indexOf(cur) === imgs.length - 1} onClick={() => move(cur, 1)}>
          <ArrowRight size={17} />
        </button>
        <input ref={replaceRef} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) replace(f, cur) }} />
        <button className="btn-icon" aria-label="Replace image" onClick={() => replaceRef.current?.click()}>
          <RefreshCw size={16} />
        </button>
        <button
          className="btn-icon hover:text-burgundy"
          aria-label="Delete image"
          onClick={async () => {
            if (!(await confirm({ title: 'Delete this image?', confirm: 'Delete', danger: true }))) return
            removeWithUndo('objective_images', cur, { label: 'Image', files: [cur.path] })
            setSel((s) => Math.max(0, s - 1))
          }}
        >
          <Trash2 size={16} />
        </button>
        <DropZone onFiles={add} multiple compact label="Drop to add" className="ml-auto rounded-sm">
          <UploadButton onFiles={add} multiple busy={busy} className="btn-ghost min-h-[40px] px-3">
            Add
          </UploadButton>
        </DropZone>
      </div>
      <p className="mt-1 hidden text-[11px] text-ink-soft md:block">Drag photos onto the picture to replace it, or onto “Add” to add more.</p>
      <Lightbox images={imgs.map((im) => ({ path: im.path, caption: im.caption, note: im.note, title: o.title }))} index={viewing} onClose={() => setViewing(null)} />
      {imgs.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          {imgs.map((im, i) => (
            <button key={im.id} onClick={() => setSel(i)} className={cx('h-16 w-16 shrink-0 overflow-hidden rounded-sm border-2 transition', im.id === cur.id ? 'border-accent' : 'border-transparent opacity-70')} aria-label={`Image ${i + 1}`}>
              <StoredImage path={im.path} className="h-full w-full" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Our Finances: savings goals linked to this objective (only the ones you can see). */
function SavingsLink({ objectiveId }: { objectiveId: string }) {
  const { db } = useData()
  const goals = (db.fin_goals ?? []).filter((g) => g.objective_id === objectiveId)
  if (!goals.length) return null
  return (
    <section className="mt-4 rounded-md border border-line bg-card/60 p-3 text-sm" aria-label="Savings for this goal">
      {goals.map((g) => {
        const saved = (db.fin_goal_entries ?? []).filter((e) => e.goal_id === g.id).reduce((a, e) => a + (e.kind === 'contribution' ? 1 : -1) * Number(e.amount), 0)
        const pct = Math.min(100, (saved / Number(g.target_amount)) * 100)
        const f = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: g.currency }).format(n)
        return (
          <div key={g.id} className="mb-1 last:mb-0">
            <div className="flex justify-between gap-2"><Link className="font-medium hover:underline" to="/finances/savings">Savings: {g.name}</Link><span className="tabular-nums">{f(saved)} / {f(Number(g.target_amount))}</span></div>
            <div className="mt-1 h-2 rounded-full bg-ink/[.07]"><div className="h-2 rounded-full bg-accent" style={{ width: `${pct}%` }} /></div>
          </div>
        )
      })}
    </section>
  )
}

/** Our Future: experiences planned for this goal and rewards that unlock with it. */
function FutureLinks({ objectiveId }: { objectiveId: string }) {
  const { db } = useData()
  const exps = (db.bucket_list_items ?? []).filter((e) => e.objective_id === objectiveId)
  const rewards = (db.rewards ?? []).filter((r) => r.condition_kind === 'objective' && r.objective_id === objectiveId)
  if (!exps.length && !rewards.length) return null
  return (
    <section className="mt-4 rounded-md border border-line bg-card/60 p-3 text-sm" aria-label="Our Future">
      {exps.map((e) => (
        <div key={e.id} className="flex justify-between gap-2">
          <Link className="font-medium hover:underline" to={`/future/experiences/${e.id}`}>Experience: {e.title}</Link>
          <span className="text-xs text-ink-soft">{e.status ? e.status.replace('_', ' ') : e.done ? 'completed' : 'idea'}</span>
        </div>
      ))}
      {rewards.map((r) => (
        <div key={r.id} className="flex justify-between gap-2">
          <Link className="font-medium hover:underline" to="/future/rewards">Reward: {r.name}</Link>
          <span className="text-xs text-ink-soft">unlocks when this goal is completed</span>
        </div>
      ))}
    </section>
  )
}
