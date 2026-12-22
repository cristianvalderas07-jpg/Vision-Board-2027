import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Archive, ArchiveRestore, Lock, Pencil, Plus, Scale, Trash2, Users2 } from 'lucide-react'
import { FinanceShell, Card } from '../../components/finance/FinanceShell'
import { TxEditor } from '../../components/finance/TxEditor'
import { EmptyState, Sheet, useConfirm } from '../../components/ui'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { useFinance, useFinanceActions } from '../../store/finance'
import { accountBalance, convert, fmtMoney, signed, CURRENCIES } from '../../lib/finance'
import type { FinAccount, FinTransaction } from '../../lib/types'
import { cx, todayISO } from '../../lib/utils'

const KIND: Record<FinAccount['kind'], string> = { cash: 'Cash', current: 'Current account', savings: 'Savings', shared: 'Joint account', credit_card: 'Credit card', other: 'Other' }

export default function AccountsPage() {
  const { db } = useData()
  const fin = useFinance()
  const act = useFinanceActions()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()
  const [edit, setEdit] = useState<FinAccount | 'new' | null>(null)
  const [recon, setRecon] = useState<FinAccount | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [tx, setTx] = useState<FinTransaction | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  useEffect(() => {
    if (params.get('new')) (setEdit('new'), setParams({}, { replace: true }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const today = todayISO()
  const groups = [
    { vis: 'personal' as const, l: 'Personal — only you see these', list: fin.accounts.filter((a) => a.visibility === 'personal' && a.owner_id === fin.myId) },
    { vis: 'shared' as const, l: 'Shared — you both see these', list: fin.accounts.filter((a) => a.visibility === 'shared') },
  ]
  return (
    <FinanceShell title="Accounts" actions={<button className="btn-accent rounded-full" onClick={() => setEdit('new')}><Plus size={16} /> New account</button>}>
      {fin.accounts.length === 0 ? (
        <EmptyState title="No accounts yet" body="Add the places your money lives: cash, a bank account, a savings account, your joint account. Balances are worked out from what you record — nothing connects to a bank." action={<button className="btn-primary" onClick={() => setEdit('new')}><Plus size={16} /> New account</button>} />
      ) : (
        <div className="space-y-6">
          {groups.map((g) => {
            const list = g.list.filter((a) => showArchived || !a.archived)
            const base = fin.baseFor(g.vis)
            let total = 0
            let approx = false
            let missing = false
            for (const a of list.filter((x) => !x.archived)) {
              const c = convert(accountBalance(a, db.fin_transactions), a.currency, base, today, db.fin_fx_rates)
              if (!c) missing = true
              else (total += c.value), (approx ||= c.approx)
            }
            return (
              <section key={g.vis} aria-label={g.l}>
                <h2 className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-[12px] font-semibold uppercase tracking-wide text-ink-soft">
                  <span className="flex items-center gap-1">{g.vis === 'personal' ? <Lock size={12} /> : <Users2 size={12} />} {g.l}</span>
                  {list.length > 0 && <span className="font-normal normal-case tracking-normal">total {approx ? '≈ ' : ''}{fmtMoney(total, base)}{missing ? ' (some need an exchange rate)' : ''}</span>}
                </h2>
                {list.length === 0 ? <p className="text-sm text-ink-soft">None yet.</p> : (
                  <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {list.map((a) => {
                      const bal = accountBalance(a, db.fin_transactions)
                      const moves = db.fin_transactions.filter((t) => t.account_id === a.id).sort((x, y) => y.date.localeCompare(x.date) || y.created_at.localeCompare(x.created_at))
                      return (
                        <li key={a.id}>
                          <Card className={cx(a.archived && 'opacity-60')}>
                            <div className="flex items-start gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-medium">{a.name}</div>
                                <div className="text-xs text-ink-soft">{KIND[a.kind]}{a.institution ? ` · ${a.institution}` : ''}{a.archived ? ' · archived' : ''}</div>
                              </div>
                              <button className="btn-icon h-8 w-8" aria-label={`Edit ${a.name}`} onClick={() => setEdit(a)}><Pencil size={14} /></button>
                            </div>
                            <div className={cx('mt-2 font-serif text-[28px] tabular-nums', bal < 0 && 'text-[#b8452f]')} aria-label={`${a.name} balance`}>{fmtMoney(bal, a.currency)}</div>
                            <div className="text-[11px] text-ink-soft">opening {fmtMoney(Number(a.initial_balance), a.currency)} + {moves.length} movement{moves.length === 1 ? '' : 's'}</div>
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              <button className="chip min-h-[32px]" onClick={() => setRecon(a)}><Scale size={12} /> Reconcile</button>
                              <button className="chip min-h-[32px]" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)}>Movements</button>
                              <button className="chip min-h-[32px]" onClick={() => act.update('fin_accounts', a.id, { archived: !a.archived })}>{a.archived ? <><ArchiveRestore size={12} /> Restore</> : <><Archive size={12} /> Archive</>}</button>
                              {moves.length === 0 && !db.fin_recurring.some((r) => r.account_id === a.id) && (
                                <button className="chip min-h-[32px] hover:text-burgundy" onClick={async () => { if (await confirm({ title: `Delete “${a.name}”?`, body: 'It has no movements.', confirm: 'Delete', danger: true })) act.removeSilently('fin_accounts', [a.id]) }}><Trash2 size={12} /> Delete</button>
                              )}
                            </div>
                            {open === a.id && (
                              <ul className="mt-3 max-h-[260px] divide-y divide-line overflow-y-auto border-t border-line text-[13px]">
                                {moves.slice(0, 50).map((t) => (
                                  <li key={t.id}>
                                    <button className="flex w-full items-center gap-2 py-1.5 text-left" onClick={() => setTx(t)}>
                                      <span className="w-14 shrink-0 text-ink-soft">{t.date.slice(5)}</span>
                                      <span className="min-w-0 flex-1 truncate">{t.title}</span>
                                      <span className="shrink-0 tabular-nums">{fmtMoney(signed(t), t.currency, { sign: true })}</span>
                                    </button>
                                  </li>
                                ))}
                                {moves.length === 0 && <li className="py-2 text-ink-soft">No movements yet.</li>}
                              </ul>
                            )}
                          </Card>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
            )
          })}
          {fin.accounts.some((a) => a.archived) && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived accounts</label>}
          <p className="text-xs text-ink-soft">Balances are always calculated from the opening balance and every recorded movement — there’s no balance you can type over. If the bank shows something else, “Reconcile” adds one adjustment for the difference and leaves history alone.</p>
        </div>
      )}
      {edit && <AccountSheet acc={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {recon && <ReconcileSheet acc={recon} onClose={() => setRecon(null)} />}
      {tx && <TxEditor tx={tx} onClose={() => setTx(null)} />}
    </FinanceShell>
  )
}

function AccountSheet({ acc, onClose }: { acc: FinAccount | null; onClose: () => void }) {
  const { db } = useData()
  const fin = useFinance()
  const act = useFinanceActions()
  const toast = useToast()
  const used = acc ? db.fin_transactions.some((t) => t.account_id === acc.id) : false
  const [name, setName] = useState(acc?.name ?? '')
  const [kind, setKind] = useState<FinAccount['kind']>(acc?.kind ?? 'current')
  const [vis, setVis] = useState<'personal' | 'shared'>(acc?.visibility ?? 'personal')
  const [currency, setCurrency] = useState(acc?.currency ?? fin.baseFor(vis))
  const [initial, setInitial] = useState(acc ? String(acc.initial_balance) : '0')
  const [opening, setOpening] = useState(acc?.opening_date ?? todayISO())
  const [inst, setInst] = useState(acc?.institution ?? '')
  const [notes, setNotes] = useState(acc?.notes ?? '')
  const save = async () => {
    if (!name.trim()) return
    const row = { name: name.trim(), kind, currency, initial_balance: Number(initial.replace(',', '.')) || 0, opening_date: opening || null, institution: inst.trim() || null, notes: notes.trim() || null }
    if (acc) await act.update('fin_accounts', acc.id, used ? { ...row, currency: acc.currency } : { ...row, visibility: vis })
    else await act.insert('fin_accounts', { ...row, visibility: vis, owner_id: fin.myId, position: fin.accounts.length + 1, archived: false } as Partial<FinAccount>)
    toast.show(acc ? 'Account saved' : 'Account added')
    onClose()
  }
  return (
    <Sheet open onClose={onClose} eyebrow="Account" title={acc ? acc.name : 'New account'} theme="home"
      footer={<div className="flex gap-2"><button className="btn-ghost flex-1" onClick={onClose}>Cancel</button><button className="btn-primary flex-1" disabled={!name.trim()} onClick={save}>Save</button></div>}
    >
      <div className="space-y-3 pb-3 text-sm">
        <label className="block text-xs text-ink-soft">Name<input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. ING everyday" autoFocus={!acc} /></label>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Whose account">
          {(['personal', 'shared'] as const).map((v) => (
            <button key={v} role="radio" aria-checked={vis === v} disabled={!!acc && used} className={cx('chip min-h-[38px]', vis === v && 'chip-on')} onClick={() => (setVis(v), !acc && setCurrency(fin.baseFor(v)), v === 'shared' && kind === 'current' && setKind('shared'))}>
              {v === 'personal' ? <><Lock size={12} /> Personal — only me</> : <><Users2 size={12} /> Shared — both of us</>}
            </button>
          ))}
        </div>
        {acc && used && <p className="text-xs text-ink-soft">It has movements, so who it belongs to and its currency stay as they are (every movement lives in its account’s space).</p>}
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-ink-soft">Type<select className="field mt-1" value={kind} onChange={(e) => setKind(e.target.value as FinAccount['kind'])}>{Object.entries(KIND).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label className="text-xs text-ink-soft">Currency<select className="field mt-1" value={currency} disabled={!!acc && used} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="text-xs text-ink-soft">Opening balance<input className="field mt-1" inputMode="decimal" value={initial} onChange={(e) => setInitial(e.target.value)} /></label>
          <label className="text-xs text-ink-soft">On<input type="date" className="field mt-1" value={opening} onChange={(e) => setOpening(e.target.value)} /></label>
        </div>
        <label className="block text-xs text-ink-soft">Bank (optional)<input className="field mt-1" value={inst} onChange={(e) => setInst(e.target.value)} /></label>
        <label className="block text-xs text-ink-soft">Notes<input className="field mt-1" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <p className="text-xs text-ink-soft">No bank logins, ever: OURS never connects to your bank. Never type card numbers or passwords here.</p>
      </div>
    </Sheet>
  )
}

function ReconcileSheet({ acc, onClose }: { acc: FinAccount; onClose: () => void }) {
  const { db } = useData()
  const act = useFinanceActions()
  const [date, setDate] = useState(todayISO())
  const [actual, setActual] = useState('')
  const current = accountBalance(acc, db.fin_transactions, date)
  const a = Number(actual.replace(',', '.'))
  return (
    <Sheet open onClose={onClose} eyebrow="Reconcile" title={acc.name} theme="home"
      footer={<div className="flex gap-2"><button className="btn-ghost flex-1" onClick={onClose}>Cancel</button><button className="btn-primary flex-1" disabled={actual.trim() === '' || Number.isNaN(a)} onClick={async () => { await act.reconcile(acc, current, a, date); onClose() }}>Adjust</button></div>}
    >
      <div className="space-y-3 pb-3 text-sm">
        <p>OURS says <b>{fmtMoney(current, acc.currency)}</b> on {date}. What does your bank say?</p>
        <label className="block text-xs text-ink-soft">Date<input type="date" className="field mt-1" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
        <label className="block text-xs text-ink-soft">Bank balance<input className="field mt-1" inputMode="decimal" value={actual} onChange={(e) => setActual(e.target.value)} aria-label="Bank balance" autoFocus /></label>
        {actual.trim() !== '' && !Number.isNaN(a) && <p className="text-xs text-ink-soft">One “Balance adjustment” of {fmtMoney(a - current, acc.currency, { sign: true })} will be added. It isn’t counted as income or spending, and no past movement is changed.</p>}
      </div>
    </Sheet>
  )
}
