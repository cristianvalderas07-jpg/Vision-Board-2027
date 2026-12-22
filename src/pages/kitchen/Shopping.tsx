import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Archive, CheckCheck, ChevronDown, History, ListPlus, Plus, RefreshCw, Tags, Trash2, Wand2, PackagePlus, Copy, Info } from 'lucide-react'
import { KitchenShell, money } from '../../components/kitchen/KitchenShell'
import { CategoryManager } from '../../components/calendar/CategoryManager'
import { EmptyState, ProgressBar, Sheet, useConfirm } from '../../components/ui'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { useKitchen } from '../../store/kitchen'
import { TxEditor } from '../../components/finance/TxEditor'
import { fmtQty, parseLine, UNIT_CHOICES, weekStart, addDaysISO, SLOT_LABEL, type Slot } from '../../lib/kitchen'
import type { PantryItem, ShoppingItem, ShoppingList } from '../../lib/types'
import { cx, fmtDate, todayISO } from '../../lib/utils'

type Filter = 'all' | 'todo' | 'done' | 'manual' | 'recipes'
const FILTERS: { v: Filter; l: string }[] = [
  { v: 'all', l: 'All' },
  { v: 'todo', l: 'To buy' },
  { v: 'done', l: 'Purchased' },
  { v: 'manual', l: 'Added by hand' },
  { v: 'recipes', l: 'From recipes' },
]

export default function ShoppingPage() {
  const data = useData()
  const { db, update, setting, insert } = data
  const k = useKitchen()
  const toast = useToast()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()
  const today = todayISO()
  const active = db.shopping_lists.filter((l) => l.status === 'active').sort((a, b) => b.created_at.localeCompare(a.created_at))
  const [listId, setListId] = useState<string | null>(null)
  const list = (listId && db.shopping_lists.find((l) => l.id === listId)) || active[0] || null
  const [filter, setFilter] = useState<Filter>('all')
  const [gen, setGen] = useState<{ start: string; end: string } | null>(null)
  const [editing, setEditing] = useState<ShoppingItem | null>(null)
  const [adding, setAdding] = useState('')
  const [toPantry, setToPantry] = useState<ShoppingItem[] | null>(null)
  const [history, setHistory] = useState(false)
  const [cats, setCats] = useState(false)
  const currency = setting<string>('currency', 'AUD')

  // from the planner: ?start=&end= opens "make the list for this week"
  useEffect(() => {
    const s = params.get('start')
    const e = params.get('end')
    if (s && e) {
      setGen({ start: s, end: e })
      setParams({}, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const items = useMemo(() => (list ? db.shopping_items.filter((i) => i.list_id === list.id) : []), [db.shopping_items, list])
  const shown = items.filter((i) => filter === 'all' || (filter === 'todo' && !i.purchased) || (filter === 'done' && i.purchased) || (filter === 'manual' && i.source === 'manual') || (filter === 'recipes' && i.source === 'recipes'))
  const shopCats = db.kitchen_categories.filter((c) => c.kind === 'shop').sort((a, b) => a.position - b.position)
  const groups = [...shopCats.map((c) => ({ id: c.id, name: c.name, color: c.color })), { id: '', name: 'Other', color: '#7c8aa5' }]
    .map((g) => ({ ...g, items: shown.filter((i) => (i.category_id ?? '') === g.id || (g.id === '' && i.category_id && !shopCats.some((c) => c.id === i.category_id))).sort((a, b) => Number(a.purchased) - Number(b.purchased) || a.name.localeCompare(b.name)) }))
    .filter((g) => g.items.length)
  // "Other" exists as a real category too: fold the no-category items into it
  const otherCat = shopCats.find((c) => c.name.toLowerCase() === 'other')
  const merged = otherCat ? groups.reduce<typeof groups>((acc, g) => {
    if (g.id === '') {
      const o = acc.find((x) => x.id === otherCat.id)
      if (o) o.items.push(...g.items)
      else acc.push({ ...g, id: otherCat.id, name: otherCat.name, color: otherCat.color })
    } else acc.push(g)
    return acc
  }, []) : groups
  const bought = items.filter((i) => i.purchased).length
  const notInPantry = items.filter((i) => i.purchased && !i.pantry_item_id && i.quantity != null)
  const cost = items.reduce((a, i) => a + (i.price ?? 0), 0)

  const tick = async (i: ShoppingItem) => {
    const on = !i.purchased
    await k.togglePurchased(i, on)
    if (on && i.quantity != null && !i.pantry_item_id) toast.show(`Got ${i.name}`, { ms: 4000, action: { label: 'Add to pantry', run: () => setToPantry([{ ...i, purchased: true }]) } })
  }

  const addManual = async () => {
    const raw = adding.trim()
    if (!raw || !list) return
    const p = parseLine(raw)
    const ing = await k.ensureIngredient(p.name)
    await data_insert(list, { ingredient_id: ing?.id ?? null, name: ing?.name ?? p.name, quantity: p.quantity, unit: p.quantity == null ? null : p.unit, note: p.note, category_id: ing?.shop_category_id ?? null })
    setAdding('')
  }
  const data_insert = (l: ShoppingList, row: Partial<ShoppingItem>) => insert('shopping_items', { list_id: l.id, source: 'manual', manual_edit: false, purchased: false, position: Math.max(0, ...items.map((x) => x.position)) + 1, ...row } as Partial<ShoppingItem>)

  const newEmpty = async () => {
    const l = await insert('shopping_lists', { name: 'Shopping list', status: 'active' } as Partial<ShoppingList>)
    if (l) setListId(l.id)
  }
  const finish = async () => {
    if (!list) return
    const left = items.length - bought
    if (!(await confirm({ title: 'Finish this list?', body: `It moves to History with ${bought} purchased item${bought === 1 ? '' : 's'}${left ? ` (${left} not bought stay in it)` : ''}. You can reuse anything from it later.`, confirm: 'Finish list' }))) return
    await update('shopping_lists', list.id, { status: 'completed', completed_at: new Date().toISOString(), total_cost: cost || null })
    setListId(null)
    toast.show('List saved in History')
  }
  const clearBought = async () => {
    if (!list || !bought) return
    if (!(await confirm({ title: `Remove ${bought} purchased item${bought > 1 ? 's' : ''}?`, body: 'They’re deleted from this list. To keep a record, use “Finish list” instead.', confirm: 'Remove', danger: true }))) return
    await data.removeSilently('shopping_items', items.filter((i) => i.purchased).map((i) => i.id))
  }

  const lastWeek = weekStart(today)
  return (
    <KitchenShell
      title="Shopping List"
      actions={
        <>
          <button className="chip min-h-[40px]" onClick={() => setHistory(true)}><History size={14} /> History</button>
          <button className="chip min-h-[40px]" onClick={() => setCats(true)}><Tags size={14} /> Aisles</button>
        </>
      }
    >
      {!list ? (
        <EmptyState
          art={<ListPlus size={40} className="text-accent" />}
          title="No list open"
          body="Make one from the meal plan — it adds up every recipe and takes away what’s already in the pantry — or start an empty one."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button className="btn-primary" onClick={() => setGen({ start: lastWeek, end: addDaysISO(lastWeek, 6) })}><Wand2 size={15} /> From the plan</button>
              <button className="btn-ghost" onClick={newEmpty}><Plus size={15} /> Empty list</button>
            </div>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {active.length > 1 && (
              <select className="field w-auto py-2" aria-label="Open list" value={list.id} onChange={(e) => setListId(e.target.value)}>
                {active.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            )}
            <input className="field max-w-[260px] flex-1 border-transparent bg-transparent font-serif text-xl" aria-label="List name" defaultValue={list.name} key={list.id} onBlur={(e) => e.target.value.trim() && e.target.value !== list.name && update('shopping_lists', list.id, { name: e.target.value.trim() })} />
            {list.period_start && <span className="text-sm text-ink-soft">for {fmtDate(list.period_start, { day: 'numeric', month: 'short' })} – {fmtDate(list.period_end, { day: 'numeric', month: 'short' })}</span>}
          </div>
          <div className="mt-3">
            <div className="flex items-center justify-between text-sm">
              <span aria-live="polite"><b>{bought} of {items.length}</b> item{items.length === 1 ? '' : 's'} purchased</span>
              {cost > 0 && <span className="text-ink-soft">{money(cost, currency)} spent (prices you entered)</span>}
            </div>
            <ProgressBar value={items.length ? (bought / items.length) * 100 : 0} className="mt-1.5" label={`${bought} of ${items.length} items purchased`} />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <button className="chip min-h-[40px] px-3 text-[13px]" onClick={() => setGen({ start: list.period_start ?? lastWeek, end: list.period_end ?? addDaysISO(lastWeek, 6) })}><RefreshCw size={15} /> Update from the plan</button>
            {notInPantry.length > 0 && <button className="chip chip-on min-h-[40px] px-3 text-[13px]" onClick={() => setToPantry(notInPantry)}><PackagePlus size={15} /> Put {notInPantry.length} in the pantry</button>}
            <button className="chip min-h-[40px] px-3 text-[13px]" disabled={!bought} onClick={clearBought}><Trash2 size={15} /> Clear purchased</button>
            <button className="chip min-h-[40px] px-3 text-[13px]" onClick={finish}><Archive size={15} /> Finish list</button>
            <button className="chip min-h-[40px] px-3 text-[13px]" onClick={newEmpty}><Plus size={15} /> New list</button>
          </div>

          <form className="mt-4 flex gap-2" onSubmit={(e) => (e.preventDefault(), addManual())}>
            <input className="field flex-1" placeholder="Add something — e.g. “2 l milk” or “toilet paper”" value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Add an item" />
            <button className="btn-primary" disabled={!adding.trim()}><Plus size={16} /> Add</button>
          </form>

          <div className="-mx-5 mt-3 flex gap-1.5 overflow-x-auto px-5 no-scrollbar md:mx-0 md:px-0" role="tablist" aria-label="Show">
            {FILTERS.map((f) => (
              <button key={f.v} role="tab" aria-selected={filter === f.v} className={cx('chip min-h-[36px]', filter === f.v && 'chip-on')} onClick={() => setFilter(f.v)}>{f.l}</button>
            ))}
          </div>

          <div className="mt-4 space-y-5">
            {merged.length === 0 && <p className="text-sm text-ink-soft">{items.length ? 'Nothing in this view.' : 'The list is empty.'}</p>}
            {merged.map((g) => (
              <section key={g.id || 'none'} aria-label={g.name}>
                <h3 className="mb-1.5 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-ink-soft">
                  <span className="h-2 w-2 rounded-full" style={{ background: g.color }} /> {g.name}
                  <span className="font-normal normal-case tracking-normal">· {g.items.filter((i) => !i.purchased).length} to buy</span>
                </h3>
                <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-card">
                  {g.items.map((i) => (
                    <li key={i.id} className={cx('flex items-center gap-2 pr-2', i.purchased && 'bg-ink/[.025]')}>
                      <label className="flex min-h-[54px] flex-1 cursor-pointer items-center gap-3 pl-3">
                        <input type="checkbox" className="h-6 w-6 shrink-0 accent-[rgb(var(--accent))]" checked={i.purchased} onChange={() => tick(i)} aria-label={`${i.name}${i.purchased ? ' (purchased)' : ''}`} />
                        <span className={cx('min-w-0 flex-1', i.purchased && 'text-ink-soft line-through')}>
                          <span className="text-[15.5px]">{i.name}</span>
                          {i.quantity != null && <span className="ml-2 text-sm font-medium tabular-nums">{fmtQty(i.quantity, i.unit)}</span>}
                          {(i.note || i.manual_edit) && <span className="block text-xs text-ink-soft">{[i.note, i.manual_edit && i.source === 'recipes' && 'edited by hand'].filter(Boolean).join(' · ')}</span>}
                        </span>
                      </label>
                      {i.source === 'recipes' && <Wand2 size={13} className="shrink-0 text-ink-soft/60" aria-label="From recipes" />}
                      <button className="btn-icon h-9 w-9" aria-label={`Edit ${i.name}`} onClick={() => setEditing(i)}><ChevronDown size={16} /></button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}

      {gen && <GenerateSheet list={list} start={gen.start} end={gen.end} onClose={() => setGen(null)} onDone={(l) => (setListId(l.id), setGen(null))} />}
      {editing && <ItemSheet item={db.shopping_items.find((x) => x.id === editing.id) ?? editing} onClose={() => setEditing(null)} />}
      {toPantry && <ToPantrySheet items={toPantry} onClose={() => setToPantry(null)} />}
      <Sheet open={history} onClose={() => setHistory(false)} title="Shopping history" eyebrow="Our Kitchen" theme="home">
        <HistoryView current={list} onOpen={(id) => (setListId(id), setHistory(false))} />
      </Sheet>
      <Sheet open={cats} onClose={() => setCats(false)} title="Aisles" eyebrow="Shopping list categories" theme="home">
        <CategoryManager table="kitchen_categories" kind="shop" />
      </Sheet>
    </KitchenShell>
  )
}

// ------------------------------------------------------------------ generate / update from the plan
function GenerateSheet({ list, start: s0, end: e0, onClose, onDone }: { list: ShoppingList | null; start: string; end: string; onClose: () => void; onDone: (l: ShoppingList) => void }) {
  const k = useKitchen()
  const { db } = useData()
  const [start, setStart] = useState(s0)
  const [end, setEnd] = useState(e0 < s0 ? s0 : e0)
  const [target, setTarget] = useState<'this' | 'new'>(list ? 'this' : 'new')
  const [busy, setBusy] = useState(false)
  const rows = useMemo(() => k.computeNeeds(start, end), [k, start, end])
  const meals = db.planned_meals.filter((m) => m.meal_date >= start && m.meal_date <= end && m.kind === 'recipe' && m.status !== 'skipped' && m.status !== 'changed' && !m.deducted_at).length
  const toBuy = rows.filter((r) => r.buy !== 0)
  return (
    <Sheet open onClose={onClose} eyebrow="Shopping list" title="From the meal plan" theme="home"
      footer={
        <div className="flex gap-2">
          <button className="btn-ghost flex-1" onClick={onClose}>Cancel</button>
          <button className="btn-primary flex-1" disabled={busy || !meals} onClick={async () => {
            setBusy(true)
            const l = await k.generateList(target === 'this' ? list : null, start, end, `Week of ${fmtDate(start, { day: 'numeric', month: 'short' })}`)
            if (l) onDone(l)
            setBusy(false)
          }}>{target === 'this' && list ? 'Update this list' : 'Make the list'}</button>
        </div>
      }
    >
      <div className="space-y-4 pb-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-ink-soft">From<input type="date" className="field mt-1" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></label>
          <label className="text-xs text-ink-soft">To<input type="date" className="field mt-1" value={end} min={start} onChange={(e) => e.target.value && setEnd(e.target.value)} /></label>
        </div>
        {list && (
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Which list">
            <button role="radio" aria-checked={target === 'this'} className={cx('chip min-h-[36px]', target === 'this' && 'chip-on')} onClick={() => setTarget('this')}>Update “{list.name}”</button>
            <button role="radio" aria-checked={target === 'new'} className={cx('chip min-h-[36px]', target === 'new' && 'chip-on')} onClick={() => setTarget('new')}>Start a new list</button>
          </div>
        )}
        <p className="text-sm text-ink-soft">
          {meals ? <>{meals} meal{meals > 1 ? 's' : ''} with recipes · <b className="text-ink">{toBuy.length} thing{toBuy.length === 1 ? '' : 's'} to buy</b> · {rows.length - toBuy.length} covered by the pantry</> : 'No recipe meals planned in these dates (skipped, changed or already-cooked meals don’t count).'}
        </p>
        {target === 'this' && list && <p className="rounded-md bg-ink/5 p-2 text-xs text-ink-soft">Updating never touches purchased items or lines you added or edited by hand — it only adds, adjusts or removes the lines it made itself.</p>}
        <ul className="divide-y divide-line rounded-md border border-line text-sm">
          {rows.map(({ need, cover, buy }) => (
            <li key={need.key} className="flex items-start gap-2 px-3 py-2">
              <span className="flex-1">
                <b>{need.name}</b>{' '}
                {buy === 0 ? <span className="text-[#3f7a3b] dark:text-[#9fd19b]">— in the pantry</span> : buy != null ? <span>— buy {fmtQty(buy, need.unit)}</span> : <span className="text-ink-soft">— to taste</span>}
                <span className="block text-[11.5px] text-ink-soft">
                  {need.unmeasured ? 'to taste / unmeasured' : `needs ${fmtQty(need.quantity, need.unit)}`}
                  {!need.unmeasured && cover.have > 0 && ` − ${fmtQty(cover.have, need.unit)} in the pantry`}
                  {!need.unmeasured && !cover.comparable && ' · pantry amount is in another unit, not subtracted'}
                  {' · '}{need.sources.map((s) => `${fmtDate(s.date, { weekday: 'short' })} ${SLOT_LABEL[s.slot as Slot].toLowerCase()}`).join(', ')}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  )
}

// ------------------------------------------------------------------ one item
function ItemSheet({ item, onClose }: { item: ShoppingItem; onClose: () => void }) {
  const { db, update, removeWithUndo, nameOf } = useData()
  const shopCats = db.kitchen_categories.filter((c) => c.kind === 'shop').sort((a, b) => a.position - b.position)
  const [name, setName] = useState(item.name)
  const [qty, setQty] = useState(item.quantity == null ? '' : String(item.quantity))
  const [unit, setUnit] = useState(item.unit ?? 'pc')
  const [cat, setCat] = useState(item.category_id ?? '')
  const [note, setNote] = useState(item.note ?? '')
  const [price, setPrice] = useState(item.price == null ? '' : String(item.price))
  const c = item.calc
  const save = async () => {
    const q = qty.trim() === '' ? null : Math.max(0, Number(qty.replace(',', '.')))
    const changedAmount = q !== item.quantity || (q != null && unit !== item.unit)
    await update('shopping_items', item.id, {
      name: name.trim() || item.name, quantity: q, unit: q == null ? null : unit, category_id: cat || null, note: note.trim() || null,
      price: price.trim() === '' ? null : Math.max(0, Number(price.replace(',', '.'))), manual_edit: item.manual_edit || (item.source === 'recipes' && changedAmount),
    })
    // remember the aisle for next time
    if (item.ingredient_id && cat && cat !== item.category_id) await update('ingredients', item.ingredient_id, { shop_category_id: cat })
    onClose()
  }
  return (
    <Sheet open onClose={onClose} eyebrow={item.source === 'recipes' ? 'From recipes' : 'Added by hand'} title={item.name} theme="home"
      footer={
        <div className="flex items-center gap-2">
          <button className="btn-icon hover:text-burgundy" aria-label="Remove from list" onClick={() => (removeWithUndo('shopping_items', item, { label: item.name, message: `${item.name} removed` }), onClose())}><Trash2 size={18} /></button>
          <span className="flex-1" />
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={save}>Save</button>
        </div>
      }
    >
      <div className="space-y-3 pb-3">
        <label className="block text-xs text-ink-soft">Name<input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <div className="grid grid-cols-[1fr_1fr] gap-2">
          <label className="text-xs text-ink-soft">Quantity<input className="field mt-1" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="—" /></label>
          <label className="text-xs text-ink-soft">Unit
            <select className="field mt-1" value={unit} onChange={(e) => setUnit(e.target.value)}>
              {UNIT_CHOICES.filter((u) => u.dim !== 'none').map((u) => <option key={u.code} value={u.code}>{u.code === 'pc' ? 'pieces' : u.label}</option>)}
            </select>
          </label>
        </div>
        <label className="block text-xs text-ink-soft">Aisle
          <select className="field mt-1" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Other</option>
            {shopCats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label className="block text-xs text-ink-soft">Note<input className="field mt-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder="the big pack" /></label>
        <label className="block text-xs text-ink-soft">Price paid (optional)<input className="field mt-1" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        {item.purchased && <p className="text-xs text-ink-soft">Purchased by {nameOf(item.purchased_by)}{item.purchased_at && ` · ${fmtDate(item.purchased_at.slice(0, 10))}`}{item.pantry_item_id && ' · added to the pantry'}</p>}
        {c && (
          <section className="rounded-md border border-line bg-card/60 p-3 text-sm" aria-label="How this was worked out">
            <div className="mb-1 flex items-center gap-1 font-medium"><Info size={14} /> How this was worked out</div>
            <ul className="space-y-0.5 text-[13px]">
              {c.sources.map((s, i) => <li key={i}>{fmtDate(s.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {SLOT_LABEL[s.slot as Slot]} · {s.title} ({s.servings} serv.) — {s.quantity != null ? fmtQty(s.quantity, s.unit) : 'to taste'}</li>)}
            </ul>
            {c.need != null && (
              <p className="mt-1.5 border-t border-line pt-1.5 text-[13px]">
                Needed <b>{fmtQty(c.need, c.unit)}</b>{c.have > 0 && <> − in the pantry <b>{fmtQty(c.have, c.unit)}</b></>} = suggested <b>{c.suggested == null ? '—' : fmtQty(c.suggested, c.unit)}</b>
                {!c.comparable && ' · the pantry has it in another unit, so it wasn’t subtracted'}
              </p>
            )}
            {c.sources.length === 0 && <p className="text-[13px] text-ink-soft">The plan no longer needs this — it stays because you edited it.</p>}
            {item.manual_edit && c.suggested != null && c.suggested !== item.quantity && <p className="mt-1 text-xs text-accent">You changed it to {fmtQty(item.quantity, item.unit)}; the plan now suggests {fmtQty(c.suggested, c.unit)}.</p>}
          </section>
        )}
      </div>
    </Sheet>
  )
}

// ------------------------------------------------------------------ purchased → pantry
function ToPantrySheet({ items, onClose }: { items: ShoppingItem[]; onClose: () => void }) {
  const { db, update } = useData()
  const k = useKitchen()
  const toast = useToast()
  const [rows, setRows] = useState(() => items.map((i) => {
    const existing = db.pantry_items.filter((p) => !p.finished_at && (i.ingredient_id ? p.ingredient_id === i.ingredient_id : p.name.toLowerCase() === i.name.toLowerCase()))
    return { item: i, on: true, quantity: Number(i.quantity ?? 1), unit: i.unit ?? 'pc', location: (existing[0]?.location ?? guessPlace(i, db.kitchen_categories.find((c) => c.id === i.category_id)?.name)) as PantryItem['location'], expires_on: '', into: existing.find((p) => p.unit === (i.unit ?? 'pc'))?.id ?? '', existing }
  }))
  const [busy, setBusy] = useState(false)
  const set = (n: number, p: Partial<(typeof rows)[number]>) => setRows((rs) => rs.map((r, i) => (i === n ? { ...r, ...p } : r)))
  return (
    <Sheet open onClose={onClose} eyebrow="Our Pantry" title={items.length > 1 ? `Put ${items.length} things away` : `Put ${items[0].name} away`} theme="home"
      footer={
        <div className="flex gap-2">
          <button className="btn-ghost flex-1" onClick={onClose}>Don’t add</button>
          <button className="btn-primary flex-1" disabled={busy || !rows.some((r) => r.on)} onClick={async () => {
            setBusy(true)
            let n = 0
            for (const r of rows) {
              if (!r.on || !(r.quantity > 0)) continue
              const id = await k.addToPantry({ ingredient_id: r.item.ingredient_id, name: r.item.name, quantity: r.quantity, unit: r.unit, location: r.location, expires_on: r.expires_on || null, category_id: r.item.category_id, into: r.into || null }, 'purchase', r.item.id)
              if (id) {
                await update('shopping_items', r.item.id, { pantry_item_id: id })
                n++
              }
            }
            toast.show(`${n} item${n === 1 ? '' : 's'} added to the pantry`)
            onClose()
          }}>Add to pantry</button>
        </div>
      }
    >
      <ul className="space-y-2 pb-3">
        {rows.map((r, n) => (
          <li key={r.item.id} className="rounded-md border border-line bg-card/60 p-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={r.on} onChange={(e) => set(n, { on: e.target.checked })} /> {r.item.name}
            </label>
            {r.on && (
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <label className="text-[11px] text-ink-soft">Amount<input className="field mt-0.5 px-2 py-1.5" inputMode="decimal" value={r.quantity} onChange={(e) => set(n, { quantity: Math.max(0, Number(e.target.value.replace(',', '.')) || 0) })} /></label>
                <label className="text-[11px] text-ink-soft">Unit
                  <select className="field mt-0.5 px-2 py-1.5" value={r.unit} onChange={(e) => set(n, { unit: e.target.value })}>
                    {UNIT_CHOICES.filter((u) => u.dim !== 'none').map((u) => <option key={u.code} value={u.code}>{u.code === 'pc' ? 'pieces' : u.label}</option>)}
                  </select>
                </label>
                <label className="text-[11px] text-ink-soft">Where
                  <select className="field mt-0.5 px-2 py-1.5" value={r.location} onChange={(e) => set(n, { location: e.target.value as PantryItem['location'] })}>
                    <option value="fridge">Fridge</option><option value="freezer">Freezer</option><option value="cupboard">Pantry cupboard</option><option value="other">Other</option>
                  </select>
                </label>
                <label className="text-[11px] text-ink-soft">Expires<input type="date" className="field mt-0.5 px-2 py-1.5" value={r.expires_on} onChange={(e) => set(n, { expires_on: e.target.value })} /></label>
                {r.existing.length > 0 && (
                  <label className="col-span-2 text-[11px] text-ink-soft sm:col-span-4">Add to
                    <select className="field mt-0.5 px-2 py-1.5" value={r.into} onChange={(e) => set(n, { into: e.target.value })}>
                      <option value="">A new batch</option>
                      {r.existing.map((p) => <option key={p.id} value={p.id}>{p.name} already there — {fmtQty(Number(p.quantity), p.unit)}{p.expires_on ? `, expires ${fmtDate(p.expires_on, { day: 'numeric', month: 'short' })}` : ''}</option>)}
                    </select>
                  </label>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
function guessPlace(i: ShoppingItem, aisle?: string): PantryItem['location'] {
  if (/frozen/i.test(aisle ?? '')) return 'freezer'
  if (/dairy|meat|fish|egg/i.test(aisle ?? '')) return 'fridge'
  if (/clean|household/i.test(aisle ?? '')) return 'other'
  void i
  return 'cupboard'
}

// ------------------------------------------------------------------ history
function HistoryView({ current, onOpen }: { current: ShoppingList | null; onOpen: (id: string) => void }) {
  const { db, insert, update, setting, missing } = useData()
  const [paying, setPaying] = useState<ShoppingList | null>(null)
  const toast = useToast()
  const currency = setting<string>('currency', 'AUD')
  const [open, setOpen] = useState<string | null>(null)
  const done = db.shopping_lists.filter((l) => l.status === 'completed').sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
  const reuse = async (rows: ShoppingItem[]) => {
    let target = current
    if (!target) target = await insert('shopping_lists', { name: 'Shopping list', status: 'active' } as Partial<ShoppingList>)
    if (!target) return
    const have = db.shopping_items.filter((i) => i.list_id === target!.id && !i.purchased)
    let n = 0
    let pos = Math.max(0, ...db.shopping_items.filter((i) => i.list_id === target!.id).map((i) => i.position))
    for (const r of rows) {
      if (have.some((h) => (r.ingredient_id ? h.ingredient_id === r.ingredient_id : h.name.toLowerCase() === r.name.toLowerCase()) && h.unit === r.unit)) continue
      await insert('shopping_items', { list_id: target.id, ingredient_id: r.ingredient_id, name: r.name, quantity: r.quantity, unit: r.unit, category_id: r.category_id, note: r.note, source: 'manual', manual_edit: false, purchased: false, position: ++pos } as Partial<ShoppingItem>)
      n++
    }
    toast.show(n ? `${n} item${n > 1 ? 's' : ''} added to “${target.name}”` : 'Those are already on the open list')
    onOpen(target.id)
  }
  if (!done.length) return <p className="text-sm text-ink-soft">Finished lists appear here, with what you bought. Nothing yet.</p>
  const groceries = db.fin_categories.find((c) => c.kind === 'expense' && /grocer/i.test(c.name) && !c.parent_id)
  return (
    <>
    {paying && <TxEditor tx={null} defaultSpace="shared" preset={{ kind: 'expense', title: paying.name, category_id: groceries?.id ?? null, shopping_list_id: paying.id, amount: paying.total_cost ?? undefined, date: (paying.completed_at ?? new Date().toISOString()).slice(0, 10) } as any} onClose={() => setPaying(null)} />}
    <ul className="space-y-2 pb-4">
      {done.map((l) => {
        const items = db.shopping_items.filter((i) => i.list_id === l.id)
        const bought = items.filter((i) => i.purchased)
        return (
          <li key={l.id} className="rounded-md border border-line bg-card/60">
            <button className="flex min-h-[52px] w-full items-center gap-2 px-3 text-left" aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? null : l.id)}>
              <span className="flex-1">
                <span className="block font-medium">{l.name}</span>
                <span className="text-xs text-ink-soft">{l.completed_at && fmtDate(l.completed_at.slice(0, 10))} · {bought.length} bought{l.total_cost ? ` · ${money(Number(l.total_cost), currency)}` : ''}{(() => {
                  // Our Finances: an expense recorded for this list (only ones you can see)
                  const paid = (db.fin_transactions ?? []).filter((t) => t.shopping_list_id === l.id && t.kind === 'expense')
                  return paid.length ? ` · paid ${paid.map((t) => money(Number(t.amount), t.currency)).join(' + ')}` : ''
                })()}</span>
              </span>
              <ChevronDown size={15} className={cx('transition', open === l.id && 'rotate-180')} />
            </button>
            {open === l.id && (
              <div className="border-t border-line px-3 pb-3 pt-2">
                <ul className="mb-2 space-y-0.5 text-sm">
                  {items.map((i) => (
                    <li key={i.id} className="flex items-center gap-2">
                      <span className={cx('flex-1', !i.purchased && 'text-ink-soft')}>{i.purchased ? '✓' : '·'} {i.name} {i.quantity != null && fmtQty(i.quantity, i.unit)}</span>
                      <button className="chip min-h-[26px] px-2" onClick={() => reuse([i])}><Copy size={11} /> Reuse</button>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <button className="btn-ghost min-h-[40px]" onClick={() => reuse(items)}><CheckCheck size={15} /> Reuse all</button>
                  <button className="btn-ghost min-h-[40px]" onClick={() => (update('shopping_lists', l.id, { status: 'active', completed_at: null }), onOpen(l.id))}>Reopen</button>
                  {!missing.has('fin_transactions') && <button className="btn-ghost min-h-[40px]" onClick={() => setPaying(l)}>Record what we paid</button>}
                </div>
              </div>
            )}
          </li>
        )
      })}
    </ul>
    </>
  )
}
