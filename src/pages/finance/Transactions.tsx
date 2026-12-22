import { useMemo, useState } from 'react'
import { Download, Paperclip, Search, SlidersHorizontal, Upload, Users, X, ArrowLeftRight, Undo2 } from 'lucide-react'
import { FinanceShell, useFinView, SpaceBadge } from '../../components/finance/FinanceShell'
import { TxEditor } from '../../components/finance/TxEditor'
import { ImportSheet } from '../../components/finance/ImportSheet'
import { EmptyState } from '../../components/ui'
import { useData } from '../../store/data'
import { useFinance } from '../../store/finance'
import { fmtMoney, inSpace, signed, toCSV, monthKey } from '../../lib/finance'
import type { FinKind, FinTransaction } from '../../lib/types'
import { cx } from '../../lib/utils'

type Sort = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'
const KINDS: { v: FinKind; l: string }[] = [
  { v: 'expense', l: 'Expenses' }, { v: 'income', l: 'Income' }, { v: 'transfer', l: 'Transfers' }, { v: 'refund', l: 'Refunds' }, { v: 'adjustment', l: 'Adjustments' }, { v: 'settlement', l: 'Settlements' },
]

export function downloadText(name: string, text: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export default function TransactionsPage() {
  const view = useFinView()
  const { db } = useData()
  const fin = useFinance()
  const [q, setQ] = useState('')
  const [filters, setFilters] = useState(false)
  const [kinds, setKinds] = useState<FinKind[]>([])
  const [cat, setCat] = useState('')
  const [acc, setAcc] = useState('')
  const [who, setWho] = useState('')
  const [sort, setSort] = useState<Sort>('date_desc')
  const [editing, setEditing] = useState<FinTransaction | null>(null)
  const [importing, setImporting] = useState(false)

  const splitTx = useMemo(() => new Set(db.fin_splits.map((s) => s.transaction_id).filter(Boolean)), [db.fin_splits])
  const catOf = (id: string | null) => (id ? fin.categories.find((c) => c.id === id) : undefined)
  const accOf = (id: string) => fin.accounts.find((a) => a.id === id)
  const needle = q.trim().toLowerCase()
  const catIds = useMemo(() => (cat ? new Set([cat, ...fin.categories.filter((c) => c.parent_id === cat).map((c) => c.id)]) : null), [cat, fin.categories])
  const rows = db.fin_transactions
    .filter((t) => inSpace(t.visibility, t.owner_id, view.space, fin.myId))
    .filter((t) => t.date >= view.range.start && t.date <= view.range.end)
    .filter((t) => !kinds.length || kinds.includes(t.kind))
    .filter((t) => !catIds || (t.category_id && catIds.has(t.category_id)))
    .filter((t) => !acc || t.account_id === acc)
    .filter((t) => !who || t.created_by === who || (!t.created_by && t.owner_id === who))
    .filter((t) => !needle || t.title.toLowerCase().includes(needle) || (t.notes ?? '').toLowerCase().includes(needle) || (catOf(t.category_id)?.name ?? '').toLowerCase().includes(needle) || String(t.amount).includes(needle))
    .sort((a, b) => (sort === 'date_desc' ? b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at) : sort === 'date_asc' ? a.date.localeCompare(b.date) : sort === 'amount_desc' ? Number(b.amount) - Number(a.amount) : Number(a.amount) - Number(b.amount)))
  const groups = sort.startsWith('date') ? [...new Set(rows.map((t) => monthKey(t.date)))].map((m) => ({ m, list: rows.filter((t) => monthKey(t.date) === m) })) : [{ m: '', list: rows }]
  const active = kinds.length + (cat ? 1 : 0) + (acc ? 1 : 0) + (who ? 1 : 0)
  const accounts = fin.accountsIn(view.space)
  const people = db.profiles

  const exportCsv = () => {
    const header = ['Date', 'Amount', 'Currency', 'Type', 'Category', 'Account', 'Added by', 'Space', 'Description', 'Notes']
    const data = rows.map((t) => [t.date, signed(t).toFixed(2), t.currency, t.kind, catOf(t.category_id)?.name ?? '', accOf(t.account_id)?.name ?? '', fin.nameOfUser(t.created_by ?? t.owner_id).replace('You', fin.me?.display_name ?? 'Me'), t.visibility, t.title, t.notes ?? ''])
    downloadText(`ours-movements-${view.range.start}-to-${view.range.end}.csv`, toCSV([header, ...data]))
  }

  return (
    <FinanceShell
      title="Transactions"
      view={view}
      actions={
        <>
          <button className="chip min-h-[40px]" onClick={() => setImporting(true)}><Upload size={14} /> Import CSV</button>
          <button className="chip min-h-[40px]" disabled={!rows.length} onClick={exportCsv}><Download size={14} /> Export</button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input className="field rounded-full pl-9 pr-9" placeholder="Search description, category, amount…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search movements" />
          {q && <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-ink-soft" aria-label="Clear search" onClick={() => setQ('')}><X size={14} /></button>}
        </div>
        <button className={cx('chip min-h-[40px]', filters && 'chip-on')} aria-expanded={filters} onClick={() => setFilters((f) => !f)}><SlidersHorizontal size={14} /> Filters{active ? ` · ${active}` : ''}</button>
        <select className="field w-auto rounded-full py-2 text-[13px]" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="date_desc">Newest first</option><option value="date_asc">Oldest first</option><option value="amount_desc">Largest first</option><option value="amount_asc">Smallest first</option>
        </select>
      </div>
      {filters && (
        <div className="mt-3 space-y-2 rounded-md border border-line bg-card/60 p-3 text-sm">
          <div className="flex flex-wrap gap-1.5">
            {KINDS.map((k) => {
              const on = kinds.includes(k.v)
              return <button key={k.v} aria-pressed={on} className={cx('chip', on && 'chip-on')} onClick={() => setKinds(on ? kinds.filter((x) => x !== k.v) : [...kinds, k.v])}>{k.l}</button>
            })}
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <select className="field" aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">All categories</option>
              {fin.categories.filter((c) => !c.parent_id).map((c) => <option key={c.id} value={c.id}>{c.kind === 'income' ? '↓ ' : ''}{c.name}</option>)}
            </select>
            <select className="field" aria-label="Account" value={acc} onChange={(e) => setAcc(e.target.value)}>
              <option value="">All accounts</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <select className="field" aria-label="Added by" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Added by anyone</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
            </select>
          </div>
        </div>
      )}

      <div className="mt-4 space-y-5">
        {rows.length === 0 ? (
          <EmptyState title="No movements" body={active || needle ? 'Nothing matches these filters in this period.' : 'Use the + button to add one, or import a CSV from your bank.'} />
        ) : (
          groups.map((g) => {
            const inn = g.list.filter((t) => t.kind === 'income').reduce((a, t) => a + Number(t.amount), 0)
            const out = g.list.filter((t) => t.kind === 'expense').reduce((a, t) => a + Number(t.amount), 0)
            const cur = new Set(g.list.map((t) => t.currency))
            return (
              <section key={g.m || 'all'} aria-label={g.m || 'Movements'}>
                {g.m && (
                  <h2 className="mb-1.5 flex items-baseline justify-between gap-2 text-[12px] font-semibold uppercase tracking-wide text-ink-soft">
                    <span>{new Date(`${g.m}-15T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
                    {cur.size === 1 && <span className="font-normal normal-case tracking-normal">in {fmtMoney(inn, [...cur][0])} · out {fmtMoney(out, [...cur][0])}</span>}
                  </h2>
                )}
                <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
                  {g.list.map((t) => {
                    const c = catOf(t.category_id)
                    const a = accOf(t.account_id)
                    const sign = signed(t)
                    return (
                      <li key={t.id}>
                        <button className="flex min-h-[56px] w-full items-center gap-3 px-3 py-2 text-left hover:bg-ink/[.03]" onClick={() => setEditing(t)}>
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white" style={{ background: c?.color ?? (t.kind === 'transfer' ? '#6b7fa8' : '#9aa3b2') }}>
                            {t.kind === 'transfer' ? <ArrowLeftRight size={14} /> : t.kind === 'refund' ? <Undo2 size={14} /> : <span className="text-[11px] font-semibold">{(c?.name ?? t.title).slice(0, 2)}</span>}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px]">{t.title}</span>
                            <span className="flex flex-wrap items-center gap-x-2 text-[11.5px] text-ink-soft">
                              <span>{new Date(t.date + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                              <span>{t.kind === 'transfer' ? (t.counterparty_label ? `${t.direction === 'out' ? 'to' : 'from'} ${t.counterparty_label}` : 'transfer') : c?.name ?? 'No category'}</span>
                              <span>{a?.name}</span>
                              <SpaceBadge vis={t.visibility} />
                              {t.visibility === 'shared' && t.created_by && <span>by {fin.nameOfUser(t.created_by)}</span>}
                              {t.receipt_path && <Paperclip size={11} aria-label="Has a receipt" />}
                              {splitTx.has(t.id) && <Users size={11} aria-label="Split" />}
                            </span>
                          </span>
                          <span className={cx('shrink-0 text-right tabular-nums', t.kind === 'income' || t.kind === 'refund' ? 'text-[#3f7a3b] dark:text-[#9fd19b]' : t.kind === 'expense' ? '' : 'text-ink-soft')}>
                            {fmtMoney(sign, t.currency, { sign: true })}
                            {t.original_amount && <span className="block text-[11px] text-ink-soft">{fmtMoney(Number(t.original_amount), t.original_currency!)}</span>}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })
        )}
      </div>
      {editing && <TxEditor tx={editing} onClose={() => setEditing(null)} />}
      {importing && <ImportSheet onClose={() => setImporting(false)} />}
    </FinanceShell>
  )
}
