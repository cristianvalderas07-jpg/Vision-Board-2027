import { useState } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2 } from 'lucide-react'
import { useData } from '../../store/data'
import { AutoText, useConfirm } from '../ui'
import { cx } from '../../lib/utils'

const COLORS = ['#c0607a', '#d04f6a', '#c2412d', '#d0643c', '#d08a3c', '#b9933a', '#5e9e5a', '#4f9a55', '#3f9c9c', '#2f9bb8', '#3f86c2', '#5b7fa6', '#6a6fc2', '#7d6bb3', '#8a4fb0', '#c25a8c', '#a3794f', '#8a8f99']

/** Create, rename, recolour, reorder, hide and delete categories — for the calendar, the map or the kitchen. */
export function CategoryManager({ table = 'calendar_categories', kind }: { table?: 'calendar_categories' | 'map_place_categories' | 'kitchen_categories'; kind?: 'recipe' | 'shop' }) {
  const { db, insert, update, removeWithUndo } = useData()
  const confirm = useConfirm()
  const [name, setName] = useState('')
  const [picking, setPicking] = useState<string | null>(null)
  const list = [...(db[table] as any[])].filter((c) => table !== 'kitchen_categories' || c.kind === kind).sort((a, b) => a.position - b.position)
  const used = (id: string) =>
    table === 'calendar_categories' ? db.calendar_events.filter((e) => e.category_id === id).length
    : table === 'map_place_categories' ? db.map_places.filter((p) => p.category_id === id).length
    : kind === 'recipe' ? db.recipes.filter((r) => r.category_ids.includes(id)).length
    : db.ingredients.filter((i) => i.shop_category_id === id).length + db.shopping_items.filter((i) => i.category_id === id).length
  const noun = table === 'calendar_categories' ? 'event' : table === 'map_place_categories' ? 'place' : kind === 'recipe' ? 'recipe' : 'product'

  const add = async () => {
    const n = name.trim()
    if (!n) return
    if (list.some((c) => c.name.toLowerCase() === n.toLowerCase())) return setName('')
    await insert(table as any, { ...(table === 'kitchen_categories' ? { kind } : {}), name: n, color: COLORS[list.length % COLORS.length], icon: null, position: (list.at(-1)?.position ?? 0) + 1, hidden: false } as any)
    setName('')
  }
  const move = (i: number, d: -1 | 1) => {
    const a = list[i]
    const b = list[i + d]
    if (!b) return
    update(table as any, a.id, { position: b.position })
    update(table as any, b.id, { position: a.position === b.position ? a.position + d * 0.5 : a.position })
  }

  return (
    <div className="space-y-3 pb-2">
      <ul className="space-y-1.5">
        {list.map((c, i) => (
          <li key={c.id} className={cx('rounded-md border border-line bg-card/60 px-2 py-1.5', c.hidden && 'opacity-60')}>
            <div className="flex items-center gap-2">
              <button className="h-7 w-7 shrink-0 rounded-full border-2 border-paper shadow-paper" style={{ background: c.color }} aria-label={`Change colour of ${c.name}`} aria-expanded={picking === c.id} onClick={() => setPicking(picking === c.id ? null : c.id)} />
              <AutoText value={c.name} onSave={(v) => v.trim() && update(table as any, c.id, { name: v.trim() })} className="min-w-0 flex-1 bg-transparent py-1 text-sm outline-none" ariaLabel="Category name" />
              <span className="shrink-0 text-[11px] text-ink-soft">{used(c.id) || ''}</span>
              <button className="btn-icon h-8 w-8" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp size={14} />
              </button>
              <button className="btn-icon h-8 w-8" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown size={14} />
              </button>
              <button className="btn-icon h-8 w-8" aria-label={c.hidden ? `Show ${c.name}` : `Hide ${c.name}`} onClick={() => update(table as any, c.id, { hidden: !c.hidden })}>
                {c.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
              <button
                className="btn-icon h-8 w-8 hover:text-burgundy"
                aria-label={`Delete ${c.name}`}
                onClick={async () => {
                  const n = used(c.id)
                  if (!(await confirm({ title: `Delete “${c.name}”?`, body: n ? `${n} ${noun}${n > 1 ? 's' : ''} keep${n > 1 ? '' : 's'} everything — ${n > 1 ? 'they' : 'it'} just become${n > 1 ? '' : 's'} “no category”.` : undefined, confirm: 'Delete', danger: true }))) return
                  removeWithUndo(table, c as any, { label: 'Category' })
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
            {picking === c.id && (
              <div className="mt-2 flex flex-wrap gap-1.5 pl-9">
                {COLORS.map((col) => (
                  <button key={col} className={cx('h-7 w-7 rounded-full border-2', c.color === col ? 'border-ink' : 'border-transparent')} style={{ background: col }} aria-label={`Colour ${col}`} onClick={() => (update(table as any, c.id, { color: col }), setPicking(null))} />
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), add())}>
        <input className="field flex-1" placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="New category name" />
        <button className="btn-ghost min-h-[44px]" disabled={!name.trim()}>
          <Plus size={15} /> Add
        </button>
      </form>
      <p className="text-xs text-ink-soft">Hidden categories stay on their {noun}s but aren’t offered for new ones.</p>
    </div>
  )
}
