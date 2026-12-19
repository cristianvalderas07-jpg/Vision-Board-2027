import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, Link2, PenLine, Loader2, ExternalLink, Play, X, ChevronLeft, Music2, Check } from 'lucide-react'
import { useData } from '../../store/data'
import { Sheet, StoredImage, UploadButton } from '../ui'
import { DropZone } from '../DropZone'
import { useCollectImages } from '../../store/imageActions'
import { spotifyConfigured, spotifySearch, spotifyLookup, spotifyArtistAlbums, parseSpotifyUrl, isSpotifyShortLink, oembed, embedUrl, type FoundItem } from '../../lib/spotify'
import type { MusicKind, MusicTrack } from '../../lib/types'
import { cx } from '../../lib/utils'

export const useTrackMap = () => {
  const { db } = useData()
  return useMemo(() => new Map(db.music_tracks.map((t) => [t.id, t])), [db.music_tracks])
}

// ------------------------------------------------------------------ vinyl + artwork
export function Vinyl({ size = 120, label = 'rgb(var(--accent))', spin = false, className = '' }: { size?: number; label?: string; spin?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={cx(spin && 'animate-[spin_3.2s_linear_infinite]', className)} aria-hidden>
      <circle cx="50" cy="50" r="49" fill="#141210" />
      {[44, 40, 36, 32, 28, 24].map((r) => (
        <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#2c2925" strokeWidth=".6" />
      ))}
      <path d="M20 26a38 38 0 0118-12" stroke="#ffffff" strokeOpacity=".12" strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="50" cy="50" r="16" style={{ fill: label }} />
      <circle cx="50" cy="50" r="13" fill="none" stroke="#fff" strokeOpacity=".25" strokeWidth=".5" />
      <circle cx="50" cy="50" r="1.8" fill="#141210" />
    </svg>
  )
}

/** Square album artwork, or a vinyl sleeve placeholder. */
export function Artwork({ track, className = '', alt }: { track?: Pick<MusicTrack, 'artwork_url' | 'artwork_path' | 'title' | 'kind'> | null; className?: string; alt?: string }) {
  const [broken, setBroken] = useState(false)
  if (track?.artwork_path) return <StoredImage path={track.artwork_path} alt={alt ?? track.title} className={cx('aspect-square', className)} />
  if (track?.artwork_url && !broken)
    return (
      <div className={cx('relative aspect-square overflow-hidden bg-soft', className)}>
        <img src={track.artwork_url} alt={alt ?? track.title} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="h-full w-full object-cover" />
      </div>
    )
  return (
    <div className={cx('relative flex aspect-square items-center justify-center overflow-hidden bg-[#26211c]', className)} aria-label={track?.title}>
      <Vinyl size={200} className="absolute -right-[22%] h-[86%] w-[86%] opacity-90" />
      <div className="absolute inset-y-0 left-0 w-[62%] bg-gradient-to-br from-[#3b332b] to-[#2a241f] shadow-[6px_0_16px_rgba(0,0,0,.35)]" />
      <Music2 className="relative -ml-[30%] text-[#d9cdb8]/70" size={26} strokeWidth={1.4} />
    </div>
  )
}

export function SpotifyEmbed({ track, compact = true }: { track: Pick<MusicTrack, 'spotify_id' | 'kind' | 'title'>; compact?: boolean }) {
  const src = embedUrl(track)
  if (!src) return null
  return (
    <iframe
      title={`Spotify: ${track.title}`}
      src={src}
      width="100%"
      height={compact && track.kind === 'track' ? 80 : 152}
      loading="lazy"
      className="rounded-[12px] border-0"
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
    />
  )
}

export function OpenInSpotify({ track, className = '' }: { track: Pick<MusicTrack, 'spotify_url'>; className?: string }) {
  if (!track.spotify_url) return null
  return (
    <a href={track.spotify_url} target="_blank" rel="noopener noreferrer" data-sound="none" className={cx('inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#1ed760] px-3.5 text-[12.5px] font-semibold text-[#0b2614] hover:brightness-105', className)}>
      <SpotifyGlyph /> Open in Spotify <ExternalLink size={12} />
    </a>
  )
}

export const SpotifyGlyph = ({ size = 15 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
    <circle cx="12" cy="12" r="12" fill="currentColor" opacity=".9" />
    <path d="M6.5 9.3c3.7-1.1 8-.8 11.2 1M7.2 12.4c3-.8 6.3-.5 8.9.9M7.9 15.3c2.3-.6 4.7-.4 6.6.7" stroke="#1ed760" strokeWidth="1.7" strokeLinecap="round" fill="none" />
  </svg>
)

/** One line: artwork, title, artist, inline play + open. */
export function TrackLine({ track, right, onClick, size = 52 }: { track: MusicTrack; right?: React.ReactNode; onClick?: () => void; size?: number }) {
  const [playing, setPlaying] = useState(false)
  const canEmbed = !!embedUrl(track)
  return (
    <div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={onClick} className="shrink-0" style={{ width: size }} aria-label={track.title} disabled={!onClick}>
          <Artwork track={track} className="w-full rounded-[3px] shadow-paper" />
        </button>
        <button type="button" onClick={onClick} disabled={!onClick} className="min-w-0 flex-1 text-left">
          <span className="block truncate font-serif text-[16px] leading-tight">{track.title}</span>
          <span className="block truncate text-[12.5px] text-ink-soft">{[track.artist, track.kind === 'album' ? 'Album' : track.album].filter(Boolean).join(' · ') || '—'}</span>
        </button>
        {canEmbed && (
          <button type="button" data-sound="none" className={cx('btn-icon h-9 w-9 shrink-0', playing && 'bg-[#1ed760]/15 text-[#1a9c4b]')} onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Hide Spotify player' : 'Play with Spotify'} aria-pressed={playing}>
            {playing ? <X size={16} /> : <Play size={16} />}
          </button>
        )}
        {right}
      </div>
      {playing && (
        <div className="mt-2 animate-rise">
          <SpotifyEmbed track={track} />
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ track picker
type Mode = 'spotify' | 'link' | 'manual'

/**
 * Pick or create a song/album. Saves a music_tracks row (re-using an existing
 * one with the same Spotify id) and hands it back.
 */
export function TrackPicker({ open, onClose, onPicked, want = 'track', title = 'Choose a song' }: { open: boolean; onClose: () => void; onPicked: (t: MusicTrack) => void; want?: 'track' | 'album'; title?: string }) {
  const { me } = useData()
  const connected = spotifyConfigured && !!me?.spotify_name
  const [mode, setMode] = useState<Mode>(connected ? 'spotify' : 'link')
  useEffect(() => {
    if (open) setMode(connected ? 'spotify' : 'link')
  }, [open, connected])
  const save = useSaveTrack()
  const pick = async (f: Partial<MusicTrack> & { title: string }) => {
    const t = await save(f)
    if (t) {
      onPicked(t)
      onClose()
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title={title} eyebrow={want === 'album' ? 'Album' : 'Song'} variant="dialog" theme="vinyl">
      <div className="mb-4 grid grid-cols-3 gap-1 rounded-full border border-line bg-card p-1" role="tablist">
        {(
          [
            ['spotify', 'Search Spotify', Search],
            ['link', 'Paste a link', Link2],
            ['manual', 'Type it in', PenLine],
          ] as const
        ).map(([m, l, I]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={cx('flex min-h-[38px] items-center justify-center gap-1.5 rounded-full px-2 text-[12px] font-medium transition', mode === m ? 'bg-ink text-card' : 'text-ink-soft hover:text-ink')}>
            <I size={14} /> <span className="truncate">{l}</span>
          </button>
        ))}
      </div>
      {mode === 'spotify' && (connected ? <SpotifySearchPane want={want} onPick={pick} /> : <NotConnected configured={spotifyConfigured} onLink={() => setMode('link')} />)}
      {mode === 'link' && <LinkPane want={want} onPick={pick} connected={connected} />}
      {mode === 'manual' && <ManualPane want={want} onPick={pick} />}
    </Sheet>
  )
}

function NotConnected({ configured, onLink }: { configured: boolean; onLink: () => void }) {
  return (
    <div className="rounded-sm border border-dashed border-line p-5 text-center text-sm text-ink-soft">
      <SpotifyGlyph size={28} />
      <p className="mt-2">
        {configured ? 'Connect your Spotify account in Settings to search here.' : 'Spotify search needs a one-time setup (see the README). Until then, pasting a Spotify link works just as well.'}
      </p>
      <button className="btn-accent mt-4" onClick={onLink}>
        Paste a Spotify link instead
      </button>
    </div>
  )
}

export function useSaveTrack() {
  const { db, insert } = useData()
  return async (f: Partial<MusicTrack> & { title: string }) => {
    if (f.spotify_id) {
      const existing = db.music_tracks.find((t) => t.spotify_id === f.spotify_id && t.kind === (f.kind ?? 'track'))
      if (existing) return existing
    }
    return insert('music_tracks', { kind: 'track', source: 'manual', artist: null, album: null, artwork_url: null, artwork_path: null, spotify_url: null, spotify_id: null, spotify_uri: null, duration_ms: null, release_date: null, ...f })
  }
}

function ResultRow({ it, onPick, onDrill }: { it: FoundItem; onPick: () => void; onDrill?: () => void }) {
  return (
    <li>
      <button onClick={onDrill ?? onPick} className="flex min-h-[60px] w-full items-center gap-3 rounded-sm px-1 py-1.5 text-left transition hover:bg-ink/[.04]">
        <Artwork track={{ artwork_url: it.artwork_url, artwork_path: null, title: it.title, kind: it.kind }} className={cx('w-12 shrink-0', it.kind === 'artist' ? 'rounded-full' : 'rounded-[3px]')} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-serif text-[16px]">{it.title}</span>
          <span className="block truncate text-xs text-ink-soft">{it.kind === 'artist' ? 'Artist — see albums' : [it.artist, it.kind === 'album' ? `Album${it.release_date ? ` · ${it.release_date.slice(0, 4)}` : ''}` : it.album].filter(Boolean).join(' · ')}</span>
        </span>
        {!onDrill && <Check size={16} className="shrink-0 text-ink-soft/40" />}
      </button>
    </li>
  )
}

function SpotifySearchPane({ want, onPick }: { want: 'track' | 'album'; onPick: (f: FoundItem) => void }) {
  const [q, setQ] = useState('')
  const [type, setType] = useState<'track' | 'album' | 'artist'>(want)
  const [items, setItems] = useState<FoundItem[]>([])
  const [artist, setArtist] = useState<FoundItem | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const seq = useRef(0)
  useEffect(() => {
    if (artist) return
    const s = ++seq.current
    if (q.trim().length < 2) return setItems([])
    const t = setTimeout(async () => {
      setBusy(true)
      setErr(null)
      try {
        const r = await spotifySearch(q, type)
        if (s === seq.current) setItems(r)
      } catch (e: any) {
        if (s === seq.current) setErr(e.message)
      } finally {
        if (s === seq.current) setBusy(false)
      }
    }, 350)
    return () => clearTimeout(t)
  }, [q, type, artist])
  const drill = async (a: FoundItem) => {
    setArtist(a)
    setBusy(true)
    try {
      setItems(await spotifyArtistAlbums(a.spotify_id!))
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      {artist ? (
        <button className="mb-3 flex items-center gap-1 text-sm text-ink-soft hover:text-ink" onClick={() => (setArtist(null), setItems([]))}>
          <ChevronLeft size={16} /> {artist.title} — albums
        </button>
      ) : (
        <>
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input autoFocus className="field pl-9 pr-9" placeholder={type === 'track' ? 'Song or artist…' : type === 'album' ? 'Album or artist…' : 'Artist…'} value={q} onChange={(e) => setQ(e.target.value)} />
            {busy && <Loader2 size={16} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-ink-soft" />}
          </div>
          <div className="mt-2 flex gap-1.5">
            {(['track', 'album', 'artist'] as const).map((t) => (
              <button key={t} className={cx('chip', type === t && 'chip-on')} onClick={() => setType(t)}>
                {t === 'track' ? 'Songs' : t === 'album' ? 'Albums' : 'Artists'}
              </button>
            ))}
          </div>
        </>
      )}
      {err && <p className="mt-3 text-sm text-burgundy">{err}</p>}
      <ul className="mt-3 divide-y divide-line/60">
        {items.map((it) => (
          <ResultRow key={it.spotify_id ?? it.title} it={it} onPick={() => onPick(it)} onDrill={it.kind === 'artist' ? () => drill(it) : undefined} />
        ))}
      </ul>
      {!busy && !err && q.trim().length >= 2 && !items.length && !artist && <p className="mt-4 text-center text-sm text-ink-soft">No results.</p>}
      <p className="mt-4 text-[11px] text-ink-soft">Results come from Spotify (up to 10 at a time).</p>
    </div>
  )
}

function LinkPane({ want, onPick, connected }: { want: 'track' | 'album'; onPick: (f: Partial<MusicTrack> & { title: string }) => void; connected: boolean }) {
  const [url, setUrl] = useState('')
  const [found, setFound] = useState<FoundItem | null>(null)
  const [artist, setArtist] = useState('')
  const [album, setAlbum] = useState('')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const look = async (raw: string) => {
    setMsg(null)
    setFound(null)
    const parsed = parseSpotifyUrl(raw)
    if (!parsed && !isSpotifyShortLink(raw)) {
      if (raw.trim()) setMsg('That doesn’t look like a Spotify link. In Spotify: ••• → Share → Copy link.')
      return
    }
    setBusy(true)
    try {
      let f: FoundItem | null = null
      if (connected && parsed && (parsed.kind === 'track' || parsed.kind === 'album' || parsed.kind === 'artist')) f = await spotifyLookup(parsed.kind, parsed.id).catch(() => null)
      if (!f) f = await oembed(raw).catch(() => null)
      if (!f && parsed) f = { kind: parsed.kind === 'album' ? 'album' : parsed.kind === 'track' ? 'track' : 'other', title: '', artist: null, album: null, artwork_url: null, spotify_url: parsed.url, spotify_id: parsed.id, spotify_uri: `spotify:${parsed.kind}:${parsed.id}`, source: 'link' }
      if (!f) return setMsg('Couldn’t read that link — try “Type it in”.')
      setFound(f)
      setTitle(f.title)
      setArtist(f.artist ?? '')
      setAlbum(f.album ?? (f.kind === 'album' ? f.title : ''))
      if (!f.title) setMsg('Spotify didn’t share the details for this link — fill them in below.')
      else if (f.source === 'link') setMsg('Title and artwork came from the link. Add the artist below.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-3">
      <div className="relative">
        <Link2 size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
        <input
          autoFocus
          inputMode="url"
          className="field pl-9"
          placeholder="https://open.spotify.com/track/…"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onPaste={(e) => {
            const v = e.clipboardData.getData('text')
            setTimeout(() => look(v), 0)
          }}
          onBlur={() => url && !found && look(url)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), look(url))}
        />
      </div>
      {busy && (
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <Loader2 size={15} className="animate-spin" /> Reading the link…
        </p>
      )}
      {msg && <p className="text-xs text-ink-soft">{msg}</p>}
      {found && (
        <div className="flex gap-3 rounded-sm bg-card p-3 shadow-paper">
          <Artwork track={{ artwork_url: found.artwork_url, artwork_path: null, title, kind: found.kind }} className="w-24 shrink-0 rounded-[3px]" />
          <div className="min-w-0 flex-1 space-y-2">
            <input className="field py-2" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={want === 'album' ? 'Album' : 'Song title'} aria-label="Title" />
            <input className="field py-2" value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Artist" aria-label="Artist" />
            {found.kind !== 'album' && <input className="field py-2" value={album} onChange={(e) => setAlbum(e.target.value)} placeholder="Album (optional)" aria-label="Album" />}
          </div>
        </div>
      )}
      {found && (
        <button className="btn-accent w-full" disabled={!title.trim()} onClick={() => onPick({ ...found, title: title.trim(), artist: artist.trim() || null, album: album.trim() || null } as any)}>
          Use this {found.kind === 'album' ? 'album' : 'song'}
        </button>
      )}
      {!found && !busy && (
        <p className="text-[11px] leading-relaxed text-ink-soft">
          Works without any Spotify setup. In Spotify, tap <b>•••</b> → <b>Share</b> → <b>Copy link</b>, then paste it here.
        </p>
      )}
    </div>
  )
}

function ManualPane({ want, onPick }: { want: 'track' | 'album'; onPick: (f: Partial<MusicTrack> & { title: string }) => void }) {
  const collect = useCollectImages()
  const [f, setF] = useState({ title: '', artist: '', album: '', link: '' })
  const [art, setArt] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const parsed = parseSpotifyUrl(f.link)
  const kind: MusicKind = want
  const takeCover = async (file: File) => {
    setBusy(true)
    await collect([file], 'music', setArt, 'Cover art')
    setBusy(false)
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!f.title.trim()) return
        onPick({
          kind,
          title: f.title.trim(),
          artist: f.artist.trim() || null,
          album: want === 'album' ? f.title.trim() : f.album.trim() || null,
          artwork_path: art,
          spotify_url: parsed?.url ?? (f.link.trim() || null),
          spotify_id: parsed?.id ?? null,
          spotify_uri: parsed ? `spotify:${parsed.kind}:${parsed.id}` : null,
          source: 'manual',
        })
      }}
    >
      <div className="flex gap-3">
        <div className="w-24 shrink-0">
          <DropZone onFiles={([file]) => takeCover(file)} multiple={false} replace={!!art} compact label="Drop cover">
            {art ? <StoredImage path={art} className="aspect-square w-full rounded-[3px]" /> : <Artwork className="w-full rounded-[3px]" />}
          </DropZone>
          <UploadButton busy={busy} className="mt-1.5 flex w-full items-center justify-center gap-1 text-[11px] text-accent" onFiles={([file]) => takeCover(file)}>
            Cover
          </UploadButton>
          <p className="mt-0.5 hidden text-center text-[10px] text-ink-soft md:block">or drag an image</p>
        </div>
        <div className="flex-1 space-y-2">
          <input autoFocus className="field py-2" placeholder={want === 'album' ? 'Album title' : 'Song title'} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="Title" />
          <input className="field py-2" placeholder="Artist" value={f.artist} onChange={(e) => setF({ ...f, artist: e.target.value })} aria-label="Artist" />
          {want === 'track' && <input className="field py-2" placeholder="Album (optional)" value={f.album} onChange={(e) => setF({ ...f, album: e.target.value })} aria-label="Album" />}
        </div>
      </div>
      <input className="field" inputMode="url" placeholder="Spotify link (optional)" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} aria-label="Spotify link" />
      <button className="btn-accent w-full" disabled={!f.title.trim() || busy}>
        Save {want === 'album' ? 'album' : 'song'}
      </button>
    </form>
  )
}
