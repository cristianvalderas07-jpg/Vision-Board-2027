import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Trash2, ArrowDownUp, Heart, Search, PenLine, LayoutGrid, Rows3, Play, Target, Sparkles, X } from 'lucide-react'
import { useData } from '../store/data'
import { useHas008 } from '../store/goals'
import { PageHeader, ScopeChips } from '../components/PageHeader'
import { Sheet, StoredImage, UploadButton, EmptyState, AutoText, useConfirm } from '../components/ui'
import { Frog } from '../components/Illustrations'
import { SongsForMemory } from './soundtrack/Remind'
import { DropZone } from '../components/DropZone'
import { Lightbox, type LightboxImage } from '../components/Lightbox'
import { useAddMemories, useReplaceMemoryPhoto } from '../store/imageActions'
import { Music } from 'lucide-react'
import type { Memory, Theme } from '../lib/types'
import { fmtDate, cx } from '../lib/utils'

type View = 'wall' | 'timeline'
const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function MemoryWall() {
  const { db, nameOf, insert, log } = useData()
  const has008 = useHas008()
  const [params, setParams] = useSearchParams()
  const [scope, setScope] = useState<Theme | 'all'>('all')
  const [tag, setTag] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [favs, setFavs] = useState(false)
  const [view, setViewState] = useState<View>(() => (localStorage.getItem('vb27-memory-view') as View) || 'wall')
  const [newestFirst, setNewestFirst] = useState(true)
  const [open, setOpen] = useState<string | null>(params.get('memory'))
  const [busy, setBusy] = useState<string | null>(null)
  const [viewer, setViewer] = useState<number | null>(null)
  const setView = (v: View) => {
    setViewState(v)
    try {
      localStorage.setItem('vb27-memory-view', v)
    } catch {}
  }
  useEffect(() => {
    const id = params.get('memory')
    if (id) setOpen(id)
  }, [params])
  const close = () => {
    setOpen(null)
    if (params.get('memory')) setParams({}, { replace: true })
  }

  const tags = useMemo(() => [...new Set(db.memories.flatMap((m) => m.tags))].sort(), [db.memories])
  const needle = q.trim().toLowerCase()
  const list = db.memories
    .filter((m) => (scope === 'all' || m.scope === scope) && (!tag || m.tags.includes(tag)) && (!favs || m.favorite))
    .filter((m) => !needle || `${m.title ?? ''} ${m.caption ?? ''} ${m.tags.join(' ')} ${fmtDate(m.memory_date, { month: 'long' })}`.toLowerCase().includes(needle))
    .sort((a, b) => (newestFirst ? -1 : 1) * (a.memory_date.localeCompare(b.memory_date) || a.created_at.localeCompare(b.created_at)))
  const groups = useMemo(() => {
    const m = new Map<string, Memory[]>()
    for (const x of list) {
      const k = x.memory_date.slice(0, 7)
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(x)
    }
    return [...m.entries()]
  }, [list])
  const photos: (LightboxImage & { id: string })[] = list.filter((m) => m.path).map((m) => ({ id: m.id, path: m.path as string, title: m.title || fmtDate(m.memory_date, { day: 'numeric', month: 'long', year: 'numeric' }), caption: m.caption }))
  const narrowed = !!(needle || tag || favs || scope !== 'all')

  const addMemories = useAddMemories()
  const add = async (files: File[]) => {
    setBusy(files.length > 1 ? `Uploading ${files.length}…` : 'Uploading…')
    const r = await addMemories(files, scope === 'all' ? 'shared' : scope)
    setBusy(null)
    if (r.created.length === 1 && files.length === 1) setOpen(r.created[0].id)
  }
  const write = async () => {
    const s = scope === 'all' ? 'shared' : scope
    const row = await insert('memories', { path: null, memory_date: todayISO(), scope: s, tags: [], in_wrapped: false, favorite: false })
    if (row) {
      log('added', 'memory', 'wrote a memory', row.id, s)
      setOpen(row.id)
    }
  }
  const openFrom = (m: Memory) => setOpen(m.id)

  return (
    <div data-theme="shared" className="relative min-h-[100dvh]">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <PageHeader
        eyebrow="The year we actually lived"
        title="Memory Wall"
        sub={`${db.memories.length} memor${db.memories.length === 1 ? 'y' : 'ies'} so far${db.memories.some((m) => m.favorite) ? ` · ${db.memories.filter((m) => m.favorite).length} favourite` : ''}`}
        art={<Frog size={48} className="text-forest/60" />}
        actions={
          <>
            <UploadButton multiple onFiles={add} busy={!!busy} className="btn-accent rounded-full">
              {busy ?? 'Add photos'}
            </UploadButton>
            {has008 && (
              <button className="btn-ghost rounded-full" onClick={write}>
                <PenLine size={15} /> Write a memory
              </button>
            )}
          </>
        }
      />
      <div className="relative mx-auto max-w-6xl px-5 pb-16 md:px-8">
        {/* toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input className="field rounded-full pl-9 pr-9" placeholder="Search titles, captions, tags, months…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search memories" />
            {q && (
              <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-ink-soft hover:bg-ink/5" aria-label="Clear search" onClick={() => setQ('')}>
                <X size={14} />
              </button>
            )}
          </div>
          <div className="flex shrink-0 rounded-full border border-line bg-card p-1" role="group" aria-label="Layout">
            <button className={cx('rounded-full p-2', view === 'wall' ? 'bg-ink text-card' : 'text-ink-soft')} onClick={() => setView('wall')} aria-label="Wall" aria-pressed={view === 'wall'}>
              <LayoutGrid size={16} />
            </button>
            <button className={cx('rounded-full p-2', view === 'timeline' ? 'bg-ink text-card' : 'text-ink-soft')} onClick={() => setView('timeline')} aria-label="Timeline" aria-pressed={view === 'timeline'}>
              <Rows3 size={16} />
            </button>
          </div>
          <button className="chip min-h-[44px] px-3.5" onClick={() => setNewestFirst((x) => !x)}>
            <ArrowDownUp size={14} /> {newestFirst ? 'Newest' : 'Oldest'}
          </button>
          {photos.length > 0 && (
            <button className="chip min-h-[44px] px-3.5" onClick={() => setViewer(0)}>
              <Play size={14} /> Browse photos
            </button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <ScopeChips value={scope} onChange={setScope} />
          {has008 && (
            <button className={cx('chip', favs && 'chip-on')} aria-pressed={favs} onClick={() => setFavs((f) => !f)}>
              <Heart size={13} className={favs ? 'fill-current' : ''} /> Favourites
            </button>
          )}
        </div>
        {tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <button key={t} className={cx('chip', tag === t && 'chip-on')} onClick={() => setTag(tag === t ? null : t)}>
                #{t}
              </button>
            ))}
          </div>
        )}
        {groups.length > 1 && (
          <nav className="-mx-5 mt-3 flex gap-1 overflow-x-auto px-5 no-scrollbar md:mx-0 md:px-0" aria-label="Jump to month">
            {groups.map(([month, items]) => (
              <a key={month} href={`#m-${month}`} onClick={(e) => (e.preventDefault(), document.getElementById(`m-${month}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))} className="shrink-0 rounded-full px-3 py-1.5 text-xs text-ink-soft hover:bg-ink/5 hover:text-ink">
                {fmtDate(month + '-15', { month: 'short' })} <span className="tabular-nums opacity-60">{items.length}</span>
              </a>
            ))}
          </nav>
        )}

        <DropZone onFiles={add} multiple label="Drop photos to add memories" className="mt-2 min-h-[240px] rounded-md">
          {!list.length ? (
            narrowed ? (
              <EmptyState art={<Search size={36} strokeWidth={1.2} />} title="Nothing matches" body="Try another word, month or filter." action={<button className="btn-ghost" onClick={() => (setQ(''), setTag(null), setFavs(false), setScope('all'))}>Show everything</button>} />
            ) : (
              <EmptyState
                art={<div className="polaroid w-28 rotate-[-4deg]"><div className="aspect-square bg-soft" /></div>}
                title="Start the wall"
                body="Not for goals — for remembering. A coffee, a view, a silly face. Drop in photos as 2027 happens."
                action={
                  <UploadButton multiple onFiles={add} busy={!!busy} className="btn-accent">
                    Add the first memory
                  </UploadButton>
                }
              />
            )
          ) : view === 'wall' ? (
            groups.map(([month, items]) => (
              <section key={month} id={`m-${month}`} className="mt-10 scroll-mt-32">
                <h2 className="h-display mb-5 flex items-baseline gap-3 text-3xl">
                  {fmtDate(month + '-15', { month: 'long' })}
                  <span className="text-base text-ink-soft">
                    {month.slice(0, 4)} · {items.length}
                  </span>
                </h2>
                <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4">
                  {items.map((m, i) => (
                    <WallCard key={m.id} m={m} i={i} onOpen={() => openFrom(m)} hasSong={db.music_memories.some((x) => x.memory_id === m.id)} />
                  ))}
                </div>
              </section>
            ))
          ) : (
            <ol className="relative mt-8 border-l border-line pl-6 md:ml-4">
              {groups.map(([month, items]) => (
                <li key={month} id={`m-${month}`} className="scroll-mt-32 pb-8">
                  <h2 className="h-display -ml-[31px] mb-4 flex items-center gap-3 text-2xl">
                    <span className="h-3 w-3 rounded-full border-2 border-paper bg-accent" aria-hidden />
                    {fmtDate(month + '-15', { month: 'long', year: 'numeric' })}
                  </h2>
                  <ul className="space-y-3">
                    {items.map((m) => (
                      <li key={m.id}>
                        <button onClick={() => openFrom(m)} className="card-paper flex w-full items-start gap-4 rounded-sm p-3 text-left transition hover:-translate-y-0.5 hover:shadow-lift">
                          {m.path ? <StoredImage path={m.path} ratio={1} className="w-24 shrink-0 rounded-sm sm:w-32" /> : <span className="flex h-24 w-24 shrink-0 items-center justify-center rounded-sm bg-soft text-accent sm:h-32 sm:w-32"><PenLine size={22} /></span>}
                          <span className="min-w-0 flex-1 py-1">
                            <span className="text-xs text-ink-soft">{fmtDate(m.memory_date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                            <span className="flex items-center gap-1.5 font-serif text-lg leading-snug">
                              {m.favorite && <Heart size={14} className="shrink-0 fill-stamp text-stamp" aria-label="Favourite" />}
                              {m.title || m.caption || 'A memory'}
                            </span>
                            {m.title && m.caption && <span className="mt-0.5 line-clamp-3 block text-sm text-ink-soft">{m.caption}</span>}
                            {m.tags.length > 0 && <span className="mt-1 block text-xs text-accent">{m.tags.map((t) => `#${t}`).join(' ')}</span>}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </DropZone>
        <p className="mt-6 hidden text-center text-xs text-ink-soft md:block">Tip: drag photos from your computer anywhere onto the wall.</p>
      </div>
      <MemorySheet id={open} onClose={close} nameOf={nameOf} />
      {viewer !== null && <Lightbox images={photos} index={viewer} onClose={() => setViewer(null)} />}
    </div>
  )
}

function WallCard({ m, i, onOpen, hasSong }: { m: Memory; i: number; onOpen: () => void; hasSong: boolean }) {
  const tilt = { transform: `rotate(${[-2.5, 1.8, -1, 2.6, -1.8, 1][(i + m.id.charCodeAt(0)) % 6]}deg)` }
  const label = m.title || m.caption || fmtDate(m.memory_date, { day: 'numeric', month: 'short' })
  if (!m.path) {
    return (
      <button onClick={onOpen} className="note-paper group relative flex aspect-[4/5] flex-col bg-[#FBF1CF] p-4 text-left text-[#3a332c] shadow-paper transition duration-300 hover:z-10 hover:rotate-0 hover:scale-[1.03]" style={tilt}>
        <span className="tape -top-3 left-1/2 -translate-x-1/2 rotate-[-3deg]" />
        <span className="text-[11px] opacity-70">{fmtDate(m.memory_date, { day: 'numeric', month: 'short' })}</span>
        {m.title && <span className="mt-1 font-serif text-lg leading-snug">{m.title}</span>}
        <span className="hand mt-1 line-clamp-6 text-[21px] leading-tight">{m.caption || (m.title ? '' : 'A memory without a photo…')}</span>
        {m.favorite && <Heart size={16} className="absolute bottom-3 right-3 fill-[#a33a4f] text-[#a33a4f]" aria-label="Favourite" />}
      </button>
    )
  }
  return (
    <button onClick={onOpen} className="polaroid group relative text-left transition duration-300 hover:z-10 hover:rotate-0 hover:scale-[1.03]" style={tilt}>
      {i % 4 === 1 && <span className="tape -top-3 left-1/2 -translate-x-1/2 rotate-[4deg]" />}
      <StoredImage path={m.path} ratio={1} />
      <span className="absolute right-3 top-3 flex gap-1">
        {m.favorite && (
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/85 text-[#a33a4f]" title="Favourite">
            <Heart size={14} className="fill-current" />
          </span>
        )}
        {hasSong && (
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1d1b1a]/80 text-[#f1ebe1]" title="This memory has a song">
            <Music size={14} />
          </span>
        )}
      </span>
      <div className="absolute inset-x-2 bottom-1.5 flex items-baseline justify-between gap-2 text-[#3a332c]">
        <span className="hand truncate text-[19px] leading-tight">{label}</span>
      </div>
    </button>
  )
}

function MemorySheet({ id, onClose, nameOf }: { id: string | null; onClose: () => void; nameOf: (id: string | null) => string }) {
  const { db, update, removeWithUndo } = useData()
  const has008 = useHas008()
  const confirm = useConfirm()
  const replacePhoto = useReplaceMemoryPhoto()
  const m = db.memories.find((x) => x.id === id)
  const goal = m?.objective_id ? db.objectives.find((o) => o.id === m.objective_id) : null
  const dream = m?.dream_id ? db.dream_jar_items.find((d) => d.id === m.dream_id) : null
  const experience = m?.experience_id ? (db.bucket_list_items ?? []).find((e) => e.id === m.experience_id) : null
  const goalOptions = [...db.objectives].sort((a, b) => Number(b.status === 'completed') - Number(a.status === 'completed') || a.title.localeCompare(b.title))
  return (
    <Sheet open={!!m} onClose={onClose} theme="shared" eyebrow={m ? `Added by ${nameOf(m.created_by)}` : ''} title={m ? fmtDate(m.memory_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''}>
      {m && (
        <div className="space-y-4 pt-1">
          {has008 && (
            <div className="flex items-start gap-2">
              <AutoText value={m.title} onSave={(v) => update('memories', m.id, { title: v.trim() || null })} placeholder="Give it a title (optional)" className="h-display min-w-0 flex-1 bg-transparent text-2xl outline-none placeholder:text-ink-soft/40" ariaLabel="Title" />
              <button className={cx('btn-icon shrink-0', m.favorite && 'text-stamp')} aria-pressed={!!m.favorite} aria-label={m.favorite ? 'Remove from favourites' : 'Mark as favourite'} onClick={() => update('memories', m.id, { favorite: !m.favorite })}>
                <Heart size={20} className={m.favorite ? 'fill-current' : ''} />
              </button>
            </div>
          )}
          {m.path ? (
            <div className="polaroid rotate-[-0.8deg]">
              <DropZone onFiles={([f]) => replacePhoto(m, f)} multiple={false} replace label="Drop to replace this photo">
                <StoredImage path={m.path} ratio={Math.min(1.3, Math.max(0.6, (m.height ?? 1) / (m.width ?? 1)))} />
              </DropZone>
              <AutoText value={m.caption} onSave={(v) => update('memories', m.id, { caption: v || null })} placeholder="Write a caption…" className="mt-2 w-full bg-transparent text-center font-hand text-[24px] leading-none text-[#3a332c] outline-none placeholder:text-[#3a332c]/35" ariaLabel="Caption" />
            </div>
          ) : (
            <div className="space-y-2">
              <AutoText value={m.caption} onSave={(v) => update('memories', m.id, { caption: v || null })} multiline rows={5} placeholder="What happened? What do you want to remember?" className="ruled w-full resize-y rounded-sm border border-line bg-card px-3 pt-[6px] font-hand text-[22px] leading-[32px] outline-none focus:border-accent" ariaLabel="Memory" />
              <DropZone onFiles={([f]) => replacePhoto(m, f)} multiple={false} label="Drop a photo for this memory">
                <UploadButton onFiles={([f]) => void replacePhoto(m, f)}>Add a photo (optional)</UploadButton>
              </DropZone>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Date</label>
              <input type="date" className="field" value={m.memory_date} onChange={(e) => e.target.value && update('memories', m.id, { memory_date: e.target.value })} />
            </div>
            <div>
              <label className="label">Tags</label>
              <AutoText value={m.tags.join(', ')} onSave={(v) => update('memories', m.id, { tags: [...new Set(v.split(',').map((t) => t.trim().toLowerCase().replace(/^#/, '')).filter(Boolean))] })} placeholder="beach, family" />
            </div>
          </div>
          <div>
            <label className="label">Whose memory</label>
            <ScopeChips value={m.scope} onChange={(scope: Theme) => update('memories', m.id, { scope })} includeAll={false} />
          </div>
          {has008 && (
            <div>
              <label className="label" htmlFor="mem-goal">
                Linked achievement
              </label>
              <select id="mem-goal" className="field" value={m.objective_id ?? ''} onChange={(e) => update('memories', m.id, { objective_id: e.target.value || null })}>
                <option value="">None</option>
                {goalOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.status === 'completed' ? '✓ ' : ''}
                    {o.title}
                  </option>
                ))}
              </select>
              {goal && (
                <Link to={`/vision/${db.boards.find((b) => b.id === goal.board_id)?.theme ?? 'shared'}?o=${goal.id}`} className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-accent underline">
                  <Target size={13} /> Open “{goal.title}”
                </Link>
              )}
            </div>
          )}
          {experience && (
            <Link to={`/future/experiences/${experience.id}`} className="flex items-center gap-2 rounded-md border border-dashed border-line px-3 py-2.5 text-sm text-ink-soft hover:bg-soft/50">
              <Sparkles size={16} className="shrink-0 text-accent" /> From the experience <b className="font-medium text-ink">{experience.title}</b>
            </Link>
          )}
          {dream && (
            <Link to={`/dream-jar?dream=${dream.id}`} className="flex items-center gap-2 rounded-md border border-dashed border-line px-3 py-2.5 text-sm text-ink-soft hover:bg-soft/50">
              <Sparkles size={16} className="shrink-0 text-accent" /> A dream come true: <b className="font-medium text-ink">{dream.title}</b>
            </Link>
          )}
          <SongsForMemory memoryId={m.id} />
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={!!m.in_wrapped} onChange={(e) => update('memories', m.id, { in_wrapped: e.target.checked })} />
            Include in “Our 2027” (the end-of-year retrospective)
          </label>
          <button
            className="btn-ghost text-burgundy"
            onClick={async () => {
              if (!(await confirm({ title: 'Delete this memory?', body: m.path ? 'The photo will be removed from the wall.' : 'It will be removed from the wall.', confirm: 'Delete', danger: true }))) return
              removeWithUndo('memories', m, { label: 'Memory', files: m.path ? [m.path] : [] })
              onClose()
            }}
          >
            <Trash2 size={15} /> Delete memory
          </button>
        </div>
      )}
    </Sheet>
  )
}
