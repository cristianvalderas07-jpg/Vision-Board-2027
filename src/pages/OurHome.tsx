import { useMemo, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { ArrowLeft, Pencil, Trash2, Plus, X, Loader2, Check } from 'lucide-react'
import { useData } from '../store/data'
import { play } from '../lib/sound'
import { Sheet, StoredImage, UploadButton, EmptyState, AutoText, ProgressBar, useConfirm, fireConfetti } from '../components/ui'
import { Lightbox } from '../components/Lightbox'
import { DropZone, useFileDrop, DropOverlay } from '../components/DropZone'
import { useUploads } from '../store/uploads'
import { must } from '../store/imageActions'
import { SingleImageField } from '../components/ImageFields'
import { backend } from '../lib/backend'
import { HomeArch, Leaf, Sprig } from '../components/Illustrations'
import type { HomeCategory, HomeInspiration, HomeItem, HomeStatus, Priority } from '../lib/types'
import { PRIORITY_LABEL } from '../lib/types'
import { cx, pct } from '../lib/utils'

const TABS = [
  { v: 'inspiration', l: 'Home Inspiration' },
  { v: 'wishlist', l: 'Furniture & Decoration' },
  { v: 'budget', l: 'Our Home Budget' },
  { v: 'dream', l: 'Our Dream Home' },
] as const
type Tab = (typeof TABS)[number]['v']

export const ROOMS: { v: string; l: string }[] = [
  { v: 'living', l: 'Living room' },
  { v: 'bedroom', l: 'Bedroom' },
  { v: 'kitchen', l: 'Kitchen' },
  { v: 'bathroom', l: 'Bathroom' },
  { v: 'decor', l: 'Decoration' },
  { v: 'plants', l: 'Plants' },
  { v: 'lighting', l: 'Lighting' },
  { v: 'furniture', l: 'Furniture' },
]
const CATS: { v: HomeCategory; l: string }[] = [
  { v: 'furniture', l: 'Furniture' },
  { v: 'appliances', l: 'Appliances' },
  { v: 'decoration', l: 'Decoration' },
  { v: 'kitchen', l: 'Kitchen equipment' },
  { v: 'other', l: 'Other' },
]
const STATUS: { v: HomeStatus; l: string }[] = [
  { v: 'wishlist', l: 'Wishlist' },
  { v: 'planning', l: 'Planning to Buy' },
  { v: 'purchased', l: 'Purchased' },
]

export function useMoney() {
  const { setting } = useData()
  const cur = setting<string>('currency', 'AUD')
  const f = new Intl.NumberFormat('en-AU', { style: 'currency', currency: cur, maximumFractionDigits: 0 })
  return (n: number | null | undefined) => (n === null || n === undefined ? '—' : f.format(n))
}

export default function OurHome() {
  const { missing } = useData()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'inspiration'
  return (
    <div data-theme="nest" className="relative min-h-[100dvh] bg-paper text-ink">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <header className="relative mx-auto max-w-6xl px-5 pb-5 pt-6 md:px-8 md:pt-10">
        <Link to="/vision/shared" className="mb-4 inline-flex min-h-[40px] items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
          <ArrowLeft size={15} /> Our Vision
        </Link>
        <div className="flex items-end gap-4">
          <div className="min-w-0 flex-1">
            <div className="eyebrow text-accent">Together · 2027</div>
            <h1 className="h-display text-[46px] leading-[.9] md:text-7xl">
              Our First
              <br />
              <span className="italic text-stamp">Home</span>
            </h1>
            <p className="hand mt-2 text-2xl text-ink-soft">Planning the place we’ll come home to.</p>
          </div>
          <div className="relative shrink-0">
            <Sprig className="absolute -left-10 bottom-0 h-28 text-forest/30 md:h-40" />
            <HomeArch size={96} className="relative text-ink md:h-[140px] md:w-[140px]" />
          </div>
        </div>
        <nav className="-mx-5 mt-6 flex gap-1 overflow-x-auto border-b border-line px-5 no-scrollbar md:mx-0 md:px-0" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.v}
              role="tab"
              aria-selected={tab === t.v}
              onClick={() => setParams({ tab: t.v }, { replace: true })}
              className={cx('-mb-px min-h-[46px] shrink-0 border-b-2 px-3 text-sm font-medium transition', tab === t.v ? 'border-stamp text-ink' : 'border-transparent text-ink-soft hover:text-ink')}
            >
              {t.l}
            </button>
          ))}
        </nav>
      </header>
      <div className="relative mx-auto max-w-6xl px-5 md:px-8">
        {missing.has('home_items') ? (
          <EmptyState title="One small database step" body="Our First Home needs migration 004_phase2.sql. Run it in Supabase → SQL Editor, then reload." />
        ) : tab === 'inspiration' ? (
          <Inspiration />
        ) : tab === 'wishlist' ? (
          <Wishlist />
        ) : tab === 'budget' ? (
          <Budget />
        ) : (
          <DreamHome />
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ A. inspiration
function Inspiration() {
  const { db, insert, update, log } = useData()
  const [room, setRoom] = useState<string>('all')
  const [busy, setBusy] = useState<string | null>(null)
  const [view, setView] = useState<number | null>(null)
  const [edit, setEdit] = useState<HomeInspiration | null>(null)
  const list = db.home_inspiration.filter((i) => room === 'all' || i.room === room).sort((a, b) => b.position - a.position)

  const { run } = useUploads()
  const targetRoom = room === 'all' ? 'living' : room
  const add = async (files: File[]) => {
    setBusy(files.length > 1 ? `Uploading ${files.length}…` : 'Uploading…')
    const base = Math.max(0, ...db.home_inspiration.map((i) => i.position))
    const r = await run(files, {
      folder: 'home',
      label: ROOMS.find((x) => x.v === targetRoom)?.l,
      commit: async (up, _f, i) => must(await insert('home_inspiration', { room: targetRoom, path: up.path, width: up.width, height: up.height, position: base + i + 1 })),
    })
    setBusy(null)
    if (r.ok) log('added', 'home', `added ${r.ok > 1 ? `${r.ok} home inspiration photos` : 'a home inspiration photo'}`, null, 'shared')
  }
  const replace = (im: HomeInspiration, file: File) => {
    const old = im.path
    return run([file], {
      folder: 'home',
      label: 'Home photo replaced',
      commit: async (up) => {
        await update('home_inspiration', im.id, { path: up.path, width: up.width, height: up.height })
        setTimeout(() => backend.removeImages([old]).catch(() => {}), 2000)
      },
    })
  }
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <UploadButton multiple onFiles={add} busy={!!busy} className="btn-accent rounded-full">
          {busy ?? `Add photos${room !== 'all' ? ` to ${ROOMS.find((r) => r.v === room)?.l.toLowerCase()}` : ''}`}
        </UploadButton>
      </div>
      <div className="-mx-5 mb-6 flex gap-1.5 overflow-x-auto px-5 pb-1 no-scrollbar md:mx-0 md:flex-wrap md:px-0">
        {[{ v: 'all', l: 'Every room' }, ...ROOMS].map((r) => (
          <button key={r.v} className={cx('chip shrink-0', room === r.v && 'chip-on')} onClick={() => setRoom(r.v)}>
            {r.l}
            <span className="opacity-50">{r.v === 'all' ? db.home_inspiration.length : db.home_inspiration.filter((i) => i.room === r.v).length || ''}</span>
          </button>
        ))}
      </div>
      <DropZone onFiles={add} multiple label={`Drop to add to ${ROOMS.find((x) => x.v === targetRoom)?.l.toLowerCase()}`} className="min-h-[220px] rounded-md">
      {!list.length ? (
        <EmptyState art={<HomeArch size={60} />} title="Start the home moodboard" body="Screenshots, magazine pages, that café with the perfect lamp — collect everything that feels like “us at home”. You can drag photos straight in from your computer." />
      ) : (
        <div className="masonry">
          {list.map((im, i) => (
            <figure key={im.id} className={cx('group relative bg-card shadow-paper', i % 3 === 1 ? 'polaroid' : 'p-0')}>
              <DropZone onFiles={([f]) => replace(im, f)} multiple={false} replace compact>
                <button className="block w-full" onClick={() => setView(i)} aria-label="View full screen">
                  <StoredImage path={im.path} ratio={Math.min(1.5, Math.max(0.65, (im.height ?? 1) / (im.width ?? 1)))} />
                </button>
              </DropZone>
              <figcaption className={cx('flex items-start gap-2', i % 3 === 1 ? 'absolute inset-x-2 bottom-1.5' : 'px-3 py-2')}>
                <div className="min-w-0 flex-1">
                  {im.caption && <div className="hand truncate text-[21px] leading-tight text-[#3a332c]">{im.caption}</div>}
                  {i % 3 !== 1 && <div className="text-[10.5px] font-medium tracking-wide text-accent">{ROOMS.find((r) => r.v === im.room)?.l ?? im.room}</div>}
                </div>
                <button className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-ink/5" aria-label="Edit photo details" onClick={() => setEdit(im)}>
                  <Pencil size={14} />
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      </DropZone>
      <Lightbox images={list.map((im) => ({ path: im.path, caption: im.caption, note: im.note, title: ROOMS.find((r) => r.v === im.room)?.l }))} index={view} onClose={() => setView(null)} />
      <InspirationSheet item={edit} onClose={() => setEdit(null)} />
    </div>
  )
}

function InspirationSheet({ item, onClose }: { item: HomeInspiration | null; onClose: () => void }) {
  const { db, update, removeWithUndo } = useData()
  const confirm = useConfirm()
  const im = item ? db.home_inspiration.find((x) => x.id === item.id) : null
  return (
    <Sheet open={!!im} onClose={onClose} theme="nest" title="Photo details" eyebrow="Home inspiration" variant="dialog">
      {im && (
        <div className="space-y-4 pt-1">
          <StoredImage path={im.path} className="h-48 w-full rounded-sm" />
          <div>
            <label className="label">Room</label>
            <select className="field" value={im.room} onChange={(e) => update('home_inspiration', im.id, { room: e.target.value })}>
              {ROOMS.map((r) => (
                <option key={r.v} value={r.v}>
                  {r.l}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Caption</label>
            <AutoText value={im.caption} onSave={(v) => update('home_inspiration', im.id, { caption: v || null })} placeholder="e.g. This sofa, but in green" />
          </div>
          <div>
            <label className="label">Notes</label>
            <AutoText value={im.note} onSave={(v) => update('home_inspiration', im.id, { note: v || null })} multiline rows={3} placeholder="Where it’s from, what we love about it…" />
          </div>
          <button
            className="btn-ghost text-burgundy"
            onClick={async () => {
              if (!(await confirm({ title: 'Delete this photo?', confirm: 'Delete', danger: true }))) return
              removeWithUndo('home_inspiration', im, { label: 'Photo', files: [im.path] })
              onClose()
            }}
          >
            <Trash2 size={15} /> Delete photo
          </button>
        </div>
      )}
    </Sheet>
  )
}

// ------------------------------------------------------------------ B. furniture & decoration
function Wishlist() {
  const { db } = useData()
  const money = useMoney()
  const [status, setStatus] = useState<HomeStatus | 'all'>('all')
  const [edit, setEdit] = useState<HomeItem | 'new' | null>(null)
  const items = db.home_items.filter((i) => status === 'all' || i.status === status).sort((a, b) => (a.status === 'purchased' ? 1 : 0) - (b.status === 'purchased' ? 1 : 0) || a.position - b.position)
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <button className="btn-accent rounded-full" onClick={() => setEdit('new')}>
          <Plus size={16} /> Add something
        </button>
        <div className="flex flex-wrap gap-1.5">
          {[{ v: 'all' as const, l: 'Everything' }, ...STATUS].map((s) => (
            <button key={s.v} className={cx('chip', status === s.v && 'chip-on')} onClick={() => setStatus(s.v)}>
              {s.l}
              <span className="opacity-50">{s.v === 'all' ? db.home_items.length : db.home_items.filter((i) => i.status === s.v).length}</span>
            </button>
          ))}
        </div>
      </div>
      {!items.length ? (
        <EmptyState art={<Leaf size={44} />} title="The wishlist is empty" body="The sofa, the good knife, the plant you’ll definitely keep alive. Add the things that will make it home." />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((it) => (
            <WishCard key={it.id} it={it} onOpen={() => setEdit(it)}>
              {it.image_path ? (
                <StoredImage path={it.image_path} className="h-24 w-24 shrink-0" />
              ) : (
                <div className="flex h-24 w-24 shrink-0 items-center justify-center bg-soft text-accent">
                  <HomeArch size={36} />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[10.5px] font-medium tracking-wide text-accent">{CATS.find((c) => c.v === it.category)?.l}</div>
                <div className={cx('h-display text-lg leading-snug', it.status === 'purchased' && 'line-through decoration-stamp/40')}>{it.name}</div>
                {it.description && <p className="line-clamp-2 text-xs text-ink-soft">{it.description}</p>}
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium tabular-nums">{money(it.status === 'purchased' ? it.actual_price ?? it.estimated_price : it.estimated_price)}</span>
                  <span className={cx('rounded-full px-2 py-0.5 text-[10.5px] font-medium', it.status === 'purchased' ? 'bg-[#DDEBCF] text-[#2F5A3C] dark:bg-[#24402C] dark:text-[#BFE0B8]' : it.status === 'planning' ? 'bg-[#F5E7BF] text-[#6b4f1d] dark:bg-[#43381A] dark:text-[#F1D58C]' : 'bg-ink/[.06] text-ink-soft')}>{STATUS.find((s) => s.v === it.status)?.l}</span>
                  {it.priority === 'high' && <span className="text-[10.5px] font-medium text-stamp">High priority</span>}
                </div>
              </div>
            </WishCard>
          ))}
        </div>
      )}
      <ItemSheet value={edit} onClose={() => setEdit(null)} />
    </div>
  )
}

function ItemSheet({ value, onClose }: { value: HomeItem | 'new' | null; onClose: () => void }) {
  const it = value === 'new' ? null : value
  return (
    <Sheet open={value !== null} onClose={onClose} theme="nest" title={it ? 'Edit item' : 'Something for our home'} eyebrow="Furniture & decoration" variant="dialog">
      {value !== null && <ItemForm key={it?.id ?? 'new'} it={it} onDone={onClose} />}
    </Sheet>
  )
}

function ItemForm({ it, onDone }: { it: HomeItem | null; onDone: () => void }) {
  const { db, insert, update, removeWithUndo, log, user } = useData()
  const confirm = useConfirm()
  const [f, setF] = useState({
    name: it?.name ?? '',
    description: it?.description ?? '',
    image_path: it?.image_path ?? (null as string | null),
    category: it?.category ?? ('furniture' as HomeCategory),
    estimated_price: it?.estimated_price?.toString() ?? '',
    actual_price: it?.actual_price?.toString() ?? '',
    priority: it?.priority ?? ('' as Priority | ''),
    status: it?.status ?? ('wishlist' as HomeStatus),
  })
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const num = (s: string) => (s.trim() === '' ? null : Math.max(0, Number(s.replace(',', '.'))) || 0)

  const save = async () => {
    if (!f.name.trim()) return
    const row = {
      name: f.name.trim(),
      description: f.description.trim() || null,
      image_path: f.image_path,
      category: f.category,
      estimated_price: num(f.estimated_price),
      actual_price: num(f.actual_price),
      priority: (f.priority || null) as Priority | null,
      status: f.status,
      purchased_at: f.status === 'purchased' ? it?.purchased_at ?? new Date().toISOString() : null,
    }
    if (it) {
      await update('home_items', it.id, row)
      if (it.status !== 'purchased' && f.status === 'purchased') {
        play('complete')
      fireConfetti()
        log('purchased', 'home', `bought “${row.name}” for our home`, it.id, 'shared')
      }
    } else {
      const r = await insert('home_items', { ...row, position: Math.max(0, ...db.home_items.map((x) => x.position)) + 1, updated_by: user?.id ?? null })
      if (r) log('added', 'home', `added “${r.name}” to our home wishlist`, r.id, 'shared')
    }
    onDone()
  }
  return (
    <form className="space-y-4 pt-1" onSubmit={(e) => { e.preventDefault(); save() }}>
      <div>
        <label className="label">Name</label>
        <input className="field" autoFocus={!it} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Linen sofa" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Category</label>
          <select className="field" value={f.category} onChange={(e) => set({ category: e.target.value as HomeCategory })}>
            {CATS.map((c) => (
              <option key={c.v} value={c.v}>
                {c.l}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Priority</label>
          <select className="field" value={f.priority} onChange={(e) => set({ priority: e.target.value as Priority | '' })}>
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
        <span className="label">Status</span>
        <div className="flex gap-1.5">
          {STATUS.map((s) => (
            <button type="button" key={s.v} className={cx('chip min-h-[42px] flex-1 justify-center px-2', f.status === s.v && 'chip-on')} onClick={() => set({ status: s.v })}>
              {s.l}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Estimated price</label>
          <input className="field" inputMode="decimal" value={f.estimated_price} onChange={(e) => set({ estimated_price: e.target.value })} placeholder="0" />
        </div>
        <div>
          <label className="label">Actual price</label>
          <input className="field" inputMode="decimal" value={f.actual_price} onChange={(e) => set({ actual_price: e.target.value })} placeholder={f.status === 'purchased' ? 'What we paid' : 'Once bought'} />
        </div>
      </div>
      <div>
        <label className="label">Description</label>
        <textarea className="field" rows={2} value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder="Size, colour, shop, link…" />
      </div>
      <div>
        <label className="label">Image</label>
        <SingleImageField value={f.image_path} onChange={(image_path) => set({ image_path })} folder="home" label="Home item" onBusy={setBusy} />
      </div>
      <div className="flex gap-2 pt-1">
        {it && (
          <button
            type="button"
            className="btn-icon hover:text-burgundy"
            aria-label="Delete item"
            onClick={async () => {
              if (!(await confirm({ title: `Delete “${it.name}”?`, confirm: 'Delete', danger: true }))) return
              removeWithUndo('home_items', it, { label: 'Item', files: it.image_path ? [it.image_path] : [] })
              onDone()
            }}
          >
            <Trash2 size={18} />
          </button>
        )}
        <button className="btn-accent flex-1" disabled={busy || !f.name.trim()}>
          {busy && <Loader2 size={15} className="animate-spin" />} {it ? 'Save' : 'Add to our list'}
        </button>
      </div>
    </form>
  )
}

/** A wishlist card — drop a photo on it to give the item an image (or replace it) */
function WishCard({ it, onOpen, children }: { it: HomeItem; onOpen: () => void; children: React.ReactNode }) {
  const { update } = useData()
  const { run } = useUploads()
  const drop = useFileDrop({
    multiple: false,
    onFiles: ([file]) => {
      const old = it.image_path
      run([file], {
        folder: 'home',
        label: it.name,
        commit: async (up) => {
          await update('home_items', it.id, { image_path: up.path })
          if (old) setTimeout(() => backend.removeImages([old]).catch(() => {}), 2000)
        },
      })
    },
  })
  return (
    <button {...drop.handlers} onClick={onOpen} className={cx('group relative flex gap-3 bg-card p-3 text-left shadow-paper transition hover:-translate-y-0.5 hover:shadow-lift', it.status === 'purchased' && 'opacity-80')}>
      {children}
      {drop.over && <DropOverlay replace={!!it.image_path} compact label={it.image_path ? 'Drop to replace the photo' : 'Drop a photo of it'} />}
    </button>
  )
}

// ------------------------------------------------------------------ C. budget
function Budget() {
  const { db, setting, saveSetting, insert, update, log, user } = useData()
  const money = useMoney()
  const [edit, setEdit] = useState<HomeItem | null>(null)
  const [draft, setDraft] = useState({ name: '', category: 'furniture' as HomeCategory, est: '', actual: '' })
  const budget = Number(setting<number>('home_budget_total', 0)) || 0
  const items = db.home_items
  const spent = items.filter((i) => i.status === 'purchased').reduce((s, i) => s + Number(i.actual_price ?? i.estimated_price ?? 0), 0)
  const estimated = items.reduce((s, i) => s + Number(i.status === 'purchased' ? i.actual_price ?? i.estimated_price ?? 0 : i.estimated_price ?? 0), 0)
  const toBuy = estimated - spent
  const remaining = budget - spent
  const byCat = useMemo(
    () =>
      CATS.map((c) => {
        const xs = items.filter((i) => i.category === c.v)
        return {
          ...c,
          est: xs.reduce((s, i) => s + Number(i.status === 'purchased' ? i.actual_price ?? i.estimated_price ?? 0 : i.estimated_price ?? 0), 0),
          spent: xs.filter((i) => i.status === 'purchased').reduce((s, i) => s + Number(i.actual_price ?? i.estimated_price ?? 0), 0),
          n: xs.length,
        }
      }).filter((c) => c.n),
    [items],
  )
  const maxCat = Math.max(1, ...byCat.map((c) => c.est))

  return (
    <div className="space-y-6">
      <section className="grid gap-4 md:grid-cols-[1.1fr_2fr]">
        <div className="bg-card p-5 shadow-paper">
          <div className="eyebrow">Our budget</div>
          <div className="mt-1 flex items-baseline gap-2">
            <AutoText
              value={budget ? String(budget) : ''}
              onSave={(v) => saveSetting('home_budget_total', Math.max(0, Number(v.replace(/[^\d.]/g, '')) || 0))}
              placeholder="Set a total"
              className="h-display w-full bg-transparent text-4xl tabular-nums outline-none placeholder:text-ink-soft/40"
              ariaLabel="Total home budget"
            />
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-ink-soft">
            Currency
            <select className="rounded-sm border border-line bg-card px-2 py-1 text-xs" value={setting('currency', 'AUD')} onChange={(e) => saveSetting('currency', e.target.value)}>
              {['AUD', 'EUR', 'GBP', 'USD', 'NZD'].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <ProgressBar value={pct(spent, budget || 1)} className="mt-4 h-2" color={spent > budget && budget ? 'bg-[#8A1F3B]' : 'bg-accent'} label="Budget used" />
          <p className="mt-1.5 text-xs text-ink-soft">{budget ? `${pct(spent, budget)}% of the budget spent` : 'Type a number above to set the budget'}</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { l: 'Estimated total', v: estimated, hint: 'everything on the list' },
            { l: 'Actually spent', v: spent, hint: 'purchased items' },
            { l: 'Remaining budget', v: remaining, hint: 'budget − spent', warn: remaining < 0 },
            { l: 'Still to buy', v: toBuy, hint: 'estimated' },
          ].map((x) => (
            <div key={x.l} className="flex flex-col justify-between bg-card/70 p-4 shadow-paper">
              <div className="text-xs text-ink-soft">{x.l}</div>
              <div className={cx('h-display mt-2 text-2xl tabular-nums sm:text-[26px]', x.warn && 'text-burgundy')}>{money(x.v)}</div>
              <div className="text-[10.5px] text-ink-soft/80">{x.hint}</div>
            </div>
          ))}
        </div>
      </section>

      {byCat.length > 0 && (
        <section className="bg-card p-5 shadow-paper">
          <h3 className="h-display mb-3 text-xl">Where it goes</h3>
          <ul className="space-y-3">
            {byCat.map((c) => (
              <li key={c.v} className="grid grid-cols-[110px_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[160px_1fr_auto]">
                <span className="truncate">{c.l}</span>
                <span className="relative h-3 overflow-hidden rounded-full bg-ink/[.07]">
                  <span className="absolute inset-y-0 left-0 rounded-full bg-accent/30" style={{ width: `${(c.est / maxCat) * 100}%` }} />
                  <span className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${(c.spent / maxCat) * 100}%` }} />
                </span>
                <span className="text-right text-xs tabular-nums text-ink-soft">
                  {money(c.spent)} <span className="opacity-60">/ {money(c.est)}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex items-center gap-3 text-[11px] text-ink-soft">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-3 rounded-full bg-accent" /> spent
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-3 rounded-full bg-accent/30" /> estimated
            </span>
          </p>
        </section>
      )}

      <section>
        <h3 className="h-display mb-3 text-xl">Expenses & estimates</h3>
        <form
          className="mb-3 grid grid-cols-2 gap-2 bg-card/70 p-3 shadow-paper sm:grid-cols-[2fr_1.3fr_1fr_1fr_auto]"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!draft.name.trim()) return
            const actual = draft.actual.trim() ? Number(draft.actual) || 0 : null
            const r = await insert('home_items', {
              name: draft.name.trim(),
              category: draft.category,
              estimated_price: draft.est.trim() ? Number(draft.est) || 0 : actual,
              actual_price: actual,
              status: actual !== null ? 'purchased' : 'planning',
              purchased_at: actual !== null ? new Date().toISOString() : null,
              position: Math.max(0, ...db.home_items.map((x) => x.position)) + 1,
              updated_by: user?.id ?? null,
            })
            if (r) log('added', 'home', `added “${r.name}” to the home budget`, r.id, 'shared')
            setDraft({ name: '', category: draft.category, est: '', actual: '' })
          }}
        >
          <input className="field col-span-2 sm:col-span-1" placeholder="Expense, e.g. Fridge" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          <select className="field col-span-2 sm:col-span-1" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as HomeCategory })}>
            {CATS.map((c) => (
              <option key={c.v} value={c.v}>
                {c.l}
              </option>
            ))}
          </select>
          <input className="field" inputMode="decimal" placeholder="Estimate" value={draft.est} onChange={(e) => setDraft({ ...draft, est: e.target.value })} />
          <input className="field" inputMode="decimal" placeholder="Paid" value={draft.actual} onChange={(e) => setDraft({ ...draft, actual: e.target.value })} />
          <button className="btn-accent col-span-2 sm:col-span-1" disabled={!draft.name.trim()} aria-label="Add expense">
            <Plus size={16} /> <span className="sm:hidden">Add</span>
          </button>
        </form>
        <ul className="divide-y divide-line/70 bg-card shadow-paper">
          {items
            .slice()
            .sort((a, b) => a.category.localeCompare(b.category) || a.position - b.position)
            .map((it) => (
              <li key={it.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <button
                  aria-label={it.status === 'purchased' ? 'Mark as not bought' : 'Mark as bought'}
                  className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px]', it.status === 'purchased' ? 'border-accent bg-accent text-white' : 'border-ink/30')}
                  onClick={() => update('home_items', it.id, it.status === 'purchased' ? { status: 'planning', purchased_at: null } : { status: 'purchased', purchased_at: new Date().toISOString() })}
                >
                  {it.status === 'purchased' && <Check size={14} />}
                </button>
                <button className="min-w-0 flex-1 text-left" onClick={() => setEdit(it)}>
                  <span className="block truncate">{it.name}</span>
                  <span className="text-[11px] text-ink-soft">{CATS.find((c) => c.v === it.category)?.l}</span>
                </button>
                <span className="text-right tabular-nums">
                  <span className="block">{money(it.status === 'purchased' ? it.actual_price ?? it.estimated_price : it.estimated_price)}</span>
                  <span className="text-[10.5px] text-ink-soft">{it.status === 'purchased' ? (it.actual_price !== null ? 'paid' : 'paid (est.)') : 'estimate'}</span>
                </span>
              </li>
            ))}
          {!items.length && <li className="px-4 py-6 text-center text-sm text-ink-soft">Add the first expense above.</li>}
        </ul>
      </section>
      <ItemSheet value={edit} onClose={() => setEdit(null)} />
    </div>
  )
}

// ------------------------------------------------------------------ D. dream home
const PROMPTS = [
  { k: 'dream_home.vision', q: 'How we imagine our home', hint: 'Walk through the front door. What do you see?' },
  { k: 'dream_home.colours', q: 'Our favourite colours', hint: 'Sage walls? Navy cushions? Warm wood?' },
  { k: 'dream_home.atmosphere', q: 'The atmosphere we want', hint: 'Calm, cosy, full of friends, plants everywhere…' },
  { k: 'dream_home.experiences', q: 'Things we want to experience living together', hint: 'Sunday pancakes, a first dinner party, a Christmas tree…' },
]

function DreamHome() {
  const { setting, saveSetting, nameOf, db } = useData()
  const palette = setting<string[]>('dream_home.palette', [])
  const [pick, setPick] = useState('#9BB08F')
  return (
    <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
      <article className="bg-card shadow-paper">
        {PROMPTS.map((p, i) => {
          const row = db.app_settings.find((r) => r.key === p.k)
          return (
            <section key={p.k} className={cx('px-6 py-6 md:px-9', i > 0 && 'border-t border-dashed border-line')}>
              <h3 className="h-display text-2xl">{p.q}</h3>
              <AutoText
                value={setting<string>(p.k, '')}
                onSave={(v) => saveSetting(p.k, v)}
                multiline
                rows={4}
                placeholder={p.hint}
                className="ruled mt-2 w-full resize-y bg-transparent pt-[3px] font-hand text-[23px] leading-[32px] outline-none placeholder:text-ink-soft/40"
                ariaLabel={p.q}
              />
              {row?.updated_by && <p className="text-[11px] text-ink-soft">Last written by {nameOf(row.updated_by)}</p>}
            </section>
          )
        })}
      </article>
      <aside className="space-y-4">
        <div className="bg-card p-5 shadow-paper">
          <h3 className="h-display text-xl">Our palette</h3>
          <p className="mb-3 text-xs text-ink-soft">The colours we keep coming back to.</p>
          <div className="flex flex-wrap gap-3">
            {palette.map((c, i) => (
              <div key={c + i} className="group relative">
                <div className="h-16 w-16 rounded-sm shadow-paper" style={{ background: c }} />
                <div className="mt-1 text-center text-[10px] uppercase tracking-wide text-ink-soft">{c}</div>
                <button className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-card opacity-80" aria-label={`Remove ${c}`} onClick={() => saveSetting('dream_home.palette', palette.filter((_, k) => k !== i))}>
                  <X size={12} />
                </button>
              </div>
            ))}
            <div className="flex flex-col items-center gap-1">
              <label className="relative flex h-16 w-16 cursor-pointer items-center justify-center rounded-sm border border-dashed border-line" style={{ background: pick }}>
                <input type="color" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Pick a colour" />
              </label>
              <button className="text-[11px] font-medium text-accent" onClick={() => saveSetting('dream_home.palette', [...palette, pick.toUpperCase()])}>
                + add
              </button>
            </div>
          </div>
        </div>
        <div className="relative overflow-hidden bg-[#E4ECE0] p-6 text-[#24412e] shadow-paper dark:bg-[#1C2E22] dark:text-[#CFE3C8]">
          <Sprig className="absolute -right-6 -top-4 h-40 rotate-12 text-forest/25" />
          <div className="relative text-xs uppercase tracking-[0.18em] opacity-70">Home, in one line</div>
          <AutoText
            value={setting<string>('dream_home.motto', '')}
            onSave={(v) => saveSetting('dream_home.motto', v)}
            multiline
            rows={3}
            placeholder="Write the line you’d frame above the door…"
            className="hand relative mt-1 w-full resize-none bg-transparent text-[26px] leading-tight outline-none placeholder:text-current placeholder:opacity-45"
            ariaLabel="Our home motto"
          />
        </div>
      </aside>
    </div>
  )
}
