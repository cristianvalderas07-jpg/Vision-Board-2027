import { useState } from 'react'
import { HandCoins, Plus, Trash2, Info } from 'lucide-react'
import { FinanceShell, Card } from '../../components/finance/FinanceShell'
import { EmptyState, Sheet, useConfirm } from '../../components/ui'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { useFinance, useFinanceActions } from '../../store/finance'
import { balances, fmtMoney, splitShares, r2, CURRENCIES } from '../../lib/finance'
import type { FinSplit } from '../../lib/types'
import { cx, todayISO } from '../../lib/utils'

export default function SplitsPage() {
  const { db } = useData()
  const fin = useFinance()
  const act = useFinanceActions()
  const confirm = useConfirm()
  const [newSplit, setNewSplit] = useState(false)
  const [settle, setSettle] = useState<{ currency: string; net: number } | null>(null)
  const [edit, setEdit] = useState<FinSplit | null>(null)
  const partner = fin.partner
  if (!partner)
    return (
      <FinanceShell title="Splits">
        <EmptyState title="Splits need both of you" body="Once you’re both signed in to OURS, shared expenses can be split here." />
      </FinanceShell>
    )
  const bal = balances(fin.myId, partner.id, db.fin_splits, db.fin_settlements)
  const openIds = new Set(bal.flatMap((b) => b.debts.filter((d) => !d.settled).map((d) => d.split.id)))
  const splits = [...db.fin_splits].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
  const setts = [...db.fin_settlements].sort((a, b) => b.date.localeCompare(a.date))
  const P = partner.display_name
  return (
    <FinanceShell title="Splits" actions={<button className="btn-accent rounded-full" onClick={() => setNewSplit(true)}><Plus size={16} /> Shared expense</button>}>
      <div className="grid gap-3 md:grid-cols-2">
        {bal.length === 0 ? (
          <Card><p className="font-serif text-2xl">All square</p><p className="text-sm text-ink-soft">Nothing split yet. When one of you pays for something you share, split it here — or tick “split it” when you add the expense.</p></Card>
        ) : bal.map((b) => (
          <Card key={b.currency}>
            <p className="font-serif text-[26px] leading-tight" aria-live="polite">
              {b.net > 0 ? `${P} owes you ${fmtMoney(b.net, b.currency)}` : b.net < 0 ? `You owe ${P} ${fmtMoney(-b.net, b.currency)}` : `All square in ${b.currency}`}
            </p>
            <p className="mt-1 text-xs text-ink-soft">
              {P}’s share of what you paid {fmtMoney(b.owedToA, b.currency)} − your share of what {P} paid {fmtMoney(b.owedToB, b.currency)} − {P} paid you back {fmtMoney(b.paidBtoA, b.currency)} + you paid {P} back {fmtMoney(b.paidAtoB, b.currency)} = <b>{fmtMoney(b.net, b.currency, { sign: true })}</b>
            </p>
            {b.net !== 0 && <button className="btn-primary mt-3" onClick={() => setSettle({ currency: b.currency, net: b.net })}><HandCoins size={15} /> Settle up</button>}
          </Card>
        ))}
      </div>
      <p className="mt-2 flex items-start gap-1.5 text-xs text-ink-soft"><Info size={13} className="mt-0.5 shrink-0" /> Each currency is kept separate. The oldest expenses count as settled first. Settling up moves money between you — it isn’t income or spending, and the original expense isn’t repeated.</p>

      <section className="mt-6" aria-label="Shared expenses">
        <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-ink-soft">Shared expenses</h2>
        {splits.length === 0 ? <p className="text-sm text-ink-soft">None yet.</p> : (
          <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
            {splits.map((s) => {
              const mine = s.paid_by === fin.myId
              const linked = s.transaction_id ? db.fin_transactions.find((t) => t.id === s.transaction_id) : undefined
              return (
                <li key={s.id}>
                  <button className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-ink/[.03]" onClick={() => setEdit(s)}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{s.title}</span>
                      <span className="text-xs text-ink-soft">{s.date} · paid by {mine ? 'you' : P}{linked ? ` · ${linked.visibility === 'personal' ? 'from your account' : 'shared account'}` : ''} · you {fmtMoney(Number(mine ? s.payer_share : s.other_share), s.currency)} · {P} {fmtMoney(Number(mine ? s.other_share : s.payer_share), s.currency)}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block tabular-nums">{fmtMoney(Number(s.total), s.currency)}</span>
                      <span className={cx('text-[11px]', openIds.has(s.id) ? 'text-[#b06f22]' : 'text-ink-soft')}>{Number(s.other_share) === 0 ? 'nothing owed' : openIds.has(s.id) ? 'open' : 'settled'}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="mt-6" aria-label="Settlements">
        <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-ink-soft">Paid back</h2>
        {setts.length === 0 ? <p className="text-sm text-ink-soft">No settlements yet.</p> : (
          <ul className="divide-y divide-line rounded-md border border-line bg-card text-sm">
            {setts.map((s) => (
              <li key={s.id} className="flex items-center gap-2 px-3 py-2">
                <span className="flex-1">{s.date} · {fin.nameOfUser(s.from_user)} → {fin.nameOfUser(s.to_user)}{s.notes ? ` · ${s.notes}` : ''}</span>
                <span className="tabular-nums">{fmtMoney(Number(s.amount), s.currency)}</span>
                <button className="btn-icon h-8 w-8" aria-label="Delete settlement" onClick={async () => { if (await confirm({ title: 'Delete this settlement?', body: 'The balance goes back to what it was before it. A movement recorded in an account for it stays (delete it in Transactions if needed).', confirm: 'Delete', danger: true })) act.removeSilently('fin_settlements', [s.id]) }}><Trash2 size={13} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {newSplit && <SplitSheet split={null} onClose={() => setNewSplit(false)} />}
      {edit && <SplitSheet split={edit} onClose={() => setEdit(null)} />}
      {settle && <SettleSheet currency={settle.currency} net={settle.net} onClose={() => setSettle(null)} />}
    </FinanceShell>
  )
}

function SplitSheet({ split, onClose }: { split: FinSplit | null; onClose: () => void }) {
  const { db } = useData()
  const fin = useFinance()
  const act = useFinanceActions()
  const toast = useToast()
  const confirm = useConfirm()
  const partner = fin.partner!
  const linked = split?.transaction_id ? db.fin_transactions.find((t) => t.id === split.transaction_id) : undefined
  const locked = !!split?.transaction_id // total & currency come from the expense
  const [title, setTitle] = useState(split?.title ?? '')
  const [total, setTotal] = useState(split ? String(split.total) : '')
  const [currency, setCurrency] = useState(split?.currency ?? fin.baseShared)
  const [date, setDate] = useState(split?.date ?? todayISO())
  const [cat, setCat] = useState(split?.category_id ?? '')
  const [paidBy, setPaidBy] = useState(split?.paid_by ?? fin.myId)
  const [method, setMethod] = useState<FinSplit['method']>(split?.method ?? 'equal')
  const [val, setVal] = useState(split ? (split.method === 'percent' ? String(split.payer_percent ?? 50) : String(split.payer_share)) : '50')
  const myAccounts = fin.accounts.filter((a) => !a.archived && a.visibility === 'personal' && a.owner_id === fin.myId && a.currency === currency)
  const [record, setRecord] = useState(false)
  const [acc, setAcc] = useState(myAccounts[0]?.id ?? '')
  const t = Number(total.replace(',', '.'))
  const sh = splitShares(t || 0, method, method === 'equal' ? undefined : Number(val.replace(',', '.')))
  const payerName = paidBy === fin.myId ? 'You' : partner.display_name
  const otherName = paidBy === fin.myId ? partner.display_name : 'you'
  const cats = fin.categories.filter((c) => c.kind === 'expense' && c.visibility === 'shared' && !c.archived)
  const save = async () => {
    if (!title.trim() || !(t > 0)) return
    const row = { title: title.trim(), total: t, currency, date, category_id: cat || null, paid_by: paidBy, other_user: paidBy === fin.myId ? partner.id : fin.myId, payer_share: sh.payer, other_share: sh.other, method, payer_percent: method === 'percent' ? Number(val) : null }
    if (split) await act.update('fin_splits', split.id, row)
    else {
      let transaction_id: string | null = null
      if (record && paidBy === fin.myId && acc) {
        const tx = await act.addTransaction({ kind: 'expense', title: row.title, amount: t, date, account_id: acc, category_id: cat || null })
        if (!tx) return
        transaction_id = tx.id
      }
      await act.createSplit({ ...row, transaction_id })
    }
    toast.show(sh.other > 0 ? `${otherName === 'you' ? 'You owe' : `${otherName} owes`} ${fmtMoney(sh.other, currency)}` : 'Saved')
    onClose()
  }
  return (
    <Sheet open onClose={onClose} eyebrow="Shared expense" title={split ? split.title : 'Split something'} theme="home"
      footer={<div className="flex items-center gap-2">
        {split && <button className="btn-icon hover:text-burgundy" aria-label="Delete split" onClick={async () => { if (await confirm({ title: `Delete the split “${split.title}”?`, body: linked ? 'The expense itself stays in your movements, counted in full again.' : 'The balance between you changes accordingly.', confirm: 'Delete', danger: true })) (act.removeSilently('fin_splits', [split.id]), onClose()) }}><Trash2 size={18} /></button>}
        <span className="flex-1" /><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!title.trim() || !(t > 0)} onClick={save}>Save</button>
      </div>}
    >
      <div className="space-y-3 pb-3 text-sm">
        <label className="block text-xs text-ink-soft">What<input className="field mt-1" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Dinner at Rosa’s" autoFocus={!split} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-ink-soft">Total<input className="field mt-1" inputMode="decimal" value={total} disabled={locked} onChange={(e) => setTotal(e.target.value)} aria-label="Total" /></label>
          <label className="text-xs text-ink-soft">Currency<select className="field mt-1" value={currency} disabled={locked} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="text-xs text-ink-soft">Date<input type="date" className="field mt-1" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
          <label className="text-xs text-ink-soft">Category<select className="field mt-1" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        </div>
        {locked && <p className="text-xs text-ink-soft">The total comes from the expense it splits{linked ? '' : ' (recorded by the other person)'}.</p>}
        <div className="flex gap-1.5" role="radiogroup" aria-label="Who paid">
          {[fin.myId, partner.id].map((id) => <button key={id} role="radio" aria-checked={paidBy === id} disabled={locked} className={cx('chip min-h-[36px]', paidBy === id && 'chip-on')} onClick={() => setPaidBy(id)}>{id === fin.myId ? 'I paid' : `${partner.display_name} paid`}</button>)}
        </div>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="How to split">
          {([['equal', '50/50'], ['percent', 'Percent'], ['amount', 'Amounts']] as const).map(([v, l]) => <button key={v} role="radio" aria-checked={method === v} className={cx('chip', method === v && 'chip-on')} onClick={() => (setMethod(v), setVal(v === 'percent' ? '50' : String(r2((t || 0) / 2))))}>{l}</button>)}
        </div>
        {method !== 'equal' && <label className="flex items-center gap-2 text-xs text-ink-soft">{payerName === 'You' ? 'Your' : `${payerName}’s`} part {method === 'percent' ? '(%)' : `(${currency})`}<input className="field w-24 py-1.5" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} aria-label="Payer's part" /></label>}
        <p className="rounded-md bg-ink/5 p-2 text-[13px]">{payerName} paid {fmtMoney(t || 0, currency)}: {payerName === 'You' ? 'your' : `${payerName}’s`} part <b>{fmtMoney(sh.payer, currency)}</b>, {otherName}{otherName === 'you' ? 'r' : '’s'} part <b>{fmtMoney(sh.other, currency)}</b> — {sh.other > 0 ? `${otherName === 'you' ? 'you owe' : `${otherName} owes`} ${fmtMoney(sh.other, currency)}` : 'nothing owed'}.</p>
        {!split && paidBy === fin.myId && myAccounts.length > 0 && (
          <div className="rounded-md border border-line p-2">
            <label className="flex items-center gap-2"><input type="checkbox" checked={record} onChange={(e) => setRecord(e.target.checked)} /> Also record it as an expense in my account</label>
            {record && <select className="field mt-2" value={acc} onChange={(e) => setAcc(e.target.value)} aria-label="My account">{myAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
          </div>
        )}
      </div>
    </Sheet>
  )
}

function SettleSheet({ currency, net, onClose }: { currency: string; net: number; onClose: () => void }) {
  const fin = useFinance()
  const act = useFinanceActions()
  const partner = fin.partner!
  const iPay = net < 0
  const [amount, setAmount] = useState(String(Math.abs(net)))
  const [date, setDate] = useState(todayISO())
  const [notes, setNotes] = useState('')
  const mine = fin.accounts.filter((a) => !a.archived && a.currency === currency && (a.visibility === 'shared' ? false : a.owner_id === fin.myId))
  const [acc, setAcc] = useState('')
  const a = Number(amount.replace(',', '.'))
  return (
    <Sheet open onClose={onClose} eyebrow="Settle up" title={iPay ? `You pay ${partner.display_name}` : `${partner.display_name} pays you`} theme="home"
      footer={<div className="flex gap-2"><button className="btn-ghost flex-1" onClick={onClose}>Cancel</button><button className="btn-primary flex-1" disabled={!(a > 0)} onClick={async () => { if (await act.settle({ from: iPay ? fin.myId : partner.id, to: iPay ? partner.id : fin.myId, amount: a, currency, date, notes: notes.trim() || null, myAccount: acc || null })) onClose() }}>Record</button></div>}
    >
      <div className="space-y-3 pb-3 text-sm">
        <label className="block text-xs text-ink-soft">Amount ({currency}) — outstanding {fmtMoney(Math.abs(net), currency)}<input className="field mt-1 text-xl" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Settlement amount" /></label>
        <label className="block text-xs text-ink-soft">Date<input type="date" className="field mt-1" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
        <label className="block text-xs text-ink-soft">Note<input className="field mt-1" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. bank transfer" /></label>
        {mine.length > 0 && (
          <label className="block text-xs text-ink-soft">Also record it in my account (optional — it moves the balance, but isn’t income or spending)
            <select className="field mt-1" value={acc} onChange={(e) => setAcc(e.target.value)}><option value="">— don’t —</option>{mine.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </label>
        )}
      </div>
    </Sheet>
  )
}
