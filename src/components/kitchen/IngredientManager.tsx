import { useMemo, useState } from 'react'
import { ChevronDown, Search, Trash2, X, Merge } from 'lucide-react'
import { AutoText, useConfirm } from '../ui'
import { useData } from '../../store/data'
import { useKitchen } from '../../store/kitchen'
import { NUTRIENTS, UNIT_CHOICES, normalizeName } from '../../lib/kitchen'
import type { Ingredient } from '../../lib/types'
import { cx } from '../../lib/utils'

/** The shared ingredient catalogue: names, other spellings, aisle, price, conversions, label values. */
export function IngredientManager() {
  const { db } = useData()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const uses = useMemo(() => {
    const m = new Map<string, number>()
    for (const l of db.recipe_ingredients) if (l.ingredient_id) m.set(l.ingredient_id, (m.get(l.ingredient_id) ?? 0) + 1)
    return m
  }, [db.recipe_ingredients])
  const needle = normalizeName(q)
  const list = db.ingredients.filter((i) => !needle || i.name_key.includes(needle) || i.aliases.some((a) => a.includes(needle))).sort((a, b) => a.name.localeCompare(b.name))
  return (
    <div className="space-y-3 pb-4">
      <p className="text-sm text-ink-soft">Lines in recipes, the shopping list and the pantry add up only when they point to the same ingredient here. Merge duplicates, and add a price, a weight per piece or label values when you want estimates.</p>
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
        <input className="field pl-9" placeholder="Find an ingredient" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find an ingredient" />
      </div>
      {list.length === 0 && <p className="text-sm text-ink-soft">No ingredients yet — they’re added as you save recipes, pantry items or shopping items.</p>}
      <ul className="space-y-1.5">
        {list.map((i) => (
          <li key={i.id} className="rounded-md border border-line bg-card/60">
            <button className="flex min-h-[44px] w-full items-center gap-2 px-3 text-left" aria-expanded={open === i.id} onClick={() => setOpen(open === i.id ? null : i.id)}>
              <span className="flex-1 text-sm font-medium">{i.name}</span>
              <span className="text-[11px] text-ink-soft">{uses.get(i.id) ? `${uses.get(i.id)} recipe line${uses.get(i.id)! > 1 ? 's' : ''}` : ''}</span>
              <ChevronDown size={15} className={cx('transition', open === i.id && 'rotate-180')} />
            </button>
            {open === i.id && <IngredientForm ing={i} used={uses.get(i.id) ?? 0} />}
          </li>
        ))}
      </ul>
    </div>
  )
}

function IngredientForm({ ing, used }: { ing: Ingredient; used: number }) {
  const { db, update, removeSilently } = useData()
  const k = useKitchen()
  const confirm = useConfirm()
  const [into, setInto] = useState('')
  const shopCats = db.kitchen_categories.filter((c) => c.kind === 'shop').sort((a, b) => a.position - b.position)
  const n = (v: string) => (v.trim() === '' ? null : Math.max(0, Number(v.replace(',', '.'))))
  const set = (p: Partial<Ingredient>) => update('ingredients', ing.id, p)
  return (
    <div className="space-y-3 border-t border-line px-3 pb-3 pt-2 text-sm">
      <div>
        <span className="label">Name</span>
        <AutoText value={ing.name} onSave={(v) => {
          const key = normalizeName(v)
          if (!v.trim() || !key) return
          if (db.ingredients.some((x) => x.id !== ing.id && x.name_key === key)) return alert('Another ingredient already has that name — merge them instead.')
          set({ name: v.trim(), name_key: key })
        }} className="field" ariaLabel="Ingredient name" />
      </div>
      {ing.aliases.length > 0 && (
        <div>
          <span className="label">Also matches</span>
          <div className="flex flex-wrap gap-1">
            {ing.aliases.map((a) => (
              <span key={a} className="chip">{a}<button aria-label={`Remove ${a}`} onClick={() => set({ aliases: ing.aliases.filter((x) => x !== a) })}><X size={11} /></button></span>
            ))}
          </div>
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs text-ink-soft">Shopping aisle
          <select className="field mt-1" value={ing.shop_category_id ?? ''} onChange={(e) => set({ shop_category_id: e.target.value || null })}>
            <option value="">Other</option>
            {shopCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <div className="text-xs text-ink-soft">Price (optional)
          <div className="mt-1 flex gap-1">
            <input className="field w-20" inputMode="decimal" aria-label="Price" placeholder="2.10" defaultValue={ing.price ?? ''} onBlur={(e) => set({ price: n(e.target.value), price_quantity: ing.price_quantity ?? 1, price_unit: ing.price_unit ?? 'kg', price_updated_at: new Date().toISOString() })} />
            <span className="self-center">per</span>
            <input className="field w-16" inputMode="decimal" aria-label="Price quantity" defaultValue={ing.price_quantity ?? 1} onBlur={(e) => set({ price_quantity: n(e.target.value) || 1 })} />
            <select className="field w-24" aria-label="Price unit" value={ing.price_unit ?? 'kg'} onChange={(e) => set({ price_unit: e.target.value })}>
              {UNIT_CHOICES.filter((u) => u.dim !== 'none').map((u) => <option key={u.code} value={u.code}>{u.code === 'pc' ? 'piece' : u.label}</option>)}
            </select>
          </div>
        </div>
        <label className="text-xs text-ink-soft">Weight of one piece (g) — lets “2 eggs” add up with grams
          <input className="field mt-1" inputMode="decimal" defaultValue={ing.grams_per_unit ?? ''} onBlur={(e) => set({ grams_per_unit: n(e.target.value) || null })} />
        </label>
        <label className="text-xs text-ink-soft">Grams per ml — lets cups add up with grams (flour ≈ 0.53)
          <input className="field mt-1" inputMode="decimal" defaultValue={ing.grams_per_ml ?? ''} onBlur={(e) => set({ grams_per_ml: n(e.target.value) || null })} />
        </label>
        <div className="text-xs text-ink-soft">“Running low” at
          <div className="mt-1 flex gap-1">
            <input className="field w-20" inputMode="decimal" aria-label="Low stock amount" defaultValue={ing.low_stock ?? ''} onBlur={(e) => set({ low_stock: n(e.target.value), low_stock_unit: ing.low_stock_unit ?? 'pc' })} />
            <select className="field w-24" aria-label="Low stock unit" value={ing.low_stock_unit ?? 'pc'} onChange={(e) => set({ low_stock_unit: e.target.value })}>
              {UNIT_CHOICES.filter((u) => u.dim !== 'none').map((u) => <option key={u.code} value={u.code}>{u.code === 'pc' ? 'pieces' : u.label}</option>)}
            </select>
          </div>
        </div>
      </div>
      <div>
        <span className="label">Label values per 100 g (optional — used only for estimates)</span>
        <div className="grid grid-cols-5 gap-1">
          {NUTRIENTS.map((x) => (
            <label key={x.key} className="text-[10.5px] text-ink-soft">{x.key === 'kcal' ? 'kcal' : `${x.key} g`}
              <input className="field mt-0.5 px-2" inputMode="decimal" defaultValue={ing.nutrition?.[x.key] ?? ''} onBlur={(e) => {
                const v = n(e.target.value)
                const next = { ...(ing.nutrition ?? {}) }
                if (v == null) delete next[x.key]
                else next[x.key] = v
                set({ nutrition: Object.keys(next).length ? next : null })
              }} />
            </label>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
        <label className="min-w-[160px] flex-1 text-xs text-ink-soft">Same thing as…
          <select className="field mt-1" value={into} onChange={(e) => setInto(e.target.value)}>
            <option value="">Choose to merge</option>
            {db.ingredients.filter((x) => x.id !== ing.id).sort((a, b) => a.name.localeCompare(b.name)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <button className="btn-ghost min-h-[44px]" disabled={!into} onClick={async () => {
          const target = db.ingredients.find((x) => x.id === into)
          if (!target) return
          if (!(await confirm({ title: `Merge “${ing.name}” into “${target.name}”?`, body: 'Every recipe line, shopping item and pantry item moves to the one that stays. This can’t be undone automatically.', confirm: 'Merge' }))) return
          await k.mergeIngredients(ing, target)
        }}><Merge size={15} /> Merge</button>
        <button className="btn-ghost min-h-[44px] hover:text-burgundy" onClick={async () => {
          const inPantry = db.pantry_items.filter((p) => p.ingredient_id === ing.id).length
          if (!(await confirm({ title: `Delete “${ing.name}”?`, body: used || inPantry ? `It’s used in ${used} recipe line${used === 1 ? '' : 's'}${inPantry ? ` and ${inPantry} pantry item${inPantry > 1 ? 's' : ''}` : ''}. They keep their text but stop adding up with other lines. Merging is usually better.` : undefined, confirm: 'Delete', danger: true }))) return
          removeSilently('ingredients', [ing.id])
        }}><Trash2 size={15} /> Delete</button>
      </div>
    </div>
  )
}
