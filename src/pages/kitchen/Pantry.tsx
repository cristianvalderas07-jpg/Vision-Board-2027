import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Minus, Plus, Search, ShoppingCart, Snowflake, Refrigerator, Package, Box, Trash2 } from 'lucide-react'
import { KitchenShell } from '../../components/kitchen/KitchenShell'
import { EmptyState, Sheet } from '../../components/ui'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { useKitchen } from '../../store/kitchen'
import { daysUntil, fmtQty, freshness, isLow, normalizeName, parseLine, unitDef, UNIT_CHOICES, findIngredient } from '../../lib/kitchen'
import type { PantryItem, PantryLocation, ShoppingItem, ShoppingList } from '../../lib/types'
import { cx, fmtDate, todayISO } from '../../lib/utils'

const LOC: Record<PantryLocation, { l: string; icon: typeof Box }> = {
  fridge: { l: 'Fridge', icon: Refrigerator },
  freezer: { l: 'Freezer', icon: Snowflake },
  cupboard: { l: 'Pantry cupboard', icon: Package },
  other: { l: 'Other', icon: Box },
}
type Show = 'all' | 'soon' | 'expired' | 'low' | 'finished'

/** a sensible − / + step for the unit and amount */
export function stepFor(q: number, unit: string | null) {
  const u = unitDef(unit)
  if (u.dim === 'count' || u.dim === 'none') return 1
  if (u.code === 'kg' || u.code === 'l') return q >= 2 ? 0.5 : 0.25
  if (u.code === 'g' || u.code === 'ml') return q >= 500 ? 100 : q >= 100 ? 50 : 10
  return 1
}

export default function PantryPage() {
  const { db, insert } = useData()
  const k = useKitchen()
  const toast = useToast()
  const today = todayISO()
  const [q, setQ] = useState('')
  const [loc, setLoc] = useState<PantryLocation | 'all'>('all')
  const [show, setShow] = useState<Show>('all')
  const [sort, setSort] = useState<'expiry' | 'name' | 'recent'>('expiry')
  const [edit, setEdit] = useState<PantryItem | 'new' | null>(null)
  const ings = useMemo(() => new Map(db.ingredients.map((i) => [i.id, i])), [db.ingredients])
  const live = db.pantry_items.filter((p) => !p.finished_at)
  const low = (p: PantryItem) => isLow(p, p.ingredient_id ? ings.get(p.ingredient_id) : null)
  const counts = {
    expired: live.filter((p) => freshness(p, today) === 'expired').length,
    soon: live.filter((p) => freshness(p, today) === 'soon').length,
    low: live.filter(low).length,
  }
  const needle = normalizeName(q)
  const list = db.pantry_items
    .filter((p) => (show === 'finished' ? !!p.finished_at : !p.finished_at))
    .filter((p) => loc === 'all' || p.location === loc)
    .filter((p) => !needle || normalizeName(p.name).includes(needle))
    .filter((p) => show === 'all' || show === 'finished' || (show === 'soon' && freshness(p, today) === 'soon') || (show === 'expired' && freshness(p, today) === 'expired') || (show === 'low' && low(p)))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'recent' ? b.updated_at.localeCompare(a.updated_at) : (a.expires_on ?? '9999').localeCompare(b.expires_on ?? '9999') || a.name.localeCompare(b.name)))

  const addToList = async (p: PantryItem) => {
    let list = db.shopping_lists.filter((l) => l.status === 'active').sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
    if (!list) list = (await insert('shopping_lists', { name: 'Shopping list', status: 'active' } as Partial<ShoppingList>))!
    if (!list) return
    if (db.shopping_items.some((i) => i.list_id === list.id && !i.purchased && (p.ingredient_id ? i.ingredient_id === p.ingredient_id : i.name === p.name))) return toast.show(`${p.name} is already on the list`)
    await insert('shopping_items', { list_id: list.id, ingredient_id: p.ingredient_id, name: p.name, quantity: null, unit: null, category_id: p.category_id, source: 'manual', manual_edit: false, purchased: false, position: Date.now() / 1e6, note: 'running low' } as Partial<ShoppingItem>)
    toast.show(`${p.name} added to “${list.name}”`)
  }

  return (
    <KitchenShell
      title="Our Pantry"
      actions={<button className="btn-accent rounded-full" onClick={() => setEdit('new')}><Plus size={16} /> Add</button>}
    >
      {(counts.expired > 0 || counts.soon > 0 || counts.low > 0) && (
        <div className="mb-4 flex flex-wrap gap-2" aria-label="Needs attention">
          {counts.expired > 0 && <button className="chip min-h-[36px] border-[#c2412d]/50 text-[#c2412d]" onClick={() => setShow('expired')}><AlertTriangle size={13} /> {counts.expired} expired</button>}
          {counts.soon > 0 && <button className="chip min-h-[36px] border-[#d08a3c]/60 text-[#b06f22]" onClick={() => setShow('soon')}>{counts.soon} expiring in 3 days</button>}
          {counts.low > 0 && <button className="chip min-h-[36px]" onClick={() => setShow('low')}>{counts.low} running low</button>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input className="field rounded-full pl-9" placeholder="Search the pantry" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the pantry" />
        </div>
        <select className="field w-auto rounded-full py-2" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="expiry">Expires first</option><option value="name">A → Z</option><option value="recent">Recently changed</option>
        </select>
      </div>
      <div className="-mx-5 mt-3 flex gap-1.5 overflow-x-auto px-5 no-scrollbar md:mx-0 md:px-0">
        {(['all', ...Object.keys(LOC)] as (PantryLocation | 'all')[]).map((l) => (
          <button key={l} aria-pressed={loc === l} className={cx('chip min-h-[36px]', loc === l && 'chip-on')} onClick={() => setLoc(l)}>{l === 'all' ? 'Everywhere' : LOC[l].l}</button>
        ))}
        <span className="mx-1 w-px shrink-0 bg-line" />
        {(['all', 'soon', 'expired', 'low', 'finished'] as Show[]).map((s) => (
          <button key={s} aria-pressed={show === s} className={cx('chip min-h-[36px]', show === s && 'chip-on')} onClick={() => setShow(s)}>
            {{ all: 'In stock', soon: 'Expiring soon', expired: 'Expired', low: 'Running low', finished: 'Finished' }[s]}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {db.pantry_items.length === 0 ? (
          <EmptyState art={<Package size={40} className="text-accent" />} title="The pantry is empty" body="Add what you have at home, or tick things off the shopping list and put them away from there." action={<button className="btn-primary" onClick={() => setEdit('new')}><Plus size={16} /> Add something</button>} />
        ) : list.length === 0 ? (
          <p className="text-sm text-ink-soft">Nothing here.</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card" aria-label="Pantry items">
            {list.map((p) => {
              const fr = freshness(p, today)
              const L = LOC[p.location]
              const isLowNow = low(p)
              const step = stepFor(Number(p.quantity), p.unit)
              return (
                <li key={p.id} className={cx('flex items-center gap-2 px-3 py-2', fr === 'expired' && 'bg-[#c2412d]/[.06]', fr === 'soon' && 'bg-[#d08a3c]/[.07]')}>
                  <L.icon size={16} className="shrink-0 text-ink-soft" aria-label={L.l} />
                  <button className="min-w-0 flex-1 text-left" onClick={() => setEdit(p)}>
                    <span className="block truncate text-[15px]">{p.name}</span>
                    <span className="flex flex-wrap gap-x-2 text-[11.5px] text-ink-soft">
                      {p.expires_on && <span className={cx(fr === 'expired' && 'font-medium text-[#c2412d]', fr === 'soon' && 'font-medium text-[#b06f22]')}>{fr === 'expired' ? `expired ${fmtDate(p.expires_on, { day: 'numeric', month: 'short' })}` : daysUntil(p.expires_on, today) === 0 ? 'expires today' : `expires ${fmtDate(p.expires_on, { day: 'numeric', month: 'short' })}`}</span>}
                      {isLowNow && <span className="font-medium text-accent">running low</span>}
                      {p.finished_at && <span>finished {fmtDate(p.finished_at.slice(0, 10), { day: 'numeric', month: 'short' })}</span>}
                    </span>
                  </button>
                  {!p.finished_at ? (
                    <div className="flex items-center gap-0.5" role="group" aria-label={`${p.name} amount`}>
                      <button className="btn-icon h-9 w-9" aria-label={`Use some ${p.name}`} disabled={Number(p.quantity) <= 0} onClick={() => k.adjustPantry(p, -step)}><Minus size={15} /></button>
                      <span className="min-w-[64px] text-center text-sm font-medium tabular-nums" aria-live="polite">{fmtQty(Number(p.quantity), p.unit) || '0'}</span>
                      <button className="btn-icon h-9 w-9" aria-label={`Add more ${p.name}`} onClick={() => k.adjustPantry(p, step)}><Plus size={15} /></button>
                      {isLowNow && <button className="btn-icon h-9 w-9" aria-label={`Add ${p.name} to the shopping list`} onClick={() => addToList(p)}><ShoppingCart size={15} /></button>}
                      <button className="btn-icon h-9 w-9" aria-label={`${p.name} is finished`} onClick={() => k.finishPantry(p)}><CheckCircle2 size={16} /></button>
                    </div>
                  ) : (
                    <button className="chip" onClick={() => addToList(p)}><ShoppingCart size={12} /> Buy again</button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
      {edit && <PantrySheet item={edit === 'new' ? null : db.pantry_items.find((x) => x.id === edit.id) ?? edit} onClose={() => setEdit(null)} />}
    </KitchenShell>
  )
}

function PantrySheet({ item, onClose }: { item: PantryItem | null; onClose: () => void }) {
  const { db, update, removeWithUndo, nameOf, insert } = useData()
  const k = useKitchen()
  const [text, setText] = useState(item?.name ?? '')
  const [qty, setQty] = useState(item ? String(item.quantity) : '')
  const [unit, setUnit] = useState(item?.unit ?? 'pc')
  const [location, setLocation] = useState<PantryLocation>(item?.location ?? 'cupboard')
  const [expires, setExpires] = useState(item?.expires_on ?? '')
  const [notes, setNotes] = useState(item?.notes ?? '')
  const ing = item?.ingredient_id ? db.ingredients.find((i) => i.id === item.ingredient_id) : findIngredient(db.ingredients, item ? item.name : parseLine(text).name)
  const [lowAt, setLowAt] = useState(ing?.low_stock != null ? String(ing.low_stock) : '')
  const moves = item ? db.pantry_movements.filter((m) => m.pantry_item_id === item.id).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8) : []
  const save = async () => {
    if (!item) {
      // "2 l milk" works in one box
      const p = parseLine(text)
      const name = p.name.trim()
      if (!name) return
      const ingredient = await k.ensureIngredient(name)
      const quantity = qty.trim() ? Number(qty.replace(',', '.')) : p.quantity ?? 1
      await k.addToPantry({ ingredient_id: ingredient?.id ?? null, name: ingredient?.name ?? name, quantity: Math.max(0, quantity), unit: qty.trim() ? unit : p.unit ?? unit, location, expires_on: expires || null })
      if (ingredient && lowAt.trim()) await update('ingredients', ingredient.id, { low_stock: Number(lowAt.replace(',', '.')), low_stock_unit: qty.trim() ? unit : p.unit ?? unit })
    } else {
      const nq = Math.max(0, Number(qty.replace(',', '.')) || 0)
      const change = nq - Number(item.quantity)
      await update('pantry_items', item.id, { name: text.trim() || item.name, quantity: nq, unit, location, expires_on: expires || null, notes: notes.trim() || null, finished_at: nq > 0 ? null : item.finished_at })
      if (change) await data_logMove(item, change)
      if (ing && (lowAt.trim() ? Number(lowAt.replace(',', '.')) : null) !== ing.low_stock) await update('ingredients', ing.id, { low_stock: lowAt.trim() ? Number(lowAt.replace(',', '.')) : null, low_stock_unit: unit })
    }
    onClose()
  }
  const data_logMove = (p: PantryItem, change: number) => insert('pantry_movements', { pantry_item_id: p.id, ingredient_id: p.ingredient_id, name: p.name, change, unit: p.unit, reason: 'manual' } as any)
  const parsed = !item && text.trim() ? parseLine(text) : null
  return (
    <Sheet open onClose={onClose} eyebrow="Our Pantry" title={item ? item.name : 'Add to the pantry'} theme="home"
      footer={
        <div className="flex items-center gap-2">
          {item && <button className="btn-icon hover:text-burgundy" aria-label="Delete from the pantry" onClick={() => (removeWithUndo('pantry_items', item, { label: item.name, message: `${item.name} deleted from the pantry` }), onClose())}><Trash2 size={18} /></button>}
          <span className="flex-1" />
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!text.trim()} onClick={save}>{item ? 'Save' : 'Add'}</button>
        </div>
      }
    >
      <div className="space-y-3 pb-3">
        <label className="block text-xs text-ink-soft">{item ? 'Name' : 'What (you can type “1 kg rice”)'}
          <input className="field mt-1" value={text} onChange={(e) => setText(e.target.value)} autoFocus={!item} placeholder="1 kg rice" />
        </label>
        {parsed && !qty && parsed.quantity != null && <p className="-mt-1 text-xs text-ink-soft">→ {fmtQty(parsed.quantity, parsed.unit)} of {parsed.name}{findIngredient(db.ingredients, parsed.name) ? ' (already in the catalogue)' : ' (new ingredient)'}</p>}
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-ink-soft">Amount<input className="field mt-1" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder={parsed?.quantity != null ? String(parsed.quantity) : '1'} /></label>
          <label className="text-xs text-ink-soft">Unit
            <select className="field mt-1" value={unit} onChange={(e) => setUnit(e.target.value)}>
              {UNIT_CHOICES.filter((u) => u.dim !== 'none').map((u) => <option key={u.code} value={u.code}>{u.code === 'pc' ? 'pieces' : u.label}</option>)}
            </select>
          </label>
          <label className="text-xs text-ink-soft">Where
            <select className="field mt-1" value={location} onChange={(e) => setLocation(e.target.value as PantryLocation)}>
              {Object.entries(LOC).map(([v, x]) => <option key={v} value={v}>{x.l}</option>)}
            </select>
          </label>
          <label className="text-xs text-ink-soft">Expires (optional)<input type="date" className="field mt-1" value={expires} onChange={(e) => setExpires(e.target.value)} /></label>
        </div>
        <label className="block text-xs text-ink-soft">Tell us when it’s running low at (optional, same unit)
          <input className="field mt-1" inputMode="decimal" value={lowAt} onChange={(e) => setLowAt(e.target.value)} placeholder="e.g. 2" />
        </label>
        {item && <label className="block text-xs text-ink-soft">Notes<input className="field mt-1" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>}
        {item && (
          <p className="text-xs text-ink-soft">Added by {nameOf(item.created_by)} · {fmtDate(item.created_at.slice(0, 10))} · last changed {fmtDate(item.updated_at.slice(0, 10))}{item.updated_by ? ` by ${nameOf(item.updated_by)}` : ''}</p>
        )}
        {moves.length > 0 && (
          <section aria-label="Recent changes">
            <h3 className="label">Recent changes</h3>
            <ul className="space-y-0.5 text-[13px]">
              {moves.map((m) => (
                <li key={m.id} className="flex gap-2">
                  <span className={cx('w-20 shrink-0 tabular-nums', m.change > 0 ? 'text-[#3f7a3b] dark:text-[#9fd19b]' : 'text-ink-soft')}>{m.change > 0 ? '+' : '−'}{fmtQty(Math.abs(Number(m.change)), m.unit)}</span>
                  <span className="flex-1 text-ink-soft">{{ purchase: 'bought', meal: 'used in a meal', manual: 'changed by hand', finished: 'finished' }[m.reason]} · {nameOf(m.created_by)} · {fmtDate(m.created_at.slice(0, 10), { day: 'numeric', month: 'short' })}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Sheet>
  )
}
