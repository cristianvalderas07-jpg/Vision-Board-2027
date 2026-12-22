import { useMemo, useState } from 'react'
import { AlertTriangle, Archive, ArchiveRestore, Lock, Pencil, Plus, Trash2, Users2, ChefHat } from 'lucide-react'
import { FinanceShell, useFinView, Card, SpaceBadge } from '../../components/finance/FinanceShell'
import { Meter } from '../../components/finance/Charts'
import { EmptyState, Sheet, useConfirm } from '../../components/ui'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { useFinance, useFinanceActions } from '../../store/finance'
import { budgetHistory, budgetStatus, fmtMoney, inSpace, CURRENCIES } from '../../lib/finance'
import { estimateCost, mealNeeds } from '../../lib/kitchen'
import type { FinBudget } from '../../lib/types'
import { cx, todayISO } from '../../lib/utils'

const PERIOD: Record<FinBudget['period'], string> = { week: 'Weekly', month: 'Monthly', year: 'Yearly', custom: 'Fixed dates' }

export default function BudgetsPage() {
  const view = useFinView()
  const { db, setting } = useData()
  const fin = useFinance()
  const act = useFinanceActions()
  const confirm = useConfirm()
  const today = todayISO()
  const [edit, setEdit] = useState<FinBudget | 'new' | null>(null)
  const [archived, setArchived] = useState(false)
  const list = db.fin_budgets.filter((b) => inSpace(b.visibility, b.owner_id, view.space, fin.myId) && b.archived === archived)
  const kitchenCurrency = setting<string>('currency', 'AUD')

  // Our Kitchen: what the meal plan is estimated to cost in a period (prices you entered there)
  const kitchenEstimate = useMemo(() => {
    const recipes = new Map(db.recipes.map((r) => [r.id, r]))
    const ings = new Map(db.ingredients.map((i) => [i.id, i]))
    return (start: string, end: string) => {
      let total = 0, priced = 0, measured = 0
      for (const m of db.planned_meals.filter((x) => x.meal_date >= start && x.meal_date <= end && x.kind === 'recipe' && x.status !== 'skipped')) {
        const need = mealNeeds(m, recipes, db.recipe_ingredients, today)
        if (!need) continue
        const c = estimateCost(need.lines, ings)
        total += c.total
        priced += c.priced
        measured += c.measured
      }
      return { total, priced, measured }
    }
  }, [db.recipes, db.ingredients, db.planned_meals, db.recipe_ingredients, today])

  return (
    <FinanceShell title="Budgets" view={view} noRange actions={<button className="btn-accent rounded-full" onClick={() => setEdit('new')}><Plus size={16} /> New budget</button>}>
      {list.length === 0 ? (
        <EmptyState title={archived ? 'No archived budgets' : 'No budgets here yet'} body="A budget can cover one category, several, or all your spending — weekly, monthly, yearly or for a project with fixed dates. Income and transfers never count against it." action={!archived ? <button className="btn-primary" onClick={() => setEdit('new')}><Plus size={16} /> New budget</button> : undefined} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {list.map((b) => {
            const st = budgetStatus(b, db.fin_budget_amounts, fin.ctx(b.visibility), fin.categories, today)
            const hist = budgetHistory(b, db.fin_budget_amounts, fin.ctx(b.visibility), fin.categories, today, 6)
            const cats = b.category_ids.map((id) => fin.categories.find((c) => c.id === id)?.name).filter(Boolean)
            const grocery = b.category_ids.some((id) => /grocer/i.test(fin.categories.find((c) => c.id === id)?.name ?? ''))
            const k = grocery && st && kitchenCurrency === b.currency ? kitchenEstimate(st.period.start, st.period.end) : null
            const top = st?.crossed.at(-1)
            return (
              <li key={b.id}>
                <Card>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{b.name} <SpaceBadge vis={b.visibility} /></div>
                      <div className="text-xs text-ink-soft">{PERIOD[b.period]} · {cats.length ? cats.join(', ') : 'all spending'}</div>
                    </div>
                    <button className="btn-icon h-8 w-8" aria-label={`Edit ${b.name}`} onClick={() => setEdit(b)}><Pencil size={14} /></button>
                  </div>
                  {st ? (
                    <>
                      <div className="mt-2 flex items-baseline justify-between gap-2">
                        <span className="font-serif text-[26px] tabular-nums">{fmtMoney(st.spent, b.currency)}</span>
                        <span className="text-sm text-ink-soft">of {fmtMoney(st.amount, b.currency)}</span>
                      </div>
                      <Meter pct={st.pct} label={`${b.name}: ${Math.round(st.pct)}% used`} />
                      <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-xs text-ink-soft">
                        <span>{Math.round(st.pct)}% used · {st.remaining >= 0 ? `${fmtMoney(st.remaining, b.currency)} left` : `${fmtMoney(-st.remaining, b.currency)} over`}</span>
                        <span>{st.daysLeft} day{st.daysLeft === 1 ? '' : 's'} left · {st.period.start} → {st.period.end}</span>
                      </div>
                      {top != null && (
                        <p role="status" className={cx('mt-2 flex items-center gap-1.5 rounded-sm px-2 py-1 text-xs', top >= 100 ? 'bg-[#b8452f]/10 text-[#b8452f]' : 'bg-[#d08a3c]/10 text-[#9a5e1c] dark:text-[#e8b37a]')}>
                          <AlertTriangle size={12} /> {top >= 100 ? 'Budget reached' : `Over ${top}% of the budget`}
                        </p>
                      )}
                      {st.projected != null && st.daysLeft > 0 && <p className="mt-1.5 text-xs text-ink-soft">Estimate: at this pace, about {fmtMoney(st.projected, b.currency)} by {st.period.end} (straight-line, not a prediction).</p>}
                      {st.missing.length > 0 && <p className="mt-1 text-[11px] text-burgundy">Not counted yet — no exchange rate for {st.missing.join(', ')}. Add one in settings.</p>}
                      {st.approx && <p className="mt-1 text-[11px] text-ink-soft">Includes converted amounts (approx.).</p>}
                      {k && k.priced > 0 && (
                        <p className="mt-1.5 flex items-center gap-1 text-xs text-ink-soft"><ChefHat size={12} /> Our Kitchen’s meal plan for these dates is estimated at {fmtMoney(k.total, b.currency)}{k.priced < k.measured ? ` (prices missing for ${k.measured - k.priced} ingredient lines)` : ''}. A plan isn’t spending — only recorded expenses count.</p>
                      )}
                    </>
                  ) : <p className="mt-2 text-sm text-ink-soft">Starts {b.start_date}.</p>}
                  {hist.length > 0 && (
                    <div className="mt-3 border-t border-line pt-2">
                      <div className="mb-1 text-[11px] text-ink-soft">Previous periods · within budget {hist.filter((h) => h.spent <= h.amount).length} of {hist.length}</div>
                      <div className="flex items-end gap-1" aria-label="Previous periods">
                        {hist.map((h) => (
                          <div key={h.period.start} className="flex-1" title={`${h.period.start}: ${fmtMoney(h.spent, b.currency)} of ${fmtMoney(h.amount, b.currency)}`}>
                            <div className="flex h-10 items-end rounded-sm bg-ink/[.05]"><div className="w-full rounded-sm" style={{ height: `${Math.min(100, h.pct)}%`, background: h.pct > 100 ? '#b8452f' : '#4f9a6a' }} /></div>
                            <div className="mt-0.5 text-center text-[9.5px] text-ink-soft">{new Date(h.period.start + 'T12:00:00').toLocaleDateString(undefined, b.period === 'year' ? { year: 'numeric' } : { month: 'short', day: b.period === 'week' ? 'numeric' : undefined })}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="mt-3 flex gap-1.5">
                    <button className="chip min-h-[32px]" onClick={() => act.update('fin_budgets', b.id, { archived: !b.archived })}>{b.archived ? <><ArchiveRestore size={12} /> Restore</> : <><Archive size={12} /> Archive</>}</button>
                    <button className="chip min-h-[32px] hover:text-burgundy" onClick={async () => { if (await confirm({ title: `Delete “${b.name}”?`, body: 'Your movements stay as they are; only the budget and its amount history go. Archiving keeps it.', confirm: 'Delete', danger: true })) act.removeSilently('fin_budgets', [b.id]) }}><Trash2 size={12} /> Delete</button>
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
      <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived budgets</label>
      <p className="mt-2 text-xs text-ink-soft">Warnings show here when spending passes each threshold — inside OURS only, no notifications. A personal budget counts your personal spending (and only your part of shared splits); a shared budget counts shared spending.</p>
      {edit && <BudgetSheet b={edit === 'new' ? null : edit} defaultVis={view.space === 'shared' ? 'shared' : 'personal'} onClose={() => setEdit(null)} />}
    </FinanceShell>
  )
}

function BudgetSheet({ b, onClose, defaultVis }: { b: FinBudget | null; onClose: () => void; defaultVis: 'personal' | 'shared' }) {
  const { db } = useData()
  const fin = useFinance()
  const act = useFinanceActions()
  const toast = useToast()
  const today = todayISO()
  const [name, setName] = useState(b?.name ?? '')
  const [vis, setVis] = useState<'personal' | 'shared'>(b?.visibility ?? defaultVis)
  const [amount, setAmount] = useState(b ? String(b.amount) : '')
  const [currency, setCurrency] = useState(b?.currency ?? fin.baseFor(defaultVis))
  const [period, setPeriod] = useState<FinBudget['period']>(b?.period ?? 'month')
  const [start, setStart] = useState(b?.start_date ?? `${today.slice(0, 7)}-01`)
  const [end, setEnd] = useState(b?.end_date ?? '')
  const [cats, setCats] = useState<string[]>(b?.category_ids ?? [])
  const [th, setTh] = useState<number[]>(b?.thresholds ?? [50, 75, 90, 100])
  const [custom, setCustom] = useState('')
  const [desc, setDesc] = useState(b?.description ?? '')
  const [from, setFrom] = useState<'now' | 'always'>('now')
  const expense = fin.categories.filter((c) => c.kind === 'expense' && !c.archived && !c.parent_id && (c.visibility === 'shared' || vis === 'personal'))
  const amt = Number(amount.replace(',', '.'))
  const amountChanged = b && amt !== Number(b.amount) && amt > 0
  const save = async () => {
    if (!name.trim() || !(amt > 0) || (period === 'custom' && !end)) return
    const row = { name: name.trim(), currency, period, start_date: start, end_date: period === 'custom' ? end : null, category_ids: cats, thresholds: [...new Set(th)].sort((x, y) => x - y), description: desc.trim() || null }
    if (b) {
      await act.update('fin_budgets', b.id, row)
      if (amountChanged) {
        const st = budgetStatus({ ...b, ...row }, db.fin_budget_amounts, fin.ctx(b.visibility), fin.categories, today)
        if (from === 'now' && st) await act.changeBudgetAmount(b, amt, st.period.start)
        else await act.update('fin_budgets', b.id, { amount: amt })
      }
    } else await act.insert('fin_budgets', { ...row, amount: amt, visibility: vis, owner_id: fin.myId, archived: false } as Partial<FinBudget>)
    toast.show('Budget saved')
    onClose()
  }
  return (
    <Sheet open onClose={onClose} eyebrow="Budget" title={b ? b.name : 'New budget'} theme="home"
      footer={<div className="flex gap-2"><button className="btn-ghost flex-1" onClick={onClose}>Cancel</button><button className="btn-primary flex-1" disabled={!name.trim() || !(amt > 0) || (period === 'custom' && !end)} onClick={save}>Save</button></div>}
    >
      <div className="space-y-3 pb-3 text-sm">
        <label className="block text-xs text-ink-soft">Name<input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Eating out" autoFocus={!b} /></label>
        {!b && (
          <div className="flex gap-1.5" role="radiogroup" aria-label="Whose budget">
            {(['personal', 'shared'] as const).map((v) => <button key={v} role="radio" aria-checked={vis === v} className={cx('chip min-h-[36px]', vis === v && 'chip-on')} onClick={() => (setVis(v), setCurrency(fin.baseFor(v)), setCats([]))}>{v === 'personal' ? <><Lock size={12} /> Personal</> : <><Users2 size={12} /> Shared</>}</button>)}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-ink-soft">Amount<input className="field mt-1" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Budget amount" /></label>
          <label className="text-xs text-ink-soft">Currency<select className="field mt-1" value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="text-xs text-ink-soft">Every<select className="field mt-1" value={period} onChange={(e) => setPeriod(e.target.value as FinBudget['period'])}>{Object.entries(PERIOD).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label className="text-xs text-ink-soft">From<input type="date" className="field mt-1" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></label>
          {period === 'custom' && <label className="text-xs text-ink-soft">Until<input type="date" className="field mt-1" value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></label>}
        </div>
        {amountChanged && (
          <div className="flex flex-wrap gap-1.5 text-xs" role="radiogroup" aria-label="Apply the new amount">
            <button role="radio" aria-checked={from === 'now'} className={cx('chip', from === 'now' && 'chip-on')} onClick={() => setFrom('now')}>From this period on (past periods keep theirs)</button>
            <button role="radio" aria-checked={from === 'always'} className={cx('chip', from === 'always' && 'chip-on')} onClick={() => setFrom('always')}>Fix the amount everywhere</button>
          </div>
        )}
        <div>
          <span className="label">Categories (none = all spending)</span>
          <div className="flex flex-wrap gap-1.5">
            {expense.map((c) => {
              const on = cats.includes(c.id)
              return <button key={c.id} aria-pressed={on} className={cx('chip', on && 'chip-on')} onClick={() => setCats(on ? cats.filter((x) => x !== c.id) : [...cats, c.id])}><i className="h-2 w-2 rounded-full" style={{ background: c.color }} /> {c.name}</button>
            })}
          </div>
          <p className="mt-1 text-[11px] text-ink-soft">Subcategories are included automatically.</p>
        </div>
        <div>
          <span className="label">Warn me at</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {[...new Set([50, 75, 90, 100, ...th])].sort((x, y) => x - y).map((t) => {
              const on = th.includes(t)
              return <button key={t} aria-pressed={on} className={cx('chip', on && 'chip-on')} onClick={() => setTh(on ? th.filter((x) => x !== t) : [...th, t])}>{t}%</button>
            })}
            <input className="field w-20 py-1" inputMode="numeric" placeholder="other %" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Custom threshold" />
            <button className="chip" disabled={!(Number(custom) > 0 && Number(custom) <= 200)} onClick={() => (setTh([...th, Math.round(Number(custom))]), setCustom(''))}>Add</button>
          </div>
        </div>
        <label className="block text-xs text-ink-soft">Description<input className="field mt-1" value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
      </div>
    </Sheet>
  )
}
