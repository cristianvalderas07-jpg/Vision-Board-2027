import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarPlus, Check, ExternalLink, Footprints, Bike, Car, Heart, Loader2, Move, Navigation, Pencil, Plus, Trash2, TrainFront, X, Crosshair, ListPlus } from 'lucide-react'
import { useData } from '../../store/data'
import { useMyTheme } from '../../store/calendar'
import { StoredImage, useConfirm } from '../ui'
import { canSeeEvent, expandEvents } from '../../lib/calendar'
import { STATUSES, STATUS_META, PRICE, fmtDistance, fmtDuration, getRoute, googleDirections, appleDirections, haversine, GeoError, type LatLng, type Route } from '../../lib/geo'
import { cx, fmtDate } from '../../lib/utils'
import type { MapPlace, PlaceStatus } from '../../lib/types'
import { localDate } from '../calendar/EventEditor'

export function PlaceDetail({
  place, onEdit, onClose, onRoute, inPlan, onTogglePlan, moving, onToggleMove, myPos, onLocate,
}: {
  place: MapPlace
  onEdit: () => void
  onClose: () => void
  onRoute: (r: Route | null) => void
  inPlan: boolean
  onTogglePlan: () => void
  moving: boolean
  onToggleMove: () => void
  myPos: LatLng | null
  onLocate: () => void
}) {
  const { db, update, removeWithUndo, nameOf, log } = useData()
  const me = useMyTheme()
  const confirm = useConfirm()
  const cat = db.map_place_categories.find((c) => c.id === place.category_id)
  const visits = db.map_place_visits.filter((v) => v.place_id === place.id).sort((a, b) => b.visited_on.localeCompare(a.visited_on))
  const [visiting, setVisiting] = useState(false)

  // events linked to this place (only those this person may see)
  const linkedEventIds = new Set(db.calendar_event_places.filter((l) => l.place_id === place.id).map((l) => l.event_id))
  const linkedEvents = db.calendar_events.filter((e) => linkedEventIds.has(e.id) && canSeeEvent(e, me))
  const mealsHere = (db.planned_meals ?? []).filter((m) => m.place_id === place.id).sort((a, b) => b.meal_date.localeCompare(a.meal_date))
  // Our Finances: what you can see was spent here (the database only returns your personal + shared movements)
  const experiencesHere = (db.bucket_list_items ?? []).filter((e) => e.place_id === place.id && !e.archived_at)
  const spentHere = new Map<string, { total: number; n: number }>()
  for (const t of db.fin_transactions ?? []) {
    if (t.place_id !== place.id || (t.kind !== 'expense' && t.kind !== 'refund')) continue
    const x = spentHere.get(t.currency) ?? { total: 0, n: 0 }
    x.total += t.kind === 'refund' ? -Number(t.amount) : Number(t.amount)
    if (t.kind === 'expense') x.n++
    spentHere.set(t.currency, x)
  }
  const now = new Date()
  const occ = useMemo(() => expandEvents(linkedEvents, db.calendar_event_exceptions, new Date(now.getTime() - 400 * 86400e3), new Date(now.getTime() + 400 * 86400e3)), [linkedEvents, db.calendar_event_exceptions]) // eslint-disable-line react-hooks/exhaustive-deps
  const upcoming = occ.filter((o) => o.end >= now).slice(0, 5)
  const past = occ.filter((o) => o.end < now).reverse().slice(0, 5)

  const setStatus = (s: PlaceStatus) => {
    if (s === place.status) return
    update('map_places', place.id, { status: s })
    log('status', 'place', `marked “${place.name}” as ${STATUS_META[s].label}`, place.id, 'shared')
  }
  const del = async () => {
    const n = linkedEventIds.size
    if (!(await confirm({ title: `Delete “${place.name}”?`, body: `${n ? `${n} calendar event${n > 1 ? 's' : ''} stay${n > 1 ? '' : 's'} — ${n > 1 ? 'they keep' : 'it keeps'} the place name, just without the map link. ` : ''}Its visit history goes with it. You can undo for a few seconds.`, confirm: 'Delete', danger: true }))) return
    await removeWithUndo('map_places', place, { label: 'Place', children: [{ table: 'map_place_visits', rows: visits }], files: place.photo_path ? [place.photo_path] : [] })
    log('deleted', 'place', `removed “${place.name}” from Our Map`, null, 'shared')
    onClose()
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {cat && (
            <div className="mb-1 flex items-center gap-1.5 text-xs font-medium" style={{ color: cat.color }}>
              <span className="h-2 w-2 rounded-full" style={{ background: cat.color }} /> {cat.name}
            </div>
          )}
          <h2 className="h-display text-[26px] leading-tight">{place.name}</h2>
          {place.address && <p className="mt-1 text-sm text-ink-soft">{place.address}</p>}
        </div>
        <button className="btn-icon -mr-2 shrink-0" aria-label="Close place" onClick={onClose}>
          <X size={18} />
        </button>
      </div>

      {place.photo_path && <StoredImage path={place.photo_path} ratio={0.6} className="rounded-md" />}

      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label="Status">
        {STATUSES.map((s) => (
          <button key={s} role="radio" aria-checked={place.status === s} className={cx('flex min-h-[40px] items-center justify-center gap-1 rounded-md border px-2 text-[12.5px]', place.status === s ? 'border-accent bg-accent/10 font-medium' : 'border-line text-ink-soft hover:border-ink/30')} onClick={() => setStatus(s)}>
            {s === 'favourite' && <Heart size={13} className={place.status === s ? 'fill-current' : ''} />}
            {STATUS_META[s].label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <button className="btn-accent min-h-[40px] px-3 text-[13px]" onClick={() => setVisiting(true)}>
          <Check size={15} /> Mark as visited
        </button>
        <Link className="btn-ghost min-h-[40px] px-3 text-[13px]" to={`/calendar?new=1&places=${place.id}`}>
          <CalendarPlus size={15} /> Plan it
        </Link>
        <button className={cx('btn-ghost min-h-[40px] px-3 text-[13px]', inPlan && 'border-accent text-accent')} aria-pressed={inPlan} onClick={onTogglePlan}>
          <ListPlus size={15} /> {inPlan ? 'In the date plan' : 'Add to date plan'}
        </button>
      </div>
      {visiting && <VisitForm placeId={place.id} pastEventOptions={past.map((o) => ({ id: o.event.id, label: `${o.title} · ${fmtDate(localDate(o.start), { day: 'numeric', month: 'short', year: 'numeric' })}`, date: o.allDay ? o.startDate! : localDate(o.start) }))} onDone={() => setVisiting(false)} wasFavourite={place.status === 'favourite'} />}

      <Directions place={place} onRoute={onRoute} myPos={myPos} onLocate={onLocate} />

      {(place.description || place.notes) && (
        <div className="space-y-2 text-sm">
          {place.description && <p className="whitespace-pre-wrap">{place.description}</p>}
          {place.notes && <p className="hand whitespace-pre-wrap text-[21px] leading-tight text-accent2">{place.notes}</p>}
        </div>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {place.price_level && (
          <>
            <dt className="text-ink-soft">Price</dt>
            <dd>{PRICE[place.price_level]}</dd>
          </>
        )}
        {place.duration_minutes && (
          <>
            <dt className="text-ink-soft">Time there</dt>
            <dd>{fmtDuration(place.duration_minutes * 60)}</dd>
          </>
        )}
        {place.rating && (
          <>
            <dt className="text-ink-soft">Our rating</dt>
            <dd className="text-sunflower" aria-label={`${place.rating} of 5`}>{'★'.repeat(place.rating)}</dd>
          </>
        )}
        {place.website && (
          <>
            <dt className="text-ink-soft">Website</dt>
            <dd className="truncate">
              <a className="underline" href={place.website} target="_blank" rel="noreferrer">
                {place.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
              </a>
            </dd>
          </>
        )}
        <dt className="text-ink-soft">Added</dt>
        <dd>
          {nameOf(place.created_by)} · {fmtDate(place.created_at.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' })}
        </dd>
      </dl>

      {(upcoming.length > 0 || past.length > 0) && (
        <section aria-labelledby={`ev-${place.id}`}>
          <h3 id={`ev-${place.id}`} className="label">
            In Our Calendar
          </h3>
          <ul className="space-y-1">
            {[...upcoming, ...past].map((o) => (
              <li key={o.id}>
                <Link className="flex justify-between gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-soft/50" to={`/calendar?event=${o.event.id}&key=${encodeURIComponent(o.key)}`}>
                  <span className="truncate">{o.title}</span>
                  <span className={cx('shrink-0 text-xs', o.end < now ? 'text-ink-soft' : 'text-accent')}>{fmtDate(o.allDay ? o.startDate! : localDate(o.start), { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {spentHere.size > 0 && (
        <p className="text-sm text-ink-soft">
          Spent here: {[...spentHere.entries()].map(([cur, x]) => `${new Intl.NumberFormat(undefined, { style: 'currency', currency: cur }).format(x.total)} (${x.n} expense${x.n === 1 ? '' : 's'})`).join(' · ')} — <Link className="underline" to="/finances/transactions">Our Finances</Link>
        </p>
      )}

      {experiencesHere.length > 0 && (
        <section aria-label="Experiences here">
          <h4 className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">Experiences here</h4>
          <ul className="space-y-0.5 text-sm">
            {experiencesHere.map((e) => (
              <li key={e.id}><Link className="hover:underline" to={`/future/experiences/${e.id}`}>{e.title}</Link> <span className="text-xs text-ink-soft">· {e.status ? e.status.replace('_', ' ') : e.done ? 'completed' : 'idea'}</span></li>
            ))}
          </ul>
        </section>
      )}

      {mealsHere.length > 0 && (
        <section aria-labelledby={`meals-${place.id}`}>
          <h3 id={`meals-${place.id}`} className="label">
            Meals planned here
          </h3>
          <ul className="space-y-1">
            {mealsHere.map((m) => (
              <li key={m.id}>
                <Link className="flex justify-between gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-soft/50" to={`/kitchen/plan?meal=${m.id}`}>
                  <span className="truncate">{m.title || 'Eating out'} · {m.slot}</span>
                  <span className="shrink-0 text-xs text-ink-soft">{fmtDate(m.meal_date, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {visits.length > 0 && (
        <section aria-labelledby={`vis-${place.id}`}>
          <h3 id={`vis-${place.id}`} className="label">
            Visits ({visits.length})
          </h3>
          <ul className="space-y-1.5 text-sm">
            {visits.map((v) => (
              <li key={v.id} className="flex items-start justify-between gap-2 rounded-md border border-line px-2.5 py-2">
                <span className="min-w-0">
                  <span className="font-medium">{fmtDate(v.visited_on, { day: 'numeric', month: 'long', year: 'numeric' })}</span>
                  {v.rating && <span className="ml-2 text-sunflower">{'★'.repeat(v.rating)}</span>}
                  {v.notes && <span className="block text-ink-soft">{v.notes}</span>}
                  {v.event_id && db.calendar_events.some((e) => e.id === v.event_id) && (
                    <Link className="block text-xs text-accent underline" to={`/calendar?event=${v.event_id}`}>
                      Calendar event
                    </Link>
                  )}
                </span>
                <button className="btn-icon h-8 w-8 shrink-0 hover:text-burgundy" aria-label="Remove this visit" onClick={async () => (await confirm({ title: 'Remove this visit?', confirm: 'Remove', danger: true })) && removeWithUndo('map_place_visits', v, { label: 'Visit' })}>
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <button className="btn-ghost min-h-[40px] px-3 text-[13px]" onClick={onEdit}>
          <Pencil size={14} /> Edit
        </button>
        <button className={cx('btn-ghost min-h-[40px] px-3 text-[13px]', moving && 'border-accent text-accent')} aria-pressed={moving} onClick={onToggleMove}>
          <Move size={14} /> {moving ? 'Drag the pin, then tap here' : 'Move pin'}
        </button>
        <button className="btn-ghost min-h-[40px] px-3 text-[13px] text-burgundy" onClick={del}>
          <Trash2 size={14} /> Delete
        </button>
      </div>
      {place.original_lat !== null && (Math.abs(place.original_lat - place.lat) > 1e-6 || Math.abs((place.original_lng ?? 0) - place.lng) > 1e-6) && (
        <p className="text-[11px] text-ink-soft">
          Pin moved {fmtDistance(haversine(place, { lat: place.original_lat, lng: place.original_lng! }))} from where it was first saved.{' '}
          <button className="underline" onClick={() => update('map_places', place.id, { lat: place.original_lat!, lng: place.original_lng! })}>
            Put it back
          </button>
        </p>
      )}
    </div>
  )
}

function VisitForm({ placeId, pastEventOptions, onDone, wasFavourite }: { placeId: string; pastEventOptions: { id: string; label: string; date: string }[]; onDone: () => void; wasFavourite: boolean }) {
  const { insert, update, log, db } = useData()
  const [date, setDate] = useState(localDate(new Date()))
  const [notes, setNotes] = useState('')
  const [rating, setRating] = useState<number | null>(null)
  const [eventId, setEventId] = useState('')
  const place = db.map_places.find((p) => p.id === placeId)!
  return (
    <form
      className="space-y-3 rounded-md border border-accent/40 bg-accent/5 p-3"
      onSubmit={async (e) => {
        e.preventDefault()
        await insert('map_place_visits', { place_id: placeId, visited_on: date, notes: notes.trim() || null, rating, event_id: eventId || null })
        // a favourite stays a favourite; otherwise it becomes "visited"
        if (!wasFavourite && place.status !== 'visited') update('map_places', placeId, { status: 'visited' })
        log('visited', 'place', `visited “${place.name}”`, placeId, 'shared')
        onDone()
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="label">When</span>
          <input type="date" className="field" value={date} max={localDate(new Date())} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <div>
          <span className="label">Rating</span>
          <div className="flex">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" aria-label={`${n} of 5`} className={cx('h-9 w-8 text-lg', (rating ?? 0) >= n ? 'text-sunflower' : 'text-ink/20')} onClick={() => setRating(rating === n ? null : n)}>
                ★
              </button>
            ))}
          </div>
        </div>
      </div>
      {pastEventOptions.length > 0 && (
        <label className="block">
          <span className="label">Was it this event? (optional)</span>
          <select className="field" value={eventId} onChange={(e) => (setEventId(e.target.value), e.target.value && setDate(pastEventOptions.find((o) => o.id === e.target.value)!.date))}>
            <option value="">No event</option>
            {pastEventOptions.map((o) => (
              <option key={o.id + o.date} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <textarea className="field" rows={2} placeholder="How was it?" value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Visit notes" />
      <div className="flex gap-2">
        <button type="button" className="btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button className="btn-accent flex-1">
          <Plus size={15} /> Save visit
        </button>
      </div>
    </form>
  )
}

function Directions({ place, onRoute, myPos, onLocate }: { place: MapPlace; onRoute: (r: Route | null) => void; myPos: LatLng | null; onLocate: () => void }) {
  const { db } = useData()
  const [from, setFrom] = useState<string>('me')
  const [route, setRoute] = useState<Route | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const others = db.map_places.filter((p) => p.id !== place.id).sort((a, b) => haversine(place, a) - haversine(place, b)).slice(0, 30)
  const origin: LatLng | null = from === 'me' ? myPos : (() => {
    const p = db.map_places.find((x) => x.id === from)
    return p ? { lat: p.lat, lng: p.lng } : null
  })()
  const straight = origin ? haversine(origin, place) : null

  const run = async (mode: Route['mode']) => {
    if (!origin) return from === 'me' ? onLocate() : undefined
    setBusy(mode)
    setErr(null)
    try {
      const r = await getRoute(origin, place, mode)
      setRoute(r)
      onRoute(r)
    } catch (e: any) {
      setRoute(null)
      onRoute(null)
      setErr(e instanceof GeoError ? e.message : 'Route unavailable right now.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="space-y-2 rounded-md border border-line p-3" aria-labelledby={`dir-${place.id}`}>
      <h3 id={`dir-${place.id}`} className="label flex items-center gap-1.5">
        <Navigation size={13} /> Getting there
      </h3>
      <label className="flex items-center gap-2 text-sm">
        From
        <select className="field flex-1" value={from} onChange={(e) => (setFrom(e.target.value), setRoute(null), onRoute(null), setErr(null))}>
          <option value="me">My location</option>
          {others.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({fmtDistance(haversine(place, p))})
            </option>
          ))}
        </select>
      </label>
      {from === 'me' && !myPos && (
        <button className="chip text-xs" onClick={onLocate}>
          <Crosshair size={13} /> Use my location
        </button>
      )}
      {straight !== null && <p className="text-sm">{fmtDistance(straight)} in a straight line <span className="text-xs text-ink-soft">(not a travel distance)</span></p>}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['walk', 'Walk', Footprints],
            ['bike', 'Bike', Bike],
            ['drive', 'Drive', Car],
          ] as const
        ).map(([m, l, Icon]) => (
          <button key={m} className={cx('chip', route?.mode === m && 'chip-on')} disabled={!!busy || !origin} onClick={() => run(m)}>
            {busy === m ? <Loader2 size={13} className="animate-spin" /> : <Icon size={13} />} {l}
          </button>
        ))}
        <a className="chip" href={googleDirections(place, 'transit', origin ?? undefined)} target="_blank" rel="noreferrer">
          <TrainFront size={13} /> Public transport <ExternalLink size={11} />
        </a>
      </div>
      {route && (
        <p className="text-sm" role="status">
          <b className="font-semibold">{fmtDistance(route.distance_m)}</b> · about <b className="font-semibold">{fmtDuration(route.duration_s)}</b> {route.mode === 'walk' ? 'walking' : route.mode === 'bike' ? 'by bike' : 'by car'}
          <span className="block text-xs text-ink-soft">Estimated by openrouteservice — no live traffic.</span>
        </p>
      )}
      {err && <p className="text-sm text-burgundy">{err}</p>}
      <p className="text-xs text-ink-soft">
        Public transport times aren’t calculated in OURS. Open in{' '}
        <a className="underline" href={googleDirections(place, 'transit', origin ?? undefined)} target="_blank" rel="noreferrer">
          Google Maps
        </a>{' '}
        or{' '}
        <a className="underline" href={appleDirections(place, 'transit', origin ?? undefined)} target="_blank" rel="noreferrer">
          Apple Maps
        </a>
        .
      </p>
    </section>
  )
}
