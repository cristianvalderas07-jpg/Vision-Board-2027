import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Lock, Minus, Pencil, Plus, Sparkles, Trash2, Users2 } from 'lucide-react'
import { FinanceShell, useFinView, Card, SpaceBadge, Big } from '../../components/finance/FinanceShell'
import { Meter } from '../../components/finance/Charts'
import { EmptyState, Sheet, StoredImage, useConfirm } from '../../components/ui'
import { SingleImageField } from '../../components/ImageFields'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { useFinance, useFinanceActions } from '../../store/finance'
import { convert, fmtMoney, goalProgress, inSpace, monthsToGoal, CURRENCIES } from '../../lib/finance'
import type { FinGoal } from '../../lib/types'
import { cx, todayISO } from '../../lib/utils'

const STATUS: Record<FinGoal['status'], string> = { active: 'Active', completed: 'Completed', paused: 'Paused', cancelled: 'Cancelled' }
const PRIORITY = { 1: 'High', 2: 'Medium', 3: 'Low' } as const

export default function SavingsPage() {
  const view = useFinView()
  const { db } = useData()
  const fin = useFinance()
  const today = todayISO()
  const [status, setStatus] = useState<FinGoal['status'] | 'all'>('active')
  const [prio, setPrio] = useState<0 | 1 | 2 | 3>(0)
  const [edit, setEdit] = useState<FinGoal | 'new' | null>(null)
  const [entry, setEntry] = useState<{ g: FinGoal; kind: 'contribution' | 'withdrawal' } | null>(null)
  const goals = db.fin_goals
    .filter((g) => inSpace(g.visibility, g.owner_id, view.space, fin.myId))
    .filter((g) => status === 'all' || g.status === status)
    .filter((g) => !prio || g.priority === prio)
    .sort((a, b) => a.priority - b.priority || (a.target_date ?? '9').localeCompare(b.target_date ?? '9'))
  const base = fin.baseFor(view.space)
  let allocated = 0
  let approx = false
  for (const g of db.fin_goals.filter((x) => x.status === 'active' && inSpace(x.visibility, x.owner_id, view.space, fin.myId))) {
    const c = convert(goalProgress(g, db.fin_goal_entries, today).saved, g.currency, base, today, db.fin_fx_rates)
    if (c) (allocated += c.value), (approx ||= c.approx)
  }
  return (
    <FinanceShell title="Savings" view={view} noRange actions={<button className="btn-accent rounded-full" onClick={() => setEdit('new')}><Plus size={16} /> New goal</button>}>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Big label="Saved in active goals" value={`${approx ? '≈ ' : ''}${fmtMoney(allocated, base)}`} />
        <Big label="Active goals" value={db.fin_goals.filter((g) => g.status === 'active' && inSpace(g.visibility, g.owner_id, view.space, fin.myId)).length} />
      </div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {(['active', 'completed', 'paused', 'cancelled', 'all'] as const).map((s) => <button key={s} aria-pressed={status === s} className={cx('chip', status === s && 'chip-on')} onClick={() => setStatus(s)}>{s === 'all' ? 'All' : STATUS[s]}</button>)}
        <span className="mx-1 w-px bg-line" />
        {([0, 1, 2, 3] as const).map((p) => <button key={p} aria-pressed={prio === p} className={cx('chip', prio === p && 'chip-on')} onClick={() => setPrio(p)}>{p ? `${PRIORITY[p]} priority` : 'Any priority'}</button>)}
      </div>
      {goals.length === 0 ? (
        <EmptyState title="No goals here" body="An emergency fund, a trip, a new laptop, moving country… Each goal keeps a record of every contribution and withdrawal." action={<button className="btn-primary" onClick={() => setEdit('new')}><Plus size={16} /> New goal</button>} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {goals.map((g) => {
            const p = goalProgress(g, db.fin_goal_entries, today)
            const pace = monthsToGoal(g, db.fin_goal_entries, today)
            const entries = db.fin_goal_entries.filter((e) => e.goal_id === g.id).sort((a, b) => b.date.localeCompare(a.date))
            const obj = g.objective_id ? db.objectives.find((o) => o.id === g.objective_id) : undefined
            return (
              <li key={g.id}>
                <Card className="overflow-hidden p-0">
                  {g.cover_path && <StoredImage path={g.cover_path} className="h-28 w-full" />}
                  <div className="p-4">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{g.name} <SpaceBadge vis={g.visibility} /></div>
                        <div className="text-xs text-ink-soft">{STATUS[g.status]} · {PRIORITY[g.priority]} priority{g.category ? ` · ${g.category}` : ''}{g.target_date ? ` · by ${new Date(g.target_date + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}` : ''}</div>
                      </div>
                      <button className="btn-icon h-8 w-8" aria-label={`Edit ${g.name}`} onClick={() => setEdit(g)}><Pencil size={14} /></button>
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <span className="font-serif text-[26px] tabular-nums">{fmtMoney(p.saved, g.currency)}</span>
                      <span className="text-sm text-ink-soft">of {fmtMoney(p.target, g.currency)} · {Math.round(p.pct)}%</span>
                    </div>
                    <Meter pct={p.pct} label={`${g.name} progress`} good />
                    <div className="mt-1.5 text-xs text-ink-soft">
                      {p.remaining > 0 ? `${fmtMoney(p.remaining, g.currency)} to go` : 'Target reached 🎉'}
                      {p.perMonth != null && p.remaining > 0 && ` · ${fmtMoney(p.perMonth, g.currency)}/month to reach it on time${p.monthsLeft === 0 ? ' (target date is this month)' : ''}`}
                      {pace != null && ` · at your recent pace, about ${pace} month${pace === 1 ? '' : 's'}`}
                    </div>
                    {obj && <p className="mt-1.5 flex items-center gap-1 text-xs"><Sparkles size={12} className="text-accent" /> For the Vision Board goal <Link className="underline" to={`/vision/${db.boards.find((b) => b.id === obj.board_id)?.theme ?? 'shared'}?o=${obj.id}`}>{obj.title}</Link></p>}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <button className="chip min-h-[34px]" onClick={() => setEntry({ g, kind: 'contribution' })}><Plus size={12} /> Add money</button>
                      <button className="chip min-h-[34px]" disabled={p.saved <= 0} onClick={() => setEntry({ g, kind: 'withdrawal' })}><Minus size={12} /> Take out</button>
                    </div>
                    {entries.length > 0 && (
                      <details className="mt-3 text-[13px]">
                        <summary className="cursor-pointer text-ink-soft">History ({entries.length})</summary>
                        <ul className="mt-1 divide-y divide-line">
                          {entries.map((e) => (
                            <li key={e.id} className="flex gap-2 py-1">
                              <span className="w-20 shrink-0 text-ink-soft">{e.date}</span>
                              <span className="flex-1 truncate">{e.notes ?? (e.kind === 'contribution' ? 'Added' : 'Taken out')}{e.transaction_id ? ' · transfer' : ''} · {fin.nameOfUser(e.created_by)}</span>
                              <span className={cx('tabular-nums', e.kind === 'contribution' ? 'text-[#3f7a3b] dark:text-[#9fd19b]' : 'text-[#b8452f]')}>{e.kind === 'contribution' ? '+' : '−'}{fmtMoney(Number(e.amount), g.currency)}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-4 text-xs text-ink-soft">Money put into a goal is set aside, not spent: it never counts as an expense. If you also move it between accounts, that’s a transfer — so it’s never counted twice.</p>
      {edit && <GoalSheet g={edit === 'new' ? null : edit} defaultVis={view.space === 'shared' ? 'shared' : 'personal'} onClose={() => setEdit(null)} />}
      {entry && <EntrySheet g={entry.g} kind={entry.kind} onClose={() => setEntry(null)} />}
    </FinanceShell>
  )
}

function GoalSheet({ g, onClose, defaultVis }: { g: FinGoal | null; onClose: () => void; defaultVis: 'personal' | 'shared' }) {
  const { db } = useData()
  const fin = useFinance()
  const act = useFinanceActions()
  const toast = useToast()
  const confirm = useConfirm()
  const [vis, setVis] = useState<'personal' | 'shared'>(g?.visibility ?? defaultVis)
  const [name, setName] = useState(g?.name ?? '')
  const [desc, setDesc] = useState(g?.description ?? '')
  const [target, setTarget] = useState(g ? String(g.target_amount) : '')
  const [currency, setCurrency] = useState(g?.currency ?? fin.baseFor(defaultVis))
  const [date, setDate] = useState(g?.target_date ?? '')
  const [cat, setCat] = useState(g?.category ?? '')
  const [cover, setCover] = useState<string | null>(g?.cover_path ?? null)
  const [prio, setPrio] = useState<1 | 2 | 3>(g?.priority ?? 2)
  const [status, setStatus] = useState<FinGoal['status']>(g?.status ?? 'active')
  const [acc, setAcc] = useState(g?.account_id ?? '')
  const [obj, setObj] = useState(g?.objective_id ?? '')
  const [busy, setBusy] = useState(false)
  const hasHistory = g ? db.fin_goal_entries.some((e) => e.goal_id === g.id) : false
  const accounts = fin.accounts.filter((a) => !a.archived && a.visibility === vis && (vis === 'shared' || a.owner_id === fin.myId))
  const t = Number(target.replace(',', '.'))
  const save = async () => {
    if (!name.trim() || !(t > 0)) return
    const row = { name: name.trim(), description: desc.trim() || null, target_amount: t, currency, target_date: date || null, category: cat.trim() || null, cover_path: cover, priority: prio, status, account_id: acc || null, objective_id: obj || null }
    if (g) await act.update('fin_goals', g.id, row)
    else await act.insert('fin_goals', { ...row, visibility: vis, owner_id: fin.myId } as Partial<FinGoal>)
    toast.show('Goal saved')
    onClose()
  }
  return (
    <Sheet open onClose={onClose} eyebrow="Savings goal" title={g ? g.name : 'New goal'} theme="home"
      footer={<div className="flex items-center gap-2">
        {g && !hasHistory && <button className="btn-icon hover:text-burgundy" aria-label="Delete goal" onClick={async () => { if (await confirm({ title: `Delete “${g.name}”?`, confirm: 'Delete', danger: true })) (act.removeSilently('fin_goals', [g.id]), onClose()) }}><Trash2 size={18} /></button>}
        <span className="flex-1" /><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !name.trim() || !(t > 0)} onClick={save}>Save</button>
      </div>}
    >
      <div className="space-y-3 pb-3 text-sm">
        <label className="block text-xs text-ink-soft">Name<input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Japan trip" autoFocus={!g} /></label>
        {!g && (
          <div className="flex gap-1.5" role="radiogroup" aria-label="Whose goal">
            {(['personal', 'shared'] as const).map((v) => <button key={v} role="radio" aria-checked={vis === v} className={cx('chip min-h-[36px]', vis === v && 'chip-on')} onClick={() => (setVis(v), setCurrency(fin.baseFor(v)), setAcc(''))}>{v === 'personal' ? <><Lock size={12} /> Personal</> : <><Users2 size={12} /> Shared</>}</button>)}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-ink-soft">Target<input className="field mt-1" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Target amount" /></label>
          <label className="text-xs text-ink-soft">Currency<select className="field mt-1" value={currency} disabled={hasHistory} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="text-xs text-ink-soft">By (optional)<input type="date" className="field mt-1" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="text-xs text-ink-soft">Priority<select className="field mt-1" value={prio} onChange={(e) => setPrio(Number(e.target.value) as 1 | 2 | 3)}><option value={1}>High</option><option value={2}>Medium</option><option value={3}>Low</option></select></label>
          {g && <label className="text-xs text-ink-soft">Status<select className="field mt-1" value={status} onChange={(e) => setStatus(e.target.value as FinGoal['status'])}>{Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
          <label className="text-xs text-ink-soft">Category<input className="field mt-1" value={cat} onChange={(e) => setCat(e.target.value)} placeholder="Travel, home…" /></label>
        </div>
        <label className="block text-xs text-ink-soft">Savings account it lives in (optional — lets “Add money” move it there)
          <select className="field mt-1" value={acc} onChange={(e) => setAcc(e.target.value)}>
            <option value="">— none —</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}
          </select>
        </label>
        <label className="block text-xs text-ink-soft">For a Vision Board goal (optional)
          <select className="field mt-1" value={obj} onChange={(e) => setObj(e.target.value)}>
            <option value="">— none —</option>
            {[...db.objectives].sort((a, b) => a.title.localeCompare(b.title)).map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
          </select>
        </label>
        <div><span className="label">Cover</span><SingleImageField value={cover} onChange={setCover} folder={vis === 'shared' ? 'finance/shared' : `finance/personal/${fin.myId}`} label="Goal cover" onBusy={setBusy} /></div>
        <label className="block text-xs text-ink-soft">Description<textarea className="field mt-1 min-h-[60px]" value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
        {hasHistory && <p className="text-xs text-ink-soft">This goal has history, so it can be cancelled or completed but not deleted.</p>}
      </div>
    </Sheet>
  )
}

function EntrySheet({ g, kind, onClose }: { g: FinGoal; kind: 'contribution' | 'withdrawal'; onClose: () => void }) {
  const fin = useFinance()
  const act = useFinanceActions()
  const toast = useToast()
  const { db } = useData()
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayISO())
  const [notes, setNotes] = useState('')
  const goalAcc = g.account_id ? fin.accounts.find((a) => a.id === g.account_id) : undefined
  const others = fin.accounts.filter((a) => !a.archived && a.id !== g.account_id && a.currency === goalAcc?.currency && (a.visibility === 'shared' || a.owner_id === fin.myId))
  const [move, setMove] = useState(false)
  const [from, setFrom] = useState(others[0]?.id ?? '')
  const a = Number(amount.replace(',', '.'))
  const saved = goalProgress(g, db.fin_goal_entries, date).saved
  return (
    <Sheet open onClose={onClose} eyebrow={g.name} title={kind === 'contribution' ? 'Add money' : 'Take money out'} theme="home"
      footer={<div className="flex gap-2"><button className="btn-ghost flex-1" onClick={onClose}>Cancel</button><button className="btn-primary flex-1" disabled={!(a > 0) || (kind === 'withdrawal' && a > saved)} onClick={async () => {
        await act.addGoalEntry(g, kind, a, date, notes.trim() || null, move && from ? { from } : null)
        toast.show(kind === 'contribution' ? `${fmtMoney(a, g.currency)} added to ${g.name}` : `${fmtMoney(a, g.currency)} taken out of ${g.name}`)
        onClose()
      }}>Save</button></div>}
    >
      <div className="space-y-3 pb-3 text-sm">
        <label className="block text-xs text-ink-soft">Amount ({g.currency}){kind === 'withdrawal' && ` — up to ${fmtMoney(saved, g.currency)}`}<input className="field mt-1 text-xl" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus aria-label="Amount" /></label>
        <label className="block text-xs text-ink-soft">Date<input type="date" className="field mt-1" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
        <label className="block text-xs text-ink-soft">Note<input className="field mt-1" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        {goalAcc && others.length > 0 && (
          <div className="rounded-md border border-line p-2">
            <label className="flex items-center gap-2"><input type="checkbox" checked={move} onChange={(e) => setMove(e.target.checked)} /> Also move the money {kind === 'contribution' ? `into ${goalAcc.name}` : `out of ${goalAcc.name}`}</label>
            {move && (
              <select className="field mt-2" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={kind === 'contribution' ? 'From account' : 'To account'}>
                {others.map((x) => <option key={x.id} value={x.id}>{kind === 'contribution' ? 'from' : 'to'} {x.name}</option>)}
              </select>
            )}
            <p className="mt-1 text-[11px] text-ink-soft">That’s recorded as a transfer, so it’s never counted as spending.</p>
          </div>
        )}
      </div>
    </Sheet>
  )
}
