// ============================================================================
// Supabase Edge Function: "spotify"
//
// Keeps everything secret on the server:
//   • the Spotify Client Secret (env SPOTIFY_CLIENT_SECRET)
//   • each person's access/refresh tokens (table public.spotify_connections,
//     which the browser can never read)
//
// Called from the app with the signed-in user's Supabase session.
// Actions: exchange · status · disconnect · search · lookup · artist_albums · sync_playlist
//
// Written against the Spotify Web API as documented for the Personal tier
// (formerly Development Mode) in December 2026:
//   • search: max 10 results per type
//   • create playlist: POST /me/playlists
//   • playlist contents: /playlists/{id}/items  (renamed from /tracks)
//   • refresh tokens expire 6 months after authorisation → we ask to reconnect
// ============================================================================
import { createClient } from 'npm:@supabase/supabase-js@2'

const SPOTIFY_CLIENT_ID = Deno.env.get('SPOTIFY_CLIENT_ID') ?? ''
const SPOTIFY_CLIENT_SECRET = Deno.env.get('SPOTIFY_CLIENT_SECRET') ?? ''
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ALLOWED_REDIRECTS = (Deno.env.get('SPOTIFY_REDIRECT_URIS') ?? '').split(',').map((s) => s.trim()).filter(Boolean)

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

// ------------------------------------------------------------------ helpers
async function currentMember(req: Request) {
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!jwt) throw new HttpError(401, 'Not signed in')
  const { data, error } = await admin.auth.getUser(jwt)
  if (error || !data.user) throw new HttpError(401, 'Not signed in')
  const { data: profile, error: dbError } = await admin.from('profiles').select('id').eq('id', data.user.id).maybeSingle()
  if (dbError) {
    console.error('profiles lookup failed', dbError)
    throw new HttpError(500, /permission denied/i.test(dbError.message)
      ? 'The server function has no access to the database tables. Run supabase/migrations/007_service_role_grants.sql in the SQL Editor.'
      : `Database error: ${dbError.message}`)
  }
  if (!profile) throw new HttpError(403, 'This vision board is private.')
  return data.user.id as string
}

const basic = () => 'Basic ' + btoa(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`)

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: basic(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  })
  const body = await res.json().catch(() => ({}))
  return { ok: res.ok, body }
}

async function forget(userId: string) {
  await admin.from('spotify_connections').delete().eq('user_id', userId)
  await admin.from('profiles').update({ spotify_name: null, spotify_connected_at: null }).eq('id', userId)
}

/** A valid access token for this person, refreshing it when needed. */
async function accessToken(userId: string): Promise<string> {
  const { data: c } = await admin.from('spotify_connections').select('*').eq('user_id', userId).maybeSingle()
  if (!c) throw new HttpError(409, 'Spotify isn’t connected for your account yet.')
  if (new Date(c.expires_at).getTime() - Date.now() > 60_000) return c.access_token
  if (!c.refresh_token) {
    await forget(userId)
    throw new HttpError(409, 'Please reconnect Spotify.')
  }
  const { ok, body } = await tokenRequest({ grant_type: 'refresh_token', refresh_token: c.refresh_token })
  if (!ok) {
    // invalid_grant = refresh token expired (Spotify: 6 months) or access revoked. Don't retry.
    if (body?.error === 'invalid_grant') {
      await forget(userId)
      throw new HttpError(409, 'Your Spotify connection expired — please connect again.')
    }
    throw new HttpError(502, 'Spotify didn’t respond — try again in a moment.')
  }
  await admin
    .from('spotify_connections')
    .update({
      access_token: body.access_token,
      refresh_token: body.refresh_token ?? c.refresh_token, // Spotify may rotate it
      expires_at: new Date(Date.now() + (body.expires_in ?? 3600) * 1000).toISOString(),
    })
    .eq('user_id', userId)
  return body.access_token
}

async function api(userId: string, path: string, init: RequestInit = {}) {
  const token = await accessToken(userId)
  const res = await fetch(`https://api.spotify.com/v1${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } })
  if (res.status === 204) return null
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    const msg = body?.error?.message ?? `Spotify error ${res.status}`
    if (res.status === 429) throw new HttpError(429, 'Spotify is rate-limiting us — wait a minute and try again.')
    if (res.status === 403) throw new HttpError(403, `Spotify refused this (${msg}). Check that your account is added under User Management in the Spotify Developer Dashboard.`)
    throw new HttpError(res.status, msg)
  }
  return body
}

// Map Spotify objects to what the app stores
const img = (images?: { url: string; width?: number }[]) => (images && images.length ? [...images].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0].url : null)
const mapTrack = (t: any) => ({
  kind: 'track',
  title: t.name,
  artist: (t.artists ?? []).map((a: any) => a.name).join(', ') || null,
  album: t.album?.name ?? null,
  artwork_url: img(t.album?.images),
  spotify_url: t.external_urls?.spotify ?? `https://open.spotify.com/track/${t.id}`,
  spotify_id: t.id,
  spotify_uri: t.uri,
  duration_ms: t.duration_ms ?? null,
  release_date: t.album?.release_date ?? null,
  source: 'spotify',
})
const mapAlbum = (a: any) => ({
  kind: 'album',
  title: a.name,
  artist: (a.artists ?? []).map((x: any) => x.name).join(', ') || null,
  album: a.name,
  artwork_url: img(a.images),
  spotify_url: a.external_urls?.spotify ?? `https://open.spotify.com/album/${a.id}`,
  spotify_id: a.id,
  spotify_uri: a.uri,
  release_date: a.release_date ?? null,
  source: 'spotify',
})
const mapArtist = (a: any) => ({
  kind: 'artist',
  title: a.name,
  artist: a.name,
  album: null,
  artwork_url: img(a.images),
  spotify_url: a.external_urls?.spotify ?? `https://open.spotify.com/artist/${a.id}`,
  spotify_id: a.id,
  spotify_uri: a.uri,
  source: 'spotify',
})

// ------------------------------------------------------------------ actions
const actions: Record<string, (userId: string, body: any) => Promise<unknown>> = {
  async exchange(userId, { code, redirect_uri }) {
    if (!code || !redirect_uri) throw new HttpError(400, 'Missing code')
    if (ALLOWED_REDIRECTS.length && !ALLOWED_REDIRECTS.includes(redirect_uri)) throw new HttpError(400, 'Redirect URI not allowed')
    const { ok, body } = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri })
    if (!ok) throw new HttpError(400, body?.error_description ?? 'Spotify didn’t accept the login — please try again.')
    const me = await fetch('https://api.spotify.com/v1/me', { headers: { Authorization: `Bearer ${body.access_token}` } }).then((r) => (r.ok ? r.json() : null))
    await admin.from('spotify_connections').upsert({
      user_id: userId,
      spotify_user_id: me?.id ?? null,
      access_token: body.access_token,
      refresh_token: body.refresh_token ?? null,
      expires_at: new Date(Date.now() + (body.expires_in ?? 3600) * 1000).toISOString(),
      scope: body.scope ?? null,
    })
    const name = me?.display_name || me?.id || 'Spotify'
    await admin.from('profiles').update({ spotify_name: name, spotify_connected_at: new Date().toISOString() }).eq('id', userId)
    return { connected: true, name }
  },

  async status(userId) {
    const { data } = await admin.from('spotify_connections').select('spotify_user_id, created_at').eq('user_id', userId).maybeSingle()
    return { connected: !!data, configured: !!(SPOTIFY_CLIENT_ID && SPOTIFY_CLIENT_SECRET) }
  },

  async disconnect(userId) {
    await forget(userId)
    return { connected: false }
  },

  async search(userId, { q, type }) {
    const t = ['track', 'album', 'artist'].includes(type) ? type : 'track'
    if (!q || String(q).trim().length < 2) return { items: [] }
    // Personal tier: max 10 results per type
    const r = await api(userId, `/search?${new URLSearchParams({ q: String(q).slice(0, 200), type: t, limit: '10' })}`)
    const list = r?.[`${t}s`]?.items ?? []
    return { items: list.filter(Boolean).map(t === 'track' ? mapTrack : t === 'album' ? mapAlbum : mapArtist) }
  },

  async lookup(userId, { kind, id }) {
    if (!/^[A-Za-z0-9]{10,}$/.test(String(id))) throw new HttpError(400, 'Bad id')
    if (kind === 'track') return { item: mapTrack(await api(userId, `/tracks/${id}`)) }
    if (kind === 'album') return { item: mapAlbum(await api(userId, `/albums/${id}`)) }
    if (kind === 'artist') return { item: mapArtist(await api(userId, `/artists/${id}`)) }
    return { item: null }
  },

  async artist_albums(userId, { id }) {
    if (!/^[A-Za-z0-9]{10,}$/.test(String(id))) throw new HttpError(400, 'Bad id')
    const r = await api(userId, `/artists/${id}/albums?${new URLSearchParams({ include_groups: 'album,single', limit: '10' })}`)
    return { items: (r?.items ?? []).map(mapAlbum) }
  },

  /** Create (first time) or replace the contents of a private playlist in the caller's own Spotify account. */
  async sync_playlist(userId, { collection_id }) {
    const { data: col } = await admin.from('music_collections').select('*').eq('id', collection_id).maybeSingle()
    if (!col) throw new HttpError(404, 'Collection not found')
    const { data: items } = await admin.from('playlist_items').select('position, track:music_tracks(kind, spotify_uri)').eq('collection_id', collection_id).order('position')
    const uris = (items ?? []).map((i: any) => i.track).filter((t: any) => t?.kind === 'track' && t?.spotify_uri?.startsWith('spotify:track:')).map((t: any) => t.spotify_uri)
    const skipped = (items?.length ?? 0) - uris.length

    // If someone else synced it before, their playlist lives in *their* account —
    // so the caller gets their own copy instead of overwriting someone else's.
    let playlistId = col.spotify_synced_by === userId ? col.spotify_playlist_id : null
    let url = col.spotify_synced_by === userId ? col.spotify_playlist_url : null
    if (playlistId) {
      // still there and still ours?
      try {
        await api(userId, `/playlists/${playlistId}?fields=id`)
      } catch {
        playlistId = null
      }
    }
    if (!playlistId) {
      const created = await api(userId, '/me/playlists', {
        method: 'POST',
        body: JSON.stringify({ name: `${col.title} · Vision Board 2027`, description: col.description ?? 'Our soundtrack for 2027', public: false }),
      })
      playlistId = created.id
      url = created.external_urls?.spotify ?? `https://open.spotify.com/playlist/${created.id}`
    }
    // replace contents with the first 100, then append the rest in chunks of 100
    await api(userId, `/playlists/${playlistId}/items`, { method: 'PUT', body: JSON.stringify({ uris: uris.slice(0, 100) }) })
    for (let i = 100; i < uris.length; i += 100) {
      await api(userId, `/playlists/${playlistId}/items`, { method: 'POST', body: JSON.stringify({ uris: uris.slice(i, i + 100) }) })
    }
    const now = new Date().toISOString()
    await admin.from('music_collections').update({ spotify_playlist_id: playlistId, spotify_playlist_url: url, spotify_synced_at: now, spotify_synced_by: userId }).eq('id', collection_id)
    return { url, count: uris.length, skipped }
  },
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) throw new HttpError(503, 'Spotify isn’t configured on the server yet (SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET).')
    const userId = await currentMember(req)
    const body = await req.json().catch(() => ({}))
    const fn = actions[body?.action]
    if (!fn) throw new HttpError(400, 'Unknown action')
    return json(await fn(userId, body))
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    return json({ error: e instanceof Error ? e.message : 'Unexpected error' }, status)
  }
})
