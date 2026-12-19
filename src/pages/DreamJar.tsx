import { useState } from 'react'
import { Plus, Shuffle, Trash2, ListPlus, Loader2, X } from 'lucide-react'
import { useData } from '../store/data'
import { useToast } from '../store/toast'
import { PageHeader } from '../components/PageHeader'
import { Sheet, StoredImage, UploadButton, EmptyState, useConfirm, Avatar, fireConfetti } from '../components/ui'
import { Jar, Dragonfly } from '../components/Illustrations'
import type { DreamItem } from '../lib/types'
import { cx } from '../lib/utils'

const SLIP = ['bg-[#FBF1CF]', 'bg-[#E3ECD9]', 'bg-[#DCE6F2]', 'bg-[#F3DDD6]', 'bg-[#EFE7DA]'].map((c) => `${c} note-paper text-[#2a2620] [--ink:42_38_32] [--ink-soft:96_88_78]`)

export default function DreamJar() {
  const { db, update, insert, log } = useData()
  const toast = useToast()
  const [shaking, setShaking] = useState(false)
  const [picked, setPicked] = useState<DreamItem | null>(null)
  const [edit, setEdit] = useState<DreamItem | 'new' | null>(null)
  const dreams = [...db.dream_jar_items].sort((a, b) => b.created_at.localeCompare(a.created_at))

  const pick = () => {
    if (!dreams.length) return
    setShaking(true)
    setTimeout(() => {
      const pool = dreams.length > 1 ? dreams.filter((d) => d.id !== picked?.id) : dreams
      const d = pool[Math.floor(Math.random() * pool.length)]
      setShaking(false)
      setPicked(d)
      update('dream_jar_items', d.id, { picked_at: new Date().toISOString() })
    }, 650)
  }

  return (
    <div data-theme="green" className="relative min-h-[100dvh] bg-paper">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <PageHeader eyebrow="Little wishes, big & small" title="Dream Jar" sub="Drop in ideas. Pull one out when you need a plan." art={<Dragonfly size={46} className="rotate-12 text-forest/60" />} />

      <div className="relative mx-auto max-w-5xl px-5 md:px-8">
        <div className="card-paper flex flex-col items-center gap-6 rounded-sm p-6 sm:flex-row sm:p-10">
          <div className={cx('w-40 shrink-0 sm:w-48', shaking && 'animate-wobble')}>
            <Jar count={dreams.length} className="w-full" />
          </div>
          <div className="flex-1 text-center sm:text-left">
            <div className="h-display text-5xl tabular-nums">{dreams.length}</div>
            <div className="text-sm text-ink-soft">dream{dreams.length === 1 ? '' : 's'} in the jar</div>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <button className="btn min-h-[52px] bg-[#2F5A3C] px-6 text-[13px] tracking-[0.2em] text-white hover:brightness-110" onClick={pick} disabled={!dreams.length || shaking}>
                <Shuffle size={17} /> PICK A RANDOM DREAM
              </button>
              <button className="btn-ghost min-h-[52px]" onClick={() => setEdit('new')}>
                <Plus size={16} /> Add a dream
              </button>
            </div>
          </div>
        </div>

        {!dreams.length ? (
          <EmptyState title="The jar is empty" body="Anything goes: a recipe to try, a road trip, a lazy Sunday idea." />
        ) : (
          <div className="masonry mt-8">
            {dreams.map((d, i) => (
              <button
                key={d.id}
                onClick={() => setEdit(d)}
                className={cx('relative w-full p-4 text-left shadow-paper transition hover:-translate-y-0.5 hover:shadow-lift', SLIP[i % SLIP.length])}
                style={{ transform: `rotate(${[-1.2, 0.8, -0.4, 1.1][i % 4]}deg)` }}
              >
                {d.image_path && <StoredImage path={d.image_path} ratio={0.7} className="-mx-1 -mt-1 mb-3" />}
                {d.category && <div className="eyebrow mb-1 text-[10px]">{d.category}</div>}
                <div className="hand text-[26px] leading-[1]">{d.title}</div>
                {d.description && <p className="mt-2 text-[13px] text-ink-soft">{d.description}</p>}
                <Who id={d.created_by} />
              </button>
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
                className="btn-accent"
                onClick={async () => {
                  const max = Math.max(0, ...db.bucket_list_items.map((i) => i.position))
                  await insert('bucket_list_items', { title: picked.title, notes: picked.description, position: max + 1, done: false })
                  log('added', 'bucket', `moved “${picked.title}” from the dream jar to the bucket list`, null, 'shared')
                  fireConfetti()
                  toast.show('Added to the bucket list')
                  setPicked(null)
                }}
              >
                <ListPlus size={16} /> Let’s do it — add to bucket list
              </button>
            </div>
          </div>
        )}
      </Sheet>
      <DreamSheet value={edit} onClose={() => setEdit(null)} />
    </div>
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
  const d = value === 'new' ? null : value
  return (
    <Sheet open={value !== null} onClose={onClose} theme="green" variant="dialog" title={d ? 'Edit dream' : 'Into the jar'} eyebrow="Dream jar">
      {value !== null && <DreamForm key={d?.id ?? 'new'} d={d} onDone={onClose} />}
    </Sheet>
  )
}

function DreamForm({ d, onDone }: { d: DreamItem | null; onDone: () => void }) {
  const { db, insert, update, upload, removeWithUndo, log } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const [title, setTitle] = useState(d?.title ?? '')
  const [description, setDescription] = useState(d?.description ?? '')
  const [category, setCategory] = useState(d?.category ?? '')
  const [image, setImage] = useState<string | null>(d?.image_path ?? null)
  const [busy, setBusy] = useState(false)
  const cats = [...new Set(['Dates', 'Adventures', 'Food', 'Travel', 'At home', 'Someday', ...db.dream_jar_items.map((x) => x.category).filter(Boolean) as string[]])]

  const save = async () => {
    if (!title.trim()) return
    const row = { title: title.trim(), description: description.trim() || null, category: category.trim() || null, image_path: image }
    if (d) await update('dream_jar_items', d.id, row)
    else {
      const r = await insert('dream_jar_items', row)
      if (r) log('added', 'dream', `put “${r.title}” in the dream jar`, r.id, 'shared')
    }
    onDone()
  }
  return (
    <form className="space-y-4 pt-1" onSubmit={(e) => { e.preventDefault(); save() }}>
      <div>
        <label className="label">Dream</label>
        <input className="field" autoFocus={!d} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Midnight swim" />
      </div>
      <div>
        <label className="label">A few words</label>
        <textarea className="field" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div>
        <label className="label">Category</label>
        <input className="field" list="dream-cats" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Dates, Adventures, Food…" />
        <datalist id="dream-cats">
          {cats.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>
      <div>
        <label className="label">Image (optional)</label>
        <div className="flex items-center gap-2">
          {image && (
            <div className="relative h-16 w-16">
              <StoredImage path={image} className="h-full w-full rounded-sm" />
              <button type="button" aria-label="Remove image" className="absolute right-0.5 top-0.5 rounded-full bg-black/55 p-0.5 text-white" onClick={() => setImage(null)}>
                <X size={12} />
              </button>
            </div>
          )}
          <UploadButton
            busy={busy}
            onFiles={async ([f]) => {
              setBusy(true)
              try {
                setImage((await upload(f, 'dreams')).path)
              } catch (e: any) {
                toast.show(e?.message ?? 'Upload failed', { tone: 'error' })
              } finally {
                setBusy(false)
              }
            }}
          >
            {image ? 'Replace' : 'Add image'}
          </UploadButton>
        </div>
      </div>
      <div className="flex gap-2 pt-2">
        {d && (
          <button
            type="button"
            className="btn-icon hover:text-burgundy"
            aria-label="Delete dream"
            onClick={async () => {
              if (!(await confirm({ title: `Delete “${d.title}”?`, confirm: 'Delete', danger: true }))) return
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
