import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { MapPlace, MapPlaceCategory } from '../../lib/types'
import type { LatLng } from '../../lib/geo'

/*
 * The interactive map (Leaflet + OpenStreetMap tiles).
 * Tiles: https://tile.openstreetmap.org by default — light use with visible attribution, as the OSM
 * tile policy allows. The address is configurable (VITE_MAP_TILES_URL / VITE_MAP_TILES_ATTRIBUTION)
 * so the provider can be switched without code changes. No offline download, no prefetching.
 */
const TILES = (import.meta.env.VITE_MAP_TILES_URL as string | undefined) || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const ATTRIBUTION =
  (import.meta.env.VITE_MAP_TILES_ATTRIBUTION as string | undefined) ||
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Fix the map</a>'

export interface MapViewProps {
  places: MapPlace[]
  categories: MapPlaceCategory[]
  selectedId: string | null
  /** places in the date plan / comparison, drawn with their number */
  planIds: string[]
  /** places to dim (outside a radius) */
  dimIds?: Set<string>
  circle?: { center: LatLng; radius: number } | null
  route?: [number, number][] | null
  /** temporary marker: a search preview or a new pin */
  draft?: (LatLng & { label?: string }) | null
  /** "fit" requests: bump `fit.n` to refit to `fit.points` */
  fit?: { n: number; points: LatLng[]; maxZoom?: number }
  /** "fly" requests: bump to centre on a point */
  fly?: { n: number; point: LatLng; zoom?: number }
  /** the user's own position (only if they shared it) */
  me?: LatLng | null
  movable?: string | null
  onMove?: (id: string, p: LatLng) => void
  onMapClick?: (p: LatLng) => void
  onSelect: (id: string) => void
  onViewChange?: (center: LatLng, zoom: number) => void
  className?: string
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function pinIcon(p: MapPlace, color: string, selected: boolean, planIndex: number, dim: boolean) {
  const size = selected ? 34 : planIndex >= 0 ? 30 : 24
  const status = p.status
  const fill = status === 'want_to_go' ? '#ffffff' : status === 'not_interested' ? '#c9ccd2' : color
  const ring = status === 'not_interested' ? '#9aa0a8' : color
  const inner =
    planIndex >= 0
      ? `<text x="12" y="16" text-anchor="middle" font-size="11" font-weight="700" fill="${status === 'want_to_go' ? color : '#fff'}" font-family="DM Sans, sans-serif">${planIndex + 1}</text>`
      : status === 'favourite'
        ? '<path d="M12 16.2l-3.6-3.5a2.2 2.2 0 013.1-3.1l.5.5.5-.5a2.2 2.2 0 013.1 3.1z" fill="#fff"/>'
        : status === 'visited'
          ? '<path d="M8.6 12.2l2.3 2.3 4.6-4.8" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
          : ''
  const html = `<svg width="${size}" height="${size * 1.25}" viewBox="0 0 24 30" style="opacity:${dim ? 0.35 : 1};filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.35))" aria-hidden="true">
    <path d="M12 29c-1-1.6-9-10.1-9-16.5a9 9 0 0118 0C21 18.9 13 27.4 12 29z" fill="${fill}" stroke="${ring}" stroke-width="${selected ? 3 : 2.2}"/>
    ${inner}</svg>`
  return L.divIcon({ html, className: 'ours-pin', iconSize: [size, size * 1.25], iconAnchor: [size / 2, size * 1.25], tooltipAnchor: [0, -size] })
}

export function MapView(props: MapViewProps) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const extras = useRef<L.LayerGroup | null>(null)
  const cb = useRef(props)
  cb.current = props

  // create once
  useEffect(() => {
    if (!el.current || map.current) return
    const m = L.map(el.current, { zoomControl: true, worldCopyJump: true, minZoom: 2, maxZoom: 19 }).setView([20, 0], 2)
    L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19, crossOrigin: false }).addTo(m)
    layer.current = L.layerGroup().addTo(m)
    extras.current = L.layerGroup().addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => cb.current.onMapClick?.({ lat: e.latlng.lat, lng: L.Util.wrapNum(e.latlng.lng, [-180, 180], true) }))
    m.on('moveend', () => {
      const c = m.getCenter()
      cb.current.onViewChange?.({ lat: c.lat, lng: L.Util.wrapNum(c.lng, [-180, 180], true) }, m.getZoom())
    })
    map.current = m
    // the container may resize with the layout (panels, rotation)
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(el.current)
    return () => {
      ro.disconnect()
      m.remove()
      map.current = null
    }
  }, [])

  // markers
  useEffect(() => {
    const g = layer.current
    if (!g) return
    g.clearLayers()
    const catColor = new Map(props.categories.map((c) => [c.id, c.color]))
    for (const p of props.places) {
      const selected = p.id === props.selectedId
      const planIndex = props.planIds.indexOf(p.id)
      const mk = L.marker([p.lat, p.lng], {
        icon: pinIcon(p, catColor.get(p.category_id ?? '') ?? '#7c8aa5', selected, planIndex, !!props.dimIds?.has(p.id)),
        title: p.name,
        alt: p.name,
        keyboard: true,
        riseOnHover: true,
        zIndexOffset: selected ? 1000 : planIndex >= 0 ? 500 : p.status === 'not_interested' ? -500 : 0,
        draggable: props.movable === p.id,
      })
      mk.bindTooltip(esc(p.name), { direction: 'top', opacity: 0.95 })
      mk.on('click', () => cb.current.onSelect(p.id))
      mk.on('keypress', (e: any) => e.originalEvent?.key === 'Enter' && cb.current.onSelect(p.id))
      if (props.movable === p.id) mk.on('dragend', () => {
        const ll = mk.getLatLng()
        cb.current.onMove?.(p.id, { lat: ll.lat, lng: L.Util.wrapNum(ll.lng, [-180, 180], true) })
      })
      mk.addTo(g)
    }
  }, [props.places, props.categories, props.selectedId, props.planIds, props.dimIds, props.movable])

  // circle, route, draft pin, my position
  useEffect(() => {
    const g = extras.current
    if (!g) return
    g.clearLayers()
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().split(/\s+/).join(',')
    const color = accent ? `rgb(${accent})` : '#3e5c8a'
    if (props.circle) L.circle([props.circle.center.lat, props.circle.center.lng], { radius: props.circle.radius, color, weight: 1.5, fillOpacity: 0.06, dashArray: '4 4', interactive: false }).addTo(g)
    if (props.route?.length) L.polyline(props.route, { color, weight: 5, opacity: 0.85, lineCap: 'round' }).addTo(g)
    if (props.draft)
      L.marker([props.draft.lat, props.draft.lng], {
        icon: L.divIcon({ className: 'ours-pin', html: '<div class="ours-draft-pin"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }),
        interactive: false,
      })
        .bindTooltip(esc(props.draft.label ?? 'New place'), { permanent: true, direction: 'top', offset: [0, -10] })
        .addTo(g)
    if (props.me) L.circleMarker([props.me.lat, props.me.lng], { radius: 7, color: '#fff', weight: 3, fillColor: '#2f7de1', fillOpacity: 1 }).bindTooltip('You').addTo(g)
  }, [props.circle, props.route, props.draft, props.me])

  // fit / fly requests
  useEffect(() => {
    const m = map.current
    const f = props.fit
    if (!m || !f || !f.points.length) return
    if (f.points.length === 1) m.setView([f.points[0].lat, f.points[0].lng], f.maxZoom ?? 15)
    else m.fitBounds(L.latLngBounds(f.points.map((p) => [p.lat, p.lng] as [number, number])), { padding: [48, 48], maxZoom: f.maxZoom ?? 16 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.fit?.n])
  useEffect(() => {
    const m = map.current
    const f = props.fly
    if (!m || !f) return
    m.setView([f.point.lat, f.point.lng], Math.max(m.getZoom(), f.zoom ?? 15), { animate: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.fly?.n])

  return <div ref={el} className={`ours-map ${props.className ?? ''}`} role="application" aria-label="Map of our places" />
}
