import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CalendarClock } from 'lucide-react'
import { FinanceShell, useFinView, Card, Big, SpaceBadge } from '../../components/finance/FinanceShell'
import { IncomeExpenseBars, LineChart, CategoryBars, Meter } from '../../components/finance/Charts'
import { EmptyState } from '../../components/ui'
import { useData } from '../../store/data'
import { useFinance, upcoming } from '../../store/finance'
import { accountBalance, addDays, addMonths, budgetStatus, byCategory, byMonth, convert, fmtMoney, goalProgress, inSpace, monthsBetween, previousRange, reportLines, summarize } from '../../lib/finance'
import { todayISO } from '../../lib/utils'

export default function OverviewPage() {
  const view = useFinView()
  const { db } = useData()
  const fin = useFinance()
  const today = todayISO()
  const base = fin.baseFor(view.space)
  const ctx = fin.ctx(view.space)
  const missing = new Set<string>()
  const lines = reportLines(ctx, view.space, view.range, missing)
  const prevLines = reportLines(ctx, view.space, previousRange(view.range))
  const s = summarize(lines)
  const ps = summarize(prevLines)
  const cats = byCategory(lines, fin.categories)
  const prevCats = new Map(byCategory(prevLines, fin.categories).map((c) => [c.id, c.value]))
  const catName = (id: string) => fin.categories.find((c) => c.id === id)
  const months = monthsBetween(addMonths(`${view.range.end.slice(0, 7)}-01`, -5, 1), view.range.end)
  const sixLines = reportLines(ctx, view.space, { start: `${months[0]}-01`, end: view.range.end })
  const perMonth = byMonth(sixLines, months)
  let cum = 0
  const cumulative = perMonth.map((m) => ({ x: m.month, y: (cum += m.net) }))

  const accounts = fin.accountsIn(view.space).filter((a) => !a.archived)
  const savingsAccounts = accounts.filter((a) => a.kind === 'savings')
  const savingsTotal = savingsAccounts.reduce(
    (n, a) => {
      const c = convert(accountBalance(a, db.fin_transactions), a.currency, base, today, db.fin_fx_rates)
      if (!c) n.missing = true
      return { v: n.v + (c?.value ?? 0), missing: n.missing, approx: n.approx || !!c?.approx }
    },
    { v: 0, missing: false, approx: false },
  )
  const budgets = db.fin_budgets.filter((b) => !b.archived && inSpace(b.visibility, b.owner_id, view.space, fin.myId))
  const bstats = budgets.map((b) => ({ b, st: budgetStatus(b, db.fin_budget_amounts, fin.ctx(b.visibility), fin.categories, today) })).filter((x) => x.st).sort((a, b) => b.st!.pct - a.st!.pct)
  const rec = db.fin_recurring.filter((r) => inSpace(r.visibility, r.owner_id, view.space, fin.myId))
  const soon = useMemo(() => upcoming(rec, db.fin_transactions, addDays(today, -14), addDays(today, 21)).filter((u) => !u.paid), [rec, db.fin_transactions, today])
  const goals = db.fin_goals.filter((g) => g.status === 'active' && inSpace(g.visibility, g.owner_id, view.space, fin.myId))

  const pctChange = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null)
  const ch = pctChange(s.expenses, ps.expenses)
  const empty = !db.fin_transactions.some((t) => inSpace(t.visibility, t.owner_id, view.space, fin.myId)) && !db.fin_splits.length

  return (
    <FinanceShell title="Overview" view={view}>
      {missing.size > 0 && (
        <p className="mb-4 flex items-center gap-2 rounded-md border border-[#d08a3c]/50 bg-[#d08a3c]/10 px-3 py-2 text-sm"><AlertTriangle size={15} /> Some movements aren’t in {base} and there’s no exchange rate yet ({[...missing].join(', ')}). They’re left out of the totals — add a rate in settings.</p>
      )}
      {empty ? (
        <EmptyState title="Nothing here yet" body={view.space === 'shared' ? 'Add a shared account (e.g. your joint account) in Accounts, then the + button records a shared expense.' : 'Start with an account in Accounts, then use the + button to add a movement in seconds.'} action={<Link className="btn-primary" to="/finances/accounts">Accounts</Link>} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Big label="Income" value={fmtMoney(s.income, base)} sub={ps.income ? `previous period ${fmtMoney(ps.income, base)}` : undefined} />
            <Big label="Spending" value={fmtMoney(s.expenses, base)} sub={ch != null ? `${ch > 0 ? '+' : ''}${ch}% vs previous period` : undefined} />
            <Big label="Net" value={fmtMoney(s.net, base, { sign: true })} tone={s.net > 0 ? 'good' : s.net < 0 ? 'bad' : undefined} sub={s.savingsRate != null ? `savings rate ${Math.round(s.savingsRate * 100)}%` : 'no income in this period'} />
            <Big label="In savings accounts" value={savingsAccounts.length ? `${savingsTotal.approx ? '≈ ' : ''}${fmtMoney(savingsTotal.v, base)}` : '—'} sub={savingsAccounts.length ? `${savingsAccounts.length} account${savingsAccounts.length > 1 ? 's' : ''}${savingsTotal.missing ? ' · some need a rate' : ''}` : 'mark an account as “savings”'} />
          </div>
          {s.approx && <p className="mt-2 text-xs text-ink-soft">Includes amounts converted to {base} with saved exchange rates (approx.).</p>}

          <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Card title="Income and spending, last 6 months">
              <IncomeExpenseBars data={perMonth} currency={base} />
            </Card>
            <Card title="Spending by category" action={<Link className="text-xs text-ink-soft underline" to="/finances/insights">Details</Link>}>
              {cats.length ? (
                <CategoryBars currency={base} total={s.expenses} rows={cats.slice(0, 6).map((c) => ({ id: c.id, name: catName(c.id)?.name ?? 'Uncategorised', color: catName(c.id)?.color ?? '#7c8aa5', value: c.value, prev: prevCats.get(c.id) }))} />
              ) : <p className="text-sm text-ink-soft">No spending in this period.</p>}
            </Card>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card title="Saved each month, added up" className="lg:col-span-2">
              <LineChart points={cumulative} currency={base} label="Income − spending, cumulative" xLabel={(m) => new Date(`${m}-15T12:00:00`).toLocaleDateString(undefined, { month: 'short' })} />
              <p className="mt-1 text-xs text-ink-soft">What came in minus what went out, month by month (transfers and settlements don’t count).</p>
            </Card>
            <Card title="Coming up" action={<Link className="text-xs text-ink-soft underline" to="/finances/recurring">All</Link>}>
              {soon.length ? (
                <ul className="space-y-1.5 text-sm">
                  {soon.slice(0, 7).map((u) => (
                    <li key={u.r.id + u.date} className="flex items-center gap-2">
                      <CalendarClock size={14} className={u.date < today ? 'text-[#b8452f]' : 'text-ink-soft'} />
                      <span className="min-w-0 flex-1 truncate">{u.r.name} <SpaceBadge vis={u.r.visibility} /></span>
                      <span className="shrink-0 text-xs text-ink-soft">{u.date < today ? 'overdue · ' : ''}{new Date(u.date + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                      <span className="shrink-0 tabular-nums">{fmtMoney(Number(u.r.amount), u.r.currency)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-ink-soft">No unpaid scheduled payments in the next 3 weeks.</p>}
              <p className="mt-2 text-[11px] text-ink-soft">Scheduled, not paid: mark them as paid in Recurring.</p>
            </Card>
          </div>

          {(bstats.length > 0 || goals.length > 0) && (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {bstats.length > 0 && (
                <Card title="Budgets this period" action={<Link className="text-xs text-ink-soft underline" to="/finances/budgets">All</Link>}>
                  <ul className="space-y-3">
                    {bstats.slice(0, 4).map(({ b, st }) => (
                      <li key={b.id}>
                        <div className="mb-1 flex justify-between gap-2 text-sm"><span>{b.name} <SpaceBadge vis={b.visibility} /></span><span className="tabular-nums">{fmtMoney(st!.spent, b.currency)} / {fmtMoney(st!.amount, b.currency)}</span></div>
                        <Meter pct={st!.pct} label={`${b.name} used`} />
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              {goals.length > 0 && (
                <Card title="Savings goals" action={<Link className="text-xs text-ink-soft underline" to="/finances/savings">All</Link>}>
                  <ul className="space-y-3">
                    {goals.slice(0, 4).map((g) => {
                      const p = goalProgress(g, db.fin_goal_entries, today)
                      return (
                        <li key={g.id}>
                          <div className="mb-1 flex justify-between gap-2 text-sm"><span>{g.name} <SpaceBadge vis={g.visibility} /></span><span className="tabular-nums">{fmtMoney(p.saved, g.currency)} / {fmtMoney(p.target, g.currency)}</span></div>
                          <Meter pct={p.pct} label={`${g.name} progress`} good />
                        </li>
                      )
                    })}
                  </ul>
                </Card>
              )}
            </div>
          )}
        </>
      )}
    </FinanceShell>
  )
}
