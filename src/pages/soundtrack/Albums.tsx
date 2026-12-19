import { useState } from 'react'
import { Repeat2 } from 'lucide-react'
import { useData } from '../../store/data'
import { play } from '../../lib/sound'
import { Sheet, AutoText } from '../../components/ui'
import { Artwork, TrackPicker, SpotifyEmbed, OpenInSpotify, useTrackMap } from '../../components/music/Music'
import { latest, useScopeName, EmptySleeve, featuredMonth } from './Layout'
import type { PersonTheme } from '../../lib/types'
import { MONTHS_2027, monthName, fmtDate, cx } from '../../lib/utils'

export default function AlbumsPage() {
  const { db, insert, user, log } = useData()
  const tracks = useTrackMap()
  const scopeName = useScopeName()
  const [picking, setPicking] = useState<{ month: string; scope: PersonTheme } | null>(null)
  const [open, setOpen] = useState<{ month: string; scope: PersonTheme } | null>(null)
  const current = featuredMonth()
  return (
    <div>
      <p className="mb-8 max-w-xl text-sm text-ink-soft">One album each, every month. A rating out of ten, a few honest words and the track you kept going back to.</p>
      <div className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
        {MONTHS_2027.map((m) => (
          <section key={m}>
            <h3 className="h-display mb-3 flex items-baseline gap-2 text-2xl">
              {monthName(m)}
              {m === current && <span className="hand text-lg text-accent">now</span>}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              {(['blue', 'green'] as PersonTheme[]).map((s) => {
                const row = latest(db.albums_of_the_month, m, s)
                const t = row ? tracks.get(row.track_id) : undefined
                return (
                  <button key={s} className="group min-w-0 text-left" onClick={() => (t ? setOpen({ month: m, scope: s }) : setPicking({ month: m, scope: s }))} aria-label={`${scopeName(s)} — album of ${monthName(m)}`}>
                    <div className="relative">
                      {t ? <Artwork track={t} className="w-full shadow-paper transition group-hover:-translate-y-1 group-hover:shadow-lift" /> : <EmptySleeve label="Album" />}
                      {row?.rating && <span className="absolute -right-1.5 -top-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-accent font-serif text-sm text-white shadow">{row.rating}</span>}
                    </div>
                    <div className={cx('mt-2 text-[10.5px] font-semibold uppercase tracking-[0.16em]', s === 'blue' ? 'text-royal' : 'text-forest')}>{scopeName(s)}</div>
                    <div className="truncate font-serif text-[15px] leading-tight">{t?.title ?? <span className="text-ink-soft/70">Not chosen</span>}</div>
                    {t?.artist && <div className="truncate text-[11.5px] text-ink-soft">{t.artist}</div>}
                  </button>
                )
              })}
            </div>
          </section>
        ))}
      </div>
      <TrackPicker
        open={!!picking}
        onClose={() => setPicking(null)}
        want="album"
        title={picking ? `${scopeName(picking.scope)}’s album of ${monthName(picking.month)}` : ''}
        onPicked={async (t) => {
          if (!picking) return
          const r = await insert('albums_of_the_month', { month: picking.month, scope: picking.scope, track_id: t.id, selected_by: user?.id ?? null, selected_at: new Date().toISOString(), rating: null, review: null, favourite_track: null })
          if (r) {
            play('chime')
            log('music', 'album_of_month', `picked “${t.title}” as album of ${monthName(picking.month)}`, r.id, picking.scope)
            setOpen(picking)
          }
        }}
      />
      <AlbumSheet sel={open} onClose={() => setOpen(null)} onChange={(s) => (setOpen(null), setPicking(s))} />
    </div>
  )
}

function AlbumSheet({ sel, onClose, onChange }: { sel: { month: string; scope: PersonTheme } | null; onClose: () => void; onChange: (s: { month: string; scope: PersonTheme }) => void }) {
  const { db, update, nameOf, removeWithUndo } = useData()
  const tracks = useTrackMap()
  const scopeName = useScopeName()
  const row = sel ? latest(db.albums_of_the_month, sel.month, sel.scope) : undefined
  const t = row ? tracks.get(row.track_id) : undefined
  return (
    <Sheet open={!!(sel && row && t)} onClose={onClose} theme="vinyl" eyebrow={sel ? `${scopeName(sel.scope)}’s album of ${monthName(sel.month)}` : ''} title={t?.title}>
      {sel && row && t && (
        <div className="space-y-5 pt-1">
          <div className="flex gap-4">
            <Artwork track={t} className="w-36 shrink-0 shadow-lift sm:w-44" />
            <div className="min-w-0 pt-1">
              <div className="font-serif text-xl leading-tight">{t.artist ?? 'Unknown artist'}</div>
              {t.release_date && <div className="text-sm text-ink-soft">{t.release_date.slice(0, 4)}</div>}
              <div className="mt-2 text-xs text-ink-soft">
                chosen by {nameOf(row.selected_by)} · {fmtDate(row.selected_at)}
              </div>
              <div className="mt-3">
                <OpenInSpotify track={t} />
              </div>
            </div>
          </div>
          <div>
            <span className="label">Rating</span>
            <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Rating out of 10">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  role="radio"
                  aria-checked={row.rating === n}
                  onClick={() => update('albums_of_the_month', row.id, { rating: row.rating === n ? null : n })}
                  className={cx('flex h-9 w-9 items-center justify-center rounded-full border font-serif text-sm transition', row.rating && n <= row.rating ? 'border-accent bg-accent text-white' : 'border-line text-ink-soft hover:border-accent')}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="label">Favourite track</label>
            <AutoText value={row.favourite_track} onSave={(v) => update('albums_of_the_month', row.id, { favourite_track: v || null })} placeholder="The one on repeat" />
          </div>
          <div>
            <label className="label">Short review</label>
            <AutoText value={row.review} onSave={(v) => update('albums_of_the_month', row.id, { review: v || null })} multiline rows={4} placeholder="A few honest words…" className="ruled w-full resize-none rounded-sm border border-line bg-card px-3 pt-[6px] font-hand text-[22px] leading-[32px] outline-none focus:border-accent" />
          </div>
          <SpotifyEmbed track={t} compact={false} />
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost" onClick={() => onChange(sel)}>
              <Repeat2 size={16} /> Change album
            </button>
            <button className="btn-ghost text-burgundy" onClick={() => (removeWithUndo('albums_of_the_month', row, { label: 'Album pick' }), onClose())}>
              Remove this pick
            </button>
          </div>
        </div>
      )}
    </Sheet>
  )
}
