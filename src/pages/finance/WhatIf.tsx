import { useMemo, useState } from 'react'
import { FlaskConical, Lock, Plus, Save, Trash2, Users2, X, Wand2 } from 'lucide-react'
import { FinanceShell, Card, Big } from '../../components/finance/FinanceShell'
import { LineChart, MultiLine } from '../../components/finance/Charts'
import { useConfirm } from '../../components/ui'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { useFinance, useFinanceActions } from '../../store/finance'
import { simulate, DEFAULT_SCENARIO, fmtMoney, reportLines, summarize, addMonths, addDays, accountBalance, convert, CURRENCIES, type ScenarioParams } from '../../lib/finance'
import type { FinScenario } from '../../lib/types'
import { cx, todayISO } from '../../lib/utils'

type ListKey = 'incomeChanges' | 'expenseChanges' | 'oneOffs'
const LISTS: { k: ListKey; l: string; hint: string }[] = [
  { k: 'incomeChanges', l: 'Income changes', hint: 'from month N on, e.g. +600 a raise, −2000 one of us stops working' },
  { k: 'expenseChanges', l: 'Fixed-cost changes', hint: 'from month N on, e.g. +150 rent goes up, −40 cancel subscriptions' },
  { k: 'oneOffs', l: 'One-off costs', hint: 'in month N only, paid from savings, e.g. 2000 holiday' },
]

export default function WhatIfPage() {
  const { db } = useData()
  const fin = useFinance()
  const act = useFinanceActions()
  const toast = useToast()
  const confirm = useConfirm()
  const today = todayISO()
  const [p, setP] = useState<ScenarioParams>({ ...DEFAULT_SCENARIO, currency: fin.basePersonal })
  const [name, setName] = useState('')
  const [vis, setVis] = useState<'personal' | 'shared'>('personal')
  const [loaded, setLoaded] = useState<FinScenario | null>(null)
  const [compare, setCompare] = useState<string[]>([])
  const res = useMemo(() => simulate(p), [p])
  const last = res.at(-1)!
  const totIncome = res.reduce((a, m) => a + m.income, 0)
  const totExp = res.reduce((a, m) => a + m.expenses + m.oneOff, 0)
  const saved = db.fin_scenarios.filter((s) => s.visibility === 'shared' || s.owner_id === fin.myId).sort((a, b) => a.name.localeCompare(b.name))
  const set = <K extends keyof ScenarioParams>(k: K, v: ScenarioParams[K]) => setP((x) => ({ ...x, [k]: v }))
  const n = (s: string) => Number(String(s).replace(',', '.')) || 0

  // starting point from real records: averages of the last 3 full months (clearly labelled)
  const fromReal = (space: 'personal' | 'shared' | 'combined') => {
    const end = addDays(`${today.slice(0, 7)}-01`, -1)
    const start = addMonths(`${today.slice(0, 7)}-01`, -3, 1)
    const s = summarize(reportLines(fin.ctx(space), space, { start, end }))
    const base = fin.baseFor(space)
    let savings = 0
    for (const a of fin.accountsIn(space).filter((x) => x.kind === 'savings' && !x.archived)) savings += convert(accountBalance(a, db.fin_transactions), a.currency, base, today, db.fin_fx_rates)?.value ?? 0
    setP((x) => ({ ...x, currency: base, startSavings: Math.round(savings), monthlyIncome: Math.round(s.income / 3), fixedExpenses: 0, variableExpenses: Math.round(s.expenses / 3) }))
    toast.show(`Filled from your ${space} records (${start} – ${end}, monthly averages). Adjust anything.`)
  }

  const saveScenario = async () => {
    if (!name.trim()) return
    if (loaded && loaded.name === name.trim()) await act.update('fin_scenarios', loaded.id, { params: p as any })
    else {
      const s = await act.insert('fin_scenarios', { name: name.trim(), params: p as any, visibility: vis, owner_id: fin.myId } as Partial<FinScenario>)
      if (s) setLoaded(s)
    }
    toast.show('Scenario saved')
  }
  const cmp = compare.map((id) => saved.find((s) => s.id === id)).filter(Boolean) as FinScenario[]
  const cmpRes = cmp.map((s) => ({ s, params: { ...DEFAULT_SCENARIO, ...(s.params as any) } as ScenarioParams })).map((x) => ({ ...x, sim: simulate(x.params) }))
  const sameCur = new Set(cmpRes.map((x) => x.params.currency)).size <= 1
  const numField = (label: string, k: keyof ScenarioParams, hint?: string) => (
    <label className="text-xs text-ink-soft">{label}
      <input className="field mt-1 tabular-nums" inputMode="decimal" value={String(p[k] ?? 0)} onChange={(e) => set(k, n(e.target.value) as any)} aria-label={label} />
      {hint && <span className="mt-0.5 block text-[10.5px]">{hint}</span>}
    </label>
  )
  return (
    <FinanceShell title="What If">
      <p className="mb-4 flex items-center gap-2 rounded-md border border-dashed border-accent/50 bg-accent/5 px-3 py-2 text-sm"><FlaskConical size={16} className="text-accent" /> Hypothetical — nothing here creates movements or changes your real balances.</p>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="space-y-4">
          <Card title="Assumptions" action={
            <div className="flex gap-1">
              <button className="chip min-h-[30px] text-[12px]" onClick={() => fromReal('personal')}><Wand2 size={11} /> From my records</button>
              <button className="chip min-h-[30px] text-[12px]" onClick={() => fromReal('shared')}><Wand2 size={11} /> Shared</button>
            </div>
          }>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-ink-soft">Currency<select className="field mt-1" value={p.currency} onChange={(e) => set('currency', e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="text-xs text-ink-soft">Months: {p.months}<input type="range" min={3} max={60} step={1} className="mt-3 w-full accent-[rgb(var(--accent))]" value={p.months} onChange={(e) => set('months', Number(e.target.value))} aria-label="Months" /></label>
              {numField('Savings today', 'startSavings')}
              {numField('Income per month', 'monthlyIncome')}
              {numField('Fixed costs per month', 'fixedExpenses', 'rent, bills, subscriptions')}
              {numField('Other spending per month', 'variableExpenses', 'food, going out…')}
              {numField('Put into savings per month', 'monthlySaving')}
              {numField('Growth % per year (optional)', 'annualGrowthPct', '0 = none assumed; nothing is guaranteed')}
            </div>
          </Card>
          {LISTS.map(({ k, l, hint }) => (
            <Card key={k} title={l} action={<button className="chip min-h-[30px]" onClick={() => set(k, [...p[k], { month: 1, amount: 0, label: '' }])}><Plus size={12} /> Add</button>}>
              <p className="mb-2 text-[11px] text-ink-soft">{hint}</p>
              {p[k].length === 0 ? <p className="text-xs text-ink-soft">None.</p> : (
                <ul className="space-y-1.5">
                  {p[k].map((c, i) => (
                    <li key={i} className="flex items-center gap-1.5">
                      <input className="field w-16 py-1.5" inputMode="numeric" value={c.month} aria-label="Month" onChange={(e) => set(k, p[k].map((x, j) => (j === i ? { ...x, month: Math.max(1, Math.round(n(e.target.value))) } : x)))} />
                      <input className="field w-24 py-1.5" inputMode="decimal" value={c.amount} aria-label="Amount" onChange={(e) => set(k, p[k].map((x, j) => (j === i ? { ...x, amount: n(e.target.value) } : x)))} />
                      <input className="field flex-1 py-1.5" value={c.label ?? ''} placeholder="what" aria-label="Label" onChange={(e) => set(k, p[k].map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                      <button className="btn-icon h-8 w-8" aria-label="Remove" onClick={() => set(k, p[k].filter((_, j) => j !== i))}><X size={13} /></button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Big label={`Savings after ${p.months} months`} value={fmtMoney(last.savings, p.currency)} tone={last.savings < 0 ? 'bad' : undefined} sub={`from ${fmtMoney(p.startSavings, p.currency)}`} />
            <Big label="Left over each month" value={fmtMoney(res[0].leftover, p.currency, { sign: true })} tone={res[0].leftover < 0 ? 'bad' : 'good'} sub={`after spending and saving · total ${fmtMoney(last.cumulativeLeftover, p.currency, { sign: true })}`} />
            <Big label="Total income" value={fmtMoney(totIncome, p.currency)} />
            <Big label="Total spending" value={fmtMoney(totExp, p.currency)} sub="including one-off costs" />
          </div>
          <Card title="Projected savings">
            <LineChart points={[{ x: '0', y: p.startSavings }, ...res.map((m) => ({ x: String(m.month), y: m.savings }))]} second={[{ x: '0', y: 0 }, ...res.map((m) => ({ x: String(m.month), y: m.cumulativeLeftover }))]} secondLabel="Left over, added up" currency={p.currency} label="Savings" xLabel={(x) => (x === '0' ? 'now' : `m${x}`)} />
            <p className="mt-2 text-xs text-ink-soft">How it’s worked out, each month: income − fixed costs − other spending − what you put into savings = left over. Savings grow by what you put in{p.annualGrowthPct ? ` plus ${p.annualGrowthPct}% a year (your assumption, applied monthly)` : ' (no growth assumed)'}, minus one-off costs.</p>
            {res.some((m) => m.leftover < 0) && <p className="mt-1 text-xs text-[#b8452f]">In some months spending plus saving is more than income — the “left over” goes negative.</p>}
          </Card>
          <Card title="Save this scenario">
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-[160px] flex-1 text-xs text-ink-soft">Name<input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Save 500 a month" /></label>
              {!loaded && (['personal', 'shared'] as const).map((v) => <button key={v} aria-pressed={vis === v} className={cx('chip min-h-[40px]', vis === v && 'chip-on')} onClick={() => setVis(v)}>{v === 'personal' ? <><Lock size={12} /> Just me</> : <><Users2 size={12} /> Both</>}</button>)}
              <button className="btn-primary min-h-[40px]" disabled={!name.trim()} onClick={saveScenario}><Save size={14} /> {loaded && loaded.name === name.trim() ? 'Update' : 'Save'}</button>
            </div>
          </Card>
          {saved.length > 0 && (
            <Card title="Saved scenarios — tick up to 3 to compare">
              <ul className="space-y-1">
                {saved.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" aria-label={`Compare ${s.name}`} checked={compare.includes(s.id)} disabled={!compare.includes(s.id) && compare.length >= 3} onChange={(e) => setCompare(e.target.checked ? [...compare, s.id] : compare.filter((x) => x !== s.id))} />
                    <button className="flex-1 text-left hover:underline" onClick={() => (setP({ ...DEFAULT_SCENARIO, ...(s.params as any) }), setName(s.name), setLoaded(s))}>{s.name}</button>
                    {s.visibility === 'personal' ? <Lock size={11} className="text-ink-soft" /> : <Users2 size={11} className="text-accent" />}
                    <button className="btn-icon h-8 w-8" aria-label={`Delete ${s.name}`} onClick={async () => { if (await confirm({ title: `Delete “${s.name}”?`, confirm: 'Delete', danger: true })) act.removeSilently('fin_scenarios', [s.id]) }}><Trash2 size={13} /></button>
                  </li>
                ))}
              </ul>
              {cmpRes.length >= 2 && (
                <div className="mt-4">
                  {sameCur ? (
                    <>
                      <MultiLine label="Scenarios compared" currency={cmpRes[0].params.currency} series={cmpRes.map((x) => ({ name: x.s.name, points: [x.params.startSavings, ...x.sim.map((m) => m.savings)] }))} />
                      <table className="mt-3 w-full text-[13px]">
                        <thead className="text-left text-ink-soft"><tr><th className="py-1">Scenario</th><th className="py-1 text-right">Final savings</th><th className="py-1 text-right">vs first</th><th className="py-1 text-right">Months</th></tr></thead>
                        <tbody>{cmpRes.map((x) => <tr key={x.s.id} className="border-t border-line"><td className="py-1">{x.s.name}</td><td className="py-1 text-right tabular-nums">{fmtMoney(x.sim.at(-1)!.savings, x.params.currency)}</td><td className="py-1 text-right tabular-nums">{fmtMoney(x.sim.at(-1)!.savings - cmpRes[0].sim.at(-1)!.savings, x.params.currency, { sign: true })}</td><td className="py-1 text-right">{x.params.months}</td></tr>)}</tbody>
                      </table>
                    </>
                  ) : <p className="text-sm text-ink-soft">These scenarios use different currencies, so they aren’t drawn on one chart.</p>}
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
      <p className="mt-4 text-xs text-ink-soft">A simple model with your own assumptions — not financial advice.</p>
    </FinanceShell>
  )
}
