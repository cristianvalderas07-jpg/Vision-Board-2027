import { useState } from 'react'
import { Lock, Plus, Trash2, Archive, ArchiveRestore } from 'lucide-react'
import { Sheet, useConfirm } from '../ui'
import { useData } from '../../store/data'
import { useFinance, useFinanceActions } from '../../store/finance'
import { CURRENCIES } from '../../lib/finance'
import type { FinCategory } from '../../lib/types'
import { cx, todayISO } from '../../lib/utils'

const COLORS = ['#4f9a6a', '#c0603c', '#4f8fb5', '#8a5fb0', '#d08a3c', '#c2607e', '#3f9c9c', '#b9873a', '#6b7fa8', '#7c8aa5']

/** Base currencies, exchange rates and categories. */
export function FinanceSettings({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'currency' | 'categories'>('currency')
  return (
    <Sheet open onClose={onClose} title="Finance settings" eyebrow="Our Finances" theme="home">
      <div className="mb-4 flex gap-1.5" role="tablist">
        <button role="tab" aria-selected={tab === 'currency'} className={cx('chip', tab === 'currency' && 'chip-on')} onClick={() => setTab('currency')}>Currencies & rates</button>
        <button role="tab" aria-selected={tab === 'categories'} className={cx('chip', tab === 'categories' && 'chip-on')} onClick={() => setTab('categories')}>Categories</button>
      </div>
      {tab === 'currency' ? <Currencies /> : <Categories />}
    </Sheet>
  )
}

function Currencies() {
  const { db } = useData()
  const fin = useFinance()
  const act = useFinanceActions()
  const [base, setBaseCur] = useState('EUR')
  const [quote, setQuote] = useState('AUD')
  const [date, setDate] = useState(todayISO())
  const [rate, setRate] = useState('')
  const [checking, setChecking] = useState<string | null>(null)
  const rates = [...db.fin_fx_rates].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30)
  return (
    <div className="space-y-5 pb-4 text-sm">
      <section>
        <h3 className="label">Base currencies (totals are shown in these)</h3>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-ink-soft"><Lock size={10} className="inline" /> My personal money
            <select className="field mt-1" value={fin.basePersonal} onChange={(e) => act.setBase('personal', e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
          </label>
          <label className="text-xs text-ink-soft">Shared money
            <select className="field mt-1" value={fin.baseShared} onChange={(e) => act.setBase('shared', e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
          </label>
        </div>
        <p className="mt-1 text-xs text-ink-soft">Every movement keeps its original amount and currency. Changing a base only changes how totals are shown; converted totals are marked “approx.”.</p>
      </section>
      <section>
        <h3 className="label">Exchange rates</h3>
        <p className="mb-2 text-xs text-ink-soft">Downloaded from Frankfurter (European Central Bank data, free, no account) when a movement needs one, and saved here. A rate you enter yourself (e.g. your bank’s) wins over the downloaded one for that day. Saved rates are never changed.</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-ink-soft">Date<input type="date" className="field mt-1 w-auto py-1.5" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
          <label className="text-xs text-ink-soft">1<select className="field mt-1 w-auto py-1.5" value={base} onChange={(e) => setBaseCur(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="text-xs text-ink-soft">=<input className="field mt-1 w-24 py-1.5" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="1.65" aria-label="Rate" /></label>
          <label className="text-xs text-ink-soft">&nbsp;<select className="field mt-1 w-auto py-1.5" value={quote} onChange={(e) => setQuote(e.target.value)} aria-label="Quote currency">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <button className="btn-ghost min-h-[40px]" disabled={!(Number(rate.replace(',', '.')) > 0) || base === quote} onClick={async () => { await act.addManualRate(date, base, quote, Number(rate.replace(',', '.'))); setRate('') }}><Plus size={14} /> Save my rate</button>
          <button className="btn-ghost min-h-[40px]" disabled={base === quote} onClick={async () => {
            setChecking('…')
            const r = await act.ensureRate(base, quote, date)
            setChecking(r ? `1 ${base} = ${r.rate} ${quote} (${r.source}, ${r.date})` : 'Couldn’t download a rate (offline, or not available) — enter it yourself.')
          }}>Get rate</button>
        </div>
        {checking && <p className="mt-1 text-xs" aria-live="polite">{checking}</p>}
        {rates.length > 0 && (
          <ul className="mt-3 divide-y divide-line rounded-md border border-line">
            {rates.map((r) => (
              <li key={r.id} className="flex items-center gap-2 px-3 py-1.5 text-[13px]">
                <span className="flex-1 tabular-nums">{r.date} · 1 {r.base} = {Number(r.rate)} {r.quote}</span>
                <span className="text-[11px] text-ink-soft">{r.source === 'manual' ? 'yours' : 'ECB'}</span>
                {r.source === 'manual' && <button className="btn-icon h-8 w-8" aria-label="Delete this rate" onClick={() => act.removeSilently('fin_fx_rates', [r.id])}><Trash2 size={13} /></button>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function Categories() {
  const { db } = useData()
  const fin = useFinance()
  const act = useFinanceActions()
  const confirm = useConfirm()
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [name, setName] = useState('')
  const [parent, setParent] = useState('')
  const [personal, setPersonal] = useState(false)
  const list = fin.categories.filter((c) => c.kind === kind)
  const used = (c: FinCategory) => db.fin_transactions.some((t) => t.category_id === c.id) || db.fin_recurring.some((r) => r.category_id === c.id) || db.fin_splits.some((s) => s.category_id === c.id) || list.some((x) => x.parent_id === c.id)
  const row = (c: FinCategory, depth: number) => (
    <li key={c.id} className={cx('flex items-center gap-2 py-1.5', c.archived && 'opacity-50')} style={{ paddingLeft: depth * 18 }}>
      <input type="color" className="h-6 w-6 cursor-pointer rounded-full border border-line bg-transparent" value={c.color} aria-label={`Colour of ${c.name}`} onChange={(e) => act.update('fin_categories', c.id, { color: e.target.value })} />
      <input className="field flex-1 py-1" defaultValue={c.name} aria-label="Category name" onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && act.update('fin_categories', c.id, { name: e.target.value.trim() })} />
      {c.visibility === 'personal' && <Lock size={12} className="text-ink-soft" aria-label="Only you see it" />}
      <button className="btn-icon h-8 w-8" aria-label={c.archived ? `Restore ${c.name}` : `Archive ${c.name}`} onClick={() => act.update('fin_categories', c.id, { archived: !c.archived })}>{c.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}</button>
      {!used(c) && <button className="btn-icon h-8 w-8" aria-label={`Delete ${c.name}`} onClick={async () => { if (await confirm({ title: `Delete “${c.name}”?`, confirm: 'Delete', danger: true })) act.removeSilently('fin_categories', [c.id]) }}><Trash2 size={14} /></button>}
    </li>
  )
  return (
    <div className="space-y-4 pb-4 text-sm">
      <div className="flex gap-1.5" role="tablist">
        {(['expense', 'income'] as const).map((k) => <button key={k} role="tab" aria-selected={kind === k} className={cx('chip', kind === k && 'chip-on')} onClick={() => setKind(k)}>{k === 'expense' ? 'Spending' : 'Income'}</button>)}
      </div>
      <p className="text-xs text-ink-soft">Renaming a category keeps its history (reports use the category, not its name). Categories in use can be archived, not deleted.</p>
      <ul className="divide-y divide-line">
        {list.filter((c) => !c.parent_id).map((c) => [row(c, 0), ...list.filter((x) => x.parent_id === c.id).map((x) => row(x, 1))])}
      </ul>
      <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
        <label className="flex-1 text-xs text-ink-soft">New category<input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Coffee" /></label>
        <label className="text-xs text-ink-soft">Inside
          <select className="field mt-1 w-auto" value={parent} onChange={(e) => setParent(e.target.value)}>
            <option value="">— top level —</option>
            {list.filter((c) => !c.parent_id && !c.archived && (c.visibility === 'shared' || personal)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="flex min-h-[40px] items-center gap-1 text-xs"><input type="checkbox" checked={personal} onChange={(e) => (setPersonal(e.target.checked), setParent(''))} /> <Lock size={11} /> only me</label>
        <button className="btn-primary min-h-[40px]" disabled={!name.trim()} onClick={async () => {
          await act.insert('fin_categories', { visibility: personal ? 'personal' : 'shared', owner_id: fin.myId, kind, name: name.trim(), parent_id: parent || null, color: COLORS[list.length % COLORS.length], position: list.length + 1, archived: false } as any)
          setName('')
        }}><Plus size={14} /> Add</button>
      </div>
    </div>
  )
}
