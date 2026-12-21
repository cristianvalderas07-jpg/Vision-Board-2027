import { describe, it, expect } from 'vitest'
import { expandEvents, buildRRule, parseRRule, rruleEndingBefore, countBefore, zonedToUtc, wallOf, shiftKey, toIcs, canSeeEvent, canEditEvent, describeRepeat, firstKey } from '../src/lib/calendar'
import type { CalendarEvent, CalendarEventException } from '../src/lib/types'

const T = '2027-01-01T00:00:00Z'
const ev = (p: Partial<CalendarEvent>): CalendarEvent => ({
  id: 'e1', title: 'Gym', description: null, notes: null, all_day: false, starts_at: null, ends_at: null, start_date: null, end_date: null,
  timezone: 'Australia/Sydney', owner: 'shared', is_private: false, category_id: null, location_text: null, url: null, color: null, rrule: null,
  split_from_id: null, reminder_minutes: null, created_by: null, updated_by: null, created_at: T, updated_at: T, ...p,
})
const ex = (p: Partial<CalendarEventException>): CalendarEventException => ({
  id: 'x' + Math.random(), event_id: 'e1', occurrence_key: '', cancelled: false, title: null, description: null, notes: null, location_text: null,
  starts_at: null, ends_at: null, start_date: null, end_date: null, created_by: null, updated_by: null, created_at: T, updated_at: T, ...p,
})
const range = (a: string, b: string) => [new Date(a), new Date(b)] as const
// 07:00 Sydney local on a Monday in summer (AEDT, UTC+11)
const gymStart = zonedToUtc({ y: 2027, m: 3, d: 1, h: 7, mi: 0 }, 'Australia/Sydney')
const gym = ev({ starts_at: gymStart.toISOString(), ends_at: new Date(gymStart.getTime() + 3600e3).toISOString(), rrule: 'FREQ=WEEKLY;BYDAY=MO,WE,FR' })

describe('time zones', () => {
  it('round-trips wall time and handles Sydney DST (ends 4 Apr 2027)', () => {
    expect(gymStart.toISOString()).toBe('2027-02-28T20:00:00.000Z') // UTC+11
    const after = zonedToUtc({ y: 2027, m: 4, d: 5, h: 7, mi: 0 }, 'Australia/Sydney')
    expect(after.toISOString()).toBe('2027-04-04T21:00:00.000Z') // UTC+10
    expect(wallOf(after, 'Australia/Sydney')).toMatchObject({ h: 7, mi: 0, d: 5 })
  })
  it('unknown zones fall back to UTC instead of crashing', () => {
    expect(zonedToUtc({ y: 2027, m: 1, d: 1, h: 0, mi: 0 }, 'Not/AZone').toISOString()).toBe('2027-01-01T00:00:00.000Z')
  })
})

describe('repeating events', () => {
  it('weekly on selected days, stays at 07:00 local across the DST change, no duplicates', () => {
    const [a, b] = range('2027-03-28T12:00:00Z', '2027-04-11T12:00:00Z')
    const occ = expandEvents([gym], [], a, b)
    const local = occ.map((o) => o.key)
    expect(local).toEqual(['2027-03-29T07:00', '2027-03-31T07:00', '2027-04-02T07:00', '2027-04-05T07:00', '2027-04-07T07:00', '2027-04-09T07:00'])
    expect(new Set(occ.map((o) => o.id)).size).toBe(occ.length)
    for (const o of occ) expect(wallOf(o.start, 'Australia/Sydney').h).toBe(7)
    expect(occ[3].start.getTime() - occ[2].start.getTime()).toBe(3 * 86400e3 + 3600e3) // the extra DST hour
  })
  it('daily, monthly, yearly, interval, count and until', () => {
    const s = zonedToUtc({ y: 2027, m: 1, d: 31, h: 9, mi: 0 }, 'Europe/Madrid').toISOString()
    const base = { starts_at: s, ends_at: s, timezone: 'Europe/Madrid' }
    const keys = (rrule: string, a = '2027-01-01T00:00:00Z', b = '2028-12-31T00:00:00Z') => expandEvents([ev({ ...base, rrule })], [], new Date(a), new Date(b)).map((o) => o.key.slice(0, 10))
    expect(keys('FREQ=DAILY;COUNT=3')).toEqual(['2027-01-31', '2027-02-01', '2027-02-02'])
    expect(keys('FREQ=DAILY;INTERVAL=2;COUNT=3')).toEqual(['2027-01-31', '2027-02-02', '2027-02-04'])
    // monthly on the 31st skips months without one (RFC 5545), never invents dates
    expect(keys('FREQ=MONTHLY;COUNT=4')).toEqual(['2027-01-31', '2027-03-31', '2027-05-31', '2027-07-31'])
    expect(keys('FREQ=YEARLY')).toEqual(['2027-01-31', '2028-01-31'])
    expect(keys('FREQ=WEEKLY;UNTIL=20270214T235959Z')).toEqual(['2027-01-31', '2027-02-07', '2027-02-14'])
  })
  it('all-day multi-day events repeat by date with their length', () => {
    const e = ev({ all_day: true, start_date: '2027-06-10', end_date: '2027-06-12', rrule: 'FREQ=YEARLY;COUNT=2' })
    const occ = expandEvents([e], [], new Date('2027-01-01'), new Date('2029-01-01'))
    expect(occ.map((o) => [o.startDate, o.endDate])).toEqual([['2027-06-10', '2027-06-12'], ['2028-06-10', '2028-06-12']])
  })
  it('a multi-day event overlapping the start of the range is included', () => {
    const e = ev({ all_day: true, start_date: '2027-03-30', end_date: '2027-04-02' })
    expect(expandEvents([e], [], new Date('2027-04-01T00:00:00'), new Date('2027-04-05T00:00:00'))).toHaveLength(1)
  })
})

describe('exceptions', () => {
  const [a, b] = range('2027-02-28T12:00:00Z', '2027-03-06T12:00:00Z') // Mon 1 – Sat 6 March, Sydney
  it('cancel one occurrence', () => {
    const keys = expandEvents([gym], [ex({ occurrence_key: '2027-03-03T07:00', cancelled: true })], a, b).map((o) => o.key)
    expect(keys).toEqual(['2027-03-01T07:00', '2027-03-05T07:00'])
  })
  it('move and rename one occurrence without touching the others', () => {
    const moved = zonedToUtc({ y: 2027, m: 3, d: 3, h: 18, mi: 30 }, 'Australia/Sydney')
    const occ = expandEvents([gym], [ex({ occurrence_key: '2027-03-03T07:00', title: 'Evening gym', starts_at: moved.toISOString(), ends_at: new Date(moved.getTime() + 3600e3).toISOString() })], a, b)
    expect(occ.map((o) => o.title)).toEqual(['Gym', 'Evening gym', 'Gym'])
    expect(wallOf(occ[1].start, 'Australia/Sydney')).toMatchObject({ h: 18, mi: 30 })
  })
  it('an occurrence moved weeks away shows up where it was moved to, once', () => {
    const far = zonedToUtc({ y: 2027, m: 5, d: 20, h: 12, mi: 0 }, 'Australia/Sydney')
    const x = ex({ occurrence_key: '2027-03-03T07:00', starts_at: far.toISOString(), ends_at: new Date(far.getTime() + 3600e3).toISOString() })
    expect(expandEvents([gym], [x], new Date('2027-05-19T00:00:00Z'), new Date('2027-05-21T00:00:00Z')).filter((o) => o.key === '2027-03-03T07:00')).toHaveLength(1)
    expect(expandEvents([gym], [x], a, b).map((o) => o.key)).not.toContain('2027-03-03T07:00')
  })
})

describe('series edits', () => {
  it('"this and future" ends the old series right before the occurrence', () => {
    const r = rruleEndingBefore('FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=50', '2027-03-10T07:00', false)
    expect(r).toBe('FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20270310T065959Z')
    const old = { ...gym, rrule: r }
    const keys = expandEvents([old], [], new Date('2027-02-28T12:00:00Z'), new Date('2027-03-20T00:00:00Z')).map((o) => o.key)
    expect(keys).toEqual(['2027-03-01T07:00', '2027-03-03T07:00', '2027-03-05T07:00', '2027-03-08T07:00'])
  })
  it('counts occurrences before a split for COUNT series', () => {
    expect(countBefore({ ...gym, rrule: 'FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=10' }, '2027-03-10T07:00')).toBe(4)
  })
  it('shifting keys keeps single-day changes attached when a whole series moves', () => {
    expect(shiftKey('2027-03-03T07:00', 90, false)).toBe('2027-03-03T08:30')
    expect(shiftKey('2027-03-03', 2 * 1440, true)).toBe('2027-03-05')
    expect(firstKey(gym)).toBe('2027-03-01T07:00')
  })
  it('builds and parses rules for the editor', () => {
    const rule = buildRRule({ freq: 'weekly', interval: 2, byweekday: [4, 0], ends: 'until', until: '2027-06-30', count: null })
    expect(rule).toBe('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR;UNTIL=20270630T235959Z')
    expect(parseRRule(rule)).toMatchObject({ freq: 'weekly', interval: 2, byweekday: [0, 4], ends: 'until', until: '2027-06-30' })
    expect(buildRRule({ freq: 'none', interval: 1, byweekday: [], ends: 'never', until: null, count: null })).toBeNull()
    expect(describeRepeat('FREQ=WEEKLY;BYDAY=MO,WE')).toBe('Every week on Mon, Wed')
    expect(parseRRule('garbage')).toMatchObject({ freq: 'none' })
  })
})

describe('privacy mirror of the database rules', () => {
  it('matches RLS', () => {
    expect(canSeeEvent({ owner: 'blue', is_private: true }, 'green')).toBe(false)
    expect(canSeeEvent({ owner: 'blue', is_private: true }, 'blue')).toBe(true)
    expect(canSeeEvent({ owner: 'blue', is_private: false }, 'green')).toBe(true)
    expect(canEditEvent({ owner: 'blue' }, 'green')).toBe(false)
    expect(canEditEvent({ owner: 'shared' }, 'green')).toBe(true)
  })
})

describe('.ics export', () => {
  it('series with TZID, exclusions, alarm and escaped text', () => {
    const ics = toIcs({ ...gym, title: 'Gym, legs; day', reminder_minutes: 30 }, [ex({ occurrence_key: '2027-03-03T07:00', cancelled: true })], 'Bondi Icebergs')
    expect(ics).toContain('DTSTART;TZID=Australia/Sydney:20270301T070000')
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR')
    expect(ics).toContain('EXDATE;TZID=Australia/Sydney:20270303T0700')
    expect(ics).toContain('SUMMARY:Gym\\, legs\\; day')
    expect(ics).toContain('TRIGGER:-PT30M')
    expect(ics).toContain('LOCATION:Bondi Icebergs')
    expect(ics.split('\r\n').every((l) => l.length <= 75)).toBe(true)
  })
})
