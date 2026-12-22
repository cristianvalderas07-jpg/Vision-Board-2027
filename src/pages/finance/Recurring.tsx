import { useState } from 'react'
import { CalendarPlus, CalendarCheck2, Check, Lock, Pause, Pencil, Play, Plus, Users2, XCircle } from 'lucide-react'
import { FinanceShell, useFinView, Card, Big, SpaceBadge } from '../../components/finance/FinanceShell'
import { EmptyState, Sheet, useConfirm } from '../../components/ui'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { useFinance, useFinanceActions } from '../../store/finance'
import { convert, fmtMoney, inSpace, monthlyEquivalent, nextDue, addDays, occurrences, CURRENCIES } from '../../lib/finance'
import type { FinRecurring } from '../../lib/types'
import { cx, todayISO } from '../../lib/utils'

const FREQ: Record<FinRecurring['frequency'], string> = { weekly: 'Weekly', fortnightly: 'Every 2 weeks', monthly: 'Monthly', bimonthly: 'Every 2 months', quarterly: 'Every 3 months', yearly: 'Yearly', custom: 'Custom' }
export const freqLabel = (r: FinRecurring) => (r.frequency === 'custom' ? `Every ${r.custom_every} ${r.custom_unit}${(r.custom_every ?? 1) > 1 ? 's' : ''}` : FREQ[r.frequency])

export default function RecurringPage() {
  const view = useFinView()
  const { db } = useData()
  const fin = useFinance()
  const act = useFinanceActions()
  const confirm = useConfirm()
  const today = todayISO()
  const [status, setStatus] = useState<FinRecurring['status'] | 'all'>('active')
  const [edit, setEdit] = useState<FinRecurring | 'new' | null>(null)
  const [pay, setPay] = useState<{ r: FinRecurring; date: string } | null>(null)
  const [hist, setHist] = useState<string | null>(null)
  const base = fin.baseFor(view.space)
  const all = db.fin_recurring.filter((r) => inSpace(r.visibility, r.owner_id, view.space, fin.myId))
  const list = all.filter((r) => status === 'all' || r.status === status).map((r) => ({ r, due: nextDue(r, db.fin_transactions, today) })).sort((a, b) => (a.due?.date ?? '9').localeCompare(b.due?.date ?? '9'))
  const totals = { out: 0, inn: 0, missing: false, approx: false }
  for (const r of all.filter((x) => x.status === 'active')) {
    const c = convert(monthlyEquivalent(r), r.currency, base, today, db.fin_fx_rates)
    if (!c) totals.missing = true
    else (r.kind === 'expense' ? (totals.out += c.value) : (totals.inn += c.value)), (totals.approx ||= c.approx)
  }
  const subs = all.filter((r) => r.status === 'active' && r.is_subscription && r.kind === 'expense').map((r) => {
    const c = convert(monthlyEquivalent(r), r.currency, base, today, db.fin_fx_rates)
    // without a rate it is shown in its own currency and not ranked against the others
    return { r, m: c?.value ?? 0, own: c ? null : monthlyEquivalent(r) }
  }).sort((a, b) => b.m - a.m)
  const maxSub = Math.max(1, ...subs.map((s) => s.m))
  const ap = totals.approx ? '≈ ' : ''

  return (
    <FinanceShell title="Recurring" view={view} noRange actions={<button className="btn-accent rounded-full" onClick={() => setEdit('new')}><Plus size={16} /> New</button>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Big label="Recurring costs / month" value={`${ap}${fmtMoney(totals.out, base)}`} sub={totals.missing ? 'some need an exchange rate' : undefined} />
        <Big label="Per year" value={`${ap}${fmtMoney(totals.out * 12, base)}`} />
        <Big label="Regular income / month" value={`${ap}${fmtMoney(totals.inn, base)}`} />
        <Big label="Active items" value={all.filter((r) => r.status === 'active').length} />
      </div>
      {subs.length > 0 && (
        <Card title="Subscriptions compared (per month)" className="mt-4">
          <ul className="space-y-1.5">
            {subs.map(({ r, m, own }) => (
              <li key={r.id} className="text-sm">
                <div className="flex justify-between gap-2"><span>{r.name}</span>{own != null
                  ? <span className="tabular-nums">{fmtMoney(own, r.currency)} <span className="text-xs text-ink-soft">(needs a {r.currency}→{base} rate)</span></span>
                  : <span className="tabular-nums">{fmtMoney(m, base)} <span className="text-xs text-ink-soft">({fmtMoney(m * 12, base)}/yr)</span></span>}</div>
                <div className="mt-0.5 h-1.5 rounded-full bg-ink/[.06]"><div className="h-1.5 rounded-full bg-accent" style={{ width: `${(m / maxSub) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="mb-3 mt-5 flex flex-wrap gap-1.5">
        {(['active', 'paused', 'cancelled', 'all'] as const).map((s) => <button key={s} aria-pressed={status === s} className={cx('chip', status === s && 'chip-on')} onClick={() => setStatus(s)}>{s === 'all' ? 'All' : s[0].toUpperCase() + s.slice(1)}</button>)}
      </div>
      {list.length === 0 ? (
        <EmptyState title="Nothing recurring here" body="Rent, internet, phone, the gym, streaming, insurance — or your salary. Each due date shows as scheduled until someone marks it paid; marking it creates the real movement, once." action={<button className="btn-primary" onClick={() => setEdit('new')}><Plus size={16} /> New</button>} />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
          {list.map(({ r, due }) => {
            const paid = db.fin_transactions.filter((t) => t.recurring_id === r.id).sort((a, b) => b.date.localeCompare(a.date))
            const inCal = r.calendar_event_id && db.calendar_events.some((e) => e.id === r.calendar_event_id)
            return (
              <li key={r.id} className="px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2"><span className="font-medium">{r.name}</span><SpaceBadge vis={r.visibility} />{r.status !== 'active' && <span className="text-xs text-ink-soft">{r.status}</span>}</div>
                    <div className="text-xs text-ink-soft">
                      {r.kind === 'income' ? 'Income' : 'Payment'} · {fmtMoney(Number(r.amount), r.currency)} · {freqLabel(r)}
                      {due && <> · <span className={cx(due.overdue && 'font-medium text-[#b8452f]')}>{due.overdue ? 'not marked paid since' : 'next'} {new Date(due.date + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: due.date.slice(0, 4) !== today.slice(0, 4) ? 'numeric' : undefined })}</span> <span className="text-ink-soft">(scheduled)</span></>}
                    </div>
                  </div>
                  {due && r.status === 'active' && <button className="chip min-h-[36px]" onClick={() => setPay({ r, date: due.date })}><Check size={13} /> Mark {r.kind === 'income' ? 'received' : 'paid'}</button>}
                  <button className="btn-icon h-9 w-9" aria-label={`Edit ${r.name}`} onClick={() => setEdit(r)}><Pencil size={14} /></button>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                  {r.status === 'active' ? <button className="chip min-h-[30px]" onClick={() => act.update('fin_recurring', r.id, { status: 'paused' })}><Pause size={11} /> Pause</button> : r.status === 'paused' ? <button className="chip min-h-[30px]" onClick={() => act.update('fin_recurring', r.id, { status: 'active' })}><Play size={11} /> Resume</button> : null}
                  {r.status !== 'cancelled' && <button className="chip min-h-[30px]" onClick={async () => { if (await confirm({ title: `Cancel “${r.name}”?`, body: 'No more due dates will show. What was already paid stays in your movements.', confirm: 'Cancel it' })) act.update('fin_recurring', r.id, { status: 'cancelled', end_date: today }) }}><XCircle size={11} /> Cancel</button>}
                  {inCal ? <span className="chip min-h-[30px]"><CalendarCheck2 size={11} /> In Our Calendar</span> : r.status === 'active' && <button className="chip min-h-[30px]" onClick={() => act.addRecurringToCalendar(r)}><CalendarPlus size={11} /> Add to Our Calendar</button>}
                  <button className="chip min-h-[30px]" aria-expanded={hist === r.id} onClick={() => setHist(hist === r.id ? null : r.id)}>Paid {paid.length}×</button>
                </div>
                {hist === r.id && (
                  <ul className="mt-2 space-y-0.5 text-[13px]">
                    {paid.length ? paid.map((t) => <li key={t.id} className="flex gap-2"><span className="w-24 text-ink-soft">{t.occurrence_date}</span><span className="flex-1">paid {t.date}</span><span className="tabular-nums">{fmtMoney(Number(t.amount), t.currency)}</span></li>) : <li className="text-ink-soft">Not marked paid yet.</li>}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-3 text-xs text-ink-soft">Due dates are reminders inside OURS only — no notifications are sent. Nothing is paid or recorded by itself.</p>
      {edit && <RecurringSheet r={edit === 'new' ? null : edit} defaultVis={view.space === 'shared' ? 'shared' : 'personal'} onClose={() => setEdit(null)} />}
      {pay && <PaySheet r={pay.r} date={pay.date} onClose={() => setPay(null)} />}
    </FinanceShell>
  )
}

function PaySheet({ r, date: d0, onClose }: { r: FinRecurring; date: string; onClose: () => void }) {
  const fin = useFinance()
  const act = useFinanceActions()
  const [date, setDate] = useState(d0)
  const [amount, setAmount] = useState(String(r.amount))
  const accounts = fin.accounts.filter((a) => !a.archived && a.visibility === r.visibility && (a.visibility === 'shared' || a.owner_id === fin.myId))
  const [acc, setAcc] = useState(r.account_id ?? accounts[0]?.id ?? '')
  return (
    <Sheet open onClose={onClose} eyebrow={`Due ${d0}`} title={r.name} theme="home"
      footer={<div className="flex gap-2"><button className="btn-ghost flex-1" onClick={onClose}>Cancel</button><button className="btn-primary flex-1" disabled={!acc || !(Number(amount.replace(',', '.')) > 0)} onClick={async () => { if (await act.markPaid(r, d0, Number(amount.replace(',', '.')), acc)) onClose() }}>Record it</button></div>}
    >
      <div className="space-y-3 pb-3 text-sm">
        <p className="text-ink-soft">This records the {r.kind === 'income' ? 'income' : 'payment'} for the {d0} due date as a real movement — once.</p>
        <label className="block text-xs text-ink-soft">Amount<input className="field mt-1" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount paid" /></label>
        <label className="block text-xs text-ink-soft">Account
          <select className="field mt-1" value={acc} onChange={(e) => setAcc(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select>
        </label>
        <label className="block text-xs text-ink-soft">Paid on (if different)<input type="date" className="field mt-1" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
    </Sheet>
  )
}

function RecurringSheet({ r, onClose, defaultVis }: { r: FinRecurring | null; onClose: () => void; defaultVis: 'personal' | 'shared' }) {
  const fin = useFinance()
  const act = useFinanceActions()
  const toast = useToast()
  const [vis, setVis] = useState<'personal' | 'shared'>(r?.visibility ?? defaultVis)
  const [name, setName] = useState(r?.name ?? '')
  const [kind, setKind] = useState<'income' | 'expense'>(r?.kind ?? 'expense')
  const [amount, setAmount] = useState(r ? String(r.amount) : '')
  const accounts = fin.accounts.filter((a) => !a.archived && a.visibility === vis && (vis === 'shared' || a.owner_id === fin.myId))
  const [acc, setAcc] = useState(r?.account_id ?? accounts[0]?.id ?? '')
  const account = accounts.find((a) => a.id === acc)
  const [currency, setCurrency] = useState(r?.currency ?? account?.currency ?? fin.baseFor(vis))
  const [cat, setCat] = useState(r?.category_id ?? '')
  const [freq, setFreq] = useState<FinRecurring['frequency']>(r?.frequency ?? 'monthly')
  const [every, setEvery] = useState(String(r?.custom_every ?? 1))
  const [unit, setUnit] = useState<NonNullable<FinRecurring['custom_unit']>>(r?.custom_unit ?? 'month')
  const [start, setStart] = useState(r?.start_date ?? todayISO())
  const [end, setEnd] = useState(r?.end_date ?? '')
  const [sub, setSub] = useState(r?.is_subscription ?? false)
  const [notes, setNotes] = useState(r?.notes ?? '')
  const cats = fin.categories.filter((c) => c.kind === kind && !c.archived && (c.visibility === 'shared' || vis === 'personal'))
  const a = Number(amount.replace(',', '.'))
  const save = async () => {
    if (!name.trim() || !(a > 0)) return
    const row = { name: name.trim(), kind, amount: a, currency: account?.currency ?? currency, account_id: acc || null, category_id: cat || null, frequency: freq, custom_every: freq === 'custom' ? Math.max(1, Number(every) || 1) : null, custom_unit: freq === 'custom' ? unit : null, start_date: start, end_date: end || null, is_subscription: sub, notes: notes.trim() || null }
    if (r) await act.update('fin_recurring', r.id, row)
    else await act.insert('fin_recurring', { ...row, visibility: vis, owner_id: fin.myId, status: 'active' } as Partial<FinRecurring>)
    toast.show('Saved')
    onClose()
  }
  return (
    <Sheet open onClose={onClose} eyebrow="Recurring" title={r ? r.name : 'New recurring item'} theme="home"
      footer={<div className="flex gap-2"><button className="btn-ghost flex-1" onClick={onClose}>Cancel</button><button className="btn-primary flex-1" disabled={!name.trim() || !(a > 0)} onClick={save}>Save</button></div>}
    >
      <div className="space-y-3 pb-3 text-sm">
        <label className="block text-xs text-ink-soft">Name<input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rent, Netflix, Salary" autoFocus={!r} /></label>
        <div className="flex flex-wrap gap-1.5">
          {!r && (['personal', 'shared'] as const).map((v) => <button key={v} aria-pressed={vis === v} className={cx('chip min-h-[36px]', vis === v && 'chip-on')} onClick={() => (setVis(v), setAcc(''), setCat(''))}>{v === 'personal' ? <><Lock size={12} /> Personal</> : <><Users2 size={12} /> Shared</>}</button>)}
          {(['expense', 'income'] as const).map((k) => <button key={k} aria-pressed={kind === k} className={cx('chip min-h-[36px]', kind === k && 'chip-on')} onClick={() => (setKind(k), setCat(''))}>{k === 'expense' ? 'Payment' : 'Income'}</button>)}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-ink-soft">Amount<input className="field mt-1" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount" /></label>
          <label className="text-xs text-ink-soft">Account
            <select className="field mt-1" value={acc} onChange={(e) => setAcc(e.target.value)}>
              <option value="">— choose when paying —</option>
              {accounts.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.currency}</option>)}
            </select>
          </label>
          {!account && <label className="text-xs text-ink-soft">Currency<select className="field mt-1" value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>}
          <label className="text-xs text-ink-soft">Category
            <select className="field mt-1" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.parent_id ? '↳ ' : ''}{c.name}</option>)}</select>
          </label>
          <label className="text-xs text-ink-soft">How often<select className="field mt-1" value={freq} onChange={(e) => setFreq(e.target.value as FinRecurring['frequency'])}>{Object.entries(FREQ).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          {freq === 'custom' && (
            <div className="flex items-end gap-1 text-xs text-ink-soft">every
              <input className="field w-16 py-1.5" inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} aria-label="Every" />
              <select className="field w-auto py-1.5" value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)} aria-label="Unit"><option value="day">days</option><option value="week">weeks</option><option value="month">months</option><option value="year">years</option></select>
            </div>
          )}
          <label className="text-xs text-ink-soft">First date<input type="date" className="field mt-1" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></label>
          <label className="text-xs text-ink-soft">Ends (optional)<input type="date" className="field mt-1" value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></label>
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={sub} onChange={(e) => setSub(e.target.checked)} /> It’s a subscription (shown in the comparison)</label>
        <label className="block text-xs text-ink-soft">Notes<input className="field mt-1" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        {(() => {
          const next = occurrences({ frequency: freq, custom_every: freq === 'custom' ? Math.max(1, Number(every) || 1) : null, custom_unit: freq === 'custom' ? unit : null, start_date: start, end_date: end || null }, todayISO(), addDays(todayISO(), 800)).slice(0, 3)
          return <p className="text-[11px] text-ink-soft">{next.length ? `Next due: ${next.join(', ')}` : 'No due dates left.'}</p>
        })()}
      </div>
    </Sheet>
  )
}
