import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Lock, MapPin, Trash2, CalendarPlus, Navigation, X, Plus, Repeat as RepeatIcon, Bell, ExternalLink, Users } from 'lucide-react'
import { useData } from '../../store/data'
import { useCalendarActions, useMyTheme, type EventDraft, type Scope } from '../../store/calendar'
import { useConfirm } from '../ui'
import { buildRRule, canEditEvent, describeRepeat, localZone, parseRRule, REMINDER_OPTIONS, toIcs, type Occurrence, type Repeat } from '../../lib/calendar'
import { googleDirections } from '../../lib/geo'
import { cx } from '../../lib/utils'
import type { CalendarEvent, EventOwner } from '../../lib/types'

const pad = (n: number) => String(n).padStart(2, '0')
export const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
const fromLocal = (date: string, time: string) => new Date(`${date}T${time || '00:00'}:00`)
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const PALETTE = ['#c0607a', '#5b7fa6', '#7d6bb3', '#3f9c9c', '#5e9e5a', '#d08a3c', '#b9933a', '#8a8f99', '#c2412d']

export interface NewEventSeed {
  start: Date
  end: Date
  allDay: boolean
  placeIds?: string[]
}

/** One form for creating and editing; `occ` = the occurrence that was opened (null = new). */
export function EventEditor({ occ, seed, onDone, askScope }: { occ: Occurrence | null; seed: NewEventSeed | null; onDone: () => void; askScope: (what: 'save' | 'delete') => Promise<Scope | null> }) {
  const { db, nameOf, ownerOf } = useData()
  const me = useMyTheme()
  const { create, save, remove } = useCalendarActions()
  const confirm = useConfirm()
  const e = occ?.event ?? null
  const editable = !e || canEditEvent(e, me)
  const names = { blue: ownerOf('blue')?.display_name ?? 'Cristian', green: ownerOf('green')?.display_name ?? 'Paige' }

  // ---- initial values
  const start0 = occ?.start ?? seed?.start ?? roundedNow()
  const end0 = occ?.end ?? seed?.end ?? new Date(start0.getTime() + 3600e3)
  const allDay0 = occ?.allDay ?? seed?.allDay ?? false
  const [title, setTitle] = useState(occ?.title ?? '')
  const [allDay, setAllDay] = useState(allDay0)
  const [sDate, setSDate] = useState(occ?.allDay ? occ.startDate! : localDate(start0))
  const [sTime, setSTime] = useState(localTime(start0))
  const [eDate, setEDate] = useState(occ?.allDay ? occ.endDate! : allDay0 ? localDate(new Date(end0.getTime() - 1)) : localDate(end0))
  const [eTime, setETime] = useState(localTime(end0))
  const [owner, setOwner] = useState<EventOwner>(e?.owner ?? 'shared')
  const [isPrivate, setPrivate] = useState(e?.is_private ?? false)
  const [category, setCategory] = useState<string | null>(e?.category_id ?? null)
  const [color, setColor] = useState<string | null>(e?.color ?? null)
  const [description, setDescription] = useState(occ?.description ?? '')
  const [notes, setNotes] = useState(occ?.notes ?? '')
  const [location, setLocation] = useState(occ?.location ?? '')
  const [url, setUrl] = useState(e?.url ?? '')
  const [repeat, setRepeat] = useState<Repeat>(parseRRule(e?.rrule ?? null))
  const [reminder, setReminder] = useState<number | null>(e?.reminder_minutes ?? null)
  const linked = e ? db.calendar_event_places.filter((l) => l.event_id === e.id).sort((a, b) => a.position - b.position) : []
  const [places, setPlaces] = useState<EventDraft['places']>(
    e ? linked.map((l) => ({ place_id: l.place_id, label: l.label, address: l.address })) : (seed?.placeIds ?? []).map((id) => db.map_places.find((p) => p.id === id)).filter(Boolean).map((p) => ({ place_id: p!.id, label: p!.name, address: p!.address })),
  )
  const [more, setMore] = useState(!!e)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cats = db.calendar_categories.filter((c) => !c.hidden || c.id === category).sort((a, b) => a.position - b.position)

  const draft = (): EventDraft | null => {
    if (!title.trim()) return (setError('Give it a title.'), null)
    let starts_at: string | null = null, ends_at: string | null = null, start_date: string | null = null, end_date: string | null = null
    if (allDay) {
      if (eDate < sDate) return (setError('The end date is before the start.'), null)
      start_date = sDate
      end_date = eDate
    } else {
      const s = fromLocal(sDate, sTime)
      const en = fromLocal(eDate, eTime)
      if (Number.isNaN(s.getTime()) || Number.isNaN(en.getTime())) return (setError('Check the date and time.'), null)
      if (en < s) return (setError('The end is before the start.'), null)
      starts_at = s.toISOString()
      ends_at = en.toISOString()
    }
    const rep = repeat.freq === 'weekly' && !repeat.byweekday.length ? { ...repeat, byweekday: [(fromLocal(sDate, '12:00').getDay() + 6) % 7] } : repeat
    if (rep.ends === 'until' && rep.until && rep.until < sDate) return (setError('The repeat ends before it starts.'), null)
    setError(null)
    return {
      title: title.trim(),
      description: description.trim() || null,
      notes: notes.trim() || null,
      all_day: allDay,
      starts_at,
      ends_at,
      start_date,
      end_date,
      timezone: e?.timezone ?? localZone(),
      owner,
      is_private: owner !== 'shared' && isPrivate,
      category_id: category,
      location_text: location.trim() || null,
      url: url.trim() ? (/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`) : null,
      color,
      rrule: buildRRule(rep),
      reminder_minutes: reminder,
      places,
    }
  }

  const submit = async () => {
    const d = draft()
    if (!d) return
    setBusy(true)
    try {
      if (!occ) await create(d)
      else {
        let scope: Scope = 'all'
        if (e!.rrule) {
          const s = await askScope('save')
          if (!s) return
          scope = s
        }
        await save(occ, d, scope)
      }
      onDone()
    } finally {
      setBusy(false)
    }
  }
  const del = async () => {
    if (!occ) return
    let scope: Scope = 'all'
    if (e!.rrule) {
      const s = await askScope('delete')
      if (!s) return
      scope = s
    } else if (!(await confirm({ title: `Delete “${e!.title}”?`, body: 'Linked places stay on Our Map. You can undo for a few seconds.', confirm: 'Delete', danger: true }))) return
    await remove(occ, scope)
    onDone()
  }
  const downloadIcs = (series: boolean) => {
    if (!e) return
    const ics = toIcs(e, db.calendar_event_exceptions, places.map((p) => p.label).join(' → ') || null, series ? undefined : occ!)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }))
    a.download = `${e.title.replace(/[^\w\- ]+/g, '').trim() || 'event'}.ics`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  const firstPlace = places.map((p) => (p.place_id ? db.map_places.find((x) => x.id === p.place_id) : null)).find(Boolean)

  if (!editable && e && occ) return <ReadOnly occ={occ} names={names} onIcs={downloadIcs} />

  return (
    <form
      className="space-y-4 pt-1"
      onSubmit={(ev) => {
        ev.preventDefault()
        submit()
      }}
    >
      <input className="field font-serif text-lg" autoFocus={!occ} placeholder="What’s happening?" value={title} onChange={(x) => setTitle(x.target.value)} maxLength={160} aria-label="Title" />

      <fieldset className="space-y-2">
        <legend className="sr-only">When</legend>
        <label className="flex min-h-[40px] items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={allDay} onChange={(x) => setAllDay(x.target.checked)} /> All day
        </label>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <input type="date" className="field" value={sDate} aria-label="Start date" onChange={(x) => (setSDate(x.target.value), eDate < x.target.value && setEDate(x.target.value))} />
          {!allDay && <input type="time" className="field w-[120px]" value={sTime} aria-label="Start time" onChange={(x) => setSTime(x.target.value)} />}
          <input type="date" className="field" value={eDate} min={sDate} aria-label="End date" onChange={(x) => setEDate(x.target.value)} />
          {!allDay && <input type="time" className="field w-[120px]" value={eTime} aria-label="End time" onChange={(x) => setETime(x.target.value)} />}
        </div>
        {e && e.timezone !== localZone() && !e.all_day && <p className="text-xs text-ink-soft">Planned in {e.timezone.replace(/_/g, ' ')} time; shown here in your time. Repeats keep {e.timezone.split('/').pop()?.replace(/_/g, ' ')}’s local time.</p>}
      </fieldset>

      <div>
        <span className="label">Whose</span>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Whose event">
          {(['shared', 'blue', 'green'] as EventOwner[]).map((o) => {
            const disabled = o !== 'shared' && o !== me
            return (
              <button key={o} type="button" role="radio" aria-checked={owner === o} disabled={disabled} title={disabled ? `Only ${names[o as 'blue' | 'green']} can add their own events` : undefined} className={cx('chip', owner === o && 'chip-on', disabled && 'opacity-40')} onClick={() => setOwner(o)}>
                {o === 'shared' ? <Users size={13} /> : <span className={cx('h-2 w-2 rounded-full', o === 'blue' ? 'bg-[#2648A0]' : 'bg-[#2F5A3C]')} />}
                {o === 'shared' ? 'Together' : o === me ? `Me (${names[o]})` : names[o]}
              </button>
            )
          })}
        </div>
        {owner !== 'shared' && (
          <label className="mt-2 flex min-h-[40px] items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={isPrivate} onChange={(x) => setPrivate(x.target.checked)} />
            <Lock size={14} /> Private — only I can see it
          </label>
        )}
      </div>

      <div>
        <span className="label">Category</span>
        <div className="flex flex-wrap gap-1.5">
          {cats.map((c) => (
            <button key={c.id} type="button" aria-pressed={category === c.id} className={cx('chip', category === c.id && 'chip-on')} onClick={() => setCategory(category === c.id ? null : c.id)}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} /> {c.name}
            </button>
          ))}
        </div>
      </div>

      <PlacesField places={places} setPlaces={setPlaces} location={location} setLocation={setLocation} />

      <button type="button" className="label flex items-center gap-1" aria-expanded={more} onClick={() => setMore((m) => !m)}>
        More <span className="font-normal normal-case tracking-normal text-accent">{more ? 'hide' : 'repeat, reminder, notes, link, colour'}</span>
      </button>
      {more && (
        <div className="space-y-4 rounded-md border border-line p-3">
          <RepeatField value={repeat} onChange={setRepeat} startDate={sDate} />
          <label className="block">
            <span className="label flex items-center gap-1.5">
              <Bell size={13} /> Reminder
            </span>
            <select className="field" value={reminder ?? ''} onChange={(x) => setReminder(x.target.value === '' ? null : +x.target.value)}>
              {REMINDER_OPTIONS.map((o) => (
                <option key={String(o.v)} value={o.v ?? ''}>
                  {o.l}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-ink-soft">Shown while OURS is open. To be reminded with OURS closed, use “Add to my phone’s calendar”.</span>
          </label>
          <label className="block">
            <span className="label">Description</span>
            <textarea className="field" rows={2} value={description} onChange={(x) => setDescription(x.target.value)} />
          </label>
          <label className="block">
            <span className="label">Notes</span>
            <textarea className="field" rows={2} value={notes} onChange={(x) => setNotes(x.target.value)} />
          </label>
          <label className="block">
            <span className="label">Link</span>
            <input className="field" inputMode="url" placeholder="https://…" value={url} onChange={(x) => setUrl(x.target.value)} />
          </label>
          <div>
            <span className="label">Colour</span>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={cx('chip text-xs', !color && 'chip-on')} onClick={() => setColor(null)}>
                Category colour
              </button>
              {PALETTE.map((c) => (
                <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={color === c} className={cx('h-8 w-8 rounded-full border-2', color === c ? 'border-ink' : 'border-transparent')} style={{ background: c }} onClick={() => setColor(c)} />
              ))}
            </div>
          </div>
        </div>
      )}

      {error && (
        <p className="text-sm text-burgundy" role="alert">
          {error}
        </p>
      )}

      {occ && (
        <div className="flex flex-wrap gap-2 text-xs">
          <button type="button" className="chip" onClick={() => downloadIcs(false)}>
            <CalendarPlus size={13} /> Add to my phone’s calendar
          </button>
          {e?.rrule && (
            <button type="button" className="chip" onClick={() => downloadIcs(true)}>
              <RepeatIcon size={13} /> Add the whole series
            </button>
          )}
          {(firstPlace || location) && (
            <a className="chip" target="_blank" rel="noreferrer" href={firstPlace ? googleDirections(firstPlace, 'transit') : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`}>
              <Navigation size={13} /> Directions
            </a>
          )}
        </div>
      )}
      {e && (
        <p className="text-[11px] text-ink-soft">
          Added by {nameOf(e.created_by)} · {new Date(e.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
          {e.updated_at !== e.created_at && ` · edited ${new Date(e.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}${e.updated_by ? ` by ${nameOf(e.updated_by)}` : ''}`}
        </p>
      )}

      <div className="safe-bottom sticky bottom-0 -mx-5 flex gap-2 border-t border-line bg-paper/95 px-5 py-3 md:-mx-7 md:px-7">
        {occ && (
          <button type="button" className="btn-icon hover:text-burgundy" aria-label="Delete event" onClick={del}>
            <Trash2 size={18} />
          </button>
        )}
        <button className="btn-accent flex-1" disabled={busy}>
          {occ ? 'Save' : 'Add to calendar'}
        </button>
      </div>
    </form>
  )
}

function roundedNow() {
  const d = new Date()
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0)
  return d
}

function RepeatField({ value: r, onChange, startDate }: { value: Repeat; onChange: (r: Repeat) => void; startDate: string }) {
  const set = (p: Partial<Repeat>) => onChange({ ...r, ...p })
  const dow = (new Date(startDate + 'T12:00:00').getDay() + 6) % 7
  return (
    <div className="space-y-2">
      <label className="block">
        <span className="label flex items-center gap-1.5">
          <RepeatIcon size={13} /> Repeat
        </span>
        <select className="field" value={r.freq} onChange={(x) => set({ freq: x.target.value as Repeat['freq'], byweekday: x.target.value === 'weekly' && !r.byweekday.length ? [dow] : r.byweekday })}>
          <option value="none">Doesn’t repeat</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
      </label>
      {r.freq !== 'none' && (
        <>
          <label className="flex items-center gap-2 text-sm">
            Every
            <input type="number" min={1} max={99} className="field w-20" value={r.interval} onChange={(x) => set({ interval: Math.max(1, +x.target.value || 1) })} />
            {({ daily: 'day(s)', weekly: 'week(s)', monthly: 'month(s)', yearly: 'year(s)' } as const)[r.freq]}
          </label>
          {r.freq === 'weekly' && (
            <div className="flex flex-wrap gap-1" role="group" aria-label="Days of the week">
              {WD.map((d, i) => (
                <button key={d} type="button" aria-pressed={r.byweekday.includes(i)} className={cx('chip min-w-[44px] justify-center px-2', r.byweekday.includes(i) && 'chip-on')} onClick={() => set({ byweekday: r.byweekday.includes(i) ? r.byweekday.filter((x) => x !== i) : [...r.byweekday, i] })}>
                  {d}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <select className="field w-auto" value={r.ends} onChange={(x) => set({ ends: x.target.value as Repeat['ends'] })} aria-label="Ends">
              <option value="never">Forever</option>
              <option value="until">Until</option>
              <option value="count">Number of times</option>
            </select>
            {r.ends === 'until' && <input type="date" className="field w-auto" min={startDate} value={r.until ?? ''} onChange={(x) => set({ until: x.target.value || null })} aria-label="Until" />}
            {r.ends === 'count' && <input type="number" min={1} max={999} className="field w-24" value={r.count ?? 10} onChange={(x) => set({ count: Math.max(1, +x.target.value || 1) })} aria-label="Times" />}
          </div>
          <p className="text-xs text-ink-soft">{describeRepeat(buildRRule(r))}</p>
        </>
      )}
    </div>
  )
}

function PlacesField({ places, setPlaces, location, setLocation }: { places: EventDraft['places']; setPlaces: (p: EventDraft['places']) => void; location: string; setLocation: (s: string) => void }) {
  const { db } = useData()
  const [q, setQ] = useState('')
  const matches = useMemo(() => {
    const n = q.trim().toLowerCase()
    if (!n) return []
    return db.map_places.filter((p) => !places.some((x) => x.place_id === p.id) && `${p.name} ${p.address ?? ''} ${p.city ?? ''}`.toLowerCase().includes(n)).slice(0, 6)
  }, [q, db.map_places, places])
  return (
    <div>
      <span className="label flex items-center gap-1.5">
        <MapPin size={13} /> Where
      </span>
      {places.length > 0 && (
        <ol className="mb-2 space-y-1">
          {places.map((p, i) => (
            <li key={(p.place_id ?? p.label) + i} className="flex items-center gap-2 rounded-md border border-line bg-card/60 px-2 py-1.5 text-sm">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{p.label}</span>
                {!p.place_id && <span className="block text-[11px] text-ink-soft">No longer on Our Map</span>}
              </span>
              {p.place_id && (
                <Link to={`/map?place=${p.place_id}`} className="btn-icon h-8 w-8" aria-label={`Open ${p.label} on Our Map`}>
                  <ExternalLink size={14} />
                </Link>
              )}
              <button type="button" className="btn-icon h-8 w-8" aria-label={`Remove ${p.label}`} onClick={() => setPlaces(places.filter((_, k) => k !== i))}>
                <X size={14} />
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="relative">
        <input className="field" placeholder={db.map_places.length ? 'Add a place from Our Map…' : 'No places on Our Map yet'} value={q} onChange={(x) => setQ(x.target.value)} aria-label="Find a saved place" disabled={!db.map_places.length} />
        {matches.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-56 overflow-y-auto rounded-md border border-line bg-card shadow-lift" role="listbox">
            {matches.map((p) => (
              <li key={p.id}>
                <button type="button" className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-soft/60" onClick={() => (setPlaces([...places, { place_id: p.id, label: p.name, address: p.address }]), setQ(''))}>
                  <Plus size={14} className="shrink-0 text-accent" />
                  <span className="min-w-0">
                    <span className="block truncate">{p.name}</span>
                    {p.city && <span className="block truncate text-xs text-ink-soft">{p.city}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <input className="field mt-2" placeholder="…or type any address (not saved on the map)" value={location} onChange={(x) => setLocation(x.target.value)} aria-label="Other location" />
    </div>
  )
}

function ReadOnly({ occ, names, onIcs }: { occ: Occurrence; names: { blue: string; green: string }; onIcs: (series: boolean) => void }) {
  const { db } = useData()
  const e: CalendarEvent = occ.event
  const cat = db.calendar_categories.find((c) => c.id === e.category_id)
  const links = db.calendar_event_places.filter((l) => l.event_id === e.id).sort((a, b) => a.position - b.position)
  const when = occ.allDay
    ? occ.startDate === occ.endDate
      ? new Date(occ.startDate + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
      : `${occ.startDate} – ${occ.endDate}`
    : `${occ.start.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}, ${localTime(occ.start)}–${localTime(occ.end)}`
  return (
    <div className="space-y-3 pt-1">
      <h3 className="h-display text-2xl">{occ.title}</h3>
      <p className="text-sm">{when}</p>
      {e.rrule && <p className="text-sm text-ink-soft">{describeRepeat(e.rrule)}</p>}
      {cat && (
        <p className="flex items-center gap-2 text-sm">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: cat.color }} /> {cat.name}
        </p>
      )}
      {links.map((l) => (
        <p key={l.id} className="flex items-center gap-2 text-sm">
          <MapPin size={14} /> {l.place_id ? <Link className="underline" to={`/map?place=${l.place_id}`}>{l.label}</Link> : l.label}
        </p>
      ))}
      {occ.location && <p className="text-sm">{occ.location}</p>}
      {occ.description && <p className="whitespace-pre-wrap text-sm">{occ.description}</p>}
      <p className="rounded-md bg-soft/60 px-3 py-2 text-xs text-ink-soft">{names[e.owner as 'blue' | 'green']}’s event — only {names[e.owner as 'blue' | 'green']} can change it.</p>
      <button type="button" className="chip text-xs" onClick={() => onIcs(false)}>
        <CalendarPlus size={13} /> Add to my phone’s calendar
      </button>
    </div>
  )
}
