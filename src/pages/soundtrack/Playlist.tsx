import { useEffect, useState } from 'react'
import { Plus, Heart, Trash2, GripVertical, Pencil, Loader2, RefreshCw, ExternalLink, Check } from 'lucide-react'
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy, sortableKeyboardCoordinates, arrayMove } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { AutoText, EmptyState, Sheet, useConfirm, Avatar } from '../../components/ui'
import { TrackPicker, TrackLine, useTrackMap, Vinyl, SpotifyGlyph, Artwork } from '../../components/music/Music'
import { spotifyConfigured, spotifyFn } from '../../lib/spotify'
import type { MusicCollection, PlaylistItem } from '../../lib/types'
import { between, cx, fmtDate, timeAgo } from '../../lib/utils'

const SUGGESTED = ['Road Trips', 'Sydney Life', 'Date Nights', 'Summer Memories', 'Songs That Remind Us of Each Other']

export default function PlaylistPage() {
  const { db, insert, log } = useData()
  const cols = [...db.music_collections].sort((a, b) => a.position - b.position)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const active = cols.find((c) => c.id === activeId) ?? cols[0]

  const create = async (title: string) => {
    const r = await insert('music_collections', { title, position: Math.max(0, ...cols.map((c) => c.position)) + 1 })
    if (r) {
      setActiveId(r.id)
      log('music', 'collection', `started a new collection: “${title}”`, r.id, 'shared')
    }
  }

  return (
    <div>
      <div className="-mx-5 mb-6 flex gap-2 overflow-x-auto px-5 pb-1 no-scrollbar md:mx-0 md:flex-wrap md:px-0">
        {cols.map((c) => (
          <button key={c.id} onClick={() => setActiveId(c.id)} className={cx('chip min-h-[42px] shrink-0 px-4', c.id === active?.id && 'chip-on')}>
            {c.title}
            <span className="opacity-55">{db.playlist_items.filter((i) => i.collection_id === c.id).length}</span>
          </button>
        ))}
        <button className="chip min-h-[42px] shrink-0 border-dashed px-4" onClick={() => setNewOpen(true)}>
          <Plus size={14} /> New collection
        </button>
      </div>
      {active ? (
        <CollectionView key={active.id} col={active} />
      ) : (
        <EmptyState art={<Vinyl size={90} />} title="Start our 2027 playlist" body="A collection is a little mixtape: Our 2027, Road Trips, Date Nights…" action={<button className="btn-accent" onClick={() => create('Our 2027')}>Create “Our 2027”</button>} />
      )}
      <NewCollection open={newOpen} onClose={() => setNewOpen(false)} existing={cols.map((c) => c.title)} onCreate={(t) => (create(t), setNewOpen(false))} />
    </div>
  )
}

function NewCollection({ open, onClose, existing, onCreate }: { open: boolean; onClose: () => void; existing: string[]; onCreate: (t: string) => void }) {
  const [t, setT] = useState('')
  useEffect(() => setT(''), [open])
  return (
    <Sheet open={open} onClose={onClose} theme="vinyl" title="A new collection" eyebrow="Playlist" variant="dialog">
      <form className="space-y-3 pt-1" onSubmit={(e) => (e.preventDefault(), t.trim() && onCreate(t.trim()))}>
        <input autoFocus className="field" placeholder="e.g. Date Nights" value={t} onChange={(e) => setT(e.target.value)} />
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTED.filter((s) => !existing.includes(s)).map((s) => (
            <button type="button" key={s} className="chip" onClick={() => setT(s)}>
              {s}
            </button>
          ))}
        </div>
        <button className="btn-accent w-full" disabled={!t.trim()}>
          Create collection
        </button>
      </form>
    </Sheet>
  )
}

function CollectionView({ col }: { col: MusicCollection }) {
  const { db, insert, update, removeWithUndo, log, user, me, nameOf } = useData()
  const tracks = useTrackMap()
  const toast = useToast()
  const confirm = useConfirm()
  const [picking, setPicking] = useState(false)
  const [favOnly, setFavOnly] = useState(false)
  const [editing, setEditing] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const items = db.playlist_items.filter((i) => i.collection_id === col.id).sort((a, b) => a.position - b.position)
  const shown = favOnly ? items.filter((i) => i.favourite) : items
  const connected = spotifyConfigured && !!me?.spotify_name
  const syncable = items.filter((i) => {
    const t = tracks.get(i.track_id)
    return t?.kind === 'track' && t.spotify_uri?.startsWith('spotify:track:')
  }).length
  const syncedByMe = col.spotify_synced_by === user?.id
  const changedSinceSync = col.spotify_synced_at ? items.some((i) => i.created_at > col.spotify_synced_at! || i.updated_at > col.spotify_synced_at!) : false

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    const from = items.findIndex((i) => i.id === e.active.id)
    const to = items.findIndex((i) => i.id === e.over!.id)
    const next = arrayMove(items, from, to)
    update('playlist_items', String(e.active.id), { position: between(next[to - 1]?.position, next[to + 1]?.position) })
  }

  const sync = async () => {
    setSyncing(true)
    try {
      const r = await spotifyFn<{ url: string; count: number; skipped: number }>('sync_playlist', { collection_id: col.id })
      toast.show(`Synced ${r.count} song${r.count === 1 ? '' : 's'} to your Spotify${r.skipped ? ` (${r.skipped} without a Spotify link skipped)` : ''}`)
      log('music', 'collection', `synced “${col.title}” to Spotify`, col.id, 'shared')
    } catch (e: any) {
      toast.show(e.message, { tone: 'error', ms: 7000 })
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[300px_1fr]">
      {/* sleeve */}
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="relative mx-auto max-w-[300px]">
          <Vinyl size={300} className="absolute left-[18%] top-0 h-full w-full" />
          <div className="relative grid aspect-square w-[88%] grid-cols-2 grid-rows-2 overflow-hidden bg-[#26211c] shadow-lift">
            {items.slice(0, 4).map((i) => {
              const t = tracks.get(i.track_id)
              return t?.artwork_url || t?.artwork_path ? <TrackCover key={i.id} id={i.track_id} /> : <div key={i.id} className="bg-[#2f2924]" />
            })}
            {items.length < 4 && Array.from({ length: 4 - Math.min(4, items.length) }, (_, k) => <div key={'e' + k} className="bg-[#2f2924]" />)}
          </div>
        </div>
        <div className="mt-5">
          {editing ? (
            <div className="space-y-2">
              <AutoText value={col.title} onSave={(v) => v.trim() && update('music_collections', col.id, { title: v.trim() })} className="field font-serif text-lg" ariaLabel="Collection name" />
              <AutoText value={col.description} onSave={(v) => update('music_collections', col.id, { description: v || null })} multiline rows={2} placeholder="What it’s about" className="field text-sm" />
              <div className="flex gap-2">
                <button className="btn-ghost flex-1" onClick={() => setEditing(false)}>
                  <Check size={15} /> Done
                </button>
                <button
                  className="btn-icon hover:text-burgundy"
                  aria-label="Delete collection"
                  onClick={async () => (await confirm({ title: `Delete “${col.title}”?`, body: 'The collection and its list go; the songs used elsewhere stay. Nothing is removed from Spotify.', confirm: 'Delete', danger: true })) && removeWithUndo('music_collections', col, { label: 'Collection', children: [{ table: 'playlist_items', rows: items }] })}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-start gap-2">
                <h2 className="h-display flex-1 text-3xl leading-tight">{col.title}</h2>
                <button className="btn-icon h-9 w-9" aria-label="Edit collection" onClick={() => setEditing(true)}>
                  <Pencil size={15} />
                </button>
              </div>
              {col.description && <p className="mt-1 text-sm text-ink-soft">{col.description}</p>}
              <p className="mt-1 text-xs text-ink-soft">
                {items.length} song{items.length === 1 ? '' : 's'} · {items.filter((i) => i.favourite).length} favourite{items.filter((i) => i.favourite).length === 1 ? '' : 's'}
              </p>
            </>
          )}
        </div>

        {/* Spotify status — honest about what is and isn't on Spotify */}
        <div className="mt-5 rounded-sm border border-line bg-card/70 p-3.5 text-xs leading-relaxed">
          <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-ink">
            <SpotifyGlyph size={14} /> On Spotify
          </div>
          {col.spotify_synced_at ? (
            <p className="text-ink-soft">
              Last synced {timeAgo(col.spotify_synced_at)} to {syncedByMe ? 'your' : `${nameOf(col.spotify_synced_by)}’s`} account
              {changedSinceSync && <b className="text-accent"> · changes since then aren’t on Spotify yet</b>}.
            </p>
          ) : (
            <p className="text-ink-soft">Saved in Vision Board only — not on Spotify.</p>
          )}
          {col.spotify_playlist_url && syncedByMe && (
            <a className="mt-1 inline-flex items-center gap-1 text-accent hover:underline" href={col.spotify_playlist_url} target="_blank" rel="noopener noreferrer">
              Open playlist <ExternalLink size={11} />
            </a>
          )}
          {connected ? (
            <button className="btn-ghost mt-2.5 w-full min-h-[40px]" onClick={sync} disabled={syncing || !syncable}>
              {syncing ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} {col.spotify_synced_at && syncedByMe ? 'Update on Spotify' : 'Save as a Spotify playlist'}
            </button>
          ) : (
            <p className="mt-2 text-ink-soft">{spotifyConfigured ? 'Connect Spotify in Settings to save this as a real playlist.' : 'Every song opens in Spotify with one tap.'}</p>
          )}
          {connected && syncable < items.length && <p className="mt-1.5 text-ink-soft">{items.length - syncable} item(s) without a Spotify song link will be skipped.</p>}
        </div>
      </aside>

      {/* tracks */}
      <section>
        <div className="mb-3 flex items-center gap-2">
          <button className="btn-accent rounded-full" onClick={() => setPicking(true)}>
            <Plus size={16} /> Add a song
          </button>
          <button className={cx('chip ml-auto', favOnly && 'chip-on')} onClick={() => setFavOnly((f) => !f)} aria-pressed={favOnly}>
            <Heart size={13} className={favOnly ? 'fill-current' : ''} /> Favourites
          </button>
        </div>
        {!shown.length ? (
          <EmptyState title={favOnly ? 'No favourites yet' : 'An empty record'} body={favOnly ? 'Tap the heart on a song to mark it.' : 'Add the first song that sounds like this part of the year.'} />
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={shown.map((i) => i.id)} strategy={verticalListSortingStrategy}>
              <ol className="divide-y divide-line/70 bg-card shadow-paper">
                {shown.map((it, idx) => (
                  <Row key={it.id} it={it} n={idx + 1} draggable={!favOnly} />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}
      </section>

      <TrackPicker
        open={picking}
        onClose={() => setPicking(false)}
        title={`Add to “${col.title}”`}
        onPicked={async (t) => {
          if (items.some((i) => i.track_id === t.id)) return toast.show('That song is already in this collection')
          await insert('playlist_items', { collection_id: col.id, track_id: t.id, position: (items.at(-1)?.position ?? 0) + 1, added_by: user?.id ?? null, favourite: false, note: null })
          log('music', 'playlist', `added “${t.title}” to ${col.title}`, col.id, 'shared')
        }}
      />
    </div>
  )
}

function TrackCover({ id }: { id: string }) {
  const t = useTrackMap().get(id)
  return t ? <Artwork track={t} className="h-full w-full" /> : null
}

function Row({ it, n, draggable }: { it: PlaylistItem; n: number; draggable: boolean }) {
  const { db, update, removeWithUndo } = useData()
  const tracks = useTrackMap()
  const t = tracks.get(it.track_id)
  const [noteOpen, setNoteOpen] = useState(false)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: it.id, disabled: !draggable })
  const p = db.profiles.find((x) => x.id === it.added_by)
  if (!t) return null
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cx('relative bg-card px-2 py-2.5 sm:px-3', isDragging && 'z-10 shadow-lift')}>
      <div className="flex items-start gap-2">
        {draggable ? (
          <button {...attributes} {...listeners} style={{ touchAction: 'none' }} className="mt-3 flex h-8 w-6 shrink-0 cursor-grab items-center justify-center text-ink-soft/60 active:cursor-grabbing" aria-label="Drag to reorder">
            <GripVertical size={16} />
          </button>
        ) : (
          <span className="mt-4 w-6 shrink-0 text-center text-xs tabular-nums text-ink-soft">{n}</span>
        )}
        <div className="min-w-0 flex-1">
          <TrackLine
            track={t}
            size={52}
            right={
              <>
                <button className={cx('btn-icon h-9 w-9 shrink-0', it.favourite && 'text-accent')} aria-pressed={it.favourite} aria-label={it.favourite ? 'Unmark favourite' : 'Mark as favourite'} onClick={() => update('playlist_items', it.id, { favourite: !it.favourite })}>
                  <Heart size={16} className={it.favourite ? 'fill-current' : ''} />
                </button>
                <button className="btn-icon h-9 w-9 shrink-0 max-sm:hidden" aria-label="Note" onClick={() => setNoteOpen((o) => !o)}>
                  <Pencil size={15} />
                </button>
                <button className="btn-icon h-9 w-9 shrink-0 hover:text-burgundy" aria-label="Remove from collection" onClick={() => removeWithUndo('playlist_items', it, { message: `“${t.title}” removed from the collection` })}>
                  <Trash2 size={15} />
                </button>
              </>
            }
            onClick={() => setNoteOpen((o) => !o)}
          />
          {(noteOpen || it.note) && (
            <div className="mt-1.5 flex items-center gap-2 pl-[64px]">
              <AutoText value={it.note} onSave={(v) => update('playlist_items', it.id, { note: v || null })} placeholder="A note about this song…" className="hand w-full bg-transparent text-[20px] leading-tight text-accent outline-none placeholder:text-ink-soft/40" ariaLabel="Note" />
              {p && (
                <span title={`Added by ${p.display_name} · ${fmtDate(it.created_at)}`}>
                  <Avatar name={p.display_name} theme={p.theme} size={18} />
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  )
}
