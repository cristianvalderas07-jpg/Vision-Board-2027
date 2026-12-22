import { useMemo, useState } from 'react'
import { FileUp, Undo2 } from 'lucide-react'
import { Sheet, useConfirm } from '../ui'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { useFinance, useFinanceActions } from '../../store/finance'
import { parseCSV, parseAmount, parseDate, guessMapping, isDuplicate, fmtMoney, r2, type DecimalStyle, type DateFormat, type Mapping } from '../../lib/finance'
import type { FinImport, FinTransaction } from '../../lib/types'
import { cx } from '../../lib/utils'

interface Row { i: number; ok: boolean; reason?: string; date?: string; amount?: number; title?: string; category_id?: string | null; dup?: boolean; take: boolean }

/** CSV → preview → confirm. The file is read in this browser only; it is never uploaded or stored. */
export function ImportSheet({ onClose }: { onClose: () => void }) {
  const { db, insertMany, removeMany } = useData()
  const fin = useFinance()
  const act = useFinanceActions()
  const toast = useToast()
  const confirm = useConfirm()
  const [file, setFile] = useState<string | null>(null)
  const [rows, setRows] = useState<string[][]>([])
  const [hasHeader, setHasHeader] = useState(true)
  const [accountId, setAccountId] = useState(fin.accounts.find((a) => !a.archived && (a.visibility === 'shared' || a.owner_id === fin.myId))?.id ?? '')
  const [map, setMap] = useState<Mapping>({ date: -1, amount: -1, debit: -1, credit: -1, title: -1, category: -1 })
  const [dec, setDec] = useState<DecimalStyle>('dot')
  const [fmt, setFmt] = useState<DateFormat>('DMY')
  const [picks, setPicks] = useState<Record<number, boolean>>({})
  const [busy, setBusy] = useState(false)
  const usable = fin.accounts.filter((a) => !a.archived && (a.visibility === 'shared' || a.owner_id === fin.myId))
  const acc = usable.find((a) => a.id === accountId)
  const headers = hasHeader ? rows[0] ?? [] : (rows[0] ?? []).map((_, i) => `Column ${i + 1}`)
  const body = hasHeader ? rows.slice(1) : rows

  const load = async (f: File) => {
    if (f.size > 5 * 1024 * 1024) return toast.show('That file is over 5 MB — export a shorter period', { tone: 'error' })
    const text = await f.text()
    const r = parseCSV(text)
    if (r.length < 1) return toast.show('No rows found in that file', { tone: 'error' })
    setFile(f.name)
    setRows(r)
    const saved = acc ? (() => { try { return JSON.parse(localStorage.getItem(`ours-fin-import-${acc.id}`) || 'null') } catch { return null } })() : null
    const m = saved?.map && saved.cols === r[0].length ? saved.map : guessMapping(r[0])
    setMap(m)
    if (saved?.dec) setDec(saved.dec)
    if (saved?.fmt) setFmt(saved.fmt)
    else {
      // guess the decimal style from the amount column
      const sample = r.slice(1, 30).map((x) => x[m.amount >= 0 ? m.amount : m.debit] ?? '').join(' ')
      setDec(/\d,\d{2}(\D|$)/.test(sample) && !/\d\.\d{2}(\D|$)/.test(sample) ? 'comma' : 'dot')
    }
    setPicks({})
  }

  const parsed: Row[] = useMemo(() => {
    if (!acc) return []
    const cats = fin.categories.filter((c) => !c.archived && (c.visibility === 'shared' || acc.visibility === 'personal'))
    return body.map((r, i) => {
      const date = map.date >= 0 ? parseDate(r[map.date] ?? '', fmt) : null
      let amount: number | null = null
      if (map.amount >= 0) amount = parseAmount(r[map.amount] ?? '', dec)
      else if (map.debit >= 0 || map.credit >= 0) {
        const d = map.debit >= 0 ? parseAmount(r[map.debit] ?? '', dec) : null
        const c = map.credit >= 0 ? parseAmount(r[map.credit] ?? '', dec) : null
        amount = c ? Math.abs(c) : d ? -Math.abs(d) : null
      }
      const title = (map.title >= 0 ? r[map.title] : '')?.trim() || ''
      if (!date) return { i, ok: false, reason: 'date not readable', take: false }
      if (amount == null) return { i, ok: false, reason: 'amount not readable', take: false }
      if (amount === 0) return { i, ok: false, reason: 'amount is zero', take: false }
      const kind = amount > 0 ? 'income' : 'expense'
      const catName = map.category >= 0 ? (r[map.category] ?? '').trim().toLowerCase() : ''
      const category_id = catName ? cats.find((c) => c.kind === kind && c.name.toLowerCase() === catName)?.id ?? null : null
      const dup = !!isDuplicate({ date, amount, direction: amount > 0 ? 'in' : 'out', title: title || '(no description)' }, acc.id, db.fin_transactions)
      return { i, ok: true, date, amount, title: title || '(no description)', category_id, dup, take: picks[i] ?? !dup }
    })
  }, [body, map, dec, fmt, acc, fin.categories, db.fin_transactions, picks])
  const take = parsed.filter((r) => r.ok && r.take)
  const rejected = parsed.filter((r) => !r.ok)

  const run = async () => {
    if (!acc || !take.length) return
    if (!(await confirm({ title: `Import ${take.length} movement${take.length > 1 ? 's' : ''} into “${acc.name}”?`, body: `${rejected.length ? `${rejected.length} row${rejected.length > 1 ? 's' : ''} can’t be read and will be skipped. ` : ''}${parsed.filter((r) => r.ok && !r.take).length} unticked (possible duplicates or your choice) won’t be imported. You can undo the whole import later.`, confirm: 'Import' }))) return
    setBusy(true)
    try {
      localStorage.setItem(`ours-fin-import-${acc.id}`, JSON.stringify({ map, dec, fmt, cols: rows[0].length }))
      const imp = await act.insert('fin_imports', { visibility: acc.visibility, owner_id: fin.myId, account_id: acc.id, file_name: file, row_count: body.length, imported_count: 0, rejected_count: rejected.length, mapping: { ...map, dec, fmt } } as Partial<FinImport>)
      if (!imp) return
      let n = 0
      for (let k = 0; k < take.length; k += 200) {
        const chunk = take.slice(k, k + 200).map((r) => ({
          visibility: acc.visibility, owner_id: fin.myId, kind: r.amount! > 0 ? 'income' : 'expense', direction: r.amount! > 0 ? 'in' : 'out', title: r.title!.slice(0, 140), amount: r2(Math.abs(r.amount!)),
          currency: acc.currency, date: r.date!, account_id: acc.id, category_id: r.category_id ?? null, import_id: imp.id,
        })) as Partial<FinTransaction>[]
        const saved = await insertMany('fin_transactions', chunk)
        if (!saved) break
        n += saved.length
      }
      await act.update('fin_imports', imp.id, { imported_count: n })
      toast.show(`${n} movement${n === 1 ? '' : 's'} imported${rejected.length ? ` · ${rejected.length} rows skipped` : ''}`)
      onClose()
    } finally {
      setBusy(false)
    }
  }

  const history = db.fin_imports.filter((i) => i.visibility === 'shared' || i.owner_id === fin.myId).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const colSelect = (key: keyof Mapping, label: string) => (
    <label className="text-xs text-ink-soft">{label}
      <select className="field mt-1 py-1.5" value={map[key]} onChange={(e) => setMap({ ...map, [key]: Number(e.target.value) })}>
        <option value={-1}>—</option>
        {headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
      </select>
    </label>
  )
  return (
    <Sheet open onClose={onClose} eyebrow="Import" title="Movements from a CSV" theme="home"
      footer={rows.length > 0 && <div className="flex items-center gap-2"><span className="flex-1 text-xs text-ink-soft">{take.length} to import · {rejected.length} unreadable · {parsed.filter((r) => r.ok && r.dup).length} possible duplicates</span><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !take.length || !acc} onClick={run}>{busy ? 'Importing…' : `Import ${take.length}`}</button></div>}
    >
      <div className="space-y-4 pb-4 text-sm">
        <p className="text-xs text-ink-soft">Export a CSV from your bank’s website and pick it here. It’s read in this browser only — the file isn’t uploaded or kept. Nothing is added until you confirm.</p>
        <label className="block text-xs text-ink-soft">Into account
          <select className="field mt-1" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {usable.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}{a.visibility === 'shared' ? ' · shared' : ''}</option>)}
          </select>
        </label>
        <label className="flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-line bg-card/50 px-3 text-sm hover:bg-card">
          <FileUp size={16} /> {file ?? 'Choose a CSV file'}
          <input type="file" accept=".csv,text/csv,text/plain" className="sr-only" aria-label="CSV file" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
        </label>
        {rows.length > 0 && (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {colSelect('date', 'Date')}
              {colSelect('title', 'Description')}
              {colSelect('amount', 'Amount (+/−)')}
              {colSelect('debit', 'or: money out')}
              {colSelect('credit', 'and: money in')}
              {colSelect('category', 'Category (optional)')}
              <label className="text-xs text-ink-soft">Dates look like
                <select className="field mt-1 py-1.5" value={fmt} onChange={(e) => setFmt(e.target.value as DateFormat)}><option value="DMY">31/12/2027</option><option value="MDY">12/31/2027</option><option value="YMD">2027-12-31</option></select>
              </label>
              <label className="text-xs text-ink-soft">Decimals look like
                <select className="field mt-1 py-1.5" value={dec} onChange={(e) => setDec(e.target.value as DecimalStyle)}><option value="dot">1,234.56</option><option value="comma">1.234,56</option></select>
              </label>
              <label className="flex items-end gap-1 pb-2 text-xs"><input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} /> first row is headings</label>
            </div>
            <div className="max-h-[340px] overflow-auto rounded-md border border-line">
              <table className="w-full text-[12.5px]" aria-label="Preview">
                <thead className="sticky top-0 bg-card text-left text-ink-soft"><tr><th className="p-1.5"></th><th className="p-1.5">Date</th><th className="p-1.5">Description</th><th className="p-1.5 text-right">Amount</th><th className="p-1.5">Status</th></tr></thead>
                <tbody>
                  {parsed.slice(0, 300).map((r) => (
                    <tr key={r.i} className={cx('border-t border-line', !r.ok && 'text-ink-soft')}>
                      <td className="p-1.5">{r.ok && <input type="checkbox" checked={r.take} aria-label={`Import row ${r.i + 1}`} onChange={(e) => setPicks({ ...picks, [r.i]: e.target.checked })} />}</td>
                      <td className="p-1.5 whitespace-nowrap">{r.date ?? body[r.i][map.date] ?? ''}</td>
                      <td className="p-1.5">{r.title ?? body[r.i][map.title] ?? ''}</td>
                      <td className="p-1.5 text-right tabular-nums">{r.amount != null ? fmtMoney(r.amount, acc?.currency ?? 'EUR', { sign: true }) : ''}</td>
                      <td className="p-1.5">{!r.ok ? <span className="text-[#b8452f]">{r.reason}</span> : r.dup ? <span className="text-[#b06f22]">possible duplicate</span> : 'new'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {parsed.length > 300 && <p className="text-xs text-ink-soft">Showing the first 300 of {parsed.length} rows; all of them are imported.</p>}
          </>
        )}
        {history.length > 0 && (
          <section>
            <h3 className="label">Earlier imports</h3>
            <ul className="divide-y divide-line rounded-md border border-line">
              {history.slice(0, 8).map((h) => {
                const ids = db.fin_transactions.filter((t) => t.import_id === h.id).map((t) => t.id)
                return (
                  <li key={h.id} className="flex items-center gap-2 px-3 py-1.5 text-[13px]">
                    <span className="flex-1">{h.file_name ?? 'CSV'} · {h.created_at.slice(0, 10)} · {ids.length} still there</span>
                    {ids.length > 0 && <button className="chip min-h-[30px]" onClick={async () => { if (await confirm({ title: `Undo this import?`, body: `Deletes the ${ids.length} movements it added (edited ones too).`, confirm: 'Undo import', danger: true })) { await removeMany('fin_transactions', ids); toast.show('Import undone') } }}><Undo2 size={12} /> Undo</button>}
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </div>
    </Sheet>
  )
}
