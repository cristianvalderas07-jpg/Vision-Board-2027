import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { Repeat2, History } from 'lucide-react'
import { useData } from '../../store/data'
import { play } from '../../lib/sound'
import { Sheet, AutoText, Avatar } from '../../components/ui'
import { Artwork, TrackPicker, SpotifyEmbed, OpenInSpotify, useTrackMap, Vinyl } from '../../components/music/Music'
import { latest, useScopeName, EmptySleeve, featuredMonth } from './Layout'
import type { MusicTrack, Theme } from '../../lib/types'
import { MONTHS_2027, monthName, fmtDate, cx } from '../../lib/utils'

const SCOPES: Theme[] = ['blue', 'green', 'shared']

export default function SongOfMonthPage() {
  const { db, insert, user, log } = useData()
  const tracks = useTrackMap()
  const scopeName = useScopeName()
  const loc = useLocation()
  const [picking, setPicking] = useState<{ month: string; scope: Theme } | null>(null)
  const [open, setOpen] = useState<{ month: string; scope: Theme } | null>(null)
  const [celebrate, setCelebrate] = useState<{ track: MusicTrack; month: string; scope: Theme } | null>(null)
  const ourYear = MONTHS_2027.map((m) => latest(db.songs_of_the_month, m, 'shared'))
  const done = ourYear.filter(Boolean).length
  const current = featuredMonth()

  useEffect(() => {
    const id = loc.hash.replace('#', '') || current
    document.getElementById(`m-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [loc.hash, current])

  const choose = async (t: MusicTrack, month: string, scope: Theme) => {
    const row = await insert('songs_of_the_month', { month, scope, track_id: t.id, selected_by: user?.id ?? null, selected_at: new Date().toISOString(), note: null })
    if (row) {
      play('chime')
      setCelebrate({ track: t, month, scope })
      log('music', 'song_of_month', `chose “${t.title}” as ${scope === 'shared' ? 'our' : `${scopeName(scope)}’s`} song of ${monthName(month)}`, row.id, scope)
    }
  }

  return (
    <div>
      {/* the year collection */}
      <section className={cx('mb-10 px-5 py-7 shadow-lift md:px-8', done === 12 ? 'bg-[#2a1611] text-[#f6eee4]' : 'bg-[#1d1b1a] text-[#f1ebe1]')}>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.3em] text-[#e8684f]">{done === 12 ? 'Complete' : `${done} / 12`}</div>
            <h2 className="h-display mt-1 text-3xl leading-tight md:text-5xl">12 SONGS. 12 MONTHS. ONE YEAR.</h2>
          </div>
          <p className="hand text-2xl text-white/70">our couple songs</p>
        </div>
        <div className="mt-5 grid grid-cols-4 gap-1.5 sm:grid-cols-6 md:grid-cols-12 md:gap-2">
          {ourYear.map((r, i) => {
            const t = r ? tracks.get(r.track_id) : undefined
            return (
              <a key={i} href={`#m-${MONTHS_2027[i]}`} onClick={(e) => (e.preventDefault(), document.getElementById(`m-${MONTHS_2027[i]}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))} className="group relative block" title={t?.title ?? monthName(MONTHS_2027[i])}>
                {t ? <Artwork track={t} className="w-full transition group-hover:scale-[1.04]" /> : <div className="flex aspect-square items-center justify-center border border-dashed border-white/20 text-[10px] uppercase tracking-wider text-white/40">{monthName(MONTHS_2027[i], 'short')}</div>}
              </a>
            )
          })}
        </div>
      </section>

      {/* months */}
      <ol className="space-y-10">
        {MONTHS_2027.map((m, i) => (
          <li key={m} id={`m-${m}`} className="scroll-mt-28 md:scroll-mt-32">
            <div className="mb-3 flex items-baseline gap-3 border-b border-line pb-2">
              <span className="font-serif text-sm tabular-nums text-ink-soft">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="h-display text-3xl md:text-4xl">{monthName(m)}</h3>
              {m === current && <span className="hand text-xl text-accent">{new Date().toISOString().slice(0, 7) === m ? 'this month' : 'up first'}</span>}
            </div>
            <div className="grid grid-cols-3 gap-3 md:gap-6">
              {SCOPES.map((s) => {
                const row = latest(db.songs_of_the_month, m, s)
                const t = row ? tracks.get(row.track_id) : undefined
                return (
                  <button key={s} className="group min-w-0 text-left" onClick={() => (t ? setOpen({ month: m, scope: s }) : setPicking({ month: m, scope: s }))} aria-label={`${scopeName(s)} — ${monthName(m)}${t ? `: ${t.title}` : ': choose a song'}`}>
                    {t ? <Artwork track={t} className="w-full shadow-paper transition duration-300 group-hover:-translate-y-1 group-hover:shadow-lift" /> : <EmptySleeve label="Song" />}
                    <div className={cx('mt-2 text-[10.5px] font-semibold uppercase tracking-[0.16em]', s === 'blue' ? 'text-royal' : s === 'green' ? 'text-forest' : 'text-accent')}>{scopeName(s)}</div>
                    <div className="truncate font-serif text-[14px] leading-tight md:text-[17px]">{t?.title ?? <span className="text-ink-soft/70">Not chosen yet</span>}</div>
                    {t?.artist && <div className="truncate text-[11.5px] text-ink-soft">{t.artist}</div>}
                  </button>
                )
              })}
            </div>
          </li>
        ))}
      </ol>

      <TrackPicker open={!!picking} onClose={() => setPicking(null)} title={picking ? `${picking.scope === 'shared' ? 'Our' : `${scopeName(picking.scope)}’s`} song of ${monthName(picking.month)}` : ''} onPicked={(t) => picking && choose(t, picking.month, picking.scope)} />
      <SelectionSheet sel={open} onClose={() => setOpen(null)} onChange={(s) => (setOpen(null), setPicking(s))} />
      {celebrate && <Celebration {...celebrate} label={celebrate.scope === 'shared' ? 'Our song of' : `${scopeName(celebrate.scope)}’s song of`} onDone={() => setCelebrate(null)} />}
    </div>
  )
}

function SelectionSheet({ sel, onClose, onChange }: { sel: { month: string; scope: Theme } | null; onClose: () => void; onChange: (s: { month: string; scope: Theme }) => void }) {
  const { db, update, nameOf, removeWithUndo } = useData()
  const tracks = useTrackMap()
  const scopeName = useScopeName()
  const row = sel ? latest(db.songs_of_the_month, sel.month, sel.scope) : undefined
  const t = row ? tracks.get(row.track_id) : undefined
  const history = sel ? db.songs_of_the_month.filter((r) => r.month === sel.month && r.scope === sel.scope && r.id !== row?.id).sort((a, b) => b.selected_at.localeCompare(a.selected_at)) : []
  const p = db.profiles.find((x) => x.id === row?.selected_by)
  return (
    <Sheet open={!!(sel && row && t)} onClose={onClose} theme="vinyl" eyebrow={sel ? `${sel.scope === 'shared' ? 'Our' : `${scopeName(sel.scope)}’s`} song of ${monthName(sel.month)}` : ''} title={t?.title}>
      {sel && row && t && (
        <div className="space-y-5 pt-1">
          <div className="flex gap-4">
            <Artwork track={t} className="w-36 shrink-0 shadow-lift sm:w-44" />
            <div className="min-w-0 pt-1">
              <div className="font-serif text-xl leading-tight">{t.artist ?? 'Unknown artist'}</div>
              {t.album && <div className="text-sm text-ink-soft">{t.album}</div>}
              <div className="mt-3 flex items-center gap-2 text-xs text-ink-soft">
                <Avatar name={p?.display_name ?? '?'} theme={p?.theme} size={20} /> chosen by {nameOf(row.selected_by)} · {fmtDate(row.selected_at)}
              </div>
              <div className="mt-3">
                <OpenInSpotify track={t} />
              </div>
            </div>
          </div>
          <SpotifyEmbed track={t} />
          <div>
            <label className="label">Why this song</label>
            <AutoText value={row.note} onSave={(v) => update('songs_of_the_month', row.id, { note: v || null })} multiline rows={3} placeholder="What it meant this month…" className="ruled w-full resize-none rounded-sm border border-line bg-card px-3 pt-[6px] font-hand text-[22px] leading-[32px] outline-none focus:border-accent" />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost" onClick={() => onChange(sel)}>
              <Repeat2 size={16} /> Change song
            </button>
            <button className="btn-ghost text-burgundy" onClick={() => (removeWithUndo('songs_of_the_month', row, { label: 'Selection' }), onClose())}>
              Remove this pick
            </button>
          </div>
          {history.length > 0 && (
            <div>
              <div className="label flex items-center gap-1.5">
                <History size={13} /> Earlier picks for this month
              </div>
              <ul className="space-y-2">
                {history.map((h) => {
                  const ht = tracks.get(h.track_id)
                  return ht ? (
                    <li key={h.id} className="flex items-center gap-3 text-sm">
                      <Artwork track={ht} className="w-10 shrink-0 rounded-[3px] opacity-80" />
                      <span className="min-w-0 flex-1 truncate">
                        {ht.title} <span className="text-ink-soft">· {ht.artist}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-ink-soft">{fmtDate(h.selected_at, { day: 'numeric', month: 'short' })}</span>
                    </li>
                  ) : null
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </Sheet>
  )
}

/** A record slides out of its sleeve and spins once. */
function Celebration({ track, month, label, onDone }: { track: MusicTrack; month: string; scope: Theme; label: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2600)
    return () => clearTimeout(t)
  }, [onDone])
  return createPortal(
    <div className="fixed inset-0 z-[95] flex animate-fade items-center justify-center bg-[#120f0c]/80 p-6" onClick={onDone} role="status" aria-live="polite">
      <div className="text-center text-[#f1ebe1]">
        <div className="relative mx-auto h-48 w-64">
          <div className="absolute left-[30%] top-0 h-48 w-48 animate-[record-out_1s_.25s_cubic-bezier(.2,.8,.2,1)_both]">
            <Vinyl size={192} spin label="#c2412d" />
          </div>
          <div className="absolute left-0 top-0 w-48 shadow-2xl">
            <Artwork track={track} className="w-full" />
          </div>
        </div>
        <div className="mt-6 text-[11px] font-semibold uppercase tracking-[0.3em] text-[#e8684f]">
          {label} {monthName(month)}
        </div>
        <div className="h-display mt-1 text-3xl">{track.title}</div>
        {track.artist && <div className="hand text-2xl text-white/70">{track.artist}</div>}
      </div>
    </div>,
    document.body,
  )
}
