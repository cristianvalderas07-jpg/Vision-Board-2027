import { RRule, Weekday } from 'rrule'
import type { CalendarEvent, CalendarEventException, EventOwner, PersonTheme } from './types'

/*
 * Our Calendar — the model in one place.
 *
 * - A timed event is stored as real instants (starts_at/ends_at) plus the time zone it was planned in.
 * - An all-day event is stored as dates (start_date/end_date, end inclusive) — no time zone involved.
 * - A repeating event stores ONE row with an RFC 5545 rule (rrule). Occurrences are generated here,
 *   only for the range on screen, on the wall clock of the event's zone (so a 10:00 class stays at 10:00
 *   across daylight-saving changes). Nothing is ever copied per occurrence in the database.
 * - A change to one occurrence is an exception row keyed by that occurrence's ORIGINAL local start
 *   ('2027-03-05T10:00', or '2027-03-05' for all-day).
 */

export const localZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

// ---------------------------------------------------------------- privacy & permissions
/** Mirrors the database rules (RLS); the server is the real guard. */
export const canSeeEvent = (e: Pick<CalendarEvent, 'owner' | 'is_private'>, me: PersonTheme | null) => e.owner === 'shared' || !e.is_private || e.owner === me
export const canEditEvent = (e: Pick<CalendarEvent, 'owner'>, me: PersonTheme | null) => e.owner === 'shared' || e.owner === me

// ---------------------------------------------------------------- time zones (Intl only, no extra library)
export interface Wall {
  y: number
  m: number // 1-12
  d: number
  h: number
  mi: number
}
const dtf = new Map<string, Intl.DateTimeFormat>()
function fmt(tz: string) {
  let f = dtf.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    dtf.set(tz, f)
  }
  return f
}
export function safeZone(tz: string | null | undefined) {
  if (!tz) return 'UTC'
  try {
    fmt(tz)
    return tz
  } catch {
    return 'UTC'
  }
}
/** Wall-clock parts of an instant in a zone. */
export function wallOf(date: Date, tz: string): Wall {
  const parts = Object.fromEntries(fmt(safeZone(tz)).formatToParts(date).map((p) => [p.type, p.value]))
  return { y: +parts.year, m: +parts.month, d: +parts.day, h: +parts.hour % 24, mi: +parts.minute }
}
/** The instant at which the wall clock in `tz` shows the given time. */
export function zonedToUtc(w: Wall, tz: string): Date {
  const z = safeZone(tz)
  const asUtc = Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi)
  let t = asUtc
  // two passes settle the offset (including around DST changes)
  for (let i = 0; i < 3; i++) {
    const p = wallOf(new Date(t), z)
    const diff = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - asUtc
    if (diff === 0) break
    t -= diff
  }
  return new Date(t)
}
const pad = (n: number) => String(n).padStart(2, '0')
export const wallKey = (w: Wall) => `${w.y}-${pad(w.m)}-${pad(w.d)}T${pad(w.h)}:${pad(w.mi)}`
export const dateKey = (w: Pick<Wall, 'y' | 'm' | 'd'>) => `${w.y}-${pad(w.m)}-${pad(w.d)}`
export function parseWallKey(k: string): Wall {
  const [d, t = '00:00'] = k.split('T')
  const [y, m, dd] = d.split('-').map(Number)
  const [h, mi] = t.split(':').map(Number)
  return { y, m, d: dd, h, mi }
}
/** "floating" Date: wall clock encoded as if it were UTC (what rrule works in) */
const floating = (w: Wall) => new Date(Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi))
const fromFloating = (d: Date): Wall => ({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() })
export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000)

// ---------------------------------------------------------------- occurrences
export interface Occurrence {
  /** unique per occurrence: `${eventId}|${occurrenceKey}` */
  id: string
  event: CalendarEvent
  /** original local start of this occurrence (exception key) */
  key: string
  allDay: boolean
  /** timed: real instants. all-day: midnight local of the dates (for sorting) */
  start: Date
  end: Date
  /** all-day only, end inclusive */
  startDate: string | null
  endDate: string | null
  title: string
  description: string | null
  notes: string | null
  location: string | null
  recurring: boolean
  exception: CalendarEventException | null
}

/** The first occurrence key of an event (its own start). */
export function firstKey(e: CalendarEvent) {
  if (e.all_day) return e.start_date!
  return wallKey(wallOf(new Date(e.starts_at!), e.timezone))
}

const MAX_PER_SERIES = 1500

/**
 * Every occurrence overlapping [from, to). `to` is exclusive.
 * Exceptions replace or cancel single occurrences; nothing is duplicated.
 */
export function expandEvents(events: CalendarEvent[], exceptions: CalendarEventException[], from: Date, to: Date): Occurrence[] {
  const exBy = new Map<string, Map<string, CalendarEventException>>()
  for (const x of exceptions) {
    if (!exBy.has(x.event_id)) exBy.set(x.event_id, new Map())
    exBy.get(x.event_id)!.set(x.occurrence_key, x)
  }
  const out: Occurrence[] = []
  for (const e of events) {
    const ex = exBy.get(e.id)
    for (const o of occurrencesOf(e, from, to)) {
      const x = ex?.get(o.key) ?? null
      if (x?.cancelled) continue
      const occ = applyException(o, x)
      if ((occ.end.getTime() > from.getTime() || occ.start.getTime() >= from.getTime()) && occ.start.getTime() < to.getTime()) out.push(occ)
    }
    // an occurrence moved INTO the range from a day far outside it
    if (ex && e.rrule)
      for (const x of ex.values()) {
        if (x.cancelled || out.some((o) => o.event.id === e.id && o.key === x.occurrence_key)) continue
        const moved = e.all_day ? x.start_date && x.end_date : x.starts_at && x.ends_at
        if (!moved) continue
        const occ = applyException(baseFromKey(e, x.occurrence_key), x)
        if (occ.end.getTime() > from.getTime() && occ.start.getTime() < to.getTime()) out.push(occ)
      }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime() || Number(b.allDay) - Number(a.allDay))
}

/** The base occurrence for a known key (used for exceptions moved far from their original day). */
function baseFromKey(e: CalendarEvent, key: string): Occurrence {
  if (e.all_day) {
    const span = daysBetween(e.start_date!, e.end_date!)
    const ed = addDays(key, span)
    return { id: `${e.id}|${key}`, event: e, key, allDay: true, start: dateStart(key), end: dateStart(addDays(ed, 1)), startDate: key, endDate: ed, title: e.title, description: e.description, notes: e.notes, location: e.location_text, recurring: true, exception: null }
  }
  const dur = new Date(e.ends_at!).getTime() - new Date(e.starts_at!).getTime()
  const start = zonedToUtc(parseWallKey(key), e.timezone)
  return { id: `${e.id}|${key}`, event: e, key, allDay: false, start, end: new Date(start.getTime() + dur), startDate: null, endDate: null, title: e.title, description: e.description, notes: e.notes, location: e.location_text, recurring: true, exception: null }
}

/** Base occurrences (before exceptions). Searches a little wider so moved occurrences are found. */
function occurrencesOf(e: CalendarEvent, from: Date, to: Date): Occurrence[] {
  const base = (key: string, start: Date, end: Date, sd: string | null, ed: string | null): Occurrence => ({
    id: `${e.id}|${key}`,
    event: e,
    key,
    allDay: e.all_day,
    start,
    end,
    startDate: sd,
    endDate: ed,
    title: e.title,
    description: e.description,
    notes: e.notes,
    location: e.location_text,
    recurring: !!e.rrule,
    exception: null,
  })
  if (e.all_day) {
    if (!e.start_date || !e.end_date) return []
    const spanDays = daysBetween(e.start_date, e.end_date)
    const mk = (sd: string) => {
      const ed = addDays(sd, spanDays)
      return base(sd, dateStart(sd), dateStart(addDays(ed, 1)), sd, ed)
    }
    if (!e.rrule) return [mk(e.start_date)]
    const rule = ruleFor(e, parseWallKey(e.start_date))
    if (!rule) return [mk(e.start_date)]
    const lo = new Date(from.getTime() - (spanDays + 2) * 86400000)
    const hi = new Date(to.getTime() + 2 * 86400000)
    return rule
      .between(floating(wallOf(lo, 'UTC')), floating(wallOf(hi, 'UTC')), true)
      .slice(0, MAX_PER_SERIES)
      .map((d) => mk(dateKey(fromFloating(d))))
  }
  if (!e.starts_at || !e.ends_at) return []
  const tz = safeZone(e.timezone)
  const s0 = new Date(e.starts_at)
  const dur = Math.max(0, new Date(e.ends_at).getTime() - s0.getTime())
  const w0 = wallOf(s0, tz)
  if (!e.rrule) return [base(wallKey(w0), s0, new Date(s0.getTime() + dur), null, null)]
  const rule = ruleFor(e, w0)
  if (!rule) return [base(wallKey(w0), s0, new Date(s0.getTime() + dur), null, null)]
  // search in wall time with a margin of two days for zone offsets and the event's length
  const lo = floating(wallOf(new Date(from.getTime() - dur - 2 * 86400000), tz))
  const hi = floating(wallOf(new Date(to.getTime() + 2 * 86400000), tz))
  return rule
    .between(lo, hi, true)
    .slice(0, MAX_PER_SERIES)
    .map((d) => {
      const w = fromFloating(d)
      const start = zonedToUtc(w, tz)
      return base(wallKey(w), start, new Date(start.getTime() + dur), null, null)
    })
}

const dateStart = (iso: string) => new Date(iso + 'T00:00:00')

function ruleFor(e: CalendarEvent, start: Wall): RRule | null {
  try {
    const opts = RRule.parseString(e.rrule!.replace(/^RRULE:/i, ''))
    return new RRule({ ...opts, dtstart: floating(start) })
  } catch {
    return null
  }
}

function applyException(o: Occurrence, x: CalendarEventException | null): Occurrence {
  if (!x) return o
  const r: Occurrence = { ...o, exception: x }
  if (x.title) r.title = x.title
  if (x.description !== null) r.description = x.description
  if (x.notes !== null) r.notes = x.notes
  if (x.location_text !== null) r.location = x.location_text
  if (o.allDay && x.start_date && x.end_date) {
    r.startDate = x.start_date
    r.endDate = x.end_date
    r.start = dateStart(x.start_date)
    r.end = dateStart(addDays(x.end_date, 1))
  } else if (!o.allDay && x.starts_at && x.ends_at) {
    r.start = new Date(x.starts_at)
    r.end = new Date(x.ends_at)
  }
  return r
}

// ---------------------------------------------------------------- repeat rules for the editor
export type Freq = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'
export interface Repeat {
  freq: Freq
  interval: number
  /** weekly: 0=Mon … 6=Sun */
  byweekday: number[]
  ends: 'never' | 'until' | 'count'
  until: string | null // yyyy-mm-dd (inclusive)
  count: number | null
}
export const NO_REPEAT: Repeat = { freq: 'none', interval: 1, byweekday: [], ends: 'never', until: null, count: null }
const FREQ: Record<Exclude<Freq, 'none'>, number> = { daily: RRule.DAILY, weekly: RRule.WEEKLY, monthly: RRule.MONTHLY, yearly: RRule.YEARLY }
const DAYS = [RRule.MO, RRule.TU, RRule.WE, RRule.TH, RRule.FR, RRule.SA, RRule.SU]

/** Rule text without DTSTART, e.g. "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE". UNTIL is the end of that local day. */
export function buildRRule(r: Repeat): string | null {
  if (r.freq === 'none') return null
  const parts = [`FREQ=${r.freq.toUpperCase()}`]
  if (r.interval > 1) parts.push(`INTERVAL=${Math.min(999, Math.floor(r.interval))}`)
  if (r.freq === 'weekly' && r.byweekday.length) parts.push(`BYDAY=${[...new Set(r.byweekday)].sort().map((d) => DAYS[d].toString()).join(',')}`)
  if (r.ends === 'until' && r.until) parts.push(`UNTIL=${r.until.replace(/-/g, '')}T235959Z`)
  if (r.ends === 'count' && r.count) parts.push(`COUNT=${Math.max(1, Math.min(999, Math.floor(r.count)))}`)
  return parts.join(';')
}

export function parseRRule(s: string | null): Repeat {
  if (!s) return { ...NO_REPEAT }
  try {
    const o = RRule.parseString(s.replace(/^RRULE:/i, ''))
    const freq = (Object.entries(FREQ).find(([, v]) => v === o.freq)?.[0] ?? 'none') as Freq
    const wd = (Array.isArray(o.byweekday) ? o.byweekday : o.byweekday != null ? [o.byweekday] : []).map((d) => (d instanceof Weekday ? d.weekday : typeof d === 'number' ? d : 0))
    const until = o.until ? o.until.toISOString().slice(0, 10) : null
    return { freq, interval: o.interval ?? 1, byweekday: wd, ends: until ? 'until' : o.count ? 'count' : 'never', until, count: o.count ?? null }
  } catch {
    return { ...NO_REPEAT }
  }
}

export function describeRepeat(s: string | null): string {
  const r = parseRRule(s)
  if (r.freq === 'none') return ''
  const every = r.interval > 1 ? `Every ${r.interval} ${({ daily: 'days', weekly: 'weeks', monthly: 'months', yearly: 'years' } as const)[r.freq]}` : ({ daily: 'Every day', weekly: 'Every week', monthly: 'Every month', yearly: 'Every year' } as const)[r.freq]
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  const on = r.freq === 'weekly' && r.byweekday.length ? ` on ${r.byweekday.slice().sort().map((d) => names[d]).join(', ')}` : ''
  const end = r.ends === 'until' && r.until ? ` until ${r.until}` : r.ends === 'count' && r.count ? `, ${r.count} times` : ''
  return every + on + end
}

/** End a series just before the given occurrence (for "this and future"). */
export function rruleEndingBefore(rrule: string, key: string, allDay: boolean): string {
  const w = parseWallKey(key)
  const prev = new Date(floating(allDay ? { ...w, h: 0, mi: 0 } : w).getTime() - 60_000)
  const until = `${prev.getUTCFullYear()}${pad(prev.getUTCMonth() + 1)}${pad(prev.getUTCDate())}T${pad(prev.getUTCHours())}${pad(prev.getUTCMinutes())}59Z`
  const parts = rrule.replace(/^RRULE:/i, '').split(';').filter((p) => !/^(UNTIL|COUNT)=/i.test(p))
  return [...parts, `UNTIL=${until}`].join(';')
}

/** How many occurrences of a COUNT-limited series fall before `key` (so the split-off part keeps the right total). */
export function countBefore(e: CalendarEvent, key: string): number {
  const r = parseRRule(e.rrule)
  if (r.ends !== 'count' || !r.count) return 0
  const start = e.all_day ? parseWallKey(e.start_date!) : wallOf(new Date(e.starts_at!), e.timezone)
  const rule = ruleFor(e, start)
  if (!rule) return 0
  const target = floating(parseWallKey(key)).getTime()
  return rule.all((d, i) => i < 1000 && d.getTime() < target).length
}

/** Shift a local key by minutes (used to keep single-day changes attached when a whole series moves). */
export function shiftKey(key: string, minutes: number, allDay: boolean) {
  const t = new Date(floating(parseWallKey(key)).getTime() + minutes * 60_000)
  const w = fromFloating(t)
  return allDay ? dateKey(w) : wallKey(w)
}

// ---------------------------------------------------------------- .ics ("add to my calendar")
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const icsUtc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const fold = (line: string) => {
  const out: string[] = []
  let l = line
  while (l.length > 74) {
    out.push(l.slice(0, 74))
    l = ' ' + l.slice(74)
  }
  out.push(l)
  return out.join('\r\n')
}

/**
 * An .ics file for one event (or its whole series, with cancelled days excluded and its reminder as an alarm).
 * The phone's calendar then reminds you even when OURS is closed. It is a copy: later edits in OURS don't update it.
 */
export function toIcs(e: CalendarEvent, exceptions: CalendarEventException[], place: string | null, only?: Occurrence): string {
  const L: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//OURS//Our Calendar//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT']
  L.push(`UID:${e.id}${only ? '-' + only.key.replace(/[^0-9T]/g, '') : ''}@ours`)
  L.push(`DTSTAMP:${icsUtc(new Date().toISOString())}`)
  const tz = safeZone(e.timezone)
  if (only) {
    if (only.allDay) {
      L.push(`DTSTART;VALUE=DATE:${only.startDate!.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(only.endDate!, 1).replace(/-/g, '')}`)
    } else {
      L.push(`DTSTART:${icsUtc(only.start.toISOString())}`, `DTEND:${icsUtc(only.end.toISOString())}`)
    }
  } else if (e.all_day) {
    L.push(`DTSTART;VALUE=DATE:${e.start_date!.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(e.end_date!, 1).replace(/-/g, '')}`)
  } else if (e.rrule) {
    // repeating timed events keep their local time across DST via TZID
    const w0 = wallOf(new Date(e.starts_at!), tz)
    const w1 = wallOf(new Date(e.ends_at!), tz)
    const k = (w: Wall) => `${w.y}${pad(w.m)}${pad(w.d)}T${pad(w.h)}${pad(w.mi)}00`
    L.push(`DTSTART;TZID=${tz}:${k(w0)}`, `DTEND;TZID=${tz}:${k(w1)}`)
  } else {
    L.push(`DTSTART:${icsUtc(e.starts_at!)}`, `DTEND:${icsUtc(e.ends_at!)}`)
  }
  if (!only && e.rrule) {
    L.push(`RRULE:${e.rrule.replace(/^RRULE:/i, '')}`)
    for (const x of exceptions.filter((x) => x.event_id === e.id && x.cancelled)) {
      if (e.all_day) L.push(`EXDATE;VALUE=DATE:${x.occurrence_key.replace(/-/g, '')}`)
      else L.push(`EXDATE;TZID=${tz}:${x.occurrence_key.replace(/[-:]/g, '')}00`)
    }
  }
  L.push(`SUMMARY:${icsText(only?.title ?? e.title)}`)
  const desc = [only?.description ?? e.description, e.url].filter(Boolean).join('\n')
  if (desc) L.push(`DESCRIPTION:${icsText(desc)}`)
  const loc = place ?? only?.location ?? e.location_text
  if (loc) L.push(`LOCATION:${icsText(loc)}`)
  if (e.url) L.push(`URL:${e.url}`)
  if (e.reminder_minutes !== null && e.reminder_minutes !== undefined) {
    L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(e.title)}`, `TRIGGER:-PT${e.reminder_minutes}M`, 'END:VALARM')
  }
  L.push('END:VEVENT', 'END:VCALENDAR')
  return L.map(fold).join('\r\n') + '\r\n'
}

// ---------------------------------------------------------------- display helpers
export const OWNER_LABEL = (o: EventOwner, names: { blue: string; green: string }) => (o === 'shared' ? 'Together' : names[o])

export const REMINDER_OPTIONS: { v: number | null; l: string }[] = [
  { v: null, l: 'No reminder' },
  { v: 0, l: 'At start time' },
  { v: 10, l: '10 minutes before' },
  { v: 30, l: '30 minutes before' },
  { v: 60, l: '1 hour before' },
  { v: 120, l: '2 hours before' },
  { v: 1440, l: '1 day before' },
  { v: 2880, l: '2 days before' },
  { v: 10080, l: '1 week before' },
]
