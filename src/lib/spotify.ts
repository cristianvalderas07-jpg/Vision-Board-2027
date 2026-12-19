import { backend, isDemo } from './backend'
import type { MusicKind, MusicTrack } from './types'

/**
 * Spotify helpers.
 *
 * Two ways in:
 * 1. Connected account (needs a Spotify app + the "spotify" Edge Function):
 *    search, full metadata from links, and syncing a collection to a real
 *    playlist in the connected person's Spotify account.
 * 2. Always available, no setup: paste a Spotify link. The public oEmbed
 *    endpoint (CORS-enabled) gives the title and artwork; the artist is typed in.
 *    Or add a song completely by hand.
 */

export const SPOTIFY_CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined
export const spotifyConfigured = !!SPOTIFY_CLIENT_ID && !isDemo
// Only what's needed: create/update the private playlists we sync. Searching and
// reading catalogue data needs no extra permission.
export const SPOTIFY_SCOPES = 'playlist-modify-private'

export type SpotifyKind = 'track' | 'album' | 'playlist' | 'artist' | 'episode' | 'show'
export interface ParsedLink {
  kind: SpotifyKind
  id: string
  url: string
}

export function parseSpotifyUrl(raw: string): ParsedLink | null {
  const s = raw.trim()
  const uri = s.match(/^spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]{10,})/)
  if (uri) return { kind: uri[1] as SpotifyKind, id: uri[2], url: `https://open.spotify.com/${uri[1]}/${uri[2]}` }
  const m = s.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]{10,})/i)
  if (m) return { kind: m[1].toLowerCase() as SpotifyKind, id: m[2], url: `https://open.spotify.com/${m[1].toLowerCase()}/${m[2]}` }
  return null
}
export const isSpotifyShortLink = (s: string) => /^https?:\/\/(spotify\.link|spoti\.fi)\//i.test(s.trim())

export interface FoundItem {
  kind: MusicKind
  title: string
  artist: string | null
  album: string | null
  artwork_url: string | null
  spotify_url: string | null
  spotify_id: string | null
  spotify_uri: string | null
  duration_ms?: number | null
  release_date?: string | null
  source: 'spotify' | 'link'
}

/** Public oEmbed: title + artwork for any Spotify link (also short spotify.link URLs). */
export async function oembed(url: string): Promise<FoundItem | null> {
  const res = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url.trim())}`)
  if (!res.ok) return null
  const j = await res.json()
  // the embed iframe tells us the real type/id, even for short links
  const src = String(j.html ?? '').match(/open\.spotify\.com\/embed\/(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]+)/)
  const parsed = src ? { kind: src[1] as SpotifyKind, id: src[2] } : parseSpotifyUrl(url)
  const kind: MusicKind = parsed?.kind === 'track' || parsed?.kind === 'album' || parsed?.kind === 'playlist' || parsed?.kind === 'artist' ? parsed.kind : 'other'
  return {
    kind,
    title: j.title ?? 'Untitled',
    artist: null, // oEmbed doesn't say who the artist is — typed in by us
    album: null,
    artwork_url: j.thumbnail_url ?? null,
    spotify_url: parsed ? `https://open.spotify.com/${parsed.kind}/${parsed.id}` : url,
    spotify_id: parsed?.id ?? null,
    spotify_uri: parsed ? `spotify:${parsed.kind}:${parsed.id}` : null,
    source: 'link',
  }
}

// ----------------------------------------------------------------- connected account (Edge Function)
export const spotifyFn = <T = any>(action: string, body: Record<string, any> = {}) => backend.invoke<T>('spotify', { action, ...body })

export async function spotifySearch(q: string, type: 'track' | 'album' | 'artist'): Promise<FoundItem[]> {
  const r = await spotifyFn<{ items: FoundItem[] }>('search', { q, type })
  return r.items
}
export async function spotifyLookup(kind: SpotifyKind, id: string): Promise<FoundItem | null> {
  const r = await spotifyFn<{ item: FoundItem | null }>('lookup', { kind, id })
  return r.item
}
export async function spotifyArtistAlbums(id: string): Promise<FoundItem[]> {
  const r = await spotifyFn<{ items: FoundItem[] }>('artist_albums', { id })
  return r.items
}

export const redirectUri = () => `${location.origin}/soundtrack/callback`

export function startSpotifyConnect() {
  if (!SPOTIFY_CLIENT_ID) return
  const state = crypto.randomUUID()
  sessionStorage.setItem('vb27-spotify-state', state)
  const p = new URLSearchParams({ client_id: SPOTIFY_CLIENT_ID, response_type: 'code', redirect_uri: redirectUri(), scope: SPOTIFY_SCOPES, state })
  location.href = `https://accounts.spotify.com/authorize?${p}`
}

export const embedUrl = (t: Pick<MusicTrack, 'spotify_id' | 'kind'>) =>
  t.spotify_id && ['track', 'album', 'playlist', 'artist'].includes(t.kind) ? `https://open.spotify.com/embed/${t.kind}/${t.spotify_id}?utm_source=generator` : null

export const fmtDuration = (ms: number | null | undefined) => {
  if (!ms) return ''
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
