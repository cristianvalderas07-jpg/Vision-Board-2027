import { useState } from 'react'
import { Plus, Trash2, Check, Images, Music } from 'lucide-react'
import { useData } from '../../store/data'
import { Sheet, StoredImage, EmptyState, useConfirm, Avatar } from '../../components/ui'
import { Artwork, TrackPicker, TrackLine, useTrackMap, OpenInSpotify } from '../../components/music/Music'
import type { MusicMemory, MusicTrack } from '../../lib/types'
import { fmtDate, cx } from '../../lib/utils'

export default function RemindPage() {
  const { db } = useData()
  const tracks = useTrackMap()
  const [edit, setEdit] = useState<MusicMemory | 'new' | null>(null)
  const list = [...db.music_memories].sort((a, b) => (a.memory_date ?? a.created_at).localeCompare(b.memory_date ?? b.created_at))
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-ink-soft">The first months together, the first trip, the song that played in the car. Each one can be tied to a photo on the Memory Wall — opening that memory shows its song.</p>
        <button className="btn-accent rounded-full" onClick={() => setEdit('new')}>
          <Plus size={16} /> Add a song & its story
        </button>
      </div>
      {!list.length ? (
        <EmptyState art={<Music size={44} strokeWidth={1.2} />} title="Songs that remind us" body="Every couple has a few. Add the first one and the story behind it." />
      ) : (
        <div className="masonry">
          {list.map((mm, i) => {
            const t = tracks.get(mm.track_id)
            const mem = db.memories.find((m) => m.id === mm.memory_id)
            const p = db.profiles.find((x) => x.id === mm.added_by)
            if (!t) return null
            return (
              <article key={mm.id} className="group relative cursor-pointer bg-card shadow-paper transition hover:-translate-y-1 hover:shadow-lift" onClick={() => setEdit(mm)} style={{ transform: `rotate(${[-0.6, 0.5, -0.3, 0.7][i % 4]}deg)` }}>
                <div className="relative">
                  <Artwork track={t} className="w-full" />
                  {mem && (
                    <div className="polaroid absolute -bottom-6 right-3 w-24 rotate-[5deg] p-1 pb-4">
                      <StoredImage path={mem.path} ratio={1} />
                    </div>
                  )}
                </div>
                <div className="p-4 pt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">{t.title}</div>
                  <div className="text-xs text-ink-soft">{t.artist}</div>
                  <h3 className="h-display mt-2 text-xl leading-tight">{mm.title}</h3>
                  {mm.story && <p className="hand mt-1 line-clamp-4 text-[20px] leading-tight text-ink/85">{mm.story}</p>}
                  <div className="mt-3 flex items-center gap-2 text-[11px] text-ink-soft">
                    {p && <Avatar name={p.display_name} theme={p.theme} size={18} />}
                    {mm.memory_date && fmtDate(mm.memory_date)}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
      <Sheet open={edit !== null} onClose={() => setEdit(null)} theme="vinyl" variant="dialog" eyebrow="Songs that remind us" title={edit && edit !== 'new' ? 'Edit' : 'A song and its story'}>
        {edit !== null && <MemoryForm key={edit === 'new' ? 'new' : edit.id} mm={edit === 'new' ? null : edit} onDone={() => setEdit(null)} />}
      </Sheet>
    </div>
  )
}

export function MemoryForm({ mm, onDone, presetMemoryId }: { mm: MusicMemory | null; onDone: () => void; presetMemoryId?: string }) {
  const { db, insert, update, removeWithUndo, log, user } = useData()
  const tracks = useTrackMap()
  const confirm = useConfirm()
  const preset = presetMemoryId ? db.memories.find((m) => m.id === presetMemoryId) : null
  const [track, setTrack] = useState<MusicTrack | null>(mm ? tracks.get(mm.track_id) ?? null : null)
  const [f, setF] = useState({ title: mm?.title ?? preset?.caption ?? '', story: mm?.story ?? '', memory_date: mm?.memory_date ?? preset?.memory_date ?? '', memory_id: mm?.memory_id ?? presetMemoryId ?? null })
  const [picking, setPicking] = useState(!mm)
  const [pickMem, setPickMem] = useState(false)
  const memories = db.memories.filter((m) => m.path).sort((a, b) => b.memory_date.localeCompare(a.memory_date))
  const linked = db.memories.find((m) => m.id === f.memory_id)
  const save = async () => {
    if (!track || !f.title.trim()) return
    const row = { track_id: track.id, title: f.title.trim(), story: f.story.trim() || null, memory_date: f.memory_date || null, memory_id: f.memory_id }
    if (mm) await update('music_memories', mm.id, row)
    else {
      const r = await insert('music_memories', { ...row, added_by: user?.id ?? null })
      if (r) log('music', 'music_memory', `tied “${track.title}” to a memory: “${row.title}”`, r.id, 'shared')
    }
    onDone()
  }
  return (
    <form className="space-y-4 pt-1" onSubmit={(e) => (e.preventDefault(), save())}>
      {track ? (
        <div className="rounded-sm bg-card p-2.5 shadow-paper">
          <TrackLine track={track} right={<button type="button" className="text-xs text-accent" onClick={() => setPicking(true)}>Change</button>} />
        </div>
      ) : (
        <button type="button" className="btn-ghost w-full" onClick={() => setPicking(true)}>
          <Music size={16} /> Choose the song
        </button>
      )}
      <div>
        <label className="label">The memory</label>
        <input className="field" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Our first trip" />
      </div>
      <div>
        <label className="label">The story</label>
        <textarea className="field" rows={4} value={f.story} onChange={(e) => setF({ ...f, story: e.target.value })} placeholder="Where were we? Why this song?" />
      </div>
      <div>
        <label className="label">Date (optional)</label>
        <input type="date" className="field" value={f.memory_date} onChange={(e) => setF({ ...f, memory_date: e.target.value })} />
      </div>
      <div>
        <button type="button" className="label flex items-center gap-1.5" onClick={() => setPickMem((p) => !p)}>
          <Images size={13} /> Photo from the Memory Wall <span className="font-normal normal-case tracking-normal text-accent">{pickMem ? 'close' : linked ? 'change' : 'choose'}</span>
        </button>
        {linked && !pickMem && (
          <div className="flex items-center gap-3">
            <div className="polaroid w-20 p-1 pb-3">
              <StoredImage path={linked.path} ratio={1} />
            </div>
            <span className="text-sm text-ink-soft">{linked.caption ?? fmtDate(linked.memory_date)}</span>
            <button type="button" className="text-xs text-burgundy" onClick={() => setF({ ...f, memory_id: null })}>
              Unlink
            </button>
          </div>
        )}
        {pickMem &&
          (memories.length ? (
            <div className="grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto sm:grid-cols-6">
              {memories.map((m) => (
                <button key={m.id} type="button" aria-pressed={f.memory_id === m.id} className={cx('relative aspect-square overflow-hidden', f.memory_id === m.id && 'ring-2 ring-accent ring-offset-1')} onClick={() => (setF({ ...f, memory_id: f.memory_id === m.id ? null : m.id }), setPickMem(false))}>
                  <StoredImage path={m.path} className="h-full w-full" />
                  {f.memory_id === m.id && <Check size={18} className="absolute right-1 top-1 rounded-full bg-accent p-0.5 text-white" />}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-ink-soft">No photos on the Memory Wall yet.</p>
          ))}
      </div>
      {track && <OpenInSpotify track={track} />}
      <div className="flex gap-2 pt-1">
        {mm && (
          <button type="button" className="btn-icon hover:text-burgundy" aria-label="Delete" onClick={async () => (await confirm({ title: 'Remove this song memory?', confirm: 'Remove', danger: true })) && (removeWithUndo('music_memories', mm, { label: 'Song memory' }), onDone())}>
            <Trash2 size={18} />
          </button>
        )}
        <button className="btn-accent flex-1" disabled={!track || !f.title.trim()}>
          {mm ? 'Save' : 'Add'}
        </button>
      </div>
      <TrackPicker open={picking} onClose={() => setPicking(false)} onPicked={setTrack} />
    </form>
  )
}

/** Shown inside a Memory Wall photo: the songs tied to it. */
export function SongsForMemory({ memoryId }: { memoryId: string }) {
  const { db, missing } = useData()
  const tracks = useTrackMap()
  const [adding, setAdding] = useState(false)
  if (missing.has('music_memories')) return null
  const links = db.music_memories.filter((m) => m.memory_id === memoryId)
  return (
    <div>
      <span className="label flex items-center gap-1.5">
        <Music size={13} /> The song of this moment
      </span>
      <div className="space-y-2">
        {links.map((l) => {
          const t = tracks.get(l.track_id)
          return t ? (
            <div key={l.id} className="rounded-sm bg-card p-2.5 shadow-paper">
              <TrackLine track={t} size={44} />
              {l.story && <p className="hand mt-1.5 pl-[56px] text-[19px] leading-tight text-ink-soft">{l.story}</p>}
            </div>
          ) : null
        })}
      </div>
      <button type="button" className="btn-ghost mt-2 min-h-[40px]" onClick={() => setAdding(true)}>
        <Plus size={15} /> {links.length ? 'Add another song' : 'Attach a song'}
      </button>
      <Sheet open={adding} onClose={() => setAdding(false)} theme="vinyl" variant="dialog" eyebrow="Memory Wall" title="The song of this moment">
        {adding && <MemoryForm mm={null} presetMemoryId={memoryId} onDone={() => setAdding(false)} />}
      </Sheet>
    </div>
  )
}

