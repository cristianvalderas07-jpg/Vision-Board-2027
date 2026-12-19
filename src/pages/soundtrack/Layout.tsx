import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Loader2, Disc3, ListMusic, Disc, BookHeart, NotebookPen, CalendarHeart } from 'lucide-react'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { Vinyl, Artwork, useTrackMap, SpotifyGlyph } from '../../components/music/Music'
import { spotifyConfigured, spotifyFn, redirectUri, startSpotifyConnect } from '../../lib/spotify'
import { EmptyState } from '../../components/ui'
import { MONTHS_2027, monthName, cx } from '../../lib/utils'
import type { DB, Theme } from '../../lib/types'

export const SUBNAV = [
  { to: '/soundtrack', l: 'Overview', icon: Disc3, end: true },
  { to: '/soundtrack/months', l: 'Song of the Month', icon: CalendarHeart },
  { to: '/soundtrack/playlist', l: 'Our Playlist', icon: ListMusic },
  { to: '/soundtrack/albums', l: 'Album of the Month', icon: Disc },
  { to: '/soundtrack/remind', l: 'Songs That Remind Us', icon: BookHeart },
  { to: '/soundtrack/diary', l: 'Music Diary', icon: NotebookPen },
]

/** Latest selection per month + person (older ones stay as history). */
export function latest<T extends { month: string; scope: string; selected_at: string }>(rows: T[], month: string, scope: string) {
  let best: T | undefined
  for (const r of rows) if (r.month === month && r.scope === scope && (!best || r.selected_at > best.selected_at)) best = r
  return best
}

export function useScopeName() {
  const { ownerOf } = useData()
  return (t: Theme) => (t === 'shared' ? 'Together' : ownerOf(t)?.display_name ?? (t === 'blue' ? 'Cristian' : 'Paige'))
}

/** The month to feature: this month during 2027, January before it starts, December after. */
export function featuredMonth() {
  const now = new Date().toISOString().slice(0, 7)
  return now < MONTHS_2027[0] ? MONTHS_2027[0] : now > MONTHS_2027[11] ? MONTHS_2027[11] : now
}

export function SoundtrackLayout({ children }: { children: ReactNode }) {
  const { missing } = useData()
  return (
    <div data-theme="vinyl" className="relative min-h-[100dvh] bg-paper text-ink">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <header className="relative mx-auto max-w-6xl px-5 pt-7 md:px-8 md:pt-12">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.3em] text-accent">
              <span className="h-2 w-2 rounded-full bg-accent" /> Side A · 2027
            </div>
            <h1 className="h-display mt-2 text-[44px] leading-[.86] tracking-[-0.02em] md:text-[84px]">
              OUR
              <br />
              SOUNDTRACK <span className="italic text-accent">2027</span>
            </h1>
            <p className="hand mt-3 text-2xl text-ink-soft md:text-[28px]">The music that defines our year.</p>
          </div>
          <div className="relative -mr-10 hidden shrink-0 sm:block md:mr-0">
            <Vinyl size={190} className="transition-transform duration-[3s] hover:rotate-[200deg]" />
            <svg viewBox="0 0 60 120" className="absolute -right-2 -top-3 h-32 text-ink/70" aria-hidden>
              <circle cx="48" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M48 10 L44 70 L28 96" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              <rect x="20" y="92" width="14" height="8" rx="1.5" transform="rotate(-35 27 96)" fill="currentColor" />
            </svg>
          </div>
        </div>
        <nav className="-mx-5 mt-6 flex gap-1 overflow-x-auto border-b border-line px-5 no-scrollbar md:mx-0 md:px-0" aria-label="Soundtrack sections">
          {SUBNAV.map((s) => (
            <NavLink
              key={s.to}
              to={s.to}
              end={s.end}
              className={({ isActive }) => cx('-mb-px flex min-h-[46px] shrink-0 items-center gap-1.5 border-b-2 px-3 text-[13.5px] font-medium transition', isActive ? 'border-accent text-ink' : 'border-transparent text-ink-soft hover:text-ink')}
            >
              <s.icon size={15} />
              {s.l}
            </NavLink>
          ))}
        </nav>
      </header>
      <div className="relative mx-auto max-w-6xl px-5 pb-10 pt-6 md:px-8">
        {missing.has('music_tracks') ? <EmptyState title="One small database step" body="Our Soundtrack needs migration 006_soundtrack_prefs.sql. Run it in Supabase → SQL Editor, then reload. Nothing existing is changed." /> : children}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ overview
export function SoundtrackOverview() {
  const { db, me } = useData()
  const tracks = useTrackMap()
  const scopeName = useScopeName()
  const month = featuredMonth()
  const picks = (['blue', 'green', 'shared'] as Theme[]).map((s) => ({ s, row: latest(db.songs_of_the_month, month, s) }))
  const ourYear = MONTHS_2027.map((m) => latest(db.songs_of_the_month, m, 'shared'))
  const saved = savedTrackCount(db)
  const recent = [...db.playlist_items].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5)

  return (
    <div className="space-y-12">
      <section>
        <div className="mb-4 flex items-baseline gap-3">
          <h2 className="h-display text-3xl md:text-4xl">{monthName(month)}’s songs</h2>
          <span className="hand text-2xl text-accent">{new Date().toISOString().slice(0, 7) < MONTHS_2027[0] ? 'coming up first' : month === new Date().toISOString().slice(0, 7) ? 'this month' : ''}</span>
        </div>
        <div className="grid grid-cols-3 gap-3 md:gap-6">
          {picks.map(({ s, row }) => {
            const t = row ? tracks.get(row.track_id) : undefined
            return (
              <Link key={s} to={`/soundtrack/months#${month}`} className="group">
                <div className="relative">
                  {t ? <Artwork track={t} className="w-full shadow-lift transition group-hover:-translate-y-1" /> : <EmptySleeve />}
                </div>
                <div className="mt-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">{scopeName(s)}</div>
                <div className="truncate font-serif text-[15px] md:text-lg">{t ? t.title : 'Choose a song'}</div>
                {t?.artist && <div className="truncate text-xs text-ink-soft">{t.artist}</div>}
              </Link>
            )
          })}
        </div>
      </section>

      <section className="bg-[#1d1b1a] px-5 py-7 text-[#f1ebe1] shadow-lift md:px-8 md:py-9">
        <div className="text-[11px] font-semibold uppercase tracking-[0.3em] text-[#e8684f]">The collection</div>
        <h2 className="h-display mt-1 text-3xl leading-tight md:text-5xl">12 songs. 12 months. One year.</h2>
        <div className="mt-5 grid grid-cols-6 gap-1.5 md:grid-cols-12 md:gap-2">
          {ourYear.map((r, i) => {
            const t = r ? tracks.get(r.track_id) : undefined
            return (
              <Link key={i} to={`/soundtrack/months#${MONTHS_2027[i]}`} title={t ? `${monthName(MONTHS_2027[i])}: ${t.title}` : monthName(MONTHS_2027[i])} className="relative">
                {t ? <Artwork track={t} className="w-full" /> : <div className="flex aspect-square items-center justify-center border border-dashed border-white/20 text-[10px] uppercase tracking-wider text-white/40">{monthName(MONTHS_2027[i], 'short')}</div>}
              </Link>
            )
          })}
        </div>
        <p className="mt-4 text-sm text-white/60">{ourYear.filter(Boolean).length} of 12 chosen together so far.</p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SUBNAV.slice(1).map((s) => (
          <Link key={s.to} to={s.to} className="group flex items-center gap-3 bg-card p-4 shadow-paper transition hover:-translate-y-0.5 hover:shadow-lift">
            <s.icon size={22} className="shrink-0 text-accent" />
            <span className="h-display flex-1 text-lg">{s.l}</span>
            <ArrowRight size={16} className="text-accent transition group-hover:translate-x-1" />
          </Link>
        ))}
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="bg-card p-5 shadow-paper">
          <h3 className="h-display mb-3 text-xl">Recently added</h3>
          {recent.length ? (
            <ul className="space-y-3">
              {recent.map((it) => {
                const t = tracks.get(it.track_id)
                return t ? (
                  <li key={it.id} className="flex items-center gap-3">
                    <Artwork track={t} className="w-11 shrink-0 rounded-[3px]" />
                    <div className="min-w-0">
                      <div className="truncate font-serif">{t.title}</div>
                      <div className="truncate text-xs text-ink-soft">{t.artist}</div>
                    </div>
                  </li>
                ) : null
              })}
            </ul>
          ) : (
            <p className="hand text-xl text-ink-soft">The first song of the year is waiting.</p>
          )}
        </div>
        <div className="bg-card p-5 shadow-paper">
          <h3 className="h-display mb-1 text-xl">Our music, in numbers</h3>
          <p className="mb-3 text-xs text-ink-soft">Counted from what we’ve saved here — not from Spotify listening history.</p>
          <dl className="grid grid-cols-2 gap-4">
            <Stat n={saved} l="songs & albums saved" />
            <Stat n={MONTHS_2027.filter((m) => latest(db.songs_of_the_month, m, 'shared')).length} l="couple songs chosen" />
            <Stat n={db.music_memories.length} l="songs tied to memories" />
            <Stat n={db.music_diary_entries.length} l="diary entries" />
          </dl>
          <div className="mt-4 border-t border-dashed border-line pt-3 text-xs text-ink-soft">
            <SpotifyGlyph size={13} />{' '}
            {spotifyConfigured ? (me?.spotify_name ? `Your Spotify is connected (${me.spotify_name}).` : <Link className="text-accent underline-offset-2 hover:underline" to="/settings#spotify">Connect your Spotify in Settings</Link>) : 'Spotify search is optional — pasting links works without it.'}
          </div>
        </div>
      </section>
    </div>
  )
}

const Stat = ({ n, l }: { n: number; l: string }) => (
  <div>
    <dt className="h-display text-4xl tabular-nums">{n}</dt>
    <dd className="text-xs text-ink-soft">{l}</dd>
  </div>
)

export function EmptySleeve({ label = 'Choose', className = '' }: { label?: string; className?: string }) {
  return (
    <div className={cx('relative flex aspect-square items-center justify-center overflow-hidden border border-dashed border-line bg-card/50 text-ink-soft transition group-hover:border-accent group-hover:text-accent', className)}>
      <Vinyl size={90} label="rgb(var(--line))" className="absolute -right-[30%] h-[70%] w-[70%] opacity-25" />
      <span className="relative text-[11px] font-semibold uppercase tracking-[0.2em]">+ {label}</span>
    </div>
  )
}

/** Distinct songs/albums referenced anywhere in the music section */
export function savedTrackCount(db: DB) {
  const ids = new Set<string>()
  db.playlist_items.forEach((i) => ids.add(i.track_id))
  db.songs_of_the_month.forEach((i) => ids.add(i.track_id))
  db.albums_of_the_month.forEach((i) => ids.add(i.track_id))
  db.music_memories.forEach((i) => ids.add(i.track_id))
  db.music_diary_entries.forEach((i) => i.track_id && ids.add(i.track_id))
  return ids.size
}

// ------------------------------------------------------------------ Spotify OAuth return
export function SpotifyCallback() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const toast = useToast()
  const { reload } = useData()
  const [err, setErr] = useState<string | null>(null)
  const ran = useRef(false)
  useEffect(() => {
    if (ran.current) return
    ran.current = true
    const code = params.get('code')
    const state = params.get('state')
    const expected = sessionStorage.getItem('vb27-spotify-state')
    sessionStorage.removeItem('vb27-spotify-state')
    if (params.get('error')) return setErr(params.get('error') === 'access_denied' ? 'You cancelled the Spotify connection.' : `Spotify said: ${params.get('error')}`)
    if (!code || !state || state !== expected) return setErr('This Spotify login link is no longer valid. Please try connecting again.')
    spotifyFn<{ name: string }>('exchange', { code, redirect_uri: redirectUri() })
      .then((r) => {
        toast.show(`Spotify connected — ${r.name}`)
        reload()
        nav('/settings#spotify', { replace: true })
      })
      .catch((e) => setErr(e.message))
  }, [params, nav, toast, reload])
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6 text-center">
      {err ? (
        <>
          <h1 className="h-display text-3xl">Spotify didn’t connect</h1>
          <p className="max-w-md text-sm text-ink-soft">{err}</p>
          <div className="flex gap-2">
            <button className="btn-accent" onClick={startSpotifyConnect}>
              Try again
            </button>
            <Link to="/soundtrack" className="btn-ghost">
              Back to the soundtrack
            </Link>
          </div>
        </>
      ) : (
        <>
          <Loader2 className="animate-spin text-ink-soft" />
          <p className="hand text-2xl text-ink-soft">Connecting your Spotify…</p>
        </>
      )}
    </div>
  )
}
