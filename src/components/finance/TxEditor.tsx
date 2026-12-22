import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, Copy, Lock, Trash2, Undo2, Users2, Receipt } from 'lucide-react'
import { Sheet, useConfirm } from '../ui'
import { SingleImageField } from '../ImageFields'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { useFinance, useFinanceActions } from '../../store/finance'
import { fmtMoney, r2, splitShares, CURRENCIES } from '../../lib/finance'
import type { FinAccount, FinTransaction } from '../../lib/types'
import { cx, todayISO } from '../../lib/utils'

type Mode = 'expense' | 'income' | 'transfer'
const KIND_LABEL: Record<string, string> = { income: 'Income', expense: 'Expense', transfer: 'Transfer', refund: 'Refund', adjustment: 'Adjustment', settlement: 'Settlement' }

export function TxEditor({ tx, onClose, defaultSpace = 'personal', preset, onSaved }: { tx: FinTransaction | null; onClose: () => void; defaultSpace?: 'personal' | 'shared'; preset?: Partial<FinTransaction>; onSaved?: (t: FinTransaction) => void }) {
  const { db, missing } = useData()
  /** migration 012 adds fin_transactions.experience_id */
  const futureReady = !missing.has('experience_categories')
  const fin = useFinance()
  const act = useFinanceActions()
  const toast = useToast()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const t = tx ? db.fin_transactions.find((x) => x.id === tx.id) ?? tx : null
  const legs = t?.transfer_id ? db.fin_transactions.filter((x) => x.transfer_id === t.transfer_id) : []
  const [mode, setMode] = useState<Mode>(t ? (t.kind === 'income' ? 'income' : t.kind === 'transfer' ? 'transfer' : 'expense') : (preset?.kind as Mode) ?? 'expense')
  const [vis, setVis] = useState<'personal' | 'shared'>(t?.visibility ?? defaultSpace)
  const usable = fin.accounts.filter((a) => !a.archived && (a.visibility === 'shared' || a.owner_id === fin.myId))
  const inVis = usable.filter((a) => a.visibility === vis)
  const lastAcc = localStorage.getItem(`ours-fin-last-acc-${vis}`)
  const [accountId, setAccountId] = useState<string>(t?.account_id ?? preset?.account_id ?? (inVis.find((a) => a.id === lastAcc) ?? inVis[0])?.id ?? '')
  const [toId, setToId] = useState<string>(legs.find((l) => l.direction === 'in')?.account_id ?? '')
  const [amount, setAmount] = useState(t ? String(legs.find((l) => l.direction === 'out')?.amount ?? t.amount) : preset?.amount ? String(preset.amount) : '')
  const [toAmount, setToAmount] = useState(legs.find((l) => l.direction === 'in') ? String(legs.find((l) => l.direction === 'in')!.amount) : '')
  const [title, setTitle] = useState(t?.title ?? preset?.title ?? '')
  const [categoryId, setCategoryId] = useState<string | null>(t?.category_id ?? preset?.category_id ?? null)
  const [date, setDate] = useState(t?.date ?? preset?.date ?? todayISO())
  const [notes, setNotes] = useState(t?.notes ?? '')
  const [receipt, setReceipt] = useState<string | null>(t?.receipt_path ?? null)
  const [placeId, setPlaceId] = useState<string | null>(t?.place_id ?? preset?.place_id ?? null)
  const [experienceId, setExperienceId] = useState<string | null>(t?.experience_id ?? preset?.experience_id ?? null)
  const [listId, setListId] = useState<string | null>(t?.shopping_list_id ?? preset?.shopping_list_id ?? null)
  const [origAmount, setOrigAmount] = useState(t?.original_amount ? String(t.original_amount) : '')
  const [origCur, setOrigCur] = useState(t?.original_currency ?? '')
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [refunding, setRefunding] = useState(false)
  const existingSplit = t ? db.fin_splits.find((s) => s.transaction_id === t.id) : undefined
  const [split, setSplit] = useState(false)
  const [splitMethod, setSplitMethod] = useState<'equal' | 'percent' | 'amount'>('equal')
  const [splitValue, setSplitValue] = useState('50')

  const acc = usable.find((a) => a.id === accountId) as FinAccount | undefined
  const toAcc = usable.find((a) => a.id === toId)
  const kindCats = useMemo(() => fin.categories.filter((c) => !c.archived && c.kind === (mode === 'income' ? 'income' : 'expense') && (c.visibility === 'shared' || vis === 'personal')), [fin.categories, mode, vis])
  const top = kindCats.filter((c) => !c.parent_id)
  const num = (s: string) => Number(s.replace(',', '.'))
  const amt = num(amount)
  const readOnlyKind = t && !['income', 'expense', 'transfer'].includes(t.kind)
  const canSplit = mode === 'expense' && vis === 'personal' && !!fin.partner && !existingSplit && (!t || t.owner_id === fin.myId)
  const shares = splitShares(amt || 0, splitMethod, splitMethod === 'equal' ? undefined : num(splitValue))
  const receiptFolder = vis === 'shared' ? 'finance/shared' : `finance/personal/${fin.myId}`

  if (!usable.length)
    return (
      <Sheet open onClose={onClose} title="First, an account" eyebrow="Our Finances" theme="home">
        <p className="mb-3 text-sm text-ink-soft">Every movement belongs to an account (cash, a bank account, a card…). Add one in Accounts — it takes a few seconds.</p>
        <button className="btn-primary" onClick={() => (onClose(), navigate('/finances/accounts?new=1'))}>Go to Accounts</button>
      </Sheet>
    )

  const save = async () => {
    if (!(amt > 0)) return toast.show('Enter an amount', { tone: 'error' })
    if (!acc) return toast.show('Choose an account', { tone: 'error' })
    setBusy(true)
    try {
      localStorage.setItem(`ours-fin-last-acc-${vis}`, acc.id)
      if (mode === 'transfer') {
        if (!toAcc || toAcc.id === acc.id) return toast.show('Choose a different account to move the money to', { tone: 'error' })
        if (t && legs.length) {
          // same accounts: edit both legs together; otherwise make it again
          const out = legs.find((l) => l.direction === 'out')!
          const inn = legs.find((l) => l.direction === 'in')!
          if (out.account_id === acc.id && inn.account_id === toAcc.id) {
            const arrive = acc.currency === toAcc.currency ? amt : num(toAmount)
            await act.saveTransaction(out, { amount: amt, date, title: title || out.title, notes: notes || null })
            await act.saveTransaction(inn, { amount: arrive, date, notes: notes || null })
            toast.show('Transfer saved')
            return onClose()
          }
          if (!(await act.deleteTransaction(t))) return
        }
        const r = await act.transfer({ from: acc.id, to: toAcc.id, amount: amt, toAmount: num(toAmount), date, title: title || undefined, notes: notes || null })
        if (r) (toast.show(`Moved ${fmtMoney(amt, acc.currency)} — not income or spending`), onClose())
        return
      }
      const fields: Partial<FinTransaction> = {
        kind: t && readOnlyKind ? t.kind : mode, title: title.trim() || kindCats.find((c) => c.id === categoryId)?.name || (mode === 'income' ? 'Income' : 'Expense'),
        amount: amt, date, account_id: acc.id, category_id: categoryId, notes: notes.trim() || null, receipt_path: receipt, place_id: placeId, shopping_list_id: listId, ...(futureReady ? { experience_id: experienceId } : {}),
        original_amount: origAmount && origCur ? num(origAmount) : null, original_currency: origAmount && origCur ? origCur : null,
      }
      if (t) {
        await act.saveTransaction(t, fields)
        if (existingSplit && (r2(amt) !== Number(existingSplit.total) || existingSplit.currency !== acc.currency)) toast.show('The split of this expense still has the old total — update it in Splits', { tone: 'error' })
        else toast.show('Saved')
        return onClose()
      }
      const saved = await act.addTransaction(fields as any)
      if (!saved) return
      onSaved?.(saved)
      if (split && canSplit && fin.partner) {
        const cat = categoryId ? fin.categories.find((c) => c.id === categoryId) : undefined
        await act.createSplit({ title: saved.title, date, total: saved.amount, currency: saved.currency, category_id: cat?.visibility === 'shared' ? cat.id : null, paid_by: fin.myId, other_user: fin.partner.id, payer_share: shares.payer, other_share: shares.other, method: splitMethod, payer_percent: splitMethod === 'percent' ? num(splitValue) : null, transaction_id: saved.id })
        toast.show(`Saved · ${fin.partner.display_name} owes you ${fmtMoney(shares.other, saved.currency)}`)
      } else toast.show(`${mode === 'income' ? 'Income' : 'Expense'} saved`)
      onClose()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!t) return
    const extra = t.transfer_id ? ' Both sides of the transfer are removed.' : existingSplit ? ' Its split stays in Splits without the link.' : ''
    if (!(await confirm({ title: `Delete “${t.title}”?`, body: `${fmtMoney(Number(t.amount), t.currency)} on ${t.date}.${extra} This can’t be undone.`, confirm: 'Delete', danger: true }))) return
    if (await act.deleteTransaction(t)) (toast.show('Deleted'), onClose())
  }

  if (refunding && t) return <RefundSheet t={t} onClose={onClose} />

  const accountOptions = (list: FinAccount[]) => list.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}{a.visibility === 'shared' ? ' · shared' : ''}</option>)
  return (
    <Sheet
      open
      onClose={onClose}
      eyebrow={t ? KIND_LABEL[t.kind] : 'New'}
      title={t ? t.title : mode === 'transfer' ? 'Move money' : mode === 'income' ? 'Add income' : 'Add an expense'}
      theme="home"
      footer={
        <div className="flex items-center gap-1.5">
          {t && <button className="btn-icon hover:text-burgundy" aria-label="Delete movement" onClick={remove}><Trash2 size={18} /></button>}
          {t && !t.transfer_id && t.kind !== 'refund' && <button className="btn-icon" aria-label="Duplicate movement" onClick={async () => { if (await act.duplicate(t)) (toast.show('Duplicated with today’s date'), onClose()) }}><Copy size={17} /></button>}
          {t?.kind === 'expense' && <button className="btn-icon" aria-label="Record a refund" onClick={() => setRefunding(true)}><Undo2 size={17} /></button>}
          <span className="flex-1" />
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || uploading || !(amt > 0)} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      }
    >
      <div className="space-y-4 pb-4">
        {!t && (
          <div className="flex gap-1.5" role="radiogroup" aria-label="Type">
            {(['expense', 'income', 'transfer'] as Mode[]).map((m) => (
              <button key={m} role="radio" aria-checked={mode === m} className={cx('chip min-h-[38px] flex-1 justify-center', mode === m && 'chip-on')} onClick={() => (setMode(m), setCategoryId(null))}>{KIND_LABEL[m]}</button>
            ))}
          </div>
        )}
        {readOnlyKind && <p className="rounded-md bg-ink/5 p-2 text-xs text-ink-soft">{t!.kind === 'refund' ? 'A refund: it reduces the expense it refunds and is never counted as income.' : t!.kind === 'adjustment' ? 'A balance adjustment from reconciling: not income or spending.' : 'A settlement between you: not income or spending.'}</p>}

        {mode !== 'transfer' && !t && (
          <div className="inline-flex rounded-full border border-line bg-card p-0.5" role="radiogroup" aria-label="Whose money">
            {(['personal', 'shared'] as const).map((v) => (
              <button key={v} role="radio" aria-checked={vis === v} className={cx('flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-[13px] font-medium', vis === v ? 'bg-ink text-card' : 'text-ink-soft')} onClick={() => {
                setVis(v)
                const list = usable.filter((a) => a.visibility === v)
                setAccountId((list.find((a) => a.id === localStorage.getItem(`ours-fin-last-acc-${v}`)) ?? list[0])?.id ?? '')
              }}>
                {v === 'personal' ? <Lock size={12} /> : <Users2 size={12} />} {v === 'personal' ? 'Personal' : 'Shared'}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2">
          <label className="flex-1">
            <span className="label">{mode === 'transfer' ? 'Amount moved' : 'Amount'}</span>
            <div className="relative">
              <input className="field pr-14 text-[28px] font-semibold tabular-nums" inputMode="decimal" autoFocus={!t} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" aria-label="Amount" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-soft">{acc?.currency ?? ''}</span>
            </div>
          </label>
          <label className="w-[150px]">
            <span className="label">Date</span>
            <input type="date" className="field" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
        </div>

        {mode !== 'transfer' && (
          <div>
            <span className="label">Category</span>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Category">
              {top.map((c) => {
                const subs = kindCats.filter((x) => x.parent_id === c.id)
                const on = categoryId === c.id || subs.some((x) => x.id === categoryId)
                return (
                  <button key={c.id} role="radio" aria-checked={on} className={cx('chip min-h-[34px]', on && 'chip-on')} onClick={() => setCategoryId(c.id)}>
                    <i className="h-2 w-2 rounded-full" style={{ background: c.color }} /> {c.name}{c.visibility === 'personal' && <Lock size={10} />}
                  </button>
                )
              })}
            </div>
            {categoryId && kindCats.some((x) => x.parent_id === (fin.categories.find((c) => c.id === categoryId)?.parent_id ?? categoryId)) && (
              <select className="field mt-2" aria-label="Subcategory" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {(() => {
                  const parent = fin.categories.find((c) => c.id === categoryId)?.parent_id ?? categoryId
                  return [fin.categories.find((c) => c.id === parent)!, ...kindCats.filter((x) => x.parent_id === parent)].map((c) => <option key={c.id} value={c.id}>{c.parent_id ? `↳ ${c.name}` : `${c.name} (no subcategory)`}</option>)
                })()}
              </select>
            )}
          </div>
        )}

        <label className="block">
          <span className="label">{mode === 'transfer' ? 'From' : 'Account'}</span>
          <select className="field" value={accountId} onChange={(e) => setAccountId(e.target.value)} disabled={!!t && !!t.transfer_id && legs.length < 2}>
            {!acc && <option value="">Choose…</option>}
            {mode === 'transfer' ? accountOptions(usable) : accountOptions(inVis)}
          </select>
          {mode !== 'transfer' && inVis.length === 0 && <span className="mt-1 block text-xs text-ink-soft">No {vis} account yet — add one in Accounts.</span>}
        </label>
        {mode === 'transfer' && (
          <>
            <label className="block">
              <span className="label">To</span>
              <select className="field" value={toId} onChange={(e) => setToId(e.target.value)}>
                <option value="">Choose…</option>
                {accountOptions(usable.filter((a) => a.id !== accountId))}
              </select>
            </label>
            {acc && toAcc && acc.currency !== toAcc.currency && (
              <label className="block">
                <span className="label">Amount that arrives ({toAcc.currency})</span>
                <input className="field" inputMode="decimal" value={toAmount} onChange={(e) => setToAmount(e.target.value)} placeholder="what the bank gave you" />
              </label>
            )}
            {acc && toAcc && acc.visibility !== toAcc.visibility && <p className="text-xs text-ink-soft">Between your personal and a shared account: the other person sees the shared side (“from {fin.me?.display_name}”), never your account.</p>}
            <p className="text-xs text-ink-soft">A transfer is never counted as income or spending.</p>
          </>
        )}

        <label className="block">
          <span className="label">Description</span>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={mode === 'transfer' ? 'e.g. Monthly to joint' : 'e.g. Woolworths'} maxLength={140} />
        </label>

        {canSplit && (
          <div className="rounded-md border border-line bg-card/60 p-3 text-sm">
            <label className="flex items-center gap-2 font-medium">
              <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={split} onChange={(e) => setSplit(e.target.checked)} />
              Shared with {fin.partner!.display_name} — split it
            </label>
            {split && (
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="How to split">
                  {([['equal', '50/50'], ['percent', 'Percent'], ['amount', 'Amounts']] as const).map(([v, l]) => (
                    <button key={v} role="radio" aria-checked={splitMethod === v} className={cx('chip', splitMethod === v && 'chip-on')} onClick={() => (setSplitMethod(v), setSplitValue(v === 'percent' ? '50' : String(r2((amt || 0) / 2))))}>{l}</button>
                  ))}
                </div>
                {splitMethod !== 'equal' && (
                  <label className="flex items-center gap-2 text-xs text-ink-soft">
                    Your part {splitMethod === 'percent' ? '(%)' : `(${acc?.currency ?? ''})`}
                    <input className="field w-24 py-1.5" inputMode="decimal" value={splitValue} onChange={(e) => setSplitValue(e.target.value)} aria-label="Your part" />
                  </label>
                )}
                <p className="text-xs">You: <b>{fmtMoney(shares.payer, acc?.currency ?? 'EUR')}</b> · {fin.partner!.display_name}: <b>{fmtMoney(shares.other, acc?.currency ?? 'EUR')}</b> (owed to you). {fin.partner!.display_name} sees the split, not your account. Your reports count only your part.</p>
              </div>
            )}
          </div>
        )}
        {existingSplit && <p className="text-xs text-ink-soft">Split: you {fmtMoney(Number(existingSplit.payer_share), existingSplit.currency)} · {fin.nameOfUser(existingSplit.other_user)} {fmtMoney(Number(existingSplit.other_share), existingSplit.currency)}. Your reports count only your part.</p>}
        {t?.transfer_id && legs.length < 2 && <p className="text-xs text-ink-soft">The other side of this transfer is in {t.counterparty_label ?? 'the other person'}’s personal space — only they can change or delete it.</p>}

        {mode !== 'transfer' && (
          <>
            <button type="button" className="flex w-full items-center justify-between border-t border-line pt-3 text-sm font-medium" aria-expanded={more} onClick={() => setMore((m) => !m)}>
              More — receipt, notes, place, foreign currency
              <ChevronDown size={16} className={cx('transition', more && 'rotate-180')} />
            </button>
            {more && (
              <div className="space-y-3">
                <div>
                  <span className="label flex items-center gap-1"><Receipt size={13} /> Receipt or photo</span>
                  <SingleImageField value={receipt} onChange={setReceipt} folder={receiptFolder} label="Receipt" onBusy={setUploading} />
                  <p className="mt-1 text-[11px] text-ink-soft">{vis === 'personal' ? 'Stored privately: only you can open it.' : 'Shared: you both can open it.'}</p>
                </div>
                <label className="block text-xs text-ink-soft">Notes<textarea className="field mt-1 min-h-[60px]" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
                <label className="block text-xs text-ink-soft">Place from Our Map (optional)
                  <select className="field mt-1" value={placeId ?? ''} onChange={(e) => setPlaceId(e.target.value || null)}>
                    <option value="">— none —</option>
                    {[...db.map_places].sort((a, b) => a.name.localeCompare(b.name)).map((p) => <option key={p.id} value={p.id}>{p.name}{p.city ? ` · ${p.city}` : ''}</option>)}
                  </select>
                </label>
                {futureReady && mode === 'expense' && db.bucket_list_items.some((e) => !e.archived_at) && (
                  <label className="block text-xs text-ink-soft">Experience it was for (optional)
                    <select className="field mt-1" value={experienceId ?? ''} onChange={(e) => setExperienceId(e.target.value || null)}>
                      <option value="">— none —</option>
                      {db.bucket_list_items.filter((e) => !e.archived_at || e.id === experienceId).map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
                    </select>
                  </label>
                )}
                {db.shopping_lists.length > 0 && mode === 'expense' && (
                  <label className="block text-xs text-ink-soft">Shopping list it paid for (optional)
                    <select className="field mt-1" value={listId ?? ''} onChange={(e) => setListId(e.target.value || null)}>
                      <option value="">— none —</option>
                      {[...db.shopping_lists].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 30).map((l) => <option key={l.id} value={l.id}>{l.name}{l.completed_at ? ` · ${l.completed_at.slice(0, 10)}` : ' · open'}</option>)}
                    </select>
                  </label>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-ink-soft">Paid abroad: amount there
                    <input className="field mt-1" inputMode="decimal" value={origAmount} onChange={(e) => setOrigAmount(e.target.value)} placeholder="e.g. 12000" />
                  </label>
                  <label className="text-xs text-ink-soft">Its currency
                    <select className="field mt-1" value={origCur} onChange={(e) => setOrigCur(e.target.value)}>
                      <option value="">—</option>
                      {CURRENCIES.filter((c) => c !== acc?.currency).map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </label>
                </div>
                {t?.fx_rate && <p className="text-[11px] text-ink-soft">Converted to {t.fx_base} at {Number(t.fx_rate).toFixed(4)} ({t.fx_source}, {t.fx_date}) — kept as it was.</p>}
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  )
}

function RefundSheet({ t, onClose }: { t: FinTransaction; onClose: () => void }) {
  const { db } = useData()
  const act = useFinanceActions()
  const done = db.fin_transactions.filter((x) => x.refund_of === t.id)
  const left = r2(Number(t.amount) - done.reduce((a, x) => a + Number(x.amount), 0))
  const [amount, setAmount] = useState(String(left))
  const [date, setDate] = useState(todayISO())
  const [note, setNote] = useState('')
  return (
    <Sheet open onClose={onClose} eyebrow="Refund" title={t.title} theme="home"
      footer={<div className="flex gap-2"><button className="btn-ghost flex-1" onClick={onClose}>Cancel</button><button className="btn-primary flex-1" disabled={!(Number(amount.replace(',', '.')) > 0)} onClick={async () => { if (await act.refund(t, Number(amount.replace(',', '.')), date, note || undefined)) onClose() }}>Record refund</button></div>}
    >
      <div className="space-y-3 pb-3">
        <p className="text-sm text-ink-soft">The original expense ({fmtMoney(Number(t.amount), t.currency)}) stays as it is; the refund reduces it in reports and isn’t counted as income. {done.length > 0 && `Already refunded: ${fmtMoney(Number(t.amount) - left, t.currency)}.`}</p>
        <label className="block text-xs text-ink-soft">Amount (up to {fmtMoney(left, t.currency)})<input className="field mt-1" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Refund amount" /></label>
        <label className="block text-xs text-ink-soft">Date<input type="date" className="field mt-1" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
        <label className="block text-xs text-ink-soft">Note<input className="field mt-1" value={note} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
    </Sheet>
  )
}
