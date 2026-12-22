import { useState } from 'react'
import { Download, Lightbulb, Printer } from 'lucide-react'
import { FinanceShell, useFinView, Card, Big } from '../../components/finance/FinanceShell'
import { CategoryBars, IncomeExpenseBars, LineChart } from '../../components/finance/Charts'
import { useData } from '../../store/data'
import { useFinance } from '../../store/finance'
import { byCategory, byMonth, fmtMoney, inSpace, insights, monthlyEquivalent, convert, monthsBetween, previousRange, reportLines, summarize, toCSV, addDays, addMonths, type Line } from '../../lib/finance'
import { downloadText } from './Transactions'
import { cx, todayISO } from '../../lib/utils'

export default function InsightsPage() {
  const view = useFinView()
  const { db } = useData()
  const fin = useFinance()
  const today = todayISO()
  const [mode, setMode] = useState<'month' | 'year'>('month')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [year, setYear] = useState(today.slice(0, 4))
  const range = mode === 'month' ? { start: `${month}-01`, end: addDays(addMonths(`${month}-01`, 1, 1), -1) } : { start: `${year}-01-01`, end: `${year}-12-31` }
  const prev = previousRange(range)
  const base = fin.baseFor(view.space)
  const ctx = fin.ctx(view.space)
  const missing = new Set<string>()
  const lines = reportLines(ctx, view.space, range, missing)
  const prevLines = reportLines(ctx, view.space, prev)
  const s = summarize(lines)
  const ps = summarize(prevLines)
  const catRows = byCategory(lines, fin.categories)
  const prevCat = new Map(byCategory(prevLines, fin.categories).map((c) => [c.id, c.value]))
  const cat = (id: string) => fin.categories.find((c) => c.id === id)
  const largest = lines.filter((l) => l.kind === 'expense' && l.value > 0).sort((a, b) => b.value - a.value).slice(0, 6)
  const recMonthly = db.fin_recurring
    .filter((r) => r.status === 'active' && r.kind === 'expense' && inSpace(r.visibility, r.owner_id, view.space, fin.myId))
    .reduce((a, r) => a + (convert(monthlyEquivalent(r), r.currency, base, today, db.fin_fx_rates)?.value ?? 0), 0)
  const notes = insights(lines, prevLines, fin.categories, mode === 'month' ? recMonthly : recMonthly * 12, base)
  const months = monthsBetween(range.start, range.end)
  const perMonth = byMonth(lines, months)
  const withSpend = perMonth.filter((m) => m.expenses > 0)
  const hi = withSpend.length ? withSpend.reduce((a, b) => (b.expenses > a.expenses ? b : a)) : null
  const lo = withSpend.length ? withSpend.reduce((a, b) => (b.expenses < a.expenses ? b : a)) : null
  let cum = 0
  const savingsLine = perMonth.map((m) => ({ x: m.month, y: (cum += m.net) }))
  // recurring payments actually paid in the period
  const paidRec = db.fin_recurring
    .filter((r) => inSpace(r.visibility, r.owner_id, view.space, fin.myId))
    .map((r) => {
      const paid = db.fin_transactions.filter((t) => t.recurring_id === r.id && t.date >= range.start && t.date <= range.end)
      return { r, n: paid.length, total: paid.reduce((a, t) => a + Number(t.amount), 0) }
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.total - a.total)
  // personal vs shared, each in its own base currency
  const pv = (['personal', 'shared'] as const).map((sp) => ({ sp, base: fin.baseFor(sp), s: summarize(reportLines(fin.ctx(sp), sp, range)) }))
  const mLabel = (mk: string) => new Date(`${mk}-15T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

  const exportReport = () => {
    const rows: (string | number)[][] = [['Report', mode === 'month' ? mLabel(month) : year], ['Space', view.space], ['Currency', base], [], ['Income', s.income], ['Spending', s.expenses], ['Net', s.net], ['Savings rate', s.savingsRate != null ? `${Math.round(s.savingsRate * 100)}%` : ''], [], ['Category', 'Spent', 'Previous period']]
    for (const c of catRows) rows.push([cat(c.id)?.name ?? 'Uncategorised', c.value, prevCat.get(c.id) ?? 0])
    if (mode === 'year') {
      rows.push([], ['Month', 'Income', 'Spending', 'Net'])
      for (const m of perMonth) rows.push([m.month, m.income, m.expenses, m.net])
    }
    downloadText(`ours-report-${view.space}-${mode === 'month' ? month : year}.csv`, toCSV(rows))
  }

  return (
    <FinanceShell title="Insights" view={view} noRange actions={
      <>
        <button className="chip min-h-[40px]" onClick={exportReport}><Download size={14} /> CSV</button>
        <button className="chip min-h-[40px]" onClick={() => window.print()}><Printer size={14} /> Print / PDF</button>
      </>
    }>
      <div className="fin-report">
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <div className="inline-flex rounded-full border border-line bg-card p-0.5" role="radiogroup" aria-label="Report">
          {(['month', 'year'] as const).map((m) => <button key={m} role="radio" aria-checked={mode === m} className={cx('min-h-[34px] rounded-full px-3 text-[13px] font-medium', mode === m ? 'bg-ink text-card' : 'text-ink-soft')} onClick={() => setMode(m)}>{m === 'month' ? 'Monthly' : 'Yearly'}</button>)}
        </div>
        {mode === 'month' ? <input type="month" className="field w-auto py-1.5" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Month" /> : (
          <select className="field w-auto py-1.5" value={year} onChange={(e) => setYear(e.target.value)} aria-label="Year">{Array.from({ length: 6 }, (_, i) => String(Number(today.slice(0, 4)) - i)).map((y) => <option key={y}>{y}</option>)}</select>
        )}
      </div>
      <h2 className="mb-3 hidden font-serif text-2xl print:block">{mode === 'month' ? mLabel(month) : year} · {view.space} · {base}</h2>
      {missing.size > 0 && <p className="mb-3 text-sm text-[#b06f22]">Left out for lack of an exchange rate: {[...missing].join(', ')}.</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Big label="Income" value={fmtMoney(s.income, base)} sub={`previous ${fmtMoney(ps.income, base)}`} />
        <Big label="Spending" value={fmtMoney(s.expenses, base)} sub={`previous ${fmtMoney(ps.expenses, base)}`} />
        <Big label="Net saved" value={fmtMoney(s.net, base, { sign: true })} tone={s.net > 0 ? 'good' : s.net < 0 ? 'bad' : undefined} sub={`previous ${fmtMoney(ps.net, base, { sign: true })}`} />
        <Big label="Savings rate" value={s.savingsRate != null ? `${Math.round(s.savingsRate * 100)}%` : '—'} sub={ps.savingsRate != null ? `previous ${Math.round(ps.savingsRate * 100)}%` : undefined} />
      </div>

      <Card title="Observations" className="mt-4">
        {notes.length ? (
          <ul className="space-y-2">{notes.map((n, i) => <li key={i} className="flex gap-2 text-sm"><Lightbulb size={15} className="mt-0.5 shrink-0 text-accent" /><span>{n.text} <span className="text-xs text-ink-soft">{n.detail}</span></span></li>)}</ul>
        ) : <p className="text-sm text-ink-soft">Not enough records yet to say anything reliable — observations appear once there are at least a few movements in this period and the previous one.</p>}
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Where the money went">
          {catRows.length ? <CategoryBars currency={base} total={s.expenses} rows={catRows.map((c) => ({ id: c.id, name: cat(c.id)?.name ?? 'Uncategorised', color: cat(c.id)?.color ?? '#7c8aa5', value: c.value, prev: prevCat.get(c.id) }))} /> : <p className="text-sm text-ink-soft">No spending.</p>}
        </Card>
        <Card title="Largest expenses">
          {largest.length ? (
            <ul className="divide-y divide-line text-sm">
              {largest.map((l: Line, i) => <li key={i} className="flex gap-2 py-1.5"><span className="w-[5.5rem] shrink-0 whitespace-nowrap tabular-nums text-ink-soft">{l.date}</span><span className="min-w-0 flex-1 truncate">{l.title}{l.source === 'split_share' || l.partial ? ' (your share)' : ''}</span><span className="tabular-nums">{fmtMoney(l.value, base)}</span></li>)}
            </ul>
          ) : <p className="text-sm text-ink-soft">None.</p>}
        </Card>
      </div>

      {mode === 'year' && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card title="Month by month"><IncomeExpenseBars data={perMonth} currency={base} /></Card>
          <Card title="Saved through the year">
            <LineChart points={savingsLine} currency={base} label="Income − spending, added up" xLabel={(m) => new Date(`${m}-15T12:00:00`).toLocaleDateString(undefined, { month: 'short' })} />
            {hi && lo && hi.month !== lo.month && <p className="mt-2 text-xs text-ink-soft">Highest spending: {mLabel(hi.month)} ({fmtMoney(hi.expenses, base)}). Lowest: {mLabel(lo.month)} ({fmtMoney(lo.expenses, base)}).</p>}
          </Card>
          <Card title="Recurring payments this year" className="lg:col-span-2">
            {paidRec.length ? (
              <ul className="divide-y divide-line text-sm">{paidRec.map(({ r, n, total }) => <li key={r.id} className="flex gap-2 py-1.5"><span className="flex-1">{r.name}</span><span className="text-ink-soft">{n}×</span><span className="w-28 text-right tabular-nums">{fmtMoney(total, r.currency)}</span></li>)}</ul>
            ) : <p className="text-sm text-ink-soft">No recurring payments marked as paid this year.</p>}
          </Card>
        </div>
      )}

      <Card title="Personal and shared side by side" className="mt-4">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-ink-soft"><tr><th className="py-1"></th><th className="py-1 text-right">Income</th><th className="py-1 text-right">Spending</th><th className="py-1 text-right">Net</th></tr></thead>
          <tbody>
            {pv.map((x) => <tr key={x.sp} className="border-t border-line"><td className="py-1.5">{x.sp === 'personal' ? 'Your personal' : 'Shared'}</td><td className="py-1.5 text-right tabular-nums">{fmtMoney(x.s.income, x.base)}</td><td className="py-1.5 text-right tabular-nums">{fmtMoney(x.s.expenses, x.base)}</td><td className="py-1.5 text-right tabular-nums">{fmtMoney(x.s.net, x.base, { sign: true })}</td></tr>)}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-ink-soft">Your personal money and the shared money — never the other person’s personal finances. Each in its own base currency.</p>
      </Card>
      </div>
    </FinanceShell>
  )
}
