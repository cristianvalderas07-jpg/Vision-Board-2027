import { useCallback } from 'react'
import { useData } from './data'
import { useToast } from './toast'
import { countBefore, firstKey, parseRRule, rruleEndingBefore, shiftKey, wallKey, wallOf, zonedToUtc, parseWallKey, addDays, canEditEvent, type Occurrence } from '../lib/calendar'
import type { CalendarEvent, CalendarEventException, PersonTheme } from '../lib/types'

export type Scope = 'one' | 'future' | 'all'

/** Everything the event editor produces. Times follow the same rules as the table. */
export interface EventDraft {
  title: string
  description: string | null
  notes: string | null
  all_day: boolean
  starts_at: string | null
  ends_at: string | null
  start_date: string | null
  end_date: string | null
  timezone: string
  owner: CalendarEvent['owner']
  is_private: boolean
  category_id: string | null
  location_text: string | null
  url: string | null
  color: string | null
  rrule: string | null
  reminder_minutes: number | null
  places: { place_id: string | null; label: string; address: string | null }[]
}

export function useMyTheme(): PersonTheme | null {
  const { me } = useData()
  return (me?.theme as PersonTheme | undefined) ?? null
}

const eventFields = (d: EventDraft) => {
  const { places: _p, ...rest } = d
  void _p
  return {
    ...rest,
    title: d.title.trim(),
    is_private: d.owner === 'shared' ? false : d.is_private,
    ...(d.all_day ? { starts_at: null, ends_at: null } : { start_date: null, end_date: null }),
  }
}

/** minutes between two wall-clock keys (local time of the event's zone) */
const keyMinutes = (a: string, b: string) => {
  const A = parseWallKey(a)
  const B = parseWallKey(b)
  return (Date.UTC(B.y, B.m - 1, B.d, B.h, B.mi) - Date.UTC(A.y, A.m - 1, A.d, A.h, A.mi)) / 60000
}

export function useCalendarActions() {
  const { db, insert, update, removeWithUndo, removeSilently, log, user } = useData()
  const toast = useToast()
  const me = useMyTheme()

  const placeLinks = useCallback(
    async (eventId: string, places: EventDraft['places'], replace: boolean) => {
      if (replace) await removeSilently('calendar_event_places', db.calendar_event_places.filter((x) => x.event_id === eventId).map((x) => x.id))
      let i = 0
      for (const p of places) await insert('calendar_event_places', { event_id: eventId, place_id: p.place_id, label: p.label, address: p.address, position: i++ })
    },
    [db.calendar_event_places, insert, removeSilently],
  )

  const create = useCallback(
    async (d: EventDraft) => {
      const row = await insert('calendar_events', { ...eventFields(d), created_by: user?.id ?? null, split_from_id: null })
      if (!row) return null
      if (d.places.length) await placeLinks(row.id, d.places, false)
      if (!row.is_private) log('added', 'event', `added “${row.title}” to the calendar`, row.id, row.owner)
      return row
    },
    [insert, user, placeLinks, log],
  )

  const upsertException = useCallback(
    async (e: CalendarEvent, key: string, patch: Partial<CalendarEventException>) => {
      const existing = db.calendar_event_exceptions.find((x) => x.event_id === e.id && x.occurrence_key === key)
      if (existing) return update('calendar_event_exceptions', existing.id, patch)
      await insert('calendar_event_exceptions', { event_id: e.id, occurrence_key: key, cancelled: false, title: null, description: null, notes: null, location_text: null, starts_at: null, ends_at: null, start_date: null, end_date: null, ...patch })
    },
    [db.calendar_event_exceptions, insert, update],
  )

  /** Apply a draft edited from occurrence `occ` to the series, keeping single-day changes attached. */
  const applyToSeries = useCallback(
    async (e: CalendarEvent, occ: Occurrence, d: EventDraft, target: CalendarEvent) => {
      // how far the occurrence moved (wall clock of the event's zone), applied to the whole series
      let starts: Pick<CalendarEvent, 'starts_at' | 'ends_at' | 'start_date' | 'end_date'>
      let shift = 0
      if (d.all_day) {
        const occStart = occ.allDay ? occ.startDate! : wallKey(wallOf(occ.start, e.timezone)).slice(0, 10)
        const days = Math.round(keyMinutes(occStart, d.start_date!) / 1440)
        const span = Math.round(keyMinutes(d.start_date!, d.end_date!) / 1440)
        const sd = addDays(target.all_day && target.start_date ? target.start_date : firstKey(target).slice(0, 10), days)
        starts = { starts_at: null, ends_at: null, start_date: sd, end_date: addDays(sd, span) }
        shift = e.all_day ? days * 1440 : 0
      } else {
        const tz = d.timezone
        const occKey = occ.allDay ? `${occ.startDate}T09:00` : wallKey(wallOf(occ.start, tz))
        const newKey = wallKey(wallOf(new Date(d.starts_at!), tz))
        shift = keyMinutes(occKey, newKey)
        const baseKey = target.all_day ? `${target.start_date}T09:00` : wallKey(wallOf(new Date(target.starts_at!), tz))
        const s = zonedToUtc(parseWallKey(shiftKey(baseKey, shift, false)), tz)
        const dur = new Date(d.ends_at!).getTime() - new Date(d.starts_at!).getTime()
        starts = { starts_at: s.toISOString(), ends_at: new Date(s.getTime() + dur).toISOString(), start_date: null, end_date: null }
      }
      await update('calendar_events', target.id, { ...eventFields(d), ...starts })
      // re-key single-day changes so they stay on the same occurrences
      if (shift && e.all_day === d.all_day)
        for (const x of db.calendar_event_exceptions.filter((x) => x.event_id === target.id))
          await update('calendar_event_exceptions', x.id, { occurrence_key: shiftKey(x.occurrence_key, shift, d.all_day) })
      await placeLinks(target.id, d.places, true)
    },
    [db.calendar_event_exceptions, update, placeLinks],
  )

  const save = useCallback(
    async (occ: Occurrence, d: EventDraft, scope: Scope) => {
      const e = occ.event
      if (!canEditEvent(e, me)) {
        toast.show('Only its owner can change this event.', { tone: 'error' })
        return
      }
      if (!e.rrule || scope === 'all' || (scope === 'future' && occ.key === firstKey(e))) {
        if (!e.rrule) {
          await update('calendar_events', e.id, eventFields(d))
          await placeLinks(e.id, d.places, true)
        } else await applyToSeries(e, occ, d, e)
        return
      }
      if (scope === 'one') {
        const patch: Partial<CalendarEventException> = {
          title: d.title.trim() !== e.title ? d.title.trim() : null,
          description: d.description !== e.description ? d.description : null,
          notes: d.notes !== e.notes ? d.notes : null,
          location_text: d.location_text !== e.location_text ? d.location_text : null,
        }
        if (e.all_day) Object.assign(patch, { start_date: d.start_date, end_date: d.end_date })
        else if (!d.all_day) Object.assign(patch, { starts_at: d.starts_at, ends_at: d.ends_at })
        await upsertException(e, occ.key, patch)
        return
      }
      // this and following: end the old series before this occurrence and start a new one from it
      const r = parseRRule(e.rrule)
      let rule = d.rrule ?? e.rrule
      if (r.ends === 'count' && r.count && rule === e.rrule) {
        const left = Math.max(1, r.count - countBefore(e, occ.key))
        rule = rule.replace(/COUNT=\d+/i, `COUNT=${left}`)
      }
      await update('calendar_events', e.id, { rrule: rruleEndingBefore(e.rrule, occ.key, e.all_day) })
      const fresh = await insert('calendar_events', { ...eventFields({ ...d, rrule: rule }), created_by: user?.id ?? null, split_from_id: e.id })
      if (!fresh) return
      // single-day changes from here on move to the new series
      const shift = e.all_day || d.all_day ? 0 : keyMinutes(occ.key, wallKey(wallOf(new Date(d.starts_at!), d.timezone)))
      for (const x of db.calendar_event_exceptions.filter((x) => x.event_id === e.id && x.occurrence_key > occ.key))
        await update('calendar_event_exceptions', x.id, { event_id: fresh.id, occurrence_key: shift ? shiftKey(x.occurrence_key, shift, false) : x.occurrence_key })
      await placeLinks(fresh.id, d.places, false)
    },
    [me, toast, update, placeLinks, applyToSeries, upsertException, insert, user, db.calendar_event_exceptions],
  )

  const remove = useCallback(
    async (occ: Occurrence, scope: Scope) => {
      const e = occ.event
      if (!canEditEvent(e, me)) {
        toast.show('Only its owner can delete this event.', { tone: 'error' })
        return
      }
      if (!e.rrule || scope === 'all' || (scope === 'future' && occ.key === firstKey(e))) {
        await removeWithUndo('calendar_events', e, {
          label: 'Event',
          children: [
            { table: 'calendar_event_exceptions', rows: db.calendar_event_exceptions.filter((x) => x.event_id === e.id) },
            { table: 'calendar_event_places', rows: db.calendar_event_places.filter((x) => x.event_id === e.id) },
          ],
        })
        if (!e.is_private) log('deleted', 'event', `removed “${e.title}” from the calendar`, null, e.owner)
        return
      }
      if (scope === 'one') {
        await upsertException(e, occ.key, { cancelled: true })
        toast.show('This day removed', {
          undo: () => {
            const x = db.calendar_event_exceptions.find((y) => y.event_id === e.id && y.occurrence_key === occ.key)
            if (x) update('calendar_event_exceptions', x.id, { cancelled: false })
            else upsertException(e, occ.key, { cancelled: false })
          },
        })
        return
      }
      const before = e.rrule
      await update('calendar_events', e.id, { rrule: rruleEndingBefore(e.rrule, occ.key, e.all_day) })
      toast.show('This and following removed', { undo: () => update('calendar_events', e.id, { rrule: before }) })
    },
    [me, toast, removeWithUndo, db.calendar_event_exceptions, db.calendar_event_places, log, upsertException, update],
  )

  return { create, save, remove }
}

