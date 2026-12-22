import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarCheck2, CalendarPlus, Check, MapPin, Minus, Plus, Search, Trash2, Utensils, PackageMinus } from 'lucide-react'
import { Sheet, StoredImage, useConfirm } from '../ui'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { useKitchen, useKitchenMaps, mealTitle } from '../../store/kitchen'
import { SLOTS, SLOT_LABEL, MEAL_STATUS, STATUS_LABEL, fmtQty, mealNeeds, normalizeName, totalMinutes, type Slot } from '../../lib/kitchen'
import type { MealKind, PlannedMeal } from '../../lib/types'
import { cx, fmtDate, todayISO } from '../../lib/utils'

const KINDS: { v: MealKind; l: string }[] = [
  { v: 'recipe', l: 'Recipe' },
  { v: 'custom', l: 'Something else' },
  { v: 'eat_out', l: 'Eating out' },
  { v: 'undecided', l: 'Undecided' },
]

export function MealEditor({ draft, onClose }: { draft: { meal: PlannedMeal | null; date: string; slot: Slot; recipe_id?: string | null }; onClose: () => void }) {
  const { db } = useData()
  const k = useKitchen()
  const maps = useKitchenMaps()
  const toast = useToast()
  const confirm = useConfirm()
  const m = draft.meal ? db.planned_meals.find((x) => x.id === draft.meal!.id) ?? draft.meal : null
  const [kind, setKind] = useState<MealKind>(m?.kind ?? 'recipe')
  const [recipeId, setRecipeId] = useState<string | null>(m?.recipe_id ?? draft.recipe_id ?? null)
  const [title, setTitle] = useState(m?.title ?? '')
  const [date, setDate] = useState(m?.meal_date ?? draft.date)
  const [slot, setSlot] = useState<Slot>(m?.slot ?? draft.slot)
  const firstRecipe = recipeId ? maps.recipes.get(recipeId) : undefined
  const [servings, setServings] = useState<number>(m ? Number(m.servings) : firstRecipe ? Number(firstRecipe.servings) : 2)
  const [status, setStatus] = useState<PlannedMeal['status']>(m?.status ?? 'planned')
  const [notes, setNotes] = useState(m?.notes ?? '')
  const [placeId, setPlaceId] = useState<string | null>(m?.place_id ?? null)
  const [toCalendar, setToCalendar] = useState(false)
  const [q, setQ] = useState('')
  const [picking, setPicking] = useState(!recipeId)
  const [busy, setBusy] = useState(false)
  const [deduct, setDeduct] = useState<PlannedMeal | null>(null)

  const recipe = recipeId ? maps.recipes.get(recipeId) : undefined
  const snapshotTitle = m?.recipe_id === recipeId ? m?.snapshot?.title : undefined
  const needle = normalizeName(q)
  const candidates = useMemo(() => db.recipes.filter((r) => !r.archived_at && (!needle || normalizeName(r.title).includes(needle))).sort((a, b) => a.title.localeCompare(b.title)), [db.recipes, needle])
  const placeList = useMemo(() => {
    const foodCats = new Set(db.map_place_categories.filter((c) => /restaurant|caf|bar/i.test(c.name)).map((c) => c.id))
    return [...db.map_places].sort((a, b) => Number(foodCats.has(b.category_id ?? '')) - Number(foodCats.has(a.category_id ?? '')) || a.name.localeCompare(b.name))
  }, [db.map_places, db.map_place_categories])
  const preview = useMemo(() => {
    if (kind !== 'recipe' || (!recipe && !m?.snapshot)) return null
    const fake = { ...(m ?? ({} as PlannedMeal)), kind: 'recipe' as const, recipe_id: recipeId, servings, meal_date: date, status, snapshot: m?.recipe_id === recipeId ? m?.snapshot ?? null : null }
    return mealNeeds(fake as PlannedMeal, maps.recipes, db.recipe_ingredients, todayISO())
  }, [kind, recipe, recipeId, servings, date, status, m, maps.recipes, db.recipe_ingredients])

  const canSave = kind === 'recipe' ? !!recipeId || !!m?.snapshot : kind === 'undecided' || title.trim().length > 0

  const save = async () => {
    if (!canSave) return
    setBusy(true)
    try {
      const fields: Partial<PlannedMeal> = {
        kind, recipe_id: kind === 'recipe' ? recipeId : null, title: kind === 'recipe' ? null : title.trim() || null, meal_date: date, slot,
        servings, notes: notes.trim() || null, place_id: kind === 'eat_out' ? placeId : null, status,
      }
      if (m) {
        const wasPrepared = m.status === 'prepared'
        const next = await k.saveMeal(m, fields)
        toast.show('Meal saved')
        if (!wasPrepared && status === 'prepared' && next.kind === 'recipe' && !next.deducted_at && k.previewDeduction(next as PlannedMeal).length) return setDeduct(next as PlannedMeal)
      } else {
        const row = await k.addMeal({ ...fields, meal_date: date, slot } as any)
        if (row && toCalendar) await k.addToCalendar(row)
        if (row) toast.show(`${SLOT_LABEL[slot]} planned`)
      }
      onClose()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!m) return
    const ev = m.calendar_event_id ? db.calendar_events.find((e) => e.id === m.calendar_event_id) : undefined
    let alsoEvent = false
    if (ev) alsoEvent = await confirm({ title: 'Also remove it from Our Calendar?', body: `This meal has a calendar event (“${ev.title}”). Choose Keep to leave the event where it is.`, confirm: 'Remove event too' })
    await k.deleteMeal(m, alsoEvent)
    onClose()
  }

  if (deduct) return <DeductSheet meal={deduct} onClose={onClose} />

  return (
    <Sheet
      open
      onClose={onClose}
      eyebrow={m ? `${SLOT_LABEL[m.slot]} · ${fmtDate(m.meal_date, { weekday: 'long', day: 'numeric', month: 'short' })}` : 'Plan a meal'}
      title={m ? mealTitle(m, maps.recipes) : kind === 'recipe' && recipe ? recipe.title : 'New meal'}
      theme="home"
      footer={
        <div className="flex items-center gap-2">
          {m && <button className="btn-icon hover:text-burgundy" aria-label="Remove meal" onClick={remove}><Trash2 size={18} /></button>}
          <span className="flex-1" />
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!canSave || busy} onClick={save}>{busy ? 'Saving…' : m ? 'Save' : 'Add to plan'}</button>
        </div>
      }
    >
      <div className="space-y-4 pb-4">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Kind of meal">
          {KINDS.map((x) => (
            <button key={x.v} role="radio" aria-checked={kind === x.v} className={cx('chip min-h-[36px]', kind === x.v && 'chip-on')} onClick={() => setKind(x.v)}>{x.l}</button>
          ))}
        </div>

        {kind === 'recipe' && (
          <div>
            {recipe && !picking ? (
              <div className="flex items-center gap-3 rounded-md border border-line bg-card/60 p-2">
                {recipe.cover_path ? <StoredImage path={recipe.cover_path} className="h-12 w-12 rounded-sm" /> : <Utensils size={18} className="m-3 text-ink-soft" />}
                <div className="min-w-0 flex-1">
                  <Link to={`/kitchen/recipes/${recipe.id}`} className="font-medium hover:underline">{recipe.title}</Link>
                  <div className="text-xs text-ink-soft">{totalMinutes(recipe) != null && `${totalMinutes(recipe)} min · `}recipe makes {Number(recipe.servings)}</div>
                </div>
                <button className="chip" onClick={() => setPicking(true)}>Change</button>
              </div>
            ) : !recipe && m?.snapshot && !picking ? (
              <div className="rounded-md border border-line bg-card/60 p-2 text-sm">
                <b>{snapshotTitle ?? m.snapshot.title}</b>
                <p className="text-xs text-ink-soft">The recipe was deleted — this meal keeps its own copy.</p>
                <button className="chip mt-1" onClick={() => setPicking(true)}>Choose another recipe</button>
              </div>
            ) : (
              <div>
                <div className="relative mb-2">
                  <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
                  <input className="field pl-9" placeholder="Find a recipe" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a recipe" autoFocus />
                </div>
                <ul className="max-h-[260px] space-y-1 overflow-y-auto" aria-label="Choose a recipe">
                  {candidates.map((r) => (
                    <li key={r.id}>
                      <button className={cx('flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-ink/5', r.id === recipeId && 'bg-ink/5')} onClick={() => (setRecipeId(r.id), setServings(m && m.recipe_id === r.id ? servings : Number(r.servings)), setPicking(false))}>
                        {r.cover_path ? <StoredImage path={r.cover_path} className="h-8 w-8 rounded-sm" /> : <Utensils size={14} className="m-2 text-ink-soft" />}
                        <span className="flex-1">{r.title}</span>
                        {r.id === recipeId && <Check size={14} />}
                      </button>
                    </li>
                  ))}
                  {candidates.length === 0 && <li className="text-sm text-ink-soft">No recipes match. <Link className="underline" to="/kitchen/recipes">Add one</Link>.</li>}
                </ul>
              </div>
            )}
          </div>
        )}

        {kind !== 'recipe' && (
          <div>
            <label className="label" htmlFor="meal-title">{kind === 'eat_out' ? 'Where / what' : kind === 'undecided' ? 'A note (optional)' : 'What'}</label>
            <input id="meal-title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'eat_out' ? 'Sushi at that new place' : kind === 'custom' ? 'Leftovers' : 'Something with chicken?'} maxLength={120} />
          </div>
        )}

        {kind === 'eat_out' && (
          <div>
            <label className="label" htmlFor="meal-place">Place from Our Map</label>
            <select id="meal-place" className="field" value={placeId ?? ''} onChange={(e) => {
              setPlaceId(e.target.value || null)
              const p = db.map_places.find((x) => x.id === e.target.value)
              if (p && !title.trim()) setTitle(p.name)
            }}>
              <option value="">— none —</option>
              {placeList.map((p) => <option key={p.id} value={p.id}>{p.name}{p.city ? ` · ${p.city}` : ''}</option>)}
            </select>
            <p className="mt-1 text-xs text-ink-soft">
              <MapPin size={11} className="inline" /> Not saved yet? <Link className="underline" to="/map">Add it in Our Map</Link>, then pick it here — the address isn’t copied, just linked.
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="meal-date">Day</label>
            <input id="meal-date" type="date" className="field" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="meal-slot">Meal</label>
            <select id="meal-slot" className="field" value={slot} onChange={(e) => setSlot(e.target.value as Slot)}>
              {SLOTS.map((s) => <option key={s} value={s}>{SLOT_LABEL[s]}</option>)}
            </select>
          </div>
        </div>

        {kind === 'recipe' && (recipe || m?.snapshot) && (
          <div>
            <span className="label">Servings</span>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-full border border-line bg-card px-1" role="group" aria-label="Servings">
                <button className="btn-icon h-9 w-9" aria-label="Fewer servings" onClick={() => setServings(Math.max(0.5, servings - (servings > 1 ? 1 : 0.5)))}><Minus size={15} /></button>
                <span className="min-w-[30px] text-center font-medium" aria-live="polite">{servings}</span>
                <button className="btn-icon h-9 w-9" aria-label="More servings" onClick={() => setServings(servings + 1)}><Plus size={15} /></button>
              </div>
              <span className="text-xs text-ink-soft">quantities scale; the recipe stays as it is</span>
            </div>
            {preview && preview.lines.length > 0 && (
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-ink-soft">Ingredients for {servings}</summary>
                <ul className="mt-1 columns-2 gap-4 text-[13px]">
                  {preview.lines.map((l, i) => <li key={i}>{l.quantity != null ? fmtQty(l.quantity, l.unit, l.quantity_max) + ' ' : ''}{l.name}{l.to_taste ? ' (to taste)' : ''}</li>)}
                </ul>
              </details>
            )}
          </div>
        )}

        {m && (
          <div>
            <span className="label">How it went</span>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Meal status">
              {MEAL_STATUS.map((s) => (
                <button key={s} role="radio" aria-checked={status === s} className={cx('chip min-h-[36px]', status === s && 'chip-on')} onClick={() => setStatus(s)}>{STATUS_LABEL[s]}</button>
              ))}
            </div>
            {m.deducted_at && <p className="mt-1 text-xs text-ink-soft">Ingredients taken out of the pantry on {fmtDate(m.deducted_at.slice(0, 10))}.</p>}
            {!m.deducted_at && m.status === 'prepared' && m.kind === 'recipe' && (
              <button className="chip mt-2" onClick={() => setDeduct(m)}><PackageMinus size={13} /> Take ingredients out of the pantry</button>
            )}
          </div>
        )}

        <div>
          <label className="label" htmlFor="meal-notes">Notes</label>
          <textarea id="meal-notes" className="field min-h-[60px]" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <div className="rounded-md border border-line bg-card/60 p-3 text-sm">
          {m?.calendar_event_id && db.calendar_events.some((e) => e.id === m.calendar_event_id) ? (
            <p className="flex items-center gap-2"><CalendarCheck2 size={16} className="text-[#6FA36B]" /> In Our Calendar — changes to this meal update the event. <Link className="underline" to="/calendar">Open</Link></p>
          ) : m ? (
            <button className="chip" onClick={() => k.addToCalendar(m)}><CalendarPlus size={13} /> Add to Our Calendar as an event</button>
          ) : (
            <label className="flex items-center gap-2">
              <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={toCalendar} onChange={(e) => setToCalendar(e.target.checked)} />
              Also add it to Our Calendar as an event
            </label>
          )}
          <p className="mt-1 text-xs text-ink-soft">Every planned meal already shows in the calendar’s “Meals” layer; an event is for the ones you want there for good (a dinner out, guests).</p>
        </div>
      </div>
    </Sheet>
  )
}

/** Shows exactly what would come out of the pantry, lets you change it, then does it once. */
export function DeductSheet({ meal, onClose }: { meal: PlannedMeal; onClose: () => void }) {
  const k = useKitchen()
  const maps = useKitchenMaps()
  const rows = k.previewDeduction(meal)
  const [amounts, setAmounts] = useState(() => rows.map((r) => ({ ingredient_id: r.line.ingredient_id!, quantity: Number(r.line.quantity), unit: r.line.unit, name: r.line.name, missing: r.plan.missing, on: true })))
  const [busy, setBusy] = useState(false)
  return (
    <Sheet open onClose={onClose} eyebrow="Prepared — update the pantry?" title={mealTitle(meal, maps.recipes)} theme="home"
      footer={
        <div className="flex gap-2">
          <button className="btn-ghost flex-1" onClick={onClose}>Not now</button>
          <button className="btn-primary flex-1" disabled={busy || !amounts.some((a) => a.on)} onClick={async () => {
            setBusy(true)
            await k.deductMeal(meal, amounts.filter((a) => a.on))
            onClose()
          }}>Take out of the pantry</button>
        </div>
      }
    >
      <p className="mb-3 text-sm text-ink-soft">Only what’s in the pantry is listed. Change any amount, or untick what you didn’t use. Nothing goes below zero, and each meal is taken out only once.</p>
      {amounts.length === 0 ? <p className="text-sm">None of this meal’s ingredients are in the pantry.</p> : (
        <ul className="space-y-2">
          {amounts.map((a, i) => (
            <li key={a.ingredient_id + i} className="flex items-center gap-2 rounded-md border border-line bg-card/60 px-2 py-1.5">
              <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={a.on} aria-label={`Use ${a.name}`} onChange={(e) => setAmounts((xs) => xs.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))} />
              <span className="flex-1 text-sm">{a.name}{a.missing > 0 && <span className="block text-[11px] text-ink-soft">the pantry has less than this — it will go to zero</span>}</span>
              <input className="field w-20 px-2 py-1" inputMode="decimal" aria-label={`Amount of ${a.name}`} value={a.quantity} onChange={(e) => setAmounts((xs) => xs.map((x, j) => (j === i ? { ...x, quantity: Math.max(0, Number(e.target.value.replace(',', '.')) || 0) } : x)))} />
              <span className="w-12 text-xs text-ink-soft">{fmtQty(1, a.unit).replace(/^1\s?/, '') || 'pcs'}</span>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
