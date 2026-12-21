// ============================================================================
// Supabase Edge Function: "geo"  (Our Map)
//
// The browser never talks to the geocoding or routing services directly. This
// function:
//   • only answers signed-in OURS members (checked with the caller's own session
//     and the is_member() rule — no service-role key is used here);
//   • identifies the app to OpenStreetMap's Nominatim (User-Agent + Referer), keeps
//     to its 1 request/second rule and caches answers, as its usage policy asks;
//   • keeps the openrouteservice API key secret (env ORS_API_KEY).
//
// Actions:
//   search  { q, near?: {lat,lng} }          → places (Nominatim; search on Enter, no autocomplete)
//   reverse { lat, lng }                     → address for a point (Nominatim)
//   route   { from, to, mode: walk|bike|drive } → distance, duration, line (openrouteservice)
//
// Secrets / settings (Supabase → Edge Functions → Secrets):
//   ORS_API_KEY   required for routes (free key from openrouteservice.org)
//   GEO_APP_URL   optional, your site URL, sent to Nominatim to identify the app
//   ORS_BASE_URL  optional, default https://api.openrouteservice.org
// ============================================================================
import { createClient } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const ORS_API_KEY = Deno.env.get('ORS_API_KEY') ?? ''
const ORS_BASE_URL = (Deno.env.get('ORS_BASE_URL') ?? 'https://api.openrouteservice.org').replace(/\/$/, '')
const APP_URL = Deno.env.get('GEO_APP_URL') ?? 'https://vision-board-2027-kappa.vercel.app'
const NOMINATIM = (Deno.env.get('NOMINATIM_URL') ?? 'https://nominatim.openstreetmap.org').replace(/\/$/, '')
const USER_AGENT = `OURS/1.0 (private two-person planner; ${APP_URL})`

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message)
  }
}

// ------------------------------------------------------------------ access
async function requireMember(req: Request) {
  const auth = req.headers.get('Authorization') ?? ''
  if (!/^Bearer\s+\S+/i.test(auth)) throw new HttpError(401, 'Not signed in')
  // the caller's own session: Row Level Security applies exactly as in the app
  const sb = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data, error } = await sb.rpc('is_member')
  if (error) throw new HttpError(401, 'Not signed in')
  if (data !== true) throw new HttpError(403, 'This app is private.')
}

// ------------------------------------------------------------------ Nominatim etiquette
// One request at a time, at least 1.1 s apart (per running instance), with a small cache.
let chain: Promise<unknown> = Promise.resolve()
let last = 0
const cache = new Map<string, { at: number; value: unknown }>()
const CACHE_MS = 24 * 60 * 60 * 1000

async function nominatim(path: string, params: Record<string, string>) {
  const url = `${NOMINATIM}${path}?${new URLSearchParams({ format: 'jsonv2', ...params })}`
  const hit = cache.get(url)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value
  const run = async () => {
    const wait = last + 1100 - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    last = Date.now()
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Referer: APP_URL, 'Accept-Language': 'en' } })
    if (res.status === 429 || res.status === 403) throw new HttpError(503, 'The map search service is busy. Try again in a minute.', 'RATE_LIMITED')
    if (!res.ok) throw new HttpError(502, `Map search failed (${res.status}).`)
    return res.json()
  }
  const p = chain.then(run, run)
  chain = p.catch(() => {})
  const value = await p
  cache.set(url, { at: Date.now(), value })
  if (cache.size > 500) cache.delete(cache.keys().next().value!)
  return value
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(+v) ? +v : null)
const okLat = (v: number | null) => v !== null && v >= -90 && v <= 90
const okLng = (v: number | null) => v !== null && v >= -180 && v <= 180

function shapePlace(r: any) {
  const a = r.address ?? {}
  const name = r.name || a.amenity || a.tourism || a.leisure || a.shop || a.road || (r.display_name ?? '').split(',')[0]
  return {
    name,
    lat: +r.lat,
    lng: +r.lon,
    address: r.display_name ?? null,
    city: a.city ?? a.town ?? a.village ?? a.suburb ?? a.municipality ?? null,
    country: a.country ?? null,
    country_code: a.country_code ? String(a.country_code).toUpperCase() : null,
    ref: r.osm_type && r.osm_id ? `osm:${r.osm_type}/${r.osm_id}` : null,
    kind: [r.category, r.type].filter(Boolean).join(':') || null,
  }
}

async function search(body: any) {
  const q = String(body.q ?? '').trim().slice(0, 200)
  if (q.length < 2) throw new HttpError(400, 'Type at least two characters.')
  const params: Record<string, string> = { q, limit: '8', addressdetails: '1' }
  const lat = num(body.near?.lat)
  const lng = num(body.near?.lng)
  // prefer results around what is on screen, without excluding the rest of the world
  if (okLat(lat) && okLng(lng)) {
    const d = 0.5
    params.viewbox = [lng! - d, lat! + d, lng! + d, lat! - d].join(',')
    params.bounded = '0'
  }
  const rows = (await nominatim('/search', params)) as any[]
  return { results: (rows ?? []).map(shapePlace), attribution: 'Search © OpenStreetMap contributors (Nominatim)' }
}

async function reverse(body: any) {
  const lat = num(body.lat)
  const lng = num(body.lng)
  if (!okLat(lat) || !okLng(lng)) throw new HttpError(400, 'Invalid coordinates.')
  const r = (await nominatim('/reverse', { lat: lat!.toFixed(6), lon: lng!.toFixed(6), addressdetails: '1', zoom: '18' })) as any
  if (!r || r.error) return { result: null }
  return { result: shapePlace(r) }
}

const PROFILES: Record<string, string> = { walk: 'foot-walking', bike: 'cycling-regular', drive: 'driving-car' }

async function route(body: any) {
  if (!ORS_API_KEY) throw new HttpError(501, 'Routes are not set up yet (missing ORS_API_KEY).', 'ROUTING_NOT_CONFIGURED')
  const profile = PROFILES[String(body.mode)]
  if (!profile) throw new HttpError(400, 'Unknown travel mode.')
  const pts = [body.from, body.to].map((p: any) => [num(p?.lng), num(p?.lat)])
  if (pts.some(([x, y]) => !okLng(x) || !okLat(y))) throw new HttpError(400, 'Invalid coordinates.')
  const res = await fetch(`${ORS_BASE_URL}/v2/directions/${profile}/geojson`, {
    method: 'POST',
    headers: { Authorization: ORS_API_KEY, 'Content-Type': 'application/json', Accept: 'application/geo+json, application/json' },
    body: JSON.stringify({ coordinates: pts }),
  })
  const data = await res.json().catch(() => null)
  if (res.status === 429) throw new HttpError(503, 'Daily route limit reached. Try again later or open the route in Google Maps.', 'RATE_LIMITED')
  if (!res.ok) {
    const msg = data?.error?.message ?? data?.error ?? `Route failed (${res.status}).`
    throw new HttpError(res.status === 404 || res.status === 400 ? 404 : 502, String(msg), 'NO_ROUTE')
  }
  const f = data?.features?.[0]
  if (!f) throw new HttpError(404, 'No route found between these places.', 'NO_ROUTE')
  const s = f.properties?.summary ?? {}
  return {
    mode: body.mode,
    distance_m: Math.round(s.distance ?? 0),
    duration_s: Math.round(s.duration ?? 0),
    // [lat, lng] pairs for the map
    line: (f.geometry?.coordinates ?? []).map(([x, y]: [number, number]) => [y, x]),
    attribution: '© openrouteservice.org by HeiGIT | Map data © OpenStreetMap contributors',
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  try {
    await requireMember(req)
    const body = await req.json().catch(() => ({}))
    switch (body.action) {
      case 'status':
        return json({ search: true, routes: !!ORS_API_KEY })
      case 'search':
        return json(await search(body))
      case 'reverse':
        return json(await reverse(body))
      case 'route':
        return json(await route(body))
      default:
        return json({ error: 'Unknown action' }, 400)
    }
  } catch (e) {
    const err = e instanceof HttpError ? e : new HttpError(500, 'Unexpected error')
    if (!(e instanceof HttpError)) console.error(e)
    return json({ error: err.message, code: err.code ?? null }, err.status)
  }
})
