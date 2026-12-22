// Our Finances — the pure maths. No React, no database: every rule here is unit-tested.
// Amounts are always positive in the database; the direction (in / out) gives the sign.
import type { FinAccount, FinBudget, FinBudgetAmount, FinCategory, FinFxRate, FinGoal, FinGoalEntry, FinRecurring, FinSettlement, FinSplit, FinTransaction } from './types'

export type Space = 'personal' | 'shared' | 'combined'
export const CURRENCIES = ['EUR', 'AUD', 'USD', 'GBP', 'NZD', 'CAD', 'CHF', 'JPY'] as const
export const SYMBOL: Record<string, string> = { EUR: '€', AUD: 'A$', USD: 'US$', GBP: '£', NZD: 'NZ$', CAD: 'C$', CHF: 'CHF', JPY: '¥' }

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export function fmtMoney(n: number, currency: string, opts: { sign?: boolean; compact?: boolean } = {}) {
  let s: string
  try {
    s = new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: opts.compact && Math.abs(n) >= 1000 ? 0 : 2, minimumFractionDigits: opts.compact && Math.abs(n) >= 1000 ? 0 : 2 }).format(Math.abs(n))
  } catch {
    s = `${Math.abs(n).toFixed(2)} ${currency}`
  }
  if (n < 0) return `−${s}`
  return opts.sign && n > 0 ? `+${s}` : s
}

// ------------------------------------------------------------------ dates
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export function parseISO(s: string) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function addDays(s: string, n: number) {
  const d = parseISO(s)
  d.setDate(d.getDate() + n)
  return iso(d)
}
/** adds months, keeping the day where possible (31 Jan + 1 month → 28/29 Feb) */
export function addMonths(s: string, n: number, keepDay?: number) {
  const [y, m, d] = s.split('-').map(Number)
  const day = keepDay ?? d
  const first = new Date(y, m - 1 + n, 1)
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return iso(new Date(first.getFullYear(), first.getMonth(), Math.min(day, last)))
}
export const daysBetween = (a: string, b: string) => Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000)
export const monthKey = (s: string) => s.slice(0, 7)

export type PresetRange = 'this_month' | 'last_month' | 'this_year' | 'last_30' | 'last_90' | 'custom'
export interface Range { start: string; end: string }
export function presetRange(p: PresetRange, today: string, custom?: Range): Range {
  const [y, m] = today.split('-').map(Number)
  switch (p) {
    case 'this_month': return { start: `${today.slice(0, 7)}-01`, end: iso(new Date(y, m, 0)) }
    case 'last_month': return { start: iso(new Date(y, m - 2, 1)), end: iso(new Date(y, m - 1, 0)) }
    case 'this_year': return { start: `${y}-01-01`, end: `${y}-12-31` }
    case 'last_30': return { start: addDays(today, -29), end: today }
    case 'last_90': return { start: addDays(today, -89), end: today }
    default: return custom ?? { start: `${today.slice(0, 7)}-01`, end: today }
  }
}
/** the same length of time just before `r` (for "compared with the previous period") */
export function previousRange(r: Range): Range {
  const [ys, ms, ds] = r.start.split('-').map(Number)
  const lastOfMonth = iso(new Date(ys, Number(r.end.slice(5, 7)), 0))
  if (ds === 1 && r.end === lastOfMonth) {
    // whole months → the same number of whole months before
    const months = (Number(r.end.slice(0, 4)) - ys) * 12 + Number(r.end.slice(5, 7)) - ms + 1
    return { start: iso(new Date(ys, ms - 1 - months, 1)), end: iso(new Date(ys, ms - 1, 0)) }
  }
  const len = daysBetween(r.start, r.end) + 1
  return { start: addDays(r.start, -len), end: addDays(r.start, -1) }
}

// ------------------------------------------------------------------ balances
export const signed = (t: Pick<FinTransaction, 'amount' | 'direction'>) => (t.direction === 'in' ? 1 : -1) * Number(t.amount)
/** balance = initial balance + every movement on the account (up to a date, if given) */
export function accountBalance(a: FinAccount, txs: FinTransaction[], upTo?: string) {
  let b = Number(a.initial_balance)
  for (const t of txs) if (t.account_id === a.id && (!upTo || t.date <= upTo)) b += signed(t)
  return r2(b)
}

// ------------------------------------------------------------------ exchange rates
export interface Converted { value: number; rate: number; date: string | null; source: string; approx: boolean }
/** Finds a rate (or its inverse, or via EUR) on `date` or the closest earlier day; manual beats downloaded. */
export function findRate(from: string, to: string, date: string, rates: FinFxRate[]): { rate: number; date: string; source: string } | null {
  if (from === to) return { rate: 1, date, source: 'same' }
  const direct = (a: string, b: string) => {
    let best: { rate: number; date: string; source: string } | null = null
    for (const r of rates) {
      if (r.date > date) continue
      let rate: number | null = null
      if (r.base === a && r.quote === b) rate = Number(r.rate)
      else if (r.base === b && r.quote === a) rate = 1 / Number(r.rate)
      if (rate == null) continue
      if (!best || r.date > best.date || (r.date === best.date && r.source === 'manual' && best.source !== 'manual')) best = { rate, date: r.date, source: r.source }
    }
    return best
  }
  const d = direct(from, to)
  if (d) return d
  if (from !== 'EUR' && to !== 'EUR') {
    const a = direct(from, 'EUR')
    const b = direct('EUR', to)
    if (a && b) return { rate: a.rate * b.rate, date: a.date < b.date ? a.date : b.date, source: a.source === 'manual' || b.source === 'manual' ? 'manual' : a.source }
  }
  return null
}
export function convert(amount: number, from: string, to: string, date: string, rates: FinFxRate[]): Converted | null {
  if (from === to) return { value: amount, rate: 1, date, source: 'same', approx: false }
  const r = findRate(from, to, date, rates)
  if (!r) return null
  return { value: r2(amount * r.rate), rate: r.rate, date: r.date, source: r.source, approx: true }
}
/** a movement in another currency: its own frozen rate if it was converted to this base, else the rate table */
export function txIn(t: FinTransaction, base: string, rates: FinFxRate[]): Converted | null {
  if (t.currency === base) return { value: Number(t.amount), rate: 1, date: t.date, source: 'same', approx: false }
  if (t.fx_rate && t.fx_base === base) return { value: r2(Number(t.amount) * Number(t.fx_rate)), rate: Number(t.fx_rate), date: t.fx_date, source: t.fx_source ?? 'manual', approx: true }
  return convert(Number(t.amount), t.currency, base, t.date, rates)
}

// ------------------------------------------------------------------ what counts in a report
export interface Line {
  date: string
  kind: 'income' | 'expense'
  /** in the report's base currency; negative for refunds (they reduce an expense) */
  value: number
  original: number
  currency: string
  category_id: string | null
  title: string
  visibility: 'personal' | 'shared'
  source: 'tx' | 'split_share'
  tx_id?: string
  split_id?: string
  /** true when only part of the movement counts (my share of a split) */
  partial?: boolean
  approx: boolean
}
export interface Ctx {
  me: string
  txs: FinTransaction[]
  splits: FinSplit[]
  base: string
  rates: FinFxRate[]
}
export const inSpace = (vis: 'personal' | 'shared', owner: string | null, space: Space, me: string) =>
  space === 'combined' ? vis === 'shared' || owner === me : space === 'shared' ? vis === 'shared' : vis === 'personal' && owner === me

/**
 * Income and expenses as they count in reports and budgets.
 * • Transfers, adjustments and settlements never count.
 * • A refund reduces the expense it refunds (in that expense's category), never counts as income.
 * • Shared expense paid from a personal account and split: the payer's report counts only their share,
 *   and the other person's report counts their share (until and after settling — settling is not spending).
 */
export function reportLines(ctx: Ctx, space: Space, range: Range | null, missing?: Set<string>): Line[] {
  const { me, txs, splits, base, rates } = ctx
  const byId = new Map(txs.map((t) => [t.id, t]))
  const splitByTx = new Map(splits.filter((s) => s.transaction_id).map((s) => [s.transaction_id!, s]))
  const out: Line[] = []
  const conv = (amount: number, currency: string, date: string) => {
    const c = convert(amount, currency, base, date, rates)
    if (!c) missing?.add(`${currency}→${base}`)
    return c
  }
  const inRange = (d: string) => !range || (d >= range.start && d <= range.end)
  for (const t of txs) {
    if (!inRange(t.date) || !inSpace(t.visibility, t.owner_id, space, me)) continue
    if (t.kind !== 'income' && t.kind !== 'expense' && t.kind !== 'refund') continue
    const c = txIn(t, base, rates)
    if (!c) {
      missing?.add(`${t.currency}→${base}`)
      continue
    }
    if (t.kind === 'income') {
      out.push({ date: t.date, kind: 'income', value: c.value, original: Number(t.amount), currency: t.currency, category_id: t.category_id, title: t.title, visibility: t.visibility, source: 'tx', tx_id: t.id, approx: c.approx })
      continue
    }
    const orig = t.kind === 'refund' ? byId.get(t.refund_of ?? '') : t
    const split = orig ? splitByTx.get(orig.id) : undefined
    // a split personal expense: only my share of it (and of its refunds) is my spending
    let share = 1
    if (split && orig?.visibility === 'personal') share = Number(split.total) > 0 ? Number(split.payer_share) / Number(split.total) : 1
    out.push({
      date: t.date, kind: 'expense', value: r2((t.kind === 'refund' ? -1 : 1) * c.value * share), original: Number(t.amount), currency: t.currency,
      category_id: orig?.category_id ?? t.category_id, title: t.title, visibility: t.visibility, source: 'tx', tx_id: t.id, approx: c.approx, partial: share < 1,
    })
  }
  // the other person paid for something we shared: my part is my expense (in my personal space)
  if (space !== 'shared') {
    for (const s of splits) {
      if (!inRange(s.date)) continue
      const tx = s.transaction_id ? byId.get(s.transaction_id) : undefined
      if (tx && tx.visibility === 'shared') continue // already counted in full in the shared space
      if (s.other_user === me && Number(s.other_share) > 0) {
        const c = conv(Number(s.other_share), s.currency, s.date)
        if (c) out.push({ date: s.date, kind: 'expense', value: c.value, original: Number(s.other_share), currency: s.currency, category_id: s.category_id, title: s.title, visibility: 'personal', source: 'split_share', split_id: s.id, approx: c.approx })
      }
      // a split recorded without a movement (e.g. paid in cash, not tracked): the payer's share still counts
      if (s.paid_by === me && !tx && Number(s.payer_share) > 0) {
        const c = conv(Number(s.payer_share), s.currency, s.date)
        if (c) out.push({ date: s.date, kind: 'expense', value: c.value, original: Number(s.payer_share), currency: s.currency, category_id: s.category_id, title: s.title, visibility: 'personal', source: 'split_share', split_id: s.id, approx: c.approx })
      }
    }
  }
  return out
}

export interface Summary { income: number; expenses: number; net: number; savingsRate: number | null; approx: boolean }
export function summarize(lines: Line[]): Summary {
  let income = 0
  let expenses = 0
  let approx = false
  for (const l of lines) {
    if (l.kind === 'income') income += l.value
    else expenses += l.value
    approx ||= l.approx
  }
  income = r2(income)
  expenses = r2(expenses)
  const net = r2(income - expenses)
  return { income, expenses, net, savingsRate: income > 0 ? net / income : null, approx }
}
/** expense totals by category; sub-categories roll up into their parent when `rollUp` */
export function byCategory(lines: Line[], cats: FinCategory[], rollUp = true) {
  const parent = new Map(cats.map((c) => [c.id, c.parent_id]))
  const m = new Map<string, number>()
  for (const l of lines) {
    if (l.kind !== 'expense') continue
    let id = l.category_id ?? 'none'
    if (rollUp && l.category_id && parent.get(l.category_id)) id = parent.get(l.category_id)!
    m.set(id, r2((m.get(id) ?? 0) + l.value))
  }
  return [...m.entries()].map(([id, value]) => ({ id, value })).filter((x) => Math.abs(x.value) > 0.004).sort((a, b) => b.value - a.value)
}
export function byMonth(lines: Line[], months: string[]) {
  return months.map((mk) => {
    const s = summarize(lines.filter((l) => monthKey(l.date) === mk))
    return { month: mk, ...s }
  })
}
export function monthsBetween(start: string, end: string) {
  const out: string[] = []
  let d = `${start.slice(0, 7)}-01`
  while (monthKey(d) <= monthKey(end)) {
    out.push(monthKey(d))
    d = addMonths(d, 1, 1)
  }
  return out
}

// ------------------------------------------------------------------ budgets
export function budgetPeriod(b: Pick<FinBudget, 'period' | 'start_date' | 'end_date'>, on: string): Range | null {
  if (on < b.start_date || (b.end_date && on > b.end_date && b.period === 'custom')) return b.period === 'custom' ? { start: b.start_date, end: b.end_date! } : null
  if (b.period === 'custom') return { start: b.start_date, end: b.end_date! }
  if (b.period === 'month') {
    const start = `${on.slice(0, 7)}-01`
    return { start: start < b.start_date ? b.start_date : start, end: addDays(addMonths(start, 1, 1), -1) }
  }
  if (b.period === 'year') {
    const start = `${on.slice(0, 4)}-01-01`
    return { start: start < b.start_date ? b.start_date : start, end: `${on.slice(0, 4)}-12-31` }
  }
  // week: Monday–Sunday
  const d = parseISO(on)
  const monday = addDays(on, -((d.getDay() + 6) % 7))
  return { start: monday < b.start_date ? b.start_date : monday, end: addDays(monday, 6) }
}
/** the amount in force for a period: the latest change on or before its start, else the budget's own amount */
export function budgetAmount(b: FinBudget, amounts: FinBudgetAmount[], periodStart: string) {
  const changes = amounts.filter((a) => a.budget_id === b.id && a.effective_from <= periodStart).sort((x, y) => y.effective_from.localeCompare(x.effective_from))
  return changes.length ? Number(changes[0].amount) : Number(b.amount)
}
export function categoryMatcher(ids: string[], cats: FinCategory[]) {
  if (!ids.length) return () => true
  const set = new Set(ids)
  for (const c of cats) if (c.parent_id && set.has(c.parent_id)) set.add(c.id)
  return (id: string | null) => !!id && set.has(id)
}
export interface BudgetStatus { period: Range; amount: number; spent: number; remaining: number; pct: number; daysLeft: number; projected: number | null; crossed: number[]; approx: boolean; missing: string[] }
export function budgetStatus(b: FinBudget, amounts: FinBudgetAmount[], ctx: Ctx, cats: FinCategory[], on: string): BudgetStatus | null {
  const period = budgetPeriod(b, on)
  if (!period) return null
  const match = categoryMatcher(b.category_ids ?? [], cats)
  const miss = new Set<string>()
  const lines = reportLines({ ...ctx, base: b.currency }, b.visibility === 'shared' ? 'shared' : 'personal', period, miss).filter((l) => l.kind === 'expense' && match(l.category_id))
  const spent = r2(lines.reduce((a, l) => a + l.value, 0))
  const amount = budgetAmount(b, amounts, period.start)
  const total = daysBetween(period.start, period.end) + 1
  const elapsed = Math.min(total, Math.max(0, daysBetween(period.start, on) + 1))
  const daysLeft = Math.max(0, daysBetween(on, period.end))
  // a straight-line estimate, only once a few days have passed and the period isn't over
  const projected = elapsed >= 3 && on <= period.end ? r2((spent / elapsed) * total) : null
  const pct = amount > 0 ? (spent / amount) * 100 : 0
  return { period, amount, spent, remaining: r2(amount - spent), pct, daysLeft, projected, crossed: (b.thresholds ?? []).filter((t) => pct >= t), approx: lines.some((l) => l.approx), missing: [...miss] }
}
/** the last `n` complete periods before the current one, oldest first */
export function budgetHistory(b: FinBudget, amounts: FinBudgetAmount[], ctx: Ctx, cats: FinCategory[], on: string, n = 6) {
  const out: BudgetStatus[] = []
  const cur = budgetPeriod(b, on)
  if (!cur || b.period === 'custom') return out
  let day = addDays(cur.start, -1)
  for (let i = 0; i < n && day >= b.start_date; i++) {
    const s = budgetStatus(b, amounts, ctx, cats, day)
    if (!s) break
    out.unshift(s)
    day = addDays(s.period.start, -1)
  }
  return out
}

// ------------------------------------------------------------------ savings goals
export function goalSaved(g: FinGoal, entries: FinGoalEntry[]) {
  return r2(entries.filter((e) => e.goal_id === g.id).reduce((a, e) => a + (e.kind === 'contribution' ? 1 : -1) * Number(e.amount), 0))
}
export function goalProgress(g: FinGoal, entries: FinGoalEntry[], today: string) {
  const saved = goalSaved(g, entries)
  const target = Number(g.target_amount)
  const remaining = r2(Math.max(0, target - saved))
  let monthsLeft: number | null = null
  let perMonth: number | null = null
  if (g.target_date && remaining > 0) {
    monthsLeft = Math.max(0, (Number(g.target_date.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(g.target_date.slice(5, 7)) - Number(today.slice(5, 7)))
    perMonth = monthsLeft > 0 ? r2(remaining / monthsLeft) : remaining
  }
  return { saved, target, remaining, pct: target > 0 ? Math.min(100, (saved / target) * 100) : 0, monthsLeft, perMonth }
}
/** months to reach a goal at the average monthly contribution of the last `window` months (null if no data) */
export function monthsToGoal(g: FinGoal, entries: FinGoalEntry[], today: string, window = 3) {
  const since = addMonths(`${today.slice(0, 7)}-01`, -window, 1)
  const recent = entries.filter((e) => e.goal_id === g.id && e.date >= since && e.date <= today)
  if (recent.length < 2) return null
  const net = recent.reduce((a, e) => a + (e.kind === 'contribution' ? 1 : -1) * Number(e.amount), 0) / window
  const left = Number(g.target_amount) - goalSaved(g, entries)
  if (net <= 0 || left <= 0) return null
  return Math.ceil(left / net)
}

// ------------------------------------------------------------------ recurring
const FREQ_MONTHS: Record<string, number> = { monthly: 1, bimonthly: 2, quarterly: 3, yearly: 12 }
export function occurrences(r: Pick<FinRecurring, 'frequency' | 'custom_every' | 'custom_unit' | 'start_date' | 'end_date'>, from: string, to: string, max = 400): string[] {
  const out: string[] = []
  const day = Number(r.start_date.slice(8, 10))
  const stepDays = r.frequency === 'weekly' ? 7 : r.frequency === 'fortnightly' ? 14 : r.frequency === 'custom' && r.custom_unit === 'day' ? r.custom_every! : r.frequency === 'custom' && r.custom_unit === 'week' ? r.custom_every! * 7 : 0
  const stepMonths = FREQ_MONTHS[r.frequency] ?? (r.frequency === 'custom' && r.custom_unit === 'month' ? r.custom_every! : r.frequency === 'custom' && r.custom_unit === 'year' ? r.custom_every! * 12 : 0)
  const last = r.end_date && r.end_date < to ? r.end_date : to
  for (let i = 0; out.length < max; i++) {
    const d = stepDays ? addDays(r.start_date, i * stepDays) : addMonths(r.start_date, i * stepMonths, day)
    if (d > last) break
    if (d >= from) out.push(d)
    if (!stepDays && !stepMonths) break
  }
  return out
}
/** how much a recurring item is worth per month (yearly ÷ 12, weekly × 52 ÷ 12 …) */
export function monthlyEquivalent(r: Pick<FinRecurring, 'amount' | 'frequency' | 'custom_every' | 'custom_unit'>) {
  const a = Number(r.amount)
  const perYear =
    r.frequency === 'weekly' ? 52 : r.frequency === 'fortnightly' ? 26 : r.frequency === 'monthly' ? 12 : r.frequency === 'bimonthly' ? 6 : r.frequency === 'quarterly' ? 4 : r.frequency === 'yearly' ? 1
    : r.custom_unit === 'day' ? 365 / r.custom_every! : r.custom_unit === 'week' ? 52 / r.custom_every! : r.custom_unit === 'month' ? 12 / r.custom_every! : 1 / r.custom_every!
  return r2((a * perYear) / 12)
}
export interface Due { date: string; paid: boolean; tx_id?: string; overdue: boolean }
/** due dates from `from` to `to`, with whether each was paid (a movement with that occurrence date) */
export function dueList(r: FinRecurring, txs: FinTransaction[], from: string, to: string, today: string): Due[] {
  const paid = new Map(txs.filter((t) => t.recurring_id === r.id && t.occurrence_date).map((t) => [t.occurrence_date!, t.id]))
  return occurrences(r, from, to).map((d) => ({ date: d, paid: paid.has(d), tx_id: paid.get(d), overdue: !paid.has(d) && d < today }))
}
export function nextDue(r: FinRecurring, txs: FinTransaction[], today: string): Due | null {
  if (r.status !== 'active') return null
  // the first unpaid date from (at most) 45 days ago on — older unpaid dates aren't chased forever
  const back = addDays(today, -45)
  const list = dueList(r, txs, r.start_date > back ? r.start_date : back, addMonths(today, 13), today)
  return list.find((d) => !d.paid) ?? null
}

// ------------------------------------------------------------------ splits and settlements
export function splitShares(total: number, method: 'equal' | 'percent' | 'amount', payerValue?: number) {
  const t = r2(total)
  if (method === 'equal') {
    const payer = r2(Math.ceil((t / 2) * 100) / 100) // an odd cent goes to the payer
    return { payer, other: r2(t - payer) }
  }
  if (method === 'percent') {
    const payer = r2((t * (payerValue ?? 50)) / 100)
    return { payer, other: r2(t - payer) }
  }
  const payer = r2(Math.min(t, Math.max(0, payerValue ?? 0)))
  return { payer, other: r2(t - payer) }
}
export interface Debt { split: FinSplit; amount: number; settled: boolean }
export interface Balance {
  currency: string
  /** > 0: `b` owes `a` that much; < 0: `a` owes `b` */
  net: number
  owedToA: number
  owedToB: number
  paidAtoB: number
  paidBtoA: number
  debts: Debt[]
}
/**
 * Per currency (never mixed): what each owes the other.
 * net = (b's shares of what a paid) − (a's shares of what b paid) − (b paid a) + (a paid b)
 * The oldest debts count as settled first; the most recent ones make up what's still outstanding.
 */
export function balances(a: string, b: string, splits: FinSplit[], settlements: FinSettlement[]): Balance[] {
  const curs = new Set([...splits.map((s) => s.currency), ...settlements.map((s) => s.currency)])
  const out: Balance[] = []
  for (const cur of curs) {
    const sp = splits.filter((s) => s.currency === cur).sort((x, y) => x.date.localeCompare(y.date) || x.created_at.localeCompare(y.created_at))
    const owedToA = r2(sp.filter((s) => s.paid_by === a && s.other_user === b).reduce((n, s) => n + Number(s.other_share), 0))
    const owedToB = r2(sp.filter((s) => s.paid_by === b && s.other_user === a).reduce((n, s) => n + Number(s.other_share), 0))
    const st = settlements.filter((s) => s.currency === cur)
    const paidBtoA = r2(st.filter((s) => s.from_user === b && s.to_user === a).reduce((n, s) => n + Number(s.amount), 0))
    const paidAtoB = r2(st.filter((s) => s.from_user === a && s.to_user === b).reduce((n, s) => n + Number(s.amount), 0))
    const net = r2(owedToA - owedToB - paidBtoA + paidAtoB)
    // mark which debts are still open: walking back from the newest debts in the direction that's owed
    const debts: Debt[] = sp.map((s) => ({ split: s, amount: Number(s.other_share), settled: true }))
    let open = Math.abs(net)
    const creditor = net > 0 ? a : net < 0 ? b : null
    for (let i = debts.length - 1; i >= 0 && open > 0.004; i--) {
      const d = debts[i]
      if (d.split.paid_by !== creditor || d.amount <= 0) continue
      d.settled = false
      open = r2(open - d.amount)
    }
    for (const d of debts) if (d.amount <= 0) d.settled = true
    out.push({ currency: cur, net, owedToA, owedToB, paidAtoB, paidBtoA, debts })
  }
  return out.sort((x, y) => x.currency.localeCompare(y.currency))
}

// ------------------------------------------------------------------ what if (hypothetical only)
export interface ScenarioParams {
  currency: string
  months: number
  startSavings: number
  monthlyIncome: number
  fixedExpenses: number
  variableExpenses: number
  monthlySaving: number
  /** optional, explicit, editable; 0 = no growth assumed */
  annualGrowthPct: number
  incomeChanges: { month: number; amount: number; label?: string }[]   // from month N on, income changes by amount
  expenseChanges: { month: number; amount: number; label?: string }[]  // from month N on, fixed expenses change by amount
  oneOffs: { month: number; amount: number; label?: string }[]         // a single expense in month N (from savings)
}
export const DEFAULT_SCENARIO: ScenarioParams = { currency: 'AUD', months: 12, startSavings: 0, monthlyIncome: 0, fixedExpenses: 0, variableExpenses: 0, monthlySaving: 0, annualGrowthPct: 0, incomeChanges: [], expenseChanges: [], oneOffs: [] }
export interface SimMonth { month: number; income: number; expenses: number; saved: number; oneOff: number; growth: number; savings: number; leftover: number; cumulativeLeftover: number }
/**
 * Each month: income − fixed − variable = what's left; the planned saving goes into savings; one-off costs come out of
 * savings; growth (only if you set a rate) applies to savings monthly. Nothing here touches real data.
 */
export function simulate(p: ScenarioParams): SimMonth[] {
  const out: SimMonth[] = []
  let savings = Number(p.startSavings) || 0
  let cum = 0
  const g = (Number(p.annualGrowthPct) || 0) / 100 / 12
  for (let m = 1; m <= Math.min(600, Math.max(1, Math.round(p.months))); m++) {
    const income = r2(p.monthlyIncome + p.incomeChanges.filter((c) => m >= c.month).reduce((a, c) => a + c.amount, 0))
    const expenses = r2(p.fixedExpenses + p.variableExpenses + p.expenseChanges.filter((c) => m >= c.month).reduce((a, c) => a + c.amount, 0))
    const oneOff = r2(p.oneOffs.filter((o) => o.month === m).reduce((a, o) => a + o.amount, 0))
    const growth = r2(savings * g)
    savings = r2(savings + growth + p.monthlySaving - oneOff)
    const leftover = r2(income - expenses - p.monthlySaving)
    cum = r2(cum + leftover)
    out.push({ month: m, income, expenses, saved: p.monthlySaving, oneOff, growth, savings, leftover, cumulativeLeftover: cum })
  }
  return out
}

// ------------------------------------------------------------------ insights (only from real, sufficient data)
export interface Insight { text: string; detail: string }
export function insights(cur: Line[], prev: Line[], cats: FinCategory[], recurringMonthly: number, base: string): Insight[] {
  const out: Insight[] = []
  const name = (id: string) => cats.find((c) => c.id === id)?.name ?? 'Uncategorised'
  const a = byCategory(cur, cats)
  const b = new Map(byCategory(prev, cats).map((x) => [x.id, x.value]))
  if (prev.length >= 5 && cur.length >= 5) {
    for (const x of a.slice(0, 6)) {
      const before = b.get(x.id) ?? 0
      if (before < 20 || x.value < 20) continue
      const change = (x.value - before) / before
      if (Math.abs(change) < 0.2 || Math.abs(x.value - before) < 15) continue
      out.push({
        text: `${name(x.id)} ${change > 0 ? 'went up' : 'went down'} ${Math.round(Math.abs(change) * 100)}% compared with the previous period.`,
        detail: `${fmtMoney(x.value, base)} now vs ${fmtMoney(before, base)} before.`,
      })
    }
  }
  const s = summarize(cur)
  if (recurringMonthly > 0 && s.expenses > 0 && cur.length >= 5) {
    const share = recurringMonthly / s.expenses
    if (share > 0.02 && share < 5)
      out.push({ text: `Recurring payments are about ${Math.round(share * 100)}% of spending in this period.`, detail: `${fmtMoney(recurringMonthly, base)} a month of recurring items vs ${fmtMoney(s.expenses, base)} spent (scaled to one month if the period is a month).` })
  }
  return out.slice(0, 5)
}

// ------------------------------------------------------------------ CSV
export function parseCSV(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, '')
  const first = t.split(/\r?\n/, 1)[0] ?? ''
  const delim = [';', '\t', ','].map((d) => ({ d, n: first.split(d).length })).sort((x, y) => y.n - x.n)[0].d
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    if (q) {
      if (ch === '"' && t[i + 1] === '"') (cell += '"'), i++
      else if (ch === '"') q = false
      else cell += ch
    } else if (ch === '"') q = true
    else if (ch === delim) (row.push(cell), (cell = ''))
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++
      row.push(cell)
      if (row.some((c) => c.trim() !== '')) rows.push(row.map((c) => c.trim()))
      row = []
      cell = ''
    } else cell += ch
  }
  row.push(cell)
  if (row.some((c) => c.trim() !== '')) rows.push(row.map((c) => c.trim()))
  return rows
}
export type DecimalStyle = 'dot' | 'comma'
/** "1.234,56" (comma) or "1,234.56" (dot), with currency signs, spaces, (brackets) or trailing minus */
export function parseAmount(raw: string, style: DecimalStyle): number | null {
  let s = (raw ?? '').trim()
  if (!s) return null
  let neg = false
  if (/^\(.*\)$/.test(s)) (neg = true), (s = s.slice(1, -1))
  if (/-$/.test(s)) (neg = true), (s = s.slice(0, -1))
  s = s.replace(/[^\d,.\-−]/g, '')
  if (/^[-−]/.test(s)) (neg = !neg), (s = s.slice(1))
  s = style === 'comma' ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  const n = Number(s)
  return neg ? -n : n
}
export type DateFormat = 'DMY' | 'MDY' | 'YMD'
export function parseDate(raw: string, fmt: DateFormat): string | null {
  const m = (raw ?? '').trim().match(/^(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,4})/)
  if (!m) return null
  let y: number, mo: number, d: number
  if (fmt === 'YMD' || m[1].length === 4) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  else if (fmt === 'MDY') [mo, d, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  else [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (y < 100) y += 2000
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  const dt = new Date(y, mo - 1, d)
  if (dt.getMonth() !== mo - 1) return null
  return iso(dt)
}
export interface Mapping { date: number; amount: number; debit: number; credit: number; title: number; category: number }
export function guessMapping(headers: string[]): Mapping {
  const find = (re: RegExp) => headers.findIndex((h) => re.test(h.toLowerCase()))
  return {
    date: find(/date|fecha|datum|booking|posted/),
    amount: find(/^amount|importe|betrag|^value|amount \(/),
    debit: find(/debit|cargo|withdrawal|out/),
    credit: find(/credit|abono|deposit|\bin\b/),
    title: find(/desc|concept|detail|payee|narrative|memo|reference|merchant|title/),
    category: find(/categ/),
  }
}
const words = (s: string) => new Set(s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2))
export function similar(a: string, b: string) {
  const A = words(a)
  const B = words(b)
  if (!A.size || !B.size) return a.trim().toLowerCase() === b.trim().toLowerCase()
  let n = 0
  for (const w of A) if (B.has(w)) n++
  return n / Math.min(A.size, B.size) >= 0.5
}
/** same account, same date, same amount and direction, and a similar description */
export function isDuplicate(row: { date: string; amount: number; direction: 'in' | 'out'; title: string }, accountId: string, txs: FinTransaction[]) {
  return txs.find((t) => t.account_id === accountId && t.date === row.date && Number(t.amount) === Math.abs(row.amount) && t.direction === row.direction && similar(t.title, row.title)) ?? null
}
export function toCSV(rows: (string | number | null | undefined)[][]) {
  const q = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v)
    // a leading = + - @ would make spreadsheets run it as a formula
    const safe = /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s
    return /[",\n\r;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  return rows.map((r) => r.map(q).join(',')).join('\r\n')
}
