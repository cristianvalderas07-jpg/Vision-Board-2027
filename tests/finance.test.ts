import { describe, it, expect } from 'vitest'
import {
  accountBalance, reportLines, summarize, byCategory, budgetStatus, budgetPeriod, budgetHistory, goalProgress, occurrences, monthlyEquivalent, dueList, nextDue,
  balances, splitShares, simulate, DEFAULT_SCENARIO, findRate, convert, txIn, parseCSV, parseAmount, parseDate, isDuplicate, toCSV, presetRange, previousRange, guessMapping, insights,
} from '../src/lib/finance'
import type { FinAccount, FinBudget, FinCategory, FinFxRate, FinGoal, FinGoalEntry, FinRecurring, FinSettlement, FinSplit, FinTransaction } from '../src/lib/types'

const T = '2027-01-01T00:00:00Z'
const C = 'cristian', P = 'paige'
let n = 0
const id = () => `id${++n}`
const acc = (x: Partial<FinAccount> = {}): FinAccount => ({ id: id(), visibility: 'personal', owner_id: C, name: 'Bank', kind: 'current', currency: 'EUR', initial_balance: 1000, opening_date: null, institution: null, notes: null, color: null, position: 0, archived: false, created_by: C, updated_by: null, created_at: T, updated_at: T, ...x })
const tx = (x: Partial<FinTransaction>): FinTransaction => ({
  id: id(), visibility: 'personal', owner_id: C, kind: 'expense', direction: 'out', title: 'x', amount: 10, currency: 'EUR', date: '2027-03-10', account_id: 'a', category_id: null, notes: null, receipt_path: null,
  original_amount: null, original_currency: null, fx_rate: null, fx_base: null, fx_date: null, fx_source: null, transfer_id: null, counterparty_label: null, refund_of: null, budget_id: null, goal_id: null,
  recurring_id: null, occurrence_date: null, shopping_list_id: null, place_id: null, event_id: null, import_id: null, created_by: C, updated_by: null, created_at: T, updated_at: T, ...x,
})
const cat = (name: string, x: Partial<FinCategory> = {}): FinCategory => ({ id: name, visibility: 'shared', owner_id: null, kind: 'expense', name, parent_id: null, color: '#000000', icon: null, position: 0, archived: false, created_by: null, updated_by: null, created_at: T, updated_at: T, ...x })
const split = (x: Partial<FinSplit>): FinSplit => ({ id: id(), title: 'Dinner', date: '2027-03-07', total: 100, currency: 'EUR', category_id: 'Restaurants', paid_by: C, other_user: P, payer_share: 60, other_share: 40, method: 'amount', payer_percent: null, transaction_id: null, notes: null, created_by: C, updated_by: null, created_at: T, updated_at: T, ...x })
const settle = (x: Partial<FinSettlement>): FinSettlement => ({ id: id(), from_user: P, to_user: C, amount: 40, currency: 'EUR', date: '2027-03-09', notes: null, from_tx: null, to_tx: null, created_by: P, updated_by: null, created_at: T, updated_at: T, ...x })
const rate = (date: string, base: string, quote: string, r: number, source: 'frankfurter' | 'manual' = 'frankfurter'): FinFxRate => ({ id: id(), date, base, quote, rate: r, source, created_by: null, created_at: T, updated_at: T })
const MARCH = { start: '2027-03-01', end: '2027-03-31' }

describe('account balances', () => {
  it('initial + income − expenses ± transfers + refunds ± adjustments ± settlements', () => {
    const a = acc()
    const txs = [
      tx({ account_id: a.id, kind: 'income', direction: 'in', amount: 2000 }),
      tx({ account_id: a.id, kind: 'expense', amount: 80 }),
      tx({ account_id: a.id, kind: 'refund', direction: 'in', amount: 30 }),
      tx({ account_id: a.id, kind: 'transfer', direction: 'out', amount: 500, transfer_id: 't' }),
      tx({ account_id: a.id, kind: 'adjustment', direction: 'out', amount: 2.5 }),
      tx({ account_id: a.id, kind: 'settlement', direction: 'in', amount: 40 }),
      tx({ account_id: 'other', kind: 'expense', amount: 999 }),
    ]
    expect(accountBalance(a, txs)).toBe(1000 + 2000 - 80 + 30 - 500 - 2.5 + 40)
    expect(accountBalance(a, txs, '2027-03-09')).toBe(1000)
  })
})

describe('what counts as income and spending', () => {
  const ctx = (txs: FinTransaction[], splits: FinSplit[] = [], me = C) => ({ me, txs, splits, base: 'EUR', rates: [] as FinFxRate[] })
  it('transfers, adjustments and settlements never count (no double counting)', () => {
    const txs = [
      tx({ kind: 'income', direction: 'in', amount: 3000 }),
      tx({ kind: 'expense', amount: 100, category_id: 'Groceries' }),
      tx({ kind: 'transfer', direction: 'out', amount: 500, transfer_id: 't' }),
      tx({ kind: 'transfer', direction: 'in', amount: 500, transfer_id: 't' }),
      tx({ kind: 'adjustment', direction: 'out', amount: 7 }),
      tx({ kind: 'settlement', direction: 'in', amount: 40 }),
    ]
    expect(summarize(reportLines(ctx(txs), 'personal', MARCH))).toMatchObject({ income: 3000, expenses: 100, net: 2900 })
  })
  it('a partial refund reduces the original expense in its category and is not income', () => {
    const e = tx({ amount: 80, category_id: 'Shopping' })
    const r = tx({ kind: 'refund', direction: 'in', amount: 30, refund_of: e.id, category_id: null, date: '2027-03-12' })
    const lines = reportLines(ctx([e, r]), 'personal', MARCH)
    expect(summarize(lines)).toMatchObject({ income: 0, expenses: 50 })
    expect(byCategory(lines, [cat('Shopping')])).toEqual([{ id: 'Shopping', value: 50 }])
  })
  it('spaces: personal shows only mine, shared only shared, combined both — never the other person’s personal', () => {
    const txs = [tx({ amount: 10 }), tx({ amount: 20, visibility: 'shared' }), tx({ amount: 40, owner_id: P })]
    expect(summarize(reportLines(ctx(txs), 'personal', MARCH)).expenses).toBe(10)
    expect(summarize(reportLines(ctx(txs), 'shared', MARCH)).expenses).toBe(20)
    expect(summarize(reportLines(ctx(txs), 'combined', MARCH)).expenses).toBe(30)
  })
  it('decision 1 — split paid by Cristian’s card: he counts his 60, Paige counts her 40; settling adds nothing', () => {
    const dinner = tx({ amount: 100, category_id: 'Restaurants', date: '2027-03-07' })
    const s = split({ transaction_id: dinner.id })
    const paid = tx({ owner_id: P, kind: 'settlement', direction: 'out', amount: 40 })
    expect(summarize(reportLines(ctx([dinner], [s]), 'personal', MARCH)).expenses).toBe(60)
    expect(summarize(reportLines(ctx([paid], [s], P), 'personal', MARCH)).expenses).toBe(40)
    // a refund of that dinner is shared the same way
    const ref = tx({ kind: 'refund', direction: 'in', amount: 10, refund_of: dinner.id })
    expect(summarize(reportLines(ctx([dinner, ref], [s]), 'personal', MARCH)).expenses).toBe(54)
  })
  it('a split of a shared-account expense is counted once, in full, in the shared space', () => {
    const rent = tx({ visibility: 'shared', amount: 1200 })
    const s = split({ transaction_id: rent.id, total: 1200, payer_share: 600, other_share: 600 })
    expect(summarize(reportLines(ctx([rent], [s], P), 'personal', MARCH)).expenses).toBe(0)
    expect(summarize(reportLines(ctx([rent], [s], P), 'shared', MARCH)).expenses).toBe(1200)
  })
  it('a split recorded without a movement still counts each share once', () => {
    const s = split({})
    expect(summarize(reportLines(ctx([], [s], C), 'personal', MARCH)).expenses).toBe(60)
    expect(summarize(reportLines(ctx([], [s], P), 'personal', MARCH)).expenses).toBe(40)
  })
})

describe('currencies', () => {
  const rates = [rate('2027-03-01', 'EUR', 'AUD', 1.6), rate('2027-03-05', 'EUR', 'AUD', 1.65), rate('2027-03-05', 'EUR', 'AUD', 1.7, 'manual'), rate('2027-03-01', 'EUR', 'GBP', 0.85)]
  it('uses the rate on the day or the closest earlier one; manual wins; never a future rate', () => {
    expect(findRate('EUR', 'AUD', '2027-03-03', rates)!.rate).toBe(1.6)
    expect(findRate('EUR', 'AUD', '2027-03-06', rates)).toMatchObject({ rate: 1.7, source: 'manual' })
    expect(findRate('EUR', 'AUD', '2027-02-28', rates)).toBeNull()
  })
  it('inverse and cross rates via EUR', () => {
    expect(convert(160, 'AUD', 'EUR', '2027-03-02', rates)!.value).toBe(100)
    expect(convert(85, 'GBP', 'AUD', '2027-03-02', rates)!.value).toBe(160)
  })
  it('never adds different currencies without converting; reports what is missing', () => {
    const missing = new Set<string>()
    const lines = reportLines({ me: C, txs: [tx({ amount: 10 }), tx({ amount: 10, currency: 'USD' })], splits: [], base: 'EUR', rates }, 'personal', MARCH, missing)
    expect(summarize(lines).expenses).toBe(10)
    expect([...missing]).toEqual(['USD→EUR'])
  })
  it('a movement keeps its frozen rate even if the table changes', () => {
    const t = tx({ amount: 100, currency: 'EUR', fx_rate: 1.5, fx_base: 'AUD', fx_date: '2027-03-01', fx_source: 'manual' })
    expect(txIn(t, 'AUD', rates)).toMatchObject({ value: 150, rate: 1.5, approx: true })
    expect(txIn(t, 'EUR', rates)).toMatchObject({ value: 100, approx: false })
  })
})

describe('budgets', () => {
  const b: FinBudget = { id: 'b', visibility: 'personal', owner_id: C, name: 'Eating out', amount: 200, currency: 'EUR', period: 'month', start_date: '2027-01-01', end_date: null, category_ids: ['Restaurants'], thresholds: [50, 75, 90, 100], description: null, archived: false, created_by: C, updated_by: null, created_at: T, updated_at: T }
  const cats = [cat('Restaurants'), cat('Cafés', { parent_id: 'Restaurants' }), cat('Groceries')]
  const txs = [
    tx({ amount: 90, category_id: 'Restaurants', date: '2027-03-02' }),
    tx({ amount: 30, category_id: 'Cafés', date: '2027-03-05' }),        // sub-category counts
    tx({ amount: 500, category_id: 'Groceries', date: '2027-03-05' }),   // other category doesn't
    tx({ kind: 'income', direction: 'in', amount: 999, category_id: 'Restaurants', date: '2027-03-05' }), // income never
    tx({ kind: 'transfer', direction: 'out', amount: 300, transfer_id: 'x', category_id: 'Restaurants', date: '2027-03-05' }),
    tx({ amount: 150, category_id: 'Restaurants', date: '2027-02-10' }),
  ]
  const ctx = { me: C, txs, splits: [], base: 'EUR', rates: [] }
  it('spent, remaining, %, thresholds crossed, days left, projection', () => {
    const s = budgetStatus(b, [], ctx, cats, '2027-03-10')!
    expect(s).toMatchObject({ amount: 200, spent: 120, remaining: 80, daysLeft: 21, crossed: [50] })
    expect(s.pct).toBe(60)
    expect(s.projected).toBe(372) // 120 / 10 days × 31
  })
  it('an amount change applies from its date on; earlier periods keep theirs', () => {
    const amounts = [{ id: 'x', budget_id: 'b', effective_from: '2027-03-01', amount: 250, created_by: C, created_at: T, updated_at: T }]
    expect(budgetStatus(b, amounts, ctx, cats, '2027-03-10')!.amount).toBe(250)
    expect(budgetStatus(b, amounts, ctx, cats, '2027-02-10')!.amount).toBe(200)
    const hist = budgetHistory(b, amounts, ctx, cats, '2027-03-10', 3)
    expect(hist.map((h) => [h.period.start, h.amount, h.spent])).toEqual([['2027-01-01', 200, 0], ['2027-02-01', 200, 150]])
  })
  it('periods', () => {
    expect(budgetPeriod({ ...b, period: 'week' }, '2027-03-10')).toEqual({ start: '2027-03-08', end: '2027-03-14' })
    expect(budgetPeriod({ ...b, period: 'year' }, '2027-03-10')).toEqual({ start: '2027-01-01', end: '2027-12-31' })
    expect(budgetPeriod({ ...b, period: 'custom', start_date: '2027-06-01', end_date: '2027-06-15' }, '2027-03-10')).toEqual({ start: '2027-06-01', end: '2027-06-15' })
  })
})

describe('savings goals', () => {
  const g: FinGoal = { id: 'g', visibility: 'shared', owner_id: C, name: 'Japan', description: null, target_amount: 6000, currency: 'EUR', target_date: '2027-12-01', category: null, cover_path: null, priority: 1, status: 'active', account_id: null, objective_id: null, created_by: C, updated_by: null, created_at: T, updated_at: T }
  const e = (kind: 'contribution' | 'withdrawal', amount: number, date = '2027-02-01'): FinGoalEntry => ({ id: id(), goal_id: 'g', kind, amount, date, notes: null, transaction_id: null, created_by: C, created_at: T, updated_at: T })
  it('saved = contributions − withdrawals; monthly needed to reach the date', () => {
    const p = goalProgress(g, [e('contribution', 1500), e('contribution', 600), e('withdrawal', 100)], '2027-03-10')
    expect(p).toMatchObject({ saved: 2000, remaining: 4000, monthsLeft: 9 })
    expect(p.perMonth).toBe(444.44)
  })
})

describe('recurring payments', () => {
  const r: FinRecurring = { id: 'r', visibility: 'personal', owner_id: C, name: 'Rent', kind: 'expense', amount: 1200, currency: 'EUR', category_id: null, account_id: 'a', frequency: 'monthly', custom_every: null, custom_unit: null, start_date: '2027-01-31', end_date: null, status: 'active', is_subscription: false, notes: null, calendar_event_id: null, created_by: C, updated_by: null, created_at: T, updated_at: T }
  it('monthly on the 31st falls on the last day of short months', () => {
    expect(occurrences(r, '2027-01-01', '2027-04-30')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  })
  it('fortnightly, quarterly, custom, end date', () => {
    expect(occurrences({ ...r, frequency: 'fortnightly', start_date: '2027-03-01' }, '2027-03-01', '2027-04-01')).toEqual(['2027-03-01', '2027-03-15', '2027-03-29'])
    expect(occurrences({ ...r, frequency: 'quarterly', start_date: '2027-01-15' }, '2027-01-01', '2027-12-31')).toEqual(['2027-01-15', '2027-04-15', '2027-07-15', '2027-10-15'])
    expect(occurrences({ ...r, frequency: 'custom', custom_every: 10, custom_unit: 'day', start_date: '2027-03-01', end_date: '2027-03-25' }, '2027-03-01', '2027-12-31')).toEqual(['2027-03-01', '2027-03-11', '2027-03-21'])
  })
  it('monthly and yearly cost', () => {
    expect(monthlyEquivalent({ ...r, amount: 120, frequency: 'yearly' })).toBe(10)
    expect(monthlyEquivalent({ ...r, amount: 10, frequency: 'weekly' })).toBe(43.33)
  })
  it('scheduled vs paid: a due date is paid only by a movement for that date', () => {
    const paid = tx({ recurring_id: 'r', occurrence_date: '2027-02-28' })
    const d = dueList(r, [paid], '2027-02-01', '2027-03-31', '2027-03-10')
    expect(d).toEqual([{ date: '2027-02-28', paid: true, tx_id: paid.id, overdue: false }, { date: '2027-03-31', paid: false, tx_id: undefined, overdue: false }])
    // an unpaid date in the last 45 days is overdue and comes first
    expect(nextDue(r, [paid], '2027-03-10')).toMatchObject({ date: '2027-01-31', overdue: true })
    expect(nextDue(r, [paid, tx({ recurring_id: 'r', occurrence_date: '2027-01-31' })], '2027-03-10')).toMatchObject({ date: '2027-03-31', overdue: false })
    expect(nextDue({ ...r, status: 'paused' }, [], '2027-03-10')).toBeNull()
  })
})

describe('splits and settlements', () => {
  it('50/50 gives an odd cent to the payer; % and fixed amounts', () => {
    expect(splitShares(100.01, 'equal')).toEqual({ payer: 50.01, other: 50 })
    expect(splitShares(100, 'percent', 60)).toEqual({ payer: 60, other: 40 })
    expect(splitShares(100, 'amount', 70)).toEqual({ payer: 70, other: 30 })
  })
  it('balance: what Paige owes, after Cristian also owes some, and after settling — oldest debts settle first', () => {
    const s1 = split({ date: '2027-03-01', other_share: 40, payer_share: 60 })
    const s2 = split({ date: '2027-03-05', other_share: 25, payer_share: 25, total: 50 })
    const s3 = split({ date: '2027-03-06', paid_by: P, other_user: C, total: 20, payer_share: 10, other_share: 10 })
    let b = balances(C, P, [s1, s2, s3], [])[0]
    expect(b).toMatchObject({ currency: 'EUR', net: 55, owedToA: 65, owedToB: 10 })
    expect(b.debts.filter((d) => !d.settled).map((d) => d.split.id)).toEqual([s1.id, s2.id])
    b = balances(C, P, [s1, s2, s3], [settle({ amount: 30 })])[0]
    expect(b.net).toBe(25)
    expect(b.debts.filter((d) => !d.settled).map((d) => d.split.id)).toEqual([s2.id])
    b = balances(C, P, [s1, s2, s3], [settle({ amount: 30 }), settle({ amount: 25 })])[0]
    expect(b.net).toBe(0)
    expect(b.debts.every((d) => d.settled)).toBe(true)
  })
  it('different currencies are never mixed', () => {
    const out = balances(C, P, [split({}), split({ currency: 'AUD', total: 10, payer_share: 5, other_share: 5 })], [])
    expect(out.map((x) => [x.currency, x.net])).toEqual([['AUD', 5], ['EUR', 40]])
  })
})

describe('what if (hypothetical)', () => {
  it('saving 500 a month for 12 months from 1,000, a 2,000 holiday in month 6, rent +100 from month 4', () => {
    const s = simulate({ ...DEFAULT_SCENARIO, months: 12, startSavings: 1000, monthlyIncome: 4000, fixedExpenses: 2000, variableExpenses: 800, monthlySaving: 500, expenseChanges: [{ month: 4, amount: 100 }], oneOffs: [{ month: 6, amount: 2000 }] })
    expect(s).toHaveLength(12)
    expect(s[11].savings).toBe(1000 + 12 * 500 - 2000)
    expect(s[0].leftover).toBe(700)
    expect(s[3].leftover).toBe(600)
    expect(s[11].cumulativeLeftover).toBe(3 * 700 + 9 * 600)
  })
  it('no growth unless you set one', () => {
    expect(simulate({ ...DEFAULT_SCENARIO, months: 12, startSavings: 1000 })[11].savings).toBe(1000)
    expect(simulate({ ...DEFAULT_SCENARIO, months: 12, startSavings: 1200, annualGrowthPct: 12 })[0].growth).toBe(12)
  })
})

describe('CSV', () => {
  it('reads quotes, semicolons and Spanish decimals', () => {
    const rows = parseCSV('\uFEFFFecha;Concepto;Importe\r\n03/03/2027;"Mercadona; Sydney";-45,30\r\n04/03/2027;Nómina;2.500,00\r\n')
    expect(rows).toEqual([['Fecha', 'Concepto', 'Importe'], ['03/03/2027', 'Mercadona; Sydney', '-45,30'], ['04/03/2027', 'Nómina', '2.500,00']])
    expect(parseAmount('-45,30', 'comma')).toBe(-45.3)
    expect(parseAmount('2.500,00', 'comma')).toBe(2500)
    expect(parseAmount('$1,234.50', 'dot')).toBe(1234.5)
    expect(parseAmount('(12.00)', 'dot')).toBe(-12)
    expect(parseAmount('abc', 'dot')).toBeNull()
    expect(guessMapping(['Fecha', 'Concepto', 'Importe'])).toMatchObject({ date: 0, title: 1, amount: 2 })
  })
  it('dates in each format; impossible dates rejected', () => {
    expect(parseDate('03/04/2027', 'DMY')).toBe('2027-04-03')
    expect(parseDate('03/04/2027', 'MDY')).toBe('2027-03-04')
    expect(parseDate('2027-04-03', 'DMY')).toBe('2027-04-03')
    expect(parseDate('31/02/2027', 'DMY')).toBeNull()
  })
  it('finds possible duplicates', () => {
    const existing = [tx({ account_id: 'a', date: '2027-03-03', amount: 45.3, title: 'MERCADONA SYDNEY 123' })]
    expect(isDuplicate({ date: '2027-03-03', amount: -45.3, direction: 'out', title: 'Mercadona Sydney' }, 'a', existing)).toBeTruthy()
    expect(isDuplicate({ date: '2027-03-03', amount: -45.3, direction: 'out', title: 'Mercadona Sydney' }, 'b', existing)).toBeNull()
    expect(isDuplicate({ date: '2027-03-03', amount: -45.31, direction: 'out', title: 'Mercadona Sydney' }, 'a', existing)).toBeNull()
  })
  it('exports safely (quotes, no spreadsheet formulas)', () => {
    expect(toCSV([['a,b', '=SUM(A1)', -12.5, null]])).toBe('"a,b",\'=SUM(A1),-12.5,')
  })
})

describe('periods and insights', () => {
  it('presets and the previous period', () => {
    expect(presetRange('last_month', '2027-03-10')).toEqual({ start: '2027-02-01', end: '2027-02-28' })
    expect(previousRange({ start: '2027-03-01', end: '2027-03-31' })).toEqual({ start: '2027-02-01', end: '2027-02-28' })
    expect(previousRange({ start: '2027-03-01', end: '2027-03-10' })).toEqual({ start: '2027-02-19', end: '2027-02-28' })
  })
  it('says nothing without enough data', () => {
    expect(insights([], [], [], 0, 'EUR')).toEqual([])
  })
})
