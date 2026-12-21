import { backend } from './backend'
import type { MapPlace, PlaceStatus } from './types'

// ---------------------------------------------------------------- distances (straight line)
export interface LatLng {
  lat: number
  lng: number
}
/** Great-circle ("as the crow flies") distance in metres. Never a travel distance. */
export function haversine(a: LatLng, b: LatLng): number {
  const R = 6371008.8
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}
export function fmtDistance(m: number) {
  if (!Number.isFinite(m)) return '—'
  if (m < 950) return `${Math.max(10, Math.round(m / 10) * 10)} m`
  if (m < 10_000) return `${(m / 1000).toFixed(1).replace(/\.0$/, '')} km`
  return `${Math.round(m / 1000).toLocaleString('en-GB')} km`
}
export function fmtDuration(s: number) {
  if (!Number.isFinite(s)) return '—'
  const min = Math.max(1, Math.round(s / 60))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const r = min % 60
  return r ? `${h} h ${r} min` : `${h} h`
}
/** Places within `radius` metres of a point, nearest first. */
export function within<T extends LatLng>(center: LatLng, items: T[], radius = Infinity): (T & { distance: number })[] {
  return items
    .map((p) => ({ ...p, distance: haversine(center, p) }))
    .filter((p) => p.distance <= radius)
    .sort((a, b) => a.distance - b.distance)
}
/** Bounds that contain every point (null if none). */
export function boundsOf(pts: LatLng[]): [[number, number], [number, number]] | null {
  if (!pts.length) return null
  let s = 90, w = 180, n = -90, e = -180
  for (const p of pts) {
    s = Math.min(s, p.lat)
    n = Math.max(n, p.lat)
    w = Math.min(w, p.lng)
    e = Math.max(e, p.lng)
  }
  return [[s, w], [n, e]]
}
/** Where most saved places are: the densest cluster (so one far-away trip doesn't zoom the map out to the world). */
export function homeArea(places: LatLng[], radius = 50_000): LatLng[] {
  if (places.length < 3) return places
  let best: LatLng[] = []
  for (const p of places) {
    const near = places.filter((q) => haversine(p, q) <= radius)
    if (near.length > best.length) best = near
  }
  return best.length >= Math.ceil(places.length * 0.4) ? best : places
}

export const RADII = [1000, 3000, 5000, 10000, 20000]

// ---------------------------------------------------------------- statuses
export const STATUS_META: Record<PlaceStatus, { label: string; short: string }> = {
  want_to_go: { label: 'Want to Go', short: 'Want to go' },
  visited: { label: 'Visited', short: 'Visited' },
  favourite: { label: 'Favourite', short: 'Favourite' },
  not_interested: { label: 'Not Interested', short: 'Not interested' },
}
export const STATUSES: PlaceStatus[] = ['want_to_go', 'visited', 'favourite', 'not_interested']
export const PRICE = ['', '€', '€€', '€€€', '€€€€']

// ---------------------------------------------------------------- external directions (no key needed)
export type Mode = 'walk' | 'bike' | 'drive' | 'transit'
const G_MODE: Record<Mode, string> = { walk: 'walking', bike: 'bicycling', drive: 'driving', transit: 'transit' }
const A_MODE: Record<Mode, string> = { walk: 'w', bike: 'b', drive: 'd', transit: 'r' }
const ll = (p: LatLng) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`
export function googleDirections(to: LatLng, mode: Mode = 'transit', from?: LatLng) {
  const q = new URLSearchParams({ api: '1', destination: ll(to), travelmode: G_MODE[mode] })
  if (from) q.set('origin', ll(from))
  return `https://www.google.com/maps/dir/?${q}`
}
export function appleDirections(to: LatLng, mode: Mode = 'transit', from?: LatLng) {
  const q = new URLSearchParams({ daddr: ll(to), dirflg: A_MODE[mode] })
  if (from) q.set('saddr', ll(from))
  return `https://maps.apple.com/?${q}`
}
export const osmLink = (p: LatLng) => `https://www.openstreetmap.org/?mlat=${p.lat.toFixed(6)}&mlon=${p.lng.toFixed(6)}#map=17/${p.lat.toFixed(6)}/${p.lng.toFixed(6)}`

// ---------------------------------------------------------------- search & routes through the "geo" function
export interface FoundPlace {
  name: string
  lat: number
  lng: number
  address: string | null
  city: string | null
  country: string | null
  country_code: string | null
  ref: string | null
  kind: string | null
}
export interface Route {
  mode: Exclude<Mode, 'transit'>
  distance_m: number
  duration_s: number
  line: [number, number][]
}
export class GeoError extends Error {
  constructor(message: string, public code: string | null) {
    super(message)
  }
}
async function call<T>(body: Record<string, unknown>): Promise<T> {
  try {
    return await backend.invoke<T>('geo', body)
  } catch (e: any) {
    const code = e?.code ?? null
    if (code === 'FUNCTION_UNAVAILABLE') throw new GeoError('Map search isn’t set up yet (the “geo” function hasn’t been deployed). You can still drop pins by hand.', code)
    throw new GeoError(e?.message ?? 'Something went wrong', code)
  }
}

// The demo has no server: a few fixed, clearly-labelled sample results so the flow can be tried.
const DEMO: FoundPlace[] = [
  { name: 'Bondi Beach', lat: -33.8915, lng: 151.2767, address: 'Bondi Beach, Sydney NSW, Australia', city: 'Sydney', country: 'Australia', country_code: 'AU', ref: null, kind: 'natural:beach' },
  { name: 'Royal Botanic Garden', lat: -33.8642, lng: 151.2166, address: 'Mrs Macquaries Rd, Sydney NSW, Australia', city: 'Sydney', country: 'Australia', country_code: 'AU', ref: null, kind: 'leisure:garden' },
  { name: 'Sydney Opera House', lat: -33.8568, lng: 151.2153, address: 'Bennelong Point, Sydney NSW, Australia', city: 'Sydney', country: 'Australia', country_code: 'AU', ref: null, kind: 'amenity:theatre' },
  { name: 'Museo del Prado', lat: 40.4138, lng: -3.6921, address: 'Calle de Ruiz de Alarcón 23, Madrid, Spain', city: 'Madrid', country: 'Spain', country_code: 'ES', ref: null, kind: 'tourism:museum' },
  { name: 'Parque del Retiro', lat: 40.4153, lng: -3.6845, address: 'Plaza de la Independencia 7, Madrid, Spain', city: 'Madrid', country: 'Spain', country_code: 'ES', ref: null, kind: 'leisure:park' },
]

// ---------------------------------------------------------------- Nominatim straight from the browser
// Search runs from the person's own browser (their own connection, identified by the site's Referer, as
// Nominatim's policy allows). Shared cloud servers — like the one the "geo" function runs on — are often
// throttled by Nominatim because thousands of other apps use the same addresses. The function stays as a
// fallback. Policy kept: only on Enter (no autocomplete), at most one request per ~1.1 s, results cached.
const NOMINATIM = 'https://nominatim.openstreetmap.org'
let lastCall = 0
let queue: Promise<unknown> = Promise.resolve()
const memo = new Map<string, unknown>()

async function nominatimDirect<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = `${NOMINATIM}${path}?${new URLSearchParams({ format: 'jsonv2', 'accept-language': 'en', ...params })}`
  if (memo.has(url)) return memo.get(url) as T
  const run = async () => {
    const wait = lastCall + 1100 - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    lastCall = Date.now()
    const res = await fetch(url, { referrerPolicy: 'strict-origin-when-cross-origin' })
    if (!res.ok) throw Object.assign(new Error(`Nominatim ${res.status}`), { status: res.status })
    return res.json()
  }
  const p = queue.then(run, run)
  queue = p.catch(() => {})
  const value = (await p) as T
  memo.set(url, value)
  return value
}

function shape(r: any): FoundPlace {
  const a = r.address ?? {}
  return {
    name: r.name || a.amenity || a.tourism || a.leisure || a.shop || a.road || String(r.display_name ?? '').split(',')[0],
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

export async function searchPlaces(q: string, near?: LatLng | null): Promise<{ results: FoundPlace[]; demo: boolean }> {
  if (backend.mode === 'demo') {
    const n = q.trim().toLowerCase()
    return { results: DEMO.filter((p) => `${p.name} ${p.address}`.toLowerCase().includes(n) || n.split(/\s+/).some((w) => w.length > 2 && p.name.toLowerCase().includes(w))), demo: true }
  }
  const params: Record<string, string> = { q: q.trim().slice(0, 200), limit: '8', addressdetails: '1' }
  if (near && Number.isFinite(near.lat) && Number.isFinite(near.lng)) {
    const d = 0.5 // prefer what is on screen without excluding the rest of the world
    params.viewbox = [near.lng - d, near.lat + d, near.lng + d, near.lat - d].join(',')
    params.bounded = '0'
  }
  try {
    const rows = await nominatimDirect<any[]>('/search', params)
    return { results: (rows ?? []).map(shape), demo: false }
  } catch {
    // e.g. a content blocker in this browser: try through our own server function instead
    try {
      const r = await call<{ results: FoundPlace[] }>({ action: 'search', q, near: near ?? undefined })
      return { results: r.results ?? [], demo: false }
    } catch (e: any) {
      if (e instanceof GeoError && (e.code === 'RATE_LIMITED' || e.code === 'FUNCTION_UNAVAILABLE')) throw new GeoError('OpenStreetMap search isn’t answering right now. Try again in a minute, or drop a pin by hand.', e.code)
      throw e
    }
  }
}

export async function reverseGeocode(p: LatLng): Promise<FoundPlace | null> {
  if (backend.mode === 'demo') return null
  try {
    const r = await nominatimDirect<any>('/reverse', { lat: p.lat.toFixed(6), lon: p.lng.toFixed(6), addressdetails: '1', zoom: '18' })
    return r && !r.error ? shape(r) : null
  } catch {
    try {
      return (await call<{ result: FoundPlace | null }>({ action: 'reverse', lat: p.lat, lng: p.lng })).result
    } catch {
      return null // an address is a nice-to-have; the pin is saved anyway
    }
  }
}

const routeCache = new Map<string, Route>()
export async function getRoute(from: LatLng, to: LatLng, mode: Exclude<Mode, 'transit'>): Promise<Route> {
  if (backend.mode === 'demo') throw new GeoError('Routes need the live app (they come from openrouteservice). The demo shows straight-line distances only.', 'ROUTING_NOT_CONFIGURED')
  const k = `${ll(from)}|${ll(to)}|${mode}`
  const hit = routeCache.get(k)
  if (hit) return hit
  const r = await call<Route>({ action: 'route', from, to, mode })
  routeCache.set(k, r)
  return r
}

export const placeLabel = (p: Pick<MapPlace, 'name' | 'city'>) => (p.city ? `${p.name}, ${p.city}` : p.name)
