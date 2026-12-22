// Our Finances — reading what you may see and writing to the database.
// The maths is in lib/finance.ts; privacy is enforced by the database (migration 011).
import { useCallback, useMemo } from 'react'
import { useData } from './data'
import { useToast } from './toast'
import type { FinAccount, FinBudget, FinGoal, FinRecurring, FinSplit, FinTransaction, FinFxRate, FinScenario } from '../lib/types'
import { findRate, iso, inSpace, type Ctx, type Space, r2, occurrences } from '../lib/finance'
import { localZone } from '../lib/calendar'
import { todayISO } from '../lib/utils'

export type TxDraft = Partial<FinTransaction> & Pick<FinTransaction, 'kind' | 'title' | 'amount' | 'date' | 'account_id'>

const FRANKFURTER = 'https://api.frankfurter.dev/v1'

export function useFinance() {
  const data = useData()
  const { db, user, me, setting, ownerOf } = data
  const myId = user?.id ?? ''
  const partner = me ? ownerOf(me.theme === 'blue' ? 'green' : 'blue') : undefined
  const appCurrency = setting<string>('currency', 'AUD')
  const baseShared = setting<string>('fin_base_shared', 'AUD')
  const basePersonal = setting<string>(`fin_base_${me?.theme ?? 'blue'}`, appCurrency || 'AUD')
  const baseFor = useCallback((space: Space) => (space === 'shared' ? baseShared : basePersonal), [baseShared, basePersonal])
  const ctx = useCallback(
    (space: Space): Ctx => ({ me: myId, txs: db.fin_transactions, splits: db.fin_splits, base: baseFor(space), rates: db.fin_fx_rates }),
    [myId, db.fin_transactions, db.fin_splits, db.fin_fx_rates, baseFor],
  )
  const accounts = useMemo(() => [...db.fin_accounts].sort((a, b) => Number(a.archived) - Number(b.archived) || a.position - b.position || a.name.localeCompare(b.name)), [db.fin_accounts])
  const accountsIn = useCallback((space: Space) => accounts.filter((a) => inSpace(a.visibility, a.owner_id, space, myId)), [accounts, myId])
  const categories = useMemo(() => [...db.fin_categories].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)), [db.fin_categories])
  const nameOfUser = useCallback((id: string | null) => (id === myId ? 'You' : db.profiles.find((p) => p.id === id)?.display_name ?? 'Someone'), [db.profiles, myId])
  return { myId, me, partner, ctx, baseFor, baseShared, basePersonal, accounts, accountsIn, categories, nameOfUser }
}

export function useFinanceActions() {
  const data = useData()
  const { db, insert, update, insertMany, removeMany, removeSilently, saveSetting, me } = data
  const toast = useToast()
  const f = useFinance()

  // ---------------------------------------------------------------- exchange rates
  /** A rate from the saved table, or downloaded from Frankfurter (ECB data) and saved; null if neither works. */
  const ensureRate = useCallback(
    async (from: string, to: string, date: string): Promise<{ rate: number; date: string; source: 'frankfurter' | 'manual' } | null> => {
      if (from === to) return { rate: 1, date, source: 'manual' }
      const have = findRate(from, to, date, db.fin_fx_rates)
      if (have && date.slice(0, 7) === have.date.slice(0, 7) && Math.abs(Date.parse(date) - Date.parse(have.date)) <= 4 * 86400000)
        return { rate: have.rate, date: have.date, source: have.source === 'manual' ? 'manual' : 'frankfurter' }
      try {
        const res = await fetch(`${FRANKFURTER}/${date}?base=${from}&symbols=${to}`)
        if (!res.ok) throw new Error(String(res.status))
        const j = await res.json()
        const rate = Number(j?.rates?.[to])
        if (!(rate > 0) || typeof j.date !== 'string') throw new Error('no rate')
        if (!db.fin_fx_rates.some((r) => r.date === j.date && r.base === from && r.quote === to && r.source === 'frankfurter'))
          await insert('fin_fx_rates', { date: j.date, base: from, quote: to, rate, source: 'frankfurter' } as Partial<FinFxRate>)
        return { rate, date: j.date, source: 'frankfurter' }
      } catch {
        return have ? { rate: have.rate, date: have.date, source: have.source === 'manual' ? 'manual' : 'frankfurter' } : null
      }
    },
    [db.fin_fx_rates, insert],
  )
  const addManualRate = useCallback(
    async (date: string, base: string, quote: string, rate: number) => {
      const same = db.fin_fx_rates.find((r) => r.date === date && r.base === base && r.quote === quote && r.source === 'manual')
      if (same) await removeSilently('fin_fx_rates', [same.id]) // rates are never edited: a manual one is replaced, not rewritten
      await insert('fin_fx_rates', { date, base, quote, rate, source: 'manual' } as Partial<FinFxRate>)
    },
    [db.fin_fx_rates, insert, removeSilently],
  )
  /** fx fields frozen on a movement whose account isn't in its space's base currency */
  const fxFor = useCallback(
    async (currency: string, visibility: 'personal' | 'shared', date: string) => {
      const base = f.baseFor(visibility)
      if (currency === base) return {}
      const r = await ensureRate(currency, base, date)
      return r ? { fx_rate: r.rate, fx_base: base, fx_date: r.date, fx_source: r.source } : {}
    },
    [f, ensureRate],
  )

  // ---------------------------------------------------------------- movements
  const accountOf = (id: string) => db.fin_accounts.find((a) => a.id === id)
  const addTransaction = useCallback(
    async (d: TxDraft) => {
      const acc = accountOf(d.account_id)
      if (!acc) return null
      const direction = d.kind === 'income' || d.kind === 'refund' ? 'in' : d.kind === 'expense' ? 'out' : d.direction ?? 'out'
      const row: Partial<FinTransaction> = {
        ...d, direction, visibility: acc.visibility, owner_id: f.myId, currency: acc.currency, amount: r2(Number(d.amount)),
        ...(await fxFor(acc.currency, acc.visibility, d.date)),
      }
      return insert('fin_transactions', row)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db.fin_accounts, insert, fxFor, f.myId],
  )
  const saveTransaction = useCallback(
    async (t: FinTransaction, patch: Partial<FinTransaction>) => {
      let p = { ...patch }
      if (patch.account_id && patch.account_id !== t.account_id) {
        const acc = accountOf(patch.account_id)
        if (acc) p = { ...p, visibility: acc.visibility, currency: acc.currency }
      }
      const cur = p.currency ?? t.currency
      const vis = p.visibility ?? t.visibility
      if (p.currency || p.date || p.account_id) p = { ...p, fx_rate: null, fx_base: null, fx_date: null, fx_source: null, ...(await fxFor(cur, vis, p.date ?? t.date)) }
      if (p.amount != null) p.amount = r2(Number(p.amount))
      await update('fin_transactions', t.id, p)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db.fin_accounts, update, fxFor],
  )
  /** Both legs in one statement; the other side of a cross-space transfer only shows a name, never the account. */
  const transfer = useCallback(
    async (x: { from: string; to: string; amount: number; toAmount?: number; date: string; title?: string; notes?: string | null }) => {
      const a = accountOf(x.from)
      const b = accountOf(x.to)
      if (!a || !b || a.id === b.id) return null
      const tid = crypto.randomUUID()
      const toAmount = a.currency === b.currency ? x.amount : x.toAmount
      if (!(toAmount && toAmount > 0)) return toast.show(`How much arrives in ${b.currency}?`, { tone: 'error' }), null
      const who = me?.display_name ?? 'me'
      const legs: Partial<FinTransaction>[] = [
        { kind: 'transfer', direction: 'out', title: x.title || `To ${b.visibility === a.visibility ? b.name : b.visibility === 'shared' ? b.name : 'personal account'}`, amount: r2(x.amount), currency: a.currency, date: x.date, account_id: a.id, visibility: a.visibility, owner_id: f.myId, transfer_id: tid, counterparty_label: b.visibility === a.visibility ? b.name : b.visibility === 'shared' ? b.name : who, notes: x.notes ?? null, ...(await fxFor(a.currency, a.visibility, x.date)) },
        { kind: 'transfer', direction: 'in', title: x.title || (a.visibility === b.visibility ? `From ${a.name}` : `From ${who}`), amount: r2(toAmount), currency: b.currency, date: x.date, account_id: b.id, visibility: b.visibility, owner_id: f.myId, transfer_id: tid, counterparty_label: a.visibility === b.visibility ? a.name : who, notes: x.notes ?? null, ...(await fxFor(b.currency, b.visibility, x.date)) },
      ]
      if (a.currency !== b.currency) legs.forEach((l) => (l.notes = [l.notes, `${x.amount} ${a.currency} → ${toAmount} ${b.currency} (rate ${r2((toAmount / x.amount) * 10000) / 10000})`].filter(Boolean).join(' · ')))
      return insertMany('fin_transactions', legs)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db.fin_accounts, insertMany, fxFor, me, f.myId, toast],
  )
  const refund = useCallback(
    async (orig: FinTransaction, amount: number, date: string, note?: string) => {
      const done = db.fin_transactions.filter((t) => t.refund_of === orig.id).reduce((a, t) => a + Number(t.amount), 0)
      if (amount <= 0 || r2(done + amount) > Number(orig.amount)) return toast.show(`At most ${r2(Number(orig.amount) - done)} ${orig.currency} can still be refunded`, { tone: 'error' }), null
      return addTransaction({ kind: 'refund', title: `Refund: ${orig.title}`, amount, date, account_id: orig.account_id, refund_of: orig.id, category_id: orig.category_id, notes: note ?? null })
    },
    [db.fin_transactions, addTransaction, toast],
  )
  /** Deletes a movement (both legs of a transfer). Refunds must go first; history elsewhere just loses the link. */
  const deleteTransaction = useCallback(
    async (t: FinTransaction) => {
      if (db.fin_transactions.some((x) => x.refund_of === t.id)) return toast.show('Delete its refunds first — they belong to this expense', { tone: 'error' }), false
      if (t.transfer_id) {
        const legs = db.fin_transactions.filter((x) => x.transfer_id === t.transfer_id)
        if (legs.length < 2) return toast.show('Only the person who made this transfer can delete it (the other side is in their personal space)', { tone: 'error' }), false
        return removeMany('fin_transactions', legs.map((x) => x.id))
      }
      return removeMany('fin_transactions', [t.id])
    },
    [db.fin_transactions, removeMany, toast],
  )
  const duplicate = useCallback(
    (t: FinTransaction) => {
      if (t.transfer_id || t.kind === 'refund') return toast.show('Transfers and refunds can’t be duplicated', { tone: 'error' }), null
      return addTransaction({ kind: t.kind, direction: t.direction, title: t.title, amount: t.amount, date: new Date().toISOString().slice(0, 10), account_id: t.account_id, category_id: t.category_id, notes: t.notes, place_id: t.place_id })
    },
    [addTransaction, toast],
  )
  /** The bank says the balance is X: one "adjustment" movement for the difference. History isn't touched. */
  const reconcile = useCallback(
    async (a: FinAccount, current: number, actual: number, date: string) => {
      const diff = r2(actual - current)
      if (!diff) return toast.show('Already matches — nothing to adjust')
      await addTransaction({ kind: 'adjustment', direction: diff > 0 ? 'in' : 'out', title: 'Balance adjustment', amount: Math.abs(diff), date, account_id: a.id, notes: `Reconciled to ${actual} ${a.currency}` })
      toast.show(`Adjusted by ${diff > 0 ? '+' : '−'}${Math.abs(diff)} ${a.currency}`)
    },
    [addTransaction, toast],
  )

  // ---------------------------------------------------------------- budgets
  const changeBudgetAmount = useCallback(
    async (b: FinBudget, amount: number, from: string) => {
      const existing = db.fin_budget_amounts.find((x) => x.budget_id === b.id && x.effective_from === from)
      if (existing) await update('fin_budget_amounts', existing.id, { amount })
      else await insert('fin_budget_amounts', { budget_id: b.id, effective_from: from, amount })
    },
    [db.fin_budget_amounts, insert, update],
  )

  // ---------------------------------------------------------------- goals
  const addGoalEntry = useCallback(
    async (g: FinGoal, kind: 'contribution' | 'withdrawal', amount: number, date: string, notes: string | null, move?: { from: string } | null) => {
      let transaction_id: string | null = null
      // optionally move the money too: a transfer into (or out of) the goal's account — a transfer, so never an expense
      if (move && g.account_id) {
        const legs = await transfer(kind === 'contribution' ? { from: move.from, to: g.account_id, amount, date, title: `Savings: ${g.name}` } : { from: g.account_id, to: move.from, amount, date, title: `From savings: ${g.name}` })
        if (!legs) return
        transaction_id = legs.find((l) => l.account_id === g.account_id)?.id ?? null
      }
      await insert('fin_goal_entries', { goal_id: g.id, kind, amount: r2(amount), date, notes, transaction_id })
    },
    [insert, transfer],
  )

  // ---------------------------------------------------------------- recurring
  /** Records a due date as paid: one movement, at most once per date (the database refuses a second one). */
  const markPaid = useCallback(
    async (r: FinRecurring, date: string, amount?: number, accountId?: string) => {
      if (db.fin_transactions.some((t) => t.recurring_id === r.id && t.occurrence_date === date)) return toast.show('Already recorded as paid'), null
      const account_id = accountId ?? r.account_id
      if (!account_id) return toast.show('Choose the account it’s paid from', { tone: 'error' }), null
      const t = await addTransaction({ kind: r.kind, title: r.name, amount: amount ?? Number(r.amount), date, account_id, category_id: r.category_id, recurring_id: r.id, occurrence_date: date })
      if (t) toast.show(`${r.name} recorded as ${r.kind === 'income' ? 'received' : 'paid'}`)
      return t
    },
    [db.fin_transactions, addTransaction, toast],
  )
  /** One repeating calendar event for a recurring item: private if it's personal, shared if it's shared. */
  const addRecurringToCalendar = useCallback(
    async (r: FinRecurring) => {
      if (r.calendar_event_id && db.calendar_events.some((e) => e.id === r.calendar_event_id)) return toast.show('Already in Our Calendar')
      const day = Number(r.start_date.slice(8, 10))
      const rule =
        r.frequency === 'weekly' ? 'FREQ=WEEKLY' : r.frequency === 'fortnightly' ? 'FREQ=WEEKLY;INTERVAL=2' : r.frequency === 'monthly' ? `FREQ=MONTHLY;BYMONTHDAY=${day}` : r.frequency === 'bimonthly' ? `FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=${day}`
        : r.frequency === 'quarterly' ? `FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=${day}` : r.frequency === 'yearly' ? 'FREQ=YEARLY'
        : `FREQ=${({ day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' } as const)[r.custom_unit ?? 'month']};INTERVAL=${r.custom_every ?? 1}`
      const until = r.end_date ? `;UNTIL=${r.end_date.replace(/-/g, '')}` : ''
      const cat = db.calendar_categories.find((c) => /bill|finance|money|admin/i.test(c.name))
      const personal = r.visibility === 'personal'
      const ev = await insert('calendar_events', {
        title: `${r.kind === 'income' ? '↓' : '↑'} ${r.name}`, all_day: true, starts_at: null, ends_at: null, start_date: r.start_date, end_date: r.start_date,
        timezone: localZone(), owner: personal ? me?.theme ?? 'blue' : 'shared', is_private: personal, category_id: cat?.id ?? null,
        rrule: `${rule}${until}`.replace(/BYMONTHDAY=31/, 'BYMONTHDAY=28,29,30,31;BYSETPOS=-1'), reminder_minutes: null, description: 'From Our Finances (scheduled — not a record that it was paid).',
        location_text: null, notes: null, url: null, color: null,
      } as any)
      if (ev) {
        await update('fin_recurring', r.id, { calendar_event_id: ev.id })
        toast.show(personal ? 'Added to Our Calendar as a private event' : 'Added to Our Calendar')
      }
    },
    [db.calendar_events, db.calendar_categories, insert, update, me, toast],
  )

  // ---------------------------------------------------------------- splits & settlements
  const createSplit = useCallback(
    async (s: Omit<Partial<FinSplit>, 'id'> & Pick<FinSplit, 'title' | 'date' | 'total' | 'currency' | 'paid_by' | 'other_user' | 'payer_share' | 'other_share' | 'method'>) =>
      insert('fin_splits', { ...s, total: r2(s.total), payer_share: r2(s.payer_share), other_share: r2(s.other_share) }),
    [insert],
  )
  const settle = useCallback(
    async (x: { from: string; to: string; amount: number; currency: string; date: string; notes?: string | null; myAccount?: string | null }) => {
      let from_tx: string | null = null
      let to_tx: string | null = null
      if (x.myAccount) {
        // only my own side can be recorded in an account (the other person records theirs if they want)
        const iPay = x.from === f.myId
        const t = await addTransaction({ kind: 'settlement', direction: iPay ? 'out' : 'in', title: iPay ? `Paid ${f.nameOfUser(x.to)} back` : `${f.nameOfUser(x.from)} paid me back`, amount: x.amount, date: x.date, account_id: x.myAccount })
        if (!t) return null
        if (iPay) from_tx = t.id
        else to_tx = t.id
      }
      const s = await insert('fin_settlements', { from_user: x.from, to_user: x.to, amount: r2(x.amount), currency: x.currency, date: x.date, notes: x.notes ?? null, from_tx, to_tx })
      if (s) toast.show('Settlement recorded — it isn’t income or spending')
      return s
    },
    [addTransaction, insert, toast, f],
  )

  // ---------------------------------------------------------------- settings
  const setBase = useCallback((space: 'personal' | 'shared', cur: string) => saveSetting(space === 'shared' ? 'fin_base_shared' : `fin_base_${me?.theme ?? 'blue'}`, cur), [saveSetting, me])

  return {
    ensureRate, addManualRate, addTransaction, saveTransaction, transfer, refund, deleteTransaction, duplicate, reconcile,
    changeBudgetAmount, addGoalEntry, markPaid, addRecurringToCalendar, createSplit, settle, setBase, removeSilently, insert, update,
  }
}

/** Upcoming due dates of visible recurring items (for Overview, the calendar layer and reminders inside the app). */
export function upcoming(recurring: FinRecurring[], txs: FinTransaction[], from: string, to: string) {
  const out: { r: FinRecurring; date: string; paid: boolean }[] = []
  for (const r of recurring) {
    if (r.status !== 'active') continue
    const paid = new Set(txs.filter((t) => t.recurring_id === r.id).map((t) => t.occurrence_date))
    for (const d of occurrences(r, from, to)) out.push({ r, date: d, paid: paid.has(d) })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}
export const todayStr = () => todayISO()
export const isoToday = () => iso(new Date())
export type { FinScenario }
