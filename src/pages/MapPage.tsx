import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Search, MapPin, Crosshair, Maximize, List, Radar, Route as RouteIcon, X, Loader2, Plus, Tags, Heart, CalendarPlus, Footprints, Car, ArrowRight } from 'lucide-react'
import { useData } from '../store/data'
import { PageHeader } from '../components/PageHeader'
import { Sheet, EmptyState } from '../components/ui'
import { MapView } from '../components/map/MapView'
import { PlaceForm, type PlaceSeed } from '../components/map/PlaceForm'
import { PlaceDetail } from '../components/map/PlaceDetail'
import { CategoryManager } from '../components/calendar/CategoryManager'
import { STATUSES, STATUS_META, RADII, fmtDistance, fmtDuration, haversine, homeArea, within, searchPlaces, reverseGeocode, getRoute, GeoError, type FoundPlace, type LatLng, type Route } from '../lib/geo'
import { cx } from '../lib/utils'
import type { MapPlace, PlaceStatus } from '../lib/types'

type Tab = 'places' | 'search' | 'nearby' | 'plan'

export default function MapPage() {
  const { db, update, missing } = useData()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  // Our Future: "add this experience's place to Our Map" opens the search here, then links the result
  const [linkFor] = useState(() => params.get('for'))
  const [initialQ] = useState(() => params.get('q') ?? '')
  const linkExp = linkFor ? db.bucket_list_items.find((e) => e.id === linkFor) : null
  const linkPlace = async (id: string) => {
    if (!linkFor) return false
    await update('bucket_list_items', linkFor, { place_id: id })
    navigate(`/future/experiences/${linkFor}`)
    return true
  }
  const [tab, setTab] = useState<Tab>(() => (params.get('for') ? 'search' : 'places'))
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<MapPlace | null>(null)
  const [seed, setSeed] = useState<PlaceSeed | null>(null)
  const [statuses, setStatuses] = useState<PlaceStatus[]>(['want_to_go', 'visited', 'favourite'])
  const [cats, setCats] = useState<string[] | null>(null)
  const [filterQ, setFilterQ] = useState('')
  const [pinMode, setPinMode] = useState(false)
  const [draft, setDraft] = useState<(LatLng & { label?: string }) | null>(null)
  const [fit, setFit] = useState<{ n: number; points: LatLng[]; maxZoom?: number }>({ n: 0, points: [] })
  const [fly, setFly] = useState<{ n: number; point: LatLng; zoom?: number } | undefined>()
  const [center, setCenter] = useState<LatLng | null>(null)
  const [myPos, setMyPos] = useState<LatLng | null>(null)
  const [route, setRoute] = useState<Route | null>(null)
  const [moving, setMoving] = useState<string | null>(null)
  const [plan, setPlan] = useState<string[]>([])
  const [radius, setRadius] = useState(3000)
  const [managing, setManaging] = useState(false)
  const [locErr, setLocErr] = useState<string | null>(null)

  const place = selected ? db.map_places.find((p) => p.id === selected) ?? null : null
  const catById = useMemo(() => new Map(db.map_place_categories.map((c) => [c.id, c])), [db.map_place_categories])
  const filtered = useMemo(() => {
    const n = filterQ.trim().toLowerCase()
    return db.map_places.filter(
      (p) => statuses.includes(p.status) && (cats === null || cats.includes(p.category_id ?? '-')) && (!n || `${p.name} ${p.address ?? ''} ${p.city ?? ''} ${p.notes ?? ''} ${catById.get(p.category_id ?? '')?.name ?? ''}`.toLowerCase().includes(n)),
    )
  }, [db.map_places, statuses, cats, filterQ, catById])
  // the selected place and everything in the plan stay visible whatever the filters
  const shown = useMemo(() => {
    const ids = new Set(filtered.map((p) => p.id))
    const extra = db.map_places.filter((p) => !ids.has(p.id) && (p.id === selected || plan.includes(p.id)))
    return [...filtered, ...extra]
  }, [filtered, db.map_places, selected, plan])

  const near = useMemo(() => (place ? within(place, filtered.filter((p) => p.id !== place.id), radius) : []), [place, filtered, radius])
  const dimIds = useMemo(() => (tab === 'nearby' && place ? new Set(shown.filter((p) => p.id !== place.id && haversine(place, p) > radius).map((p) => p.id)) : undefined), [tab, place, shown, radius])

  // ---- first view: where most places are; or a deep link
  const [booted, setBooted] = useState(false)
  useEffect(() => {
    if (booted || missing.has('map_places')) return
    const target = params.get('place')
    const p = target ? db.map_places.find((x) => x.id === target) : null
    if (target && !p && !db.map_places.length) return // still loading
    setBooted(true)
    if (p) {
      setSelected(p.id)
      setFit({ n: 1, points: [p], maxZoom: 16 })
      setParams({}, { replace: true })
      return
    }
    const pts = homeArea(db.map_places.filter((x) => x.status !== 'not_interested'))
    if (pts.length) setFit({ n: 1, points: pts, maxZoom: 15 })
    else if (navigator.permissions)
      navigator.permissions.query({ name: 'geolocation' as PermissionName }).then((s) => s.state === 'granted' && locate(true)).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.map_places, booted, missing])

  const locate = useCallback((andFly = true) => {
    setLocErr(null)
    if (!navigator.geolocation) return setLocErr('Location isn’t available in this browser.')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        setMyPos(p)
        if (andFly) setFly((f) => ({ n: (f?.n ?? 0) + 1, point: p, zoom: 14 }))
      },
      () => setLocErr('Couldn’t get your location (permission denied or unavailable).'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    )
  }, [])

  const select = (id: string) => {
    setSelected(id)
    setRoute(null)
    setMoving(null)
    const p = db.map_places.find((x) => x.id === id)
    if (p) setFly((f) => ({ n: (f?.n ?? 0) + 1, point: p }))
  }
  const fitAll = () => {
    const pts = (shown.length ? shown : db.map_places) as LatLng[]
    if (pts.length) setFit((f) => ({ n: f.n + 1, points: pts }))
  }
  const onMapClick = async (p: LatLng) => {
    if (!pinMode) return
    setPinMode(false)
    setDraft({ ...p, label: 'New place' })
    setSeed({ name: '', lat: p.lat, lng: p.lng, source: 'manual' })
    // fill in the address if the service answers; the pin is saved either way
    const r = await reverseGeocode(p)
    if (r) setSeed((s) => (s && s.lat === p.lat && s.lng === p.lng ? { ...s, address: r.address, city: r.city, country: r.country, country_code: r.country_code } : s))
  }
  const togglePlan = (id: string) => setPlan((pl) => (pl.includes(id) ? pl.filter((x) => x !== id) : [...pl, id]))

  if (missing.has('map_places'))
    return (
      <div data-theme="home" className="relative min-h-[100dvh]">
        <PageHeader eyebrow="Our Life" title="Our Map" />
        <div className="mx-auto max-w-5xl px-5">
          <EmptyState title="One database step first" body="Our Map needs migration 009_calendar_map.sql. Make a backup, run it in Supabase → SQL Editor, then reload." />
        </div>
      </div>
    )

  const panel = (
    <div className="flex min-h-0 flex-col">
      <div className="flex gap-1 border-b border-line px-3 pt-2" role="tablist" aria-label="Map tools">
        {(
          [
            ['places', 'Places', List],
            ['search', 'Add', Search],
            ['nearby', 'Nearby', Radar],
            ['plan', `Plan${plan.length ? ` (${plan.length})` : ''}`, RouteIcon],
          ] as const
        ).map(([t, l, Icon]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={cx('-mb-px flex min-h-[42px] items-center gap-1.5 border-b-2 px-2.5 text-[13px]', tab === t ? 'border-ink font-semibold text-ink' : 'border-transparent text-ink-soft hover:text-ink')} onClick={() => setTab(t)}>
            <Icon size={14} /> {l}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {linkFor && (
          <div className="mb-3 flex items-center gap-2 rounded-md border border-accent/40 bg-accent/10 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">Choosing a place for <b>{linkExp?.title ?? 'an experience'}</b> — save it or pick one of ours.</span>
            <Link className="chip text-xs" to={`/future/experiences/${linkFor}`}>Cancel</Link>
          </div>
        )}
        {place && (tab === 'nearby' || tab === 'plan') ? (
          <div className="flex items-center gap-2 rounded-md border border-line bg-card/60 px-3 py-2">
            <MapPin size={16} className="shrink-0 text-accent" />
            <span className="min-w-0 flex-1 truncate font-serif text-lg">{place.name}</span>
            <button className="chip text-xs" onClick={() => setTab('places')}>
              Details
            </button>
            <button className="btn-icon h-8 w-8" aria-label="Close place" onClick={() => (setSelected(null), setRoute(null))}>
              <X size={14} />
            </button>
          </div>
        ) : place && tab === 'places' ? (
          <PlaceDetail
            key={place.id}
            place={place}
            onEdit={() => setEditing(place)}
            onClose={() => (setSelected(null), setRoute(null), setMoving(null))}
            onRoute={setRoute}
            inPlan={plan.includes(place.id)}
            onTogglePlan={() => togglePlan(place.id)}
            moving={moving === place.id}
            onToggleMove={() => setMoving((m) => (m === place.id ? null : place.id))}
            myPos={myPos}
            onLocate={() => locate(false)}
          />
        ) : null}
        {tab === 'places' && !place && (
          <PlacesTab
            filtered={filtered}
            statuses={statuses}
            setStatuses={setStatuses}
            cats={cats}
            setCats={setCats}
            q={filterQ}
            setQ={setFilterQ}
            onSelect={select}
            onManage={() => setManaging(true)}
            onAdd={() => setTab('search')}
            catById={catById}
            reference={myPos ?? center}
          />
        )}
        {tab === 'search' && (
          <SearchTab
            near={center}
            onPreview={(f) => (setDraft({ lat: f.lat, lng: f.lng, label: f.name }), setFly((x) => ({ n: (x?.n ?? 0) + 1, point: f, zoom: 16 })))}
            onSave={(f) => setSeed({ name: f.name, lat: f.lat, lng: f.lng, address: f.address, city: f.city, country: f.country, country_code: f.country_code, source: 'search', source_ref: f.ref, kind: f.kind })}
            onSelectExisting={async (id) => { if (!(await linkPlace(id))) (setTab('places'), select(id)) }}
            initialQ={initialQ}
            pinMode={pinMode}
            setPinMode={setPinMode}
          />
        )}
        {tab === 'nearby' && (
          <div className={cx(place && 'mt-4')}>
            {!place ? (
              <p className="text-sm text-ink-soft">Choose a place on the map or in the list; the places around it appear here, nearest first.</p>
            ) : (
              <>
                <h3 className="label">Within {fmtDistance(radius)} of {place.name}</h3>
                <div className="mb-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Radius">
                  {RADII.map((r) => (
                    <button key={r} role="radio" aria-checked={radius === r} className={cx('chip', radius === r && 'chip-on')} onClick={() => (setRadius(r), setFit((f) => ({ n: f.n + 1, points: circlePoints(place, r) })))}>
                      {fmtDistance(r)}
                    </button>
                  ))}
                </div>
                {near.length ? (
                  <ul className="space-y-1">
                    {near.map((p) => (
                      <PlaceRow key={p.id} p={p} cat={catById.get(p.category_id ?? '')} distance={p.distance} onSelect={() => select(p.id)} inPlan={plan.includes(p.id)} onTogglePlan={() => togglePlan(p.id)} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-ink-soft">No saved places (with the current filters) within {fmtDistance(radius)}.</p>
                )}
                <p className="mt-3 text-[11px] text-ink-soft">Distances are in a straight line, not travel distances.</p>
              </>
            )}
          </div>
        )}
        {tab === 'plan' && (
          <div className={cx(place && 'mt-4')}>
            <PlanTab plan={plan} setPlan={setPlan} onSelect={select} onShow={(pts) => setFit((f) => ({ n: f.n + 1, points: pts }))} onRoute={setRoute} catById={catById} />
          </div>
        )}
      </div>
    </div>
  )

  return (
    <div data-theme="home" className="relative">
      <h1 className="sr-only">Our Map</h1>
      <div className="relative flex flex-col md:h-[calc(100dvh-108px)] md:flex-row">
        <div className="relative h-[58dvh] shrink-0 md:order-2 md:h-auto md:flex-1">
          <MapView
            className="absolute inset-0 z-0"
            places={shown}
            categories={db.map_place_categories}
            selectedId={selected}
            planIds={plan}
            dimIds={dimIds}
            circle={tab === 'nearby' && place ? { center: place, radius } : null}
            route={route?.line ?? null}
            draft={draft}
            fit={fit}
            fly={fly}
            me={myPos}
            movable={moving}
            onMove={(id, p) => update('map_places', id, { lat: p.lat, lng: p.lng })}
            onMapClick={onMapClick}
            onSelect={(id) => (tab === 'search' && setTab('places'), select(id))}
            onViewChange={(c) => setCenter(c)}
          />
          <div className="absolute right-3 top-3 z-[500] flex flex-col gap-2">
            <button className="btn-icon bg-card shadow-lift" aria-label="Show all places" title="Show all places" onClick={fitAll}>
              <Maximize size={18} />
            </button>
            <button className="btn-icon bg-card shadow-lift" aria-label="My location" title="My location" onClick={() => locate(true)}>
              <Crosshair size={18} />
            </button>
            <button className={cx('btn-icon shadow-lift', pinMode ? 'bg-accent text-white' : 'bg-card')} aria-pressed={pinMode} aria-label="Drop a pin" title="Drop a pin: then tap the map" onClick={() => (setPinMode((m) => !m), setTab('search'))}>
              <MapPin size={18} />
            </button>
          </div>
          {pinMode && <div className="pointer-events-none absolute inset-x-0 top-3 z-[500] mx-auto w-max rounded-full bg-ink px-4 py-2 text-sm text-paper shadow-lift">Tap the map where the place is</div>}
          {locErr && (
            <div className="absolute inset-x-3 bottom-3 z-[500] flex items-center gap-2 rounded-md bg-card px-3 py-2 text-sm shadow-lift" role="alert">
              <span className="flex-1">{locErr}</span>
              <button className="btn-icon h-8 w-8" aria-label="Dismiss" onClick={() => setLocErr(null)}>
                <X size={14} />
              </button>
            </div>
          )}
        </div>
        <aside className="relative z-10 border-t border-line bg-paper md:order-1 md:flex md:w-[390px] md:shrink-0 md:flex-col md:border-r md:border-t-0" aria-label="Places">
          {panel}
        </aside>
      </div>

      <Sheet open={!!seed || !!editing} onClose={() => (setSeed(null), setEditing(null), setDraft(null))} theme="home" eyebrow="Our Map" title={editing ? 'Edit place' : 'Save a place'}>
        {(seed || editing) && (
          <PlaceForm
            key={editing?.id ?? `${seed?.lat},${seed?.lng},${seed?.address ?? ''}`}
            place={editing}
            seed={seed}
            onCancel={() => (setSeed(null), setEditing(null), setDraft(null))}
            onSaved={async (id) => {
              if (await linkPlace(id)) return
              setSeed(null)
              setEditing(null)
              setDraft(null)
              setTab('places')
              setSelected(id)
            }}
          />
        )}
      </Sheet>
      <Sheet open={managing} onClose={() => setManaging(false)} theme="home" title="Place categories" eyebrow="Our Map" variant="dialog">
        {managing && <CategoryManager table="map_place_categories" />}
      </Sheet>
    </div>
  )
}

function circlePoints(c: LatLng, r: number): LatLng[] {
  const dLat = r / 111_320
  const dLng = r / (111_320 * Math.cos((c.lat * Math.PI) / 180) || 1)
  return [
    { lat: c.lat + dLat, lng: c.lng },
    { lat: c.lat - dLat, lng: c.lng },
    { lat: c.lat, lng: c.lng + dLng },
    { lat: c.lat, lng: c.lng - dLng },
  ]
}

function PlaceRow({ p, cat, distance, onSelect, inPlan, onTogglePlan }: { p: MapPlace; cat?: { name: string; color: string }; distance?: number; onSelect: () => void; inPlan?: boolean; onTogglePlan?: () => void }) {
  return (
    <li className="flex items-center gap-1">
      <button className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 py-2 text-left hover:bg-soft/50" onClick={onSelect}>
        <span className="h-3 w-3 shrink-0 rounded-full border-2" style={{ borderColor: cat?.color ?? '#7c8aa5', background: p.status === 'want_to_go' ? 'transparent' : p.status === 'not_interested' ? '#c9ccd2' : cat?.color ?? '#7c8aa5' }} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1 truncate text-sm font-medium">
            {p.status === 'favourite' && <Heart size={12} className="shrink-0 fill-stamp text-stamp" aria-label="Favourite" />}
            <span className="truncate">{p.name}</span>
          </span>
          <span className="block truncate text-xs text-ink-soft">{[cat?.name, STATUS_META[p.status].short, p.city].filter(Boolean).join(' · ')}</span>
        </span>
        {distance !== undefined && <span className="shrink-0 text-xs tabular-nums text-ink-soft">{fmtDistance(distance)}</span>}
      </button>
      {onTogglePlan && (
        <button className={cx('btn-icon h-9 w-9 shrink-0', inPlan && 'text-accent')} aria-pressed={inPlan} aria-label={inPlan ? `Remove ${p.name} from the plan` : `Add ${p.name} to the plan`} onClick={onTogglePlan}>
          <Plus size={16} className={cx('transition', inPlan && 'rotate-45')} />
        </button>
      )}
    </li>
  )
}

function PlacesTab({ filtered, statuses, setStatuses, cats, setCats, q, setQ, onSelect, onManage, onAdd, catById, reference }: {
  filtered: MapPlace[]
  statuses: PlaceStatus[]
  setStatuses: (s: PlaceStatus[]) => void
  cats: string[] | null
  setCats: (c: string[] | null) => void
  q: string
  setQ: (s: string) => void
  onSelect: (id: string) => void
  onManage: () => void
  onAdd: () => void
  catById: Map<string, { name: string; color: string }>
  reference: LatLng | null
}) {
  const { db } = useData()
  const [sort, setSort] = useState<'name' | 'distance' | 'recent'>('recent')
  const list = [...filtered].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'distance' && reference ? haversine(reference, a) - haversine(reference, b) : b.created_at.localeCompare(a.created_at)))
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
        <input className="field rounded-full pl-9" placeholder="Filter our places…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter saved places" />
      </div>
      <div className="flex flex-wrap gap-1.5" aria-label="Status filter">
        {STATUSES.map((s) => (
          <button key={s} aria-pressed={statuses.includes(s)} className={cx('chip text-xs', statuses.includes(s) && 'chip-on')} onClick={() => setStatuses(statuses.includes(s) ? statuses.filter((x) => x !== s) : [...statuses, s])}>
            {STATUS_META[s].label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5" aria-label="Category filter">
        <button className={cx('chip text-xs', cats === null && 'chip-on')} onClick={() => setCats(null)}>
          All
        </button>
        {db.map_place_categories.filter((c) => !c.hidden).sort((a, b) => a.position - b.position).map((c) => {
          const on = cats?.includes(c.id) ?? false
          return (
            <button key={c.id} aria-pressed={on} className={cx('chip text-xs', on && 'chip-on')} onClick={() => setCats(on ? (cats!.length > 1 ? cats!.filter((x) => x !== c.id) : null) : [...(cats ?? []), c.id])}>
              <span className="h-2 w-2 rounded-full" style={{ background: c.color }} /> {c.name}
            </button>
          )
        })}
        <button className="chip text-xs" onClick={onManage}>
          <Tags size={12} /> Edit
        </button>
      </div>
      <div className="flex items-center justify-between text-xs text-ink-soft">
        <span>
          {filtered.length} of {db.map_places.length} place{db.map_places.length === 1 ? '' : 's'}
        </span>
        <label className="flex items-center gap-1">
          Sort
          <select className="rounded border border-line bg-card px-1.5 py-1" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="recent">Newest</option>
            <option value="name">Name</option>
            <option value="distance" disabled={!reference}>
              Distance{reference ? '' : ' (move the map)'}
            </option>
          </select>
        </label>
      </div>
      {!db.map_places.length ? (
        <EmptyState art={<MapPin size={38} strokeWidth={1.2} />} title="Our map is empty" body="Search for a restaurant, beach or address — or drop a pin anywhere." action={<button className="btn-accent" onClick={onAdd}><Plus size={15} /> Add the first place</button>} />
      ) : !list.length ? (
        <p className="py-6 text-center text-sm text-ink-soft">No places match these filters.</p>
      ) : (
        <ul className="space-y-0.5">
          {list.map((p) => (
            <PlaceRow key={p.id} p={p} cat={catById.get(p.category_id ?? '')} distance={sort === 'distance' && reference ? haversine(reference, p) : undefined} onSelect={() => onSelect(p.id)} />
          ))}
        </ul>
      )}
    </div>
  )
}

function SearchTab({ near, onPreview, onSave, onSelectExisting, pinMode, setPinMode, initialQ = '' }: { near: LatLng | null; onPreview: (f: FoundPlace) => void; onSave: (f: FoundPlace) => void; onSelectExisting: (id: string) => void; pinMode: boolean; setPinMode: (b: boolean) => void; initialQ?: string }) {
  const { db } = useData()
  const [q, setQ] = useState(initialQ)
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<FoundPlace[] | null>(null)
  const [demo, setDemo] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const run = async () => {
    if (q.trim().length < 2 || busy) return
    setBusy(true)
    setErr(null)
    try {
      const r = await searchPlaces(q, near)
      setResults(r.results)
      setDemo(r.demo)
    } catch (e: any) {
      setResults(null)
      setErr(e instanceof GeoError ? e.message : 'Search is unavailable right now.')
    } finally {
      setBusy(false)
    }
  }
  const existing = (f: FoundPlace) => db.map_places.find((p) => haversine(p, f) < 60 && (p.name.toLowerCase() === f.name.toLowerCase() || haversine(p, f) < 15))
  return (
    <div className="space-y-3">
      <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), run())}>
        <input className="field flex-1" placeholder="Restaurant, beach, museum, address…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search for a place" enterKeyHint="search" />
        <button className="btn-accent min-h-[44px] px-4" disabled={busy || q.trim().length < 2}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
          <span className="sr-only">Search</span>
        </button>
      </form>
      <p className="text-[11px] text-ink-soft">Searches OpenStreetMap when you press Enter, nearest to what the map shows first. Any city or country works.</p>
      {err && <p className="text-sm text-burgundy">{err}</p>}
      {demo && <p className="rounded-md bg-sunflower/30 px-3 py-2 text-xs">Demo: a few sample results only. The live app searches OpenStreetMap.</p>}
      {results && !results.length && <p className="text-sm text-ink-soft">Nothing found. Try another spelling, add the city, or drop a pin by hand.</p>}
      {results && results.length > 0 && (
        <ul className="space-y-1">
          {results.map((f, i) => {
            const ex = existing(f)
            return (
              <li key={`${f.ref ?? f.name}-${i}`} className="rounded-md border border-line px-2.5 py-2">
                <button className="block w-full text-left" onClick={() => onPreview(f)}>
                  <span className="block text-sm font-medium">{f.name}</span>
                  <span className="block text-xs text-ink-soft">{f.address}</span>
                </button>
                <div className="mt-1.5 flex gap-2">
                  {ex ? (
                    <button className="chip text-xs" onClick={() => onSelectExisting(ex.id)}>
                      Already saved — open
                    </button>
                  ) : (
                    <button className="chip chip-on text-xs" onClick={() => onSave(f)}>
                      <Plus size={12} /> Save
                    </button>
                  )}
                  <button className="chip text-xs" onClick={() => onPreview(f)}>
                    Show on map
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <div className="border-t border-line pt-3">
        <button className={cx('btn-ghost w-full', pinMode && 'border-accent text-accent')} aria-pressed={pinMode} onClick={() => setPinMode(!pinMode)}>
          <MapPin size={15} /> {pinMode ? 'Now tap the map…' : 'Drop a pin by hand'}
        </button>
      </div>
      <p className="text-[11px] text-ink-soft">Search © OpenStreetMap contributors.</p>
    </div>
  )
}

function PlanTab({ plan, setPlan, onSelect, onShow, onRoute, catById }: { plan: string[]; setPlan: (p: string[]) => void; onSelect: (id: string) => void; onShow: (pts: LatLng[]) => void; onRoute: (r: Route | null) => void; catById: Map<string, { name: string; color: string }> }) {
  const { db } = useData()
  const places = plan.map((id) => db.map_places.find((p) => p.id === id)).filter(Boolean) as MapPlace[]
  const [legs, setLegs] = useState<Record<string, Route | string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  useEffect(() => {
    if (places.length) onShow(places)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.join(',')])
  const leg = async (a: MapPlace, b: MapPlace, mode: 'walk' | 'drive') => {
    const k = `${a.id}>${b.id}:${mode}`
    setBusy(k)
    try {
      const r = await getRoute(a, b, mode)
      setLegs((l) => ({ ...l, [k]: r }))
      onRoute(r)
    } catch (e: any) {
      setLegs((l) => ({ ...l, [k]: e instanceof GeoError ? e.message : 'Route unavailable right now.' }))
    } finally {
      setBusy(null)
    }
  }
  // places close to the plan that might fit in (same filters ignored on purpose: all want-to-go places)
  const ideas = places.length
    ? within(places[0], db.map_places.filter((p) => !plan.includes(p.id) && p.status === 'want_to_go'), 1500).slice(0, 5)
    : []
  if (!places.length)
    return (
      <div className="space-y-2 text-sm text-ink-soft">
        <p className="font-medium text-ink">Plan a date</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Filter to restaurants and activities you want to try.</li>
          <li>Tap “+” on places (or “Add to date plan” on a place).</li>
          <li>Compare distances, check the route between them.</li>
          <li>Create the calendar event with those places.</li>
        </ol>
      </div>
    )
  return (
    <div className="space-y-3">
      <ol className="space-y-2">
        {places.map((p, i) => (
          <li key={p.id}>
            <div className="flex items-center gap-2 rounded-md border border-line px-2 py-1.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-white">{i + 1}</span>
              <button className="min-w-0 flex-1 text-left" onClick={() => onSelect(p.id)}>
                <span className="block truncate text-sm font-medium">{p.name}</span>
                <span className="block truncate text-xs text-ink-soft">{catById.get(p.category_id ?? '')?.name ?? STATUS_META[p.status].short}</span>
              </button>
              <button className="btn-icon h-8 w-8" aria-label={`Remove ${p.name} from the plan`} onClick={() => setPlan(plan.filter((x) => x !== p.id))}>
                <X size={14} />
              </button>
            </div>
            {places[i + 1] && (
              <div className="ml-3 border-l-2 border-dashed border-line py-1.5 pl-4 text-xs">
                <span className="text-ink-soft">{fmtDistance(haversine(p, places[i + 1]))} straight line</span>
                <span className="ml-2 inline-flex gap-1">
                  {(['walk', 'drive'] as const).map((m) => {
                    const k = `${p.id}>${places[i + 1].id}:${m}`
                    const r = legs[k]
                    return (
                      <button key={m} className="chip px-2 py-0.5 text-[11px]" disabled={busy === k} onClick={() => leg(p, places[i + 1], m)}>
                        {busy === k ? <Loader2 size={11} className="animate-spin" /> : m === 'walk' ? <Footprints size={11} /> : <Car size={11} />}
                        {r && typeof r !== 'string' ? `${fmtDuration(r.duration_s)} · ${fmtDistance(r.distance_m)}` : m === 'walk' ? 'Walk' : 'Drive'}
                      </button>
                    )
                  })}
                </span>
                {Object.entries(legs)
                  .filter(([k, v]) => k.startsWith(`${p.id}>${places[i + 1].id}`) && typeof v === 'string')
                  .map(([k, v]) => (
                    <span key={k} className="block text-burgundy">
                      {v as string}
                    </span>
                  ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      {places.length > 2 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-ink-soft">All distances (straight line)</summary>
          <table className="mt-2 w-full">
            <tbody>
              {places.flatMap((a, i) =>
                places.slice(i + 1).map((b) => (
                  <tr key={a.id + b.id} className="border-b border-line">
                    <td className="py-1 pr-2">
                      {a.name} <ArrowRight size={10} className="inline" /> {b.name}
                    </td>
                    <td className="py-1 text-right tabular-nums">{fmtDistance(haversine(a, b))}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </details>
      )}
      <p className="text-[11px] text-ink-soft">Route times are estimates from openrouteservice, without live traffic. For public transport, open a place’s directions in Google or Apple Maps.</p>
      <Link className="btn-accent w-full" to={`/calendar?new=1&places=${plan.join(',')}`}>
        <CalendarPlus size={16} /> Create the event with {places.length === 1 ? 'this place' : `these ${places.length} places`}
      </Link>
      <button className="btn-ghost w-full text-xs" onClick={() => (setPlan([]), onRoute(null))}>
        Clear the plan
      </button>
      {ideas.length > 0 && (
        <div>
          <h3 className="label">Want-to-go places within 1.5 km of {places[0].name}</h3>
          <ul className="space-y-0.5">
            {ideas.map((p) => (
              <PlaceRow key={p.id} p={p} cat={catById.get(p.category_id ?? '')} distance={p.distance} onSelect={() => onSelect(p.id)} inPlan={false} onTogglePlan={() => setPlan([...plan, p.id])} />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
