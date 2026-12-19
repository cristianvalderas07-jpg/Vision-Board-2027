import { useMemo, useState } from 'react'
import { Trash2, ArrowDownUp } from 'lucide-react'
import { useData } from '../store/data'
import { PageHeader, ScopeChips } from '../components/PageHeader'
import { Sheet, StoredImage, UploadButton, EmptyState, AutoText, useConfirm } from '../components/ui'
import { Frog } from '../components/Illustrations'
import { SongsForMemory } from './soundtrack/Remind'
import { DropZone } from '../components/DropZone'
import { useAddMemories, useReplaceMemoryPhoto } from '../store/imageActions'
import { Music } from 'lucide-react'
import type { Memory, Theme } from '../lib/types'
import { fmtDate, cx } from '../lib/utils'

export default function MemoryWall() {
  const { db, nameOf } = useData()
  const [scope, setScope] = useState<Theme | 'all'>('all')
  const [tag, setTag] = useState<string | null>(null)
  const [newestFirst, setNewestFirst] = useState(true)
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const tags = useMemo(() => [...new Set(db.memories.flatMap((m) => m.tags))].sort(), [db.memories])
  const list = db.memories
    .filter((m) => (scope === 'all' || m.scope === scope) && (!tag || m.tags.includes(tag)))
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

  const addMemories = useAddMemories()
  const add = async (files: File[]) => {
    setBusy(files.length > 1 ? `Uploading ${files.length}…` : 'Uploading…')
    const r = await addMemories(files, scope === 'all' ? 'shared' : scope)
    setBusy(null)
    if (r.created.length === 1 && files.length === 1) setOpen(r.created[0].id)
  }

  return (
    <div data-theme="shared" className="relative min-h-[100dvh]">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <PageHeader
        eyebrow="The year we actually lived"
        title="Memory Wall"
        sub={`${db.memories.length} memor${db.memories.length === 1 ? 'y' : 'ies'} so far`}
        art={<Frog size={48} className="text-forest/60" />}
        actions={
          <>
            <UploadButton multiple onFiles={add} busy={!!busy} className="btn-accent rounded-full">
              {busy ?? 'Add photos'}
            </UploadButton>
            <button className="chip min-h-[44px] px-4" onClick={() => setNewestFirst((x) => !x)}>
              <ArrowDownUp size={14} /> {newestFirst ? 'Newest first' : 'Oldest first'}
            </button>
          </>
        }
      />
      <div className="relative mx-auto max-w-6xl px-5 md:px-8">
        <ScopeChips value={scope} onChange={setScope} />
        {tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <button key={t} className={cx('chip', tag === t && 'chip-on')} onClick={() => setTag(tag === t ? null : t)}>
                #{t}
              </button>
            ))}
          </div>
        )}

        <DropZone onFiles={add} multiple label="Drop photos to add memories" className="mt-2 min-h-[240px] rounded-md">
        {!list.length ? (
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
        ) : (
          groups.map(([month, items]) => (
            <section key={month} className="mt-10">
              <h2 className="h-display mb-5 flex items-baseline gap-3 text-3xl">
                {fmtDate(month + '-15', { month: 'long' })}
                <span className="text-base text-ink-soft">{month.slice(0, 4)}</span>
              </h2>
              <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4">
                {items.map((m, i) => (
                  <button
                    key={m.id}
                    onClick={() => setOpen(m.id)}
                    className="polaroid group relative text-left transition duration-300 hover:z-10 hover:rotate-0 hover:scale-[1.03]"
                    style={{ transform: `rotate(${[-2.5, 1.8, -1, 2.6, -1.8, 1][(i + m.id.charCodeAt(0)) % 6]}deg)` }}
                  >
                    {i % 4 === 1 && <span className="tape -top-3 left-1/2 -translate-x-1/2 rotate-[4deg]" />}
                    <StoredImage path={m.path} ratio={1} />
                    {db.music_memories.some((x) => x.memory_id === m.id) && (
                      <span className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-[#1d1b1a]/80 text-[#f1ebe1]" title="This memory has a song">
                        <Music size={14} />
                      </span>
                    )}
                    <div className="absolute inset-x-2 bottom-1.5 flex items-baseline justify-between gap-2 text-[#3a332c]">
                      <span className="hand truncate text-[19px] leading-tight">{m.caption || fmtDate(m.memory_date, { day: 'numeric', month: 'short' })}</span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          ))
        )}
        </DropZone>
        <p className="mt-6 hidden text-center text-xs text-ink-soft md:block">Tip: drag photos from your computer anywhere onto the wall.</p>
      </div>
      <MemorySheet id={open} onClose={() => setOpen(null)} nameOf={nameOf} />
    </div>
  )
}

function MemorySheet({ id, onClose, nameOf }: { id: string | null; onClose: () => void; nameOf: (id: string | null) => string }) {
  const { db, update, removeWithUndo } = useData()
  const confirm = useConfirm()
  const replacePhoto = useReplaceMemoryPhoto()
  const m = db.memories.find((x) => x.id === id)
  return (
    <Sheet open={!!m} onClose={onClose} theme="shared" eyebrow={m ? `Added by ${nameOf(m.created_by)}` : ''} title={m ? fmtDate(m.memory_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''}>
      {m && (
        <div className="space-y-4 pt-1">
          <div className="polaroid rotate-[-0.8deg]">
            <DropZone onFiles={([f]) => replacePhoto(m, f)} multiple={false} replace label="Drop to replace this photo">
              <StoredImage path={m.path} ratio={Math.min(1.3, Math.max(0.6, (m.height ?? 1) / (m.width ?? 1)))} />
            </DropZone>
            <AutoText value={m.caption} onSave={(v) => update('memories', m.id, { caption: v || null })} placeholder="Write a caption…" className="mt-2 w-full bg-transparent text-center font-hand text-[24px] leading-none text-[#3a332c] outline-none placeholder:text-[#3a332c]/35" ariaLabel="Caption" />
          </div>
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
          <SongsForMemory memoryId={m.id} />
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={!!m.in_wrapped} onChange={(e) => update('memories', m.id, { in_wrapped: e.target.checked })} />
            Include in “Our 2027” (the end-of-year retrospective)
          </label>
          <button
            className="btn-ghost text-burgundy"
            onClick={async () => {
              if (!(await confirm({ title: 'Delete this memory?', body: 'The photo will be removed from the wall.', confirm: 'Delete', danger: true }))) return
              removeWithUndo('memories', m, { label: 'Memory', files: [m.path] })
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
