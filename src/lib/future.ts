// Our Future — pure logic (no React, no network).
//
// IMPORTANT: the letter rules below are a MIRROR of migration 012, used only to draw the right
// screens and to emulate the rules in demo mode. In the real app the database decides what is
// returned (letter_readable() compares the opening time with the database clock); nothing here
// can open a letter early.
import type {
  BucketItem, DB, ExperienceStatus, FinFxRate, FinTransaction, FutureLetter, LetterKind, LetterOccasion,
  Reward, RewardRedemption, Theme,
} from './types'
import { txIn } from './finance'
import { badgeByKey } from './achievements'

// ---------------------------------------------------------------- dates and time zones
/** The UTC offset (ms) of a time zone at an instant. */
export function tzOffset(utcMs: number, tz: string): number {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
  const p: Record<string, number> = {}
  for (const x of f.formatToParts(new Date(utcMs))) if (x.type !== 'literal') p[x.type] = Number(x.value)
  const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour === 24 ? 0 : p.hour, p.minute, p.second)
  return asUTC - Math.floor(utcMs / 1000) * 1000
}
/** 00:00 of a calendar date in a time zone, as an ISO instant — the same as the database's
 *  (unlock_date::timestamp at time zone unlock_tz). */
export function zonedMidnight(date: string, tz: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const guess = Date.UTC(y, m - 1, d)
  let t = guess - tzOffset(guess, tz)
  t = guess - tzOffset(t, tz) // second pass for days when the offset changes
  return new Date(t).toISOString()
}
export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return true
  } catch {
    return false
  }
}
export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
export const COMMON_ZONES = [
  'Australia/Sydney', 'Australia/Melbourne', 'Australia/Brisbane', 'Australia/Perth', 'Australia/Adelaide',
  'Pacific/Auckland', 'Europe/Madrid', 'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo', 'UTC',
]

/** What a countdown should say. `now` comes from the server when we have it (see server skew). */
export function countdown(untilIso: string, nowMs: number) {
  const ms = Date.parse(untilIso) - nowMs
  if (ms <= 0) return { done: true, days: 0, hours: 0, minutes: 0, label: 'Ready to open' }
  const days = Math.floor(ms / 86400000)
  const hours = Math.floor((ms % 86400000) / 3600000)
  const minutes = Math.floor((ms % 3600000) / 60000)
  const label = days >= 2 ? `${days} days to go` : days === 1 ? `1 day, ${hours} h to go` : hours >= 1 ? `${hours} h ${minutes} min to go` : `${Math.max(1, minutes)} min to go`
  return { done: false, days, hours, minutes, label }
}

export const SPECIAL_DATE = '2027-12-31'
export const OCCASION_LABEL: Record<LetterOccasion, string> = {
  end_2027: 'End of 2027', birthday: 'Birthday', anniversary: 'Anniversary', milestone: 'Milestone', date: 'A date',
}
/** Next yearly occurrence of a date (for anniversaries), strictly after `today`. */
export function nextAnniversary(date: string, today: string): string {
  const [, m, d] = date.split('-')
  const y = Number(today.slice(0, 4))
  for (const yy of [y, y + 1]) {
    const iso = `${yy}-${m}-${d === '29' && m === '02' && !(yy % 4 === 0 && (yy % 100 !== 0 || yy % 400 === 0)) ? '28' : d}`
    if (iso > today) return iso
  }
  return `${y + 1}-${m}-${d}`
}

// ---------------------------------------------------------------- letter rules (mirror of 012)
export function letterVisible(l: FutureLetter, me: string | null): boolean {
  if (!me) return false
  return l.author_id === me || l.kind === 'shared' || (l.kind === 'to_partner' && l.recipient_id === me && l.status === 'sealed')
}
export function letterOpened(l: FutureLetter, nowMs: number) {
  return l.status === 'sealed' && nowMs >= Date.parse(l.unlock_at)
}
export function letterReadable(l: FutureLetter | undefined, me: string | null, nowMs: number): boolean {
  if (!l || !me) return false
  if (l.status === 'draft') return l.author_id === me || l.kind === 'shared'
  if (l.kind === 'to_partner' && l.author_id === me) return true
  if (!letterOpened(l, nowMs)) return false
  return (l.kind === 'personal' && l.author_id === me) || (l.kind === 'to_partner' && l.recipient_id === me) || l.kind === 'shared'
}
export function letterWritable(l: FutureLetter | undefined, me: string | null): boolean {
  return !!l && !!me && l.status === 'draft' && (l.author_id === me || l.kind === 'shared')
}
export function letterDeletable(l: FutureLetter | undefined, me: string | null, nowMs: number): boolean {
  return !!l && !!me && l.author_id === me && (l.status === 'draft' || nowMs >= Date.parse(l.unlock_at))
}

export type LetterShelf = 'sealed' | 'opened' | 'drafts' | 'received' | 'shared' | 'archived'
export type LetterState = 'draft' | 'sealed' | 'open'
export function letterState(l: FutureLetter, nowMs: number): LetterState {
  return l.status === 'draft' ? 'draft' : letterOpened(l, nowMs) ? 'open' : 'sealed'
}
/** Which tabs of the library a letter belongs to, for this person. */
export function shelvesOf(l: FutureLetter, me: string, nowMs: number, archived: boolean): LetterShelf[] {
  if (archived) return ['archived']
  const st = letterState(l, nowMs)
  const out: LetterShelf[] = []
  if (st === 'draft') out.push('drafts')
  if (st === 'sealed') out.push('sealed')
  if (st === 'open') out.push('opened')
  if (l.kind === 'to_partner' && l.recipient_id === me) out.push('received')
  if (l.kind === 'shared') out.push('shared')
  return out
}
export const KIND_LABEL: Record<LetterKind, string> = { personal: 'To my future self', to_partner: 'To you', shared: 'From both of us' }

/** Plain text with *italic* and **bold** → safe React-free tokens (no HTML is ever injected). */
export type Inline = { text: string; bold?: boolean; italic?: boolean }
export function parseInline(line: string): Inline[] {
  const out: Inline[] = []
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*)/g
  let last = 0
  for (const m of line.matchAll(re)) {
    if (m.index! > last) out.push({ text: line.slice(last, m.index) })
    const t = m[0]
    if (t.startsWith('**')) out.push({ text: t.slice(2, -2), bold: true })
    else out.push({ text: t.slice(1, -1), italic: true })
    last = m.index! + t.length
  }
  if (last < line.length) out.push({ text: line.slice(last) })
  return out
}
export const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0)

// ---------------------------------------------------------------- experiences
export const EXPERIENCE_STATUS: Record<ExperienceStatus, { label: string; color: string }> = {
  idea: { label: 'Idea', color: '#8b8fa3' },
  planned: { label: 'Planned', color: '#4f8fb5' },
  booked: { label: 'Booked', color: '#7d6bb3' },
  in_progress: { label: 'In progress', color: '#d08a3c' },
  completed: { label: 'Completed', color: '#4f9a6a' },
  cancelled: { label: 'Cancelled', color: '#b05a5a' },
  postponed: { label: 'Postponed', color: '#b9873a' },
}
export const STATUS_ORDER: ExperienceStatus[] = ['idea', 'planned', 'booked', 'in_progress', 'completed', 'postponed', 'cancelled']
/** Old Bucket List rows have no status: they are an Idea, or Completed if ticked. */
export function expStatus(e: BucketItem): ExperienceStatus {
  return e.status ?? (e.done ? 'completed' : 'idea')
}
export const isActiveExp = (e: BucketItem) => !e.archived_at && ['planned', 'booked', 'in_progress'].includes(expStatus(e))
export const isUpcomingExp = (e: BucketItem, today: string) => isActiveExp(e) && !!e.target_date && e.target_date >= today
export const completedOn = (e: BucketItem) => e.completed_on ?? (e.done_at ? e.done_at.slice(0, 10) : null)

/** Real spending on an experience: the linked movements this person can see, in the experience's
 *  currency, using Finances' own conversion. Refunds count back; transfers never count. */
export function experienceSpend(expId: string, currency: string, txs: FinTransaction[], rates: FinFxRate[]) {
  let total = 0
  let count = 0
  let approx = false
  const missing = new Set<string>()
  const linked = txs.filter((t) => t.experience_id === expId && (t.kind === 'expense' || t.kind === 'refund'))
  for (const t of linked) {
    const c = txIn(t, currency, rates)
    if (!c) {
      missing.add(`${t.currency}→${currency}`)
      continue
    }
    if (c.approx) approx = true
    total += t.kind === 'refund' ? -c.value : c.value
    count++
  }
  // refunds point at the expense, not the experience: include refunds of linked expenses
  const linkedIds = new Set(linked.map((t) => t.id))
  for (const t of txs) {
    if (t.kind === 'refund' && t.refund_of && linkedIds.has(t.refund_of) && t.experience_id !== expId) {
      const c = txIn(t, currency, rates)
      if (c) total -= c.value
      else missing.add(`${t.currency}→${currency}`)
    }
  }
  return { total: Math.round(total * 100) / 100, count, approx, missing: [...missing] }
}

// ---------------------------------------------------------------- rewards
export type RewardStatus = 'locked' | 'available' | 'redeemed' | 'archived'
/** Is the linked condition really met? Only completed records count — nothing is assumed. */
export function conditionMet(r: Reward, db: DB): boolean {
  switch (r.condition_kind) {
    case 'objective': return !!r.objective_id && db.objectives.some((o) => o.id === r.objective_id && o.status === 'completed')
    case 'milestone': return !!r.milestone_id && db.goal_milestones.some((m) => m.id === r.milestone_id && m.done)
    case 'experience': return !!r.experience_id && db.bucket_list_items.some((e) => e.id === r.experience_id && expStatus(e) === 'completed')
    case 'badge': {
      if (!r.badge_key) return false
      if (db.achievements.some((a) => a.key === r.badge_key)) return true
      const b = badgeByKey(r.badge_key)
      return !!b && b.check(db)
    }
    default: return false
  }
}
export function rewardStatus(r: Reward, db: DB, redemptions: RewardRedemption[]): RewardStatus {
  if (r.archived_at) return 'archived'
  const used = redemptions.some((x) => x.reward_id === r.id)
  if (used && !r.repeatable) return 'redeemed'
  if (r.unlocked_at || conditionMet(r, db)) return 'available'
  return 'locked'
}
export function conditionLabel(r: Reward, db: DB): string {
  switch (r.condition_kind) {
    case 'objective': return `When “${db.objectives.find((o) => o.id === r.objective_id)?.title ?? 'a goal'}” is completed`
    case 'milestone': return `When the milestone “${db.goal_milestones.find((m) => m.id === r.milestone_id)?.title ?? '…'}” is done`
    case 'experience': return `When “${db.bucket_list_items.find((e) => e.id === r.experience_id)?.title ?? 'an experience'}” is completed`
    case 'badge': return `When the “${badgeByKey(r.badge_key ?? '')?.title ?? 'badge'}” badge is earned`
    default: return 'Unlocked by hand'
  }
}
export const OWNER_LABEL = (t: Theme, names: { blue: string; green: string }) => (t === 'shared' ? 'Both of us' : names[t])

// ---------------------------------------------------------------- timeline
export interface Moment { date: string; kind: 'experience' | 'letter' | 'reward' | 'milestone'; title: string; to: string; done: boolean }
export function timeline(db: DB, me: string | null, nowMs: number, today: string): Moment[] {
  const out: Moment[] = []
  for (const e of db.bucket_list_items) {
    if (e.archived_at) continue
    const st = expStatus(e)
    if (st === 'completed') {
      const d = completedOn(e)
      if (d) out.push({ date: d, kind: 'experience', title: e.title, to: `/future/experiences/${e.id}`, done: true })
    } else if (e.target_date && st !== 'cancelled') out.push({ date: e.target_date, kind: 'experience', title: e.title, to: `/future/experiences/${e.id}`, done: false })
  }
  // letters opening on the same day are one moment ("3 letters open")
  const byDay = new Map<string, FutureLetter[]>()
  for (const l of db.future_letters) if (letterVisible(l, me) && l.status === 'sealed') byDay.set(l.unlock_date, [...(byDay.get(l.unlock_date) ?? []), l])
  for (const [date, ls] of byDay) {
    const opened = ls.every((l) => letterOpened(l, nowMs))
    const n = ls.length
    out.push({ date, kind: 'letter', title: n === 1 ? (opened ? 'A letter opened' : 'A letter opens') : opened ? `${n} letters opened` : `${n} letters open`, to: n === 1 ? `/future/letters/${ls[0].id}` : '/future/letters', done: opened })
  }
  for (const x of db.reward_redemptions) {
    const r = db.rewards.find((y) => y.id === x.reward_id)
    if (r) out.push({ date: x.redeemed_on, kind: 'reward', title: `Reward: ${r.name}`, to: '/future/rewards', done: true })
  }
  for (const m of db.relationship_milestones) if (m.milestone_date) out.push({ date: m.milestone_date, kind: 'milestone', title: m.title, to: '/milestones', done: m.milestone_date <= today })
  return out.sort((a, b) => a.date.localeCompare(b.date))
}
