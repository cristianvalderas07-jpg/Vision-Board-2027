import { describe, expect, it } from 'vitest'
import {
  zonedMidnight, countdown, nextAnniversary, letterVisible, letterReadable, letterWritable, letterDeletable, shelvesOf,
  expStatus, experienceSpend, conditionMet, rewardStatus, parseInline, timeline, isTimeZone,
} from '../src/lib/future'
import type { BucketItem, DB, FinTransaction, FutureLetter, Reward } from '../src/lib/types'
import { TABLES } from '../src/lib/types'

const C = 'c', P = 'p'
const letter = (o: Partial<FutureLetter>): FutureLetter => ({
  id: 'l', created_at: '', updated_at: '', kind: 'personal', author_id: C, recipient_id: null, status: 'draft',
  unlock_date: '2027-12-31', unlock_tz: 'Australia/Sydney', unlock_at: '2027-12-30T13:00:00.000Z', occasion: 'end_2027', occasion_label: null,
  ready_by: [], sealed_at: null, sealed_by: null, ...o,
})
const BEFORE = Date.parse('2027-06-01T00:00:00Z')
const AFTER = Date.parse('2028-01-01T00:00:00Z')
const emptyDB = () => Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as DB

describe('opening times', () => {
  it('is 00:00 of the date in the chosen zone, like the database', () => {
    expect(zonedMidnight('2027-12-31', 'Australia/Sydney')).toBe('2027-12-30T13:00:00.000Z') // AEDT +11
    expect(zonedMidnight('2027-07-01', 'Australia/Sydney')).toBe('2027-06-30T14:00:00.000Z') // AEST +10
    expect(zonedMidnight('2027-12-31', 'Europe/Madrid')).toBe('2027-12-30T23:00:00.000Z')
    expect(zonedMidnight('2027-12-31', 'UTC')).toBe('2027-12-31T00:00:00.000Z')
  })
  it('handles the day clocks change', () => {
    expect(zonedMidnight('2027-03-28', 'Europe/Madrid')).toBe('2027-03-27T23:00:00.000Z')
    expect(zonedMidnight('2027-10-31', 'Europe/Madrid')).toBe('2027-10-30T22:00:00.000Z')
  })
  it('validates zones', () => {
    expect(isTimeZone('Australia/Sydney')).toBe(true)
    expect(isTimeZone('Mars/Olympus')).toBe(false)
  })
  it('counts down', () => {
    const until = '2027-12-30T13:00:00.000Z'
    expect(countdown(until, Date.parse('2027-12-20T13:00:00Z')).label).toBe('10 days to go')
    expect(countdown(until, Date.parse('2027-12-30T12:30:00Z')).label).toBe('30 min to go')
    expect(countdown(until, Date.parse('2027-12-30T13:00:00Z')).done).toBe(true)
  })
  it('finds the next anniversary', () => {
    expect(nextAnniversary('2021-05-14', '2027-03-10')).toBe('2027-05-14')
    expect(nextAnniversary('2021-02-01', '2027-03-10')).toBe('2028-02-01')
    expect(nextAnniversary('2020-02-29', '2027-03-10')).toBe('2028-02-29')
  })
})

describe('letter rules (mirror of migration 012)', () => {
  it('personal: author only; sealed means nobody until the date', () => {
    const d = letter({})
    expect(letterVisible(d, P)).toBe(false)
    expect(letterReadable(d, C, BEFORE)).toBe(true)
    const s = letter({ status: 'sealed' })
    expect(letterReadable(s, C, BEFORE)).toBe(false)
    expect(letterReadable(s, C, AFTER)).toBe(true)
    expect(letterReadable(s, P, AFTER)).toBe(false)
  })
  it('to the other person: surprise until sealed, author can reread', () => {
    const d = letter({ kind: 'to_partner', recipient_id: P })
    expect(letterVisible(d, P)).toBe(false)
    const s = { ...d, status: 'sealed' as const }
    expect(letterVisible(s, P)).toBe(true)
    expect(letterReadable(s, P, BEFORE)).toBe(false)
    expect(letterReadable(s, C, BEFORE)).toBe(true)
    expect(letterReadable(s, P, AFTER)).toBe(true)
    expect(letterWritable(s, C)).toBe(false)
  })
  it('shared: both write the draft, nobody reads it sealed', () => {
    const d = letter({ kind: 'shared' })
    expect(letterWritable(d, P)).toBe(true)
    const s = { ...d, status: 'sealed' as const }
    expect(letterReadable(s, C, BEFORE) || letterReadable(s, P, BEFORE)).toBe(false)
    expect(letterReadable(s, C, AFTER) && letterReadable(s, P, AFTER)).toBe(true)
  })
  it('deleting: drafts, or once opened, by the author', () => {
    const s = letter({ status: 'sealed', kind: 'shared' })
    expect(letterDeletable(s, C, BEFORE)).toBe(false)
    expect(letterDeletable(s, C, AFTER)).toBe(true)
    expect(letterDeletable(s, P, AFTER)).toBe(false)
  })
  it('shelves', () => {
    const s = letter({ kind: 'to_partner', recipient_id: P, status: 'sealed' })
    expect(shelvesOf(s, P, BEFORE, false)).toEqual(['sealed', 'received'])
    expect(shelvesOf(s, P, AFTER, false)).toEqual(['opened', 'received'])
    expect(shelvesOf(s, P, AFTER, true)).toEqual(['archived'])
  })
  it('formats only bold and italic, never HTML', () => {
    expect(parseInline('a **b** *c* <script>')).toEqual([{ text: 'a ' }, { text: 'b', bold: true }, { text: ' ' }, { text: 'c', italic: true }, { text: ' <script>' }])
  })
})

const exp = (o: Partial<BucketItem>): BucketItem => ({ id: 'e', created_at: '', updated_at: '', title: 'Trip', notes: null, done: false, done_at: null, done_by: null, position: 0, created_by: null, ...o })
const tx = (o: Partial<FinTransaction>): FinTransaction => ({
  id: Math.random().toString(), created_at: '', updated_at: '', visibility: 'shared', owner_id: null, created_by: null, updated_by: null,
  kind: 'expense', direction: 'out', title: 'x', amount: 100, currency: 'AUD', date: '2027-03-01', account_id: 'a', category_id: null, notes: null,
  receipt_path: null, original_amount: null, original_currency: null, fx_rate: null, fx_base: null, fx_date: null, fx_source: null, transfer_id: null,
  counterparty_label: null, refund_of: null, budget_id: null, goal_id: null, recurring_id: null, occurrence_date: null, shopping_list_id: null,
  place_id: null, event_id: null, import_id: null, experience_id: 'e', ...o,
} as FinTransaction)

describe('experiences', () => {
  it('old Bucket List rows: idea, or completed if ticked', () => {
    expect(expStatus(exp({}))).toBe('idea')
    expect(expStatus(exp({ done: true }))).toBe('completed')
    expect(expStatus(exp({ status: 'booked' }))).toBe('booked')
  })
  it('real spending = linked expenses − refunds, transfers ignored, currencies never mixed', () => {
    const e1 = tx({ id: 'e1', amount: 300 })
    const txs = [e1, tx({ kind: 'refund', direction: 'in', amount: 50, refund_of: 'e1', experience_id: null }),
      tx({ kind: 'transfer', amount: 999 }), tx({ amount: 100, currency: 'EUR' })]
    const s = experienceSpend('e', 'AUD', txs, [])
    expect(s.total).toBe(250)
    expect(s.missing).toEqual(['EUR→AUD'])
    const withRate = experienceSpend('e', 'AUD', txs, [{ id: 'r', created_at: '', updated_at: '', base: 'EUR', quote: 'AUD', rate: 1.6, rate_date: '2027-02-01', source: 'manual', created_by: null } as any])
    expect(withRate.total).toBe(410)
    expect(withRate.approx).toBe(true)
  })
})

describe('rewards', () => {
  const reward = (o: Partial<Reward>): Reward => ({
    id: 'r', created_at: '', updated_at: '', name: 'Dinner', description: null, image_path: null, category: null, owner: 'shared', estimated_cost: null,
    currency: null, effort: null, condition_kind: 'manual', objective_id: null, milestone_id: null, experience_id: null, badge_key: null,
    unlocked_at: null, unlocked_by: null, repeatable: false, archived_at: null, notes: null, position: 0, created_by: null, updated_by: null, ...o,
  })
  it('only unlocks on real completed records', () => {
    const db = emptyDB()
    db.bucket_list_items.push(exp({ id: 'x', status: 'booked' }))
    const r = reward({ condition_kind: 'experience', experience_id: 'x' })
    expect(conditionMet(r, db)).toBe(false)
    expect(rewardStatus(r, db, [])).toBe('locked')
    db.bucket_list_items[0] = exp({ id: 'x', status: 'completed', done: true })
    expect(rewardStatus(r, db, [])).toBe('available')
    expect(conditionMet(reward({ condition_kind: 'objective', objective_id: 'missing' }), db)).toBe(false)
  })
  it('manual unlock, one-off and repeatable', () => {
    const db = emptyDB()
    const r = reward({ unlocked_at: '2027-01-01' })
    const red = [{ id: 'z', reward_id: 'r' } as any]
    expect(rewardStatus(r, db, red)).toBe('redeemed')
    expect(rewardStatus({ ...r, repeatable: true }, db, red)).toBe('available')
    expect(rewardStatus({ ...r, archived_at: 'x' }, db, red)).toBe('archived')
  })
})

describe('timeline', () => {
  it('shows sealed letters by date without content, and experiences', () => {
    const db = emptyDB()
    db.future_letters.push(letter({ status: 'sealed' }))
    db.bucket_list_items.push(exp({ id: 'a', status: 'planned', target_date: '2027-08-01' }), exp({ id: 'b', status: 'cancelled', target_date: '2027-09-01' }))
    const t = timeline(db, C, BEFORE, '2027-06-01')
    expect(t.map((m) => m.title)).toEqual(['Trip', 'A letter opens'])
    db.future_letters.push(letter({ id: 'l2', status: 'sealed', kind: 'shared' }))
    expect(timeline(db, C, BEFORE, '2027-06-01').map((m) => m.title)).toEqual(['Trip', '2 letters open'])
  })
})
