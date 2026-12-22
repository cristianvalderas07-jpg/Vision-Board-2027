// Our Kitchen — actions that write to the database (recipes, plan, shopping list, pantry,
// calendar links). The maths lives in lib/kitchen.ts.
import { useCallback, useMemo } from 'react'
import { useData } from './data'
import { useToast } from './toast'
import type { Ingredient, PantryItem, PlannedMeal, Recipe, RecipeIngredient, ShoppingItem, ShoppingList, ShoppingCalc } from '../lib/types'
import {
  normalizeName, findIngredient, makeSnapshot, recipeLines, isLive, aggregate, pantryCover, toBuy, planDeduction, mealNeeds, convert, round,
  unitDef, SLOT_LABEL, fmtQty, type Slot,
} from '../lib/kitchen'
import { localZone, zonedToUtc } from '../lib/calendar'
import { todayISO } from '../lib/utils'

export interface LineDraft {
  id?: string
  ingredient_id: string | null
  name: string
  raw_text: string | null
  quantity: number | null
  quantity_max: number | null
  unit: string | null
  note: string | null
  optional: boolean
  to_taste: boolean
  section: string | null
}
export type RecipeDraft = Omit<Recipe, 'id' | 'created_at' | 'updated_at' | 'created_by' | 'updated_by' | 'version' | 'favourite_by' | 'archived_at'>

export const DEFAULT_MEAL_TIMES: Record<Slot, string> = { breakfast: '08:00', lunch: '13:00', dinner: '20:00', snack: '16:30' }

export function useKitchenMaps() {
  const { db } = useData()
  return useMemo(
    () => ({
      recipes: new Map(db.recipes.map((r) => [r.id, r])),
      ingredients: new Map(db.ingredients.map((i) => [i.id, i])),
      places: new Map(db.map_places.map((p) => [p.id, p])),
      cats: new Map(db.kitchen_categories.map((c) => [c.id, c])),
    }),
    [db.recipes, db.ingredients, db.map_places, db.kitchen_categories],
  )
}

export function mealTitle(m: PlannedMeal, recipes: Map<string, Recipe>): string {
  if (m.kind === 'recipe') return (m.recipe_id && recipes.get(m.recipe_id)?.title) || m.snapshot?.title || m.title || 'Recipe'
  if (m.kind === 'undecided') return m.title || 'Undecided'
  return m.title || (m.kind === 'eat_out' ? 'Eating out' : 'Meal')
}

export function useKitchen() {
  const data = useData()
  const { db, insert, update, removeSilently, removeWithUndo, me, setting, updateQueued } = data
  const toast = useToast()
  const today = todayISO()

  // ---------------------------------------------------------------- ingredients
  /** The catalogue entry for a name: an exact match, or a new ingredient. */
  const ensureIngredient = useCallback(
    async (name: string, opts: { shop_category_id?: string | null; default_unit?: string | null } = {}): Promise<Ingredient | null> => {
      const found = findIngredient(db.ingredients, name)
      if (found) return found
      const clean = name.trim().replace(/\s+/g, ' ')
      return insert('ingredients', {
        name: clean.charAt(0).toUpperCase() + clean.slice(1), name_key: normalizeName(clean), aliases: [], default_unit: opts.default_unit ?? null,
        shop_category_id: opts.shop_category_id ?? null, archived: false,
      } as Partial<Ingredient>)
    },
    [db.ingredients, insert],
  )
  /** Remember another spelling for an ingredient, so it links by itself next time. */
  const addAlias = useCallback(
    async (ing: Ingredient, typed: string) => {
      const k = normalizeName(typed)
      if (!k || k === ing.name_key || ing.aliases.includes(k)) return
      if (db.ingredients.some((i) => i.id !== ing.id && (i.name_key === k || i.aliases.includes(k)))) return
      await update('ingredients', ing.id, { aliases: [...ing.aliases, k] })
    },
    [db.ingredients, update],
  )
  /** Move every use of `from` onto `into`, then remove `from`. */
  const mergeIngredients = useCallback(
    async (from: Ingredient, into: Ingredient) => {
      for (const l of db.recipe_ingredients.filter((x) => x.ingredient_id === from.id)) await update('recipe_ingredients', l.id, { ingredient_id: into.id })
      for (const l of db.shopping_items.filter((x) => x.ingredient_id === from.id)) await update('shopping_items', l.id, { ingredient_id: into.id })
      for (const l of db.pantry_items.filter((x) => x.ingredient_id === from.id)) await update('pantry_items', l.id, { ingredient_id: into.id })
      for (const l of db.pantry_movements.filter((x) => x.ingredient_id === from.id)) await update('pantry_movements', l.id, { ingredient_id: into.id })
      // snapshots of past meals keep their own copy; update the ids inside so history still adds up
      for (const m of db.planned_meals.filter((x) => x.snapshot?.ingredients.some((l) => l.ingredient_id === from.id)))
        await update('planned_meals', m.id, { snapshot: { ...m.snapshot!, ingredients: m.snapshot!.ingredients.map((l) => (l.ingredient_id === from.id ? { ...l, ingredient_id: into.id } : l)) } })
      const aliases = [...new Set([...into.aliases, from.name_key, ...from.aliases].filter((a) => a !== into.name_key))]
      await update('ingredients', into.id, { aliases, shop_category_id: into.shop_category_id ?? from.shop_category_id })
      await removeSilently('ingredients', [from.id])
      toast.show(`“${from.name}” merged into “${into.name}”`)
    },
    [db, update, removeSilently, toast],
  )

  // ---------------------------------------------------------------- recipes
  /** Keeps future, still-planned meals in step with the recipe; past ones keep their copy. */
  const refreshLiveMeals = useCallback(
    async (r: Recipe, lines: RecipeIngredient[]) => {
      const snap = makeSnapshot(r, lines)
      for (const m of db.planned_meals) if (m.recipe_id === r.id && isLive(m, today)) await update('planned_meals', m.id, { snapshot: snap })
    },
    [db.planned_meals, update, today],
  )

  const saveRecipe = useCallback(
    async (existing: Recipe | null, draft: RecipeDraft, lines: LineDraft[]): Promise<Recipe | null> => {
      // history first: meals that aren't "live" must already hold their copy before the recipe changes
      if (existing) {
        const old = recipeLines(existing.id, db.recipe_ingredients)
        for (const m of db.planned_meals) if (m.recipe_id === existing.id && !m.snapshot) await update('planned_meals', m.id, { snapshot: makeSnapshot(existing, old) })
      }
      let r: Recipe | null
      if (existing) {
        await update('recipes', existing.id, { ...draft, version: (existing.version ?? 1) + 1 })
        r = { ...existing, ...draft, version: (existing.version ?? 1) + 1 }
      } else r = await insert('recipes', { ...draft, favourite_by: [], version: 1 } as Partial<Recipe>)
      if (!r) return null
      const before = recipeLines(r.id, db.recipe_ingredients)
      const keep = new Set(lines.map((l) => l.id).filter(Boolean))
      await removeSilently('recipe_ingredients', before.filter((l) => !keep.has(l.id)).map((l) => l.id))
      const saved: RecipeIngredient[] = []
      for (const [i, l] of lines.entries()) {
        const row = { recipe_id: r.id, position: i + 1, section: l.section, ingredient_id: l.ingredient_id, name: l.name, raw_text: l.raw_text, quantity: l.quantity, quantity_max: l.quantity_max, unit: l.unit, note: l.note, optional: l.optional, to_taste: l.to_taste }
        if (l.id && before.some((b) => b.id === l.id)) {
          await update('recipe_ingredients', l.id, row)
          saved.push({ ...(before.find((b) => b.id === l.id) as RecipeIngredient), ...row })
        } else {
          const x = await insert('recipe_ingredients', row)
          if (x) saved.push(x)
        }
      }
      await refreshLiveMeals(r, saved)
      data.log(existing ? 'updated' : 'added', 'recipe', `${existing ? 'updated' : 'added'} the recipe “${r.title}”`, r.id, 'shared')
      return r
    },
    [db, insert, update, removeSilently, refreshLiveMeals, data],
  )

  const duplicateRecipe = useCallback(
    async (r: Recipe) => {
      const { id, created_at, updated_at, created_by, updated_by, version, favourite_by, archived_at, ...rest } = r
      void id, void created_at, void updated_at, void created_by, void updated_by, void version, void favourite_by, void archived_at
      const lines = recipeLines(r.id, db.recipe_ingredients).map(({ id: _i, recipe_id: _r, created_at: _c, updated_at: _u, position: _p, ...l }) => l as LineDraft)
      // photos are shared by path (files are never overwritten), so the copy can point to the same images
      return saveRecipe(null, { ...rest, title: `${r.title} (copy)` }, lines)
    },
    [db.recipe_ingredients, saveRecipe],
  )

  const toggleFavourite = useCallback(
    (r: Recipe) => {
      const t = me?.theme
      if (!t) return
      update('recipes', r.id, { favourite_by: r.favourite_by.includes(t) ? r.favourite_by.filter((x) => x !== t) : [...r.favourite_by, t] })
    },
    [me, update],
  )
  const setArchived = useCallback((r: Recipe, archived: boolean) => update('recipes', r.id, { archived_at: archived ? new Date().toISOString() : null }), [update])

  const deleteRecipe = useCallback(
    async (r: Recipe) => {
      const lines = recipeLines(r.id, db.recipe_ingredients)
      // every meal that used it keeps a frozen copy, so the plan's history doesn't change
      const snap = makeSnapshot(r, lines)
      for (const m of db.planned_meals.filter((x) => x.recipe_id === r.id)) await update('planned_meals', m.id, { snapshot: m.snapshot && !isLive(m, today) ? m.snapshot : snap })
      await removeWithUndo('recipes', r, { label: 'Recipe', message: `“${r.title}” deleted — planned meals keep their copy`, children: [{ table: 'recipe_ingredients', rows: lines }] })
    },
    [db, update, removeWithUndo, today],
  )

  // ---------------------------------------------------------------- meals
  const addMeal = useCallback(
    async (m: Partial<PlannedMeal> & { meal_date: string; slot: PlannedMeal['slot'] }) => {
      const r = m.recipe_id ? db.recipes.find((x) => x.id === m.recipe_id) : undefined
      const sameSlot = db.planned_meals.filter((x) => x.meal_date === m.meal_date && x.slot === m.slot)
      return insert('planned_meals', {
        kind: 'recipe', status: 'planned', servings: r ? Number(r.servings) : 2, position: (sameSlot.at(-1)?.position ?? 0) + 1,
        ...m,
        snapshot: r ? makeSnapshot(r, recipeLines(r.id, db.recipe_ingredients)) : null,
      } as Partial<PlannedMeal>)
    },
    [db, insert],
  )

  const mealTimes = setting<Record<Slot, string>>('kitchen_meal_times', DEFAULT_MEAL_TIMES)

  // ---------------------------------------------------------------- calendar link
  const eventFields = useCallback(
    (m: PlannedMeal) => {
      const recipes = new Map(db.recipes.map((r) => [r.id, r]))
      const zone = localZone()
      const time = (mealTimes?.[m.slot] ?? DEFAULT_MEAL_TIMES[m.slot]) || '19:00'
      const [h, min] = time.split(':').map(Number)
      const [y, mo, d] = m.meal_date.split('-').map(Number)
      const start = zonedToUtc({ y, m: mo, d, h, mi: min }, zone)
      const place = m.place_id ? db.map_places.find((p) => p.id === m.place_id) : undefined
      const cat = db.calendar_categories.find((c) => c.name.toLowerCase() === 'food & restaurants')
      return {
        title: `${SLOT_LABEL[m.slot]}: ${mealTitle(m, recipes)}`,
        all_day: false, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 60 * 60e3).toISOString(),
        start_date: null, end_date: null, timezone: zone, owner: 'shared' as const, is_private: false,
        category_id: cat?.id ?? null, location_text: place ? [place.name, place.address].filter(Boolean).join(', ') : null,
        description: m.notes ?? null,
      }
    },
    [db.recipes, db.map_places, db.calendar_categories, mealTimes],
  )
  const addToCalendar = useCallback(
    async (m: PlannedMeal) => {
      if (m.calendar_event_id && db.calendar_events.some((e) => e.id === m.calendar_event_id)) return
      const ev = await insert('calendar_events', { ...eventFields(m), rrule: null, reminder_minutes: null, notes: null, url: null, color: null } as any)
      if (!ev) return
      await update('planned_meals', m.id, { calendar_event_id: ev.id })
      if (m.place_id) {
        const p = db.map_places.find((x) => x.id === m.place_id)
        if (p) await insert('calendar_event_places', { event_id: ev.id, place_id: p.id, position: 1, label: p.name, address: p.address } as any)
      }
      toast.show('Added to Our Calendar')
    },
    [db.calendar_events, db.map_places, insert, update, eventFields, toast],
  )
  /** Keeps a linked event in step after the meal changes (title, day, slot, place). */
  const syncEvent = useCallback(
    async (m: PlannedMeal) => {
      const ev = m.calendar_event_id ? db.calendar_events.find((e) => e.id === m.calendar_event_id) : undefined
      if (!ev) return
      const f = eventFields(m)
      await update('calendar_events', ev.id, { title: f.title, starts_at: f.starts_at, ends_at: f.ends_at, all_day: false, start_date: null, end_date: null, location_text: f.location_text })
      const links = db.calendar_event_places.filter((l) => l.event_id === ev.id)
      const p = m.place_id ? db.map_places.find((x) => x.id === m.place_id) : undefined
      if (p && !links.some((l) => l.place_id === p.id)) {
        await removeSilently('calendar_event_places', links.map((l) => l.id))
        await insert('calendar_event_places', { event_id: ev.id, place_id: p.id, position: 1, label: p.name, address: p.address } as any)
      } else if (!p && links.length) await removeSilently('calendar_event_places', links.map((l) => l.id))
    },
    [db.calendar_events, db.calendar_event_places, db.map_places, eventFields, update, insert, removeSilently],
  )

  const saveMeal = useCallback(
    async (m: PlannedMeal, patch: Partial<PlannedMeal>) => {
      let p = { ...patch }
      // a different recipe → a new copy
      if (patch.recipe_id !== undefined && patch.recipe_id !== m.recipe_id) {
        const r = patch.recipe_id ? db.recipes.find((x) => x.id === patch.recipe_id) : undefined
        p.snapshot = r ? makeSnapshot(r, recipeLines(r.id, db.recipe_ingredients)) : null
      }
      // a meal finished (or moved into the past) freezes the current recipe
      if (patch.status && patch.status !== 'planned' && m.recipe_id && isLive(m, today)) {
        const r = db.recipes.find((x) => x.id === m.recipe_id)
        if (r) p = { ...p, snapshot: makeSnapshot(r, recipeLines(r.id, db.recipe_ingredients)) }
      }
      await update('planned_meals', m.id, p)
      const next = { ...m, ...p }
      if (next.calendar_event_id && (patch.meal_date || patch.slot || patch.title !== undefined || patch.recipe_id !== undefined || patch.place_id !== undefined || patch.kind)) await syncEvent(next)
      return next
    },
    [db.recipes, db.recipe_ingredients, update, syncEvent, today],
  )

  const deleteMeal = useCallback(
    async (m: PlannedMeal, alsoEvent: boolean) => {
      const recipes = new Map(db.recipes.map((r) => [r.id, r]))
      const ev = m.calendar_event_id ? db.calendar_events.find((e) => e.id === m.calendar_event_id) : undefined
      await removeWithUndo('planned_meals', m, { label: 'Meal', message: `${mealTitle(m, recipes)} removed from the plan` })
      if (ev && alsoEvent) {
        const links = db.calendar_event_places.filter((l) => l.event_id === ev.id)
        const exc = db.calendar_event_exceptions.filter((x) => x.event_id === ev.id)
        await removeWithUndo('calendar_events', ev, { label: 'Event', message: 'Meal and its calendar event removed', children: [{ table: 'calendar_event_places', rows: links }, { table: 'calendar_event_exceptions', rows: exc }] })
      }
    },
    [db, removeWithUndo],
  )

  const copyWeek = useCallback(
    async (fromMonday: string, toMonday: string) => {
      const shift = Math.round((Date.parse(toMonday) - Date.parse(fromMonday)) / 86400000)
      const add = (iso: string, n: number) => {
        const [y, m, d] = iso.split('-').map(Number)
        const dt = new Date(Date.UTC(y, m - 1, d + n))
        return dt.toISOString().slice(0, 10)
      }
      const end = add(fromMonday, 7)
      const source = db.planned_meals.filter((m) => m.meal_date >= fromMonday && m.meal_date < end && m.status !== 'skipped')
      let added = 0
      let skipped = 0
      for (const m of source) {
        const date = add(m.meal_date, shift)
        if (db.planned_meals.some((x) => x.meal_date === date && x.slot === m.slot)) {
          skipped++
          continue
        }
        await addMeal({ meal_date: date, slot: m.slot, kind: m.kind, recipe_id: m.recipe_id, title: m.title, servings: m.servings, notes: m.notes, place_id: m.place_id })
        added++
      }
      toast.show(added ? `Copied ${added} meal${added > 1 ? 's' : ''}${skipped ? ` · ${skipped} slot${skipped > 1 ? 's were' : ' was'} already planned, kept as is` : ''}` : skipped ? 'Every slot is already planned — nothing was changed' : 'That week has no meals to copy')
    },
    [db.planned_meals, addMeal, toast],
  )

  // ---------------------------------------------------------------- pantry
  const logMove = useCallback(
    (p: { id: string | null; ingredient_id: string | null; name: string }, change: number, unit: string | null, reason: 'purchase' | 'meal' | 'manual' | 'finished', extra: { meal_id?: string; shopping_item_id?: string } = {}) =>
      insert('pantry_movements', { pantry_item_id: p.id, ingredient_id: p.ingredient_id, name: p.name, change: round(change, 4), unit, reason, meal_id: extra.meal_id ?? null, shopping_item_id: extra.shopping_item_id ?? null } as any),
    [insert],
  )

  /** Adds stock: to a matching batch (same ingredient, unit, place and date) or a new one. */
  const addToPantry = useCallback(
    async (x: { ingredient_id: string | null; name: string; quantity: number; unit: string | null; location?: PantryItem['location']; expires_on?: string | null; category_id?: string | null; into?: string | null }, reason: 'purchase' | 'manual' = 'manual', shopping_item_id?: string) => {
      const ing = x.ingredient_id ? db.ingredients.find((i) => i.id === x.ingredient_id) : undefined
      const target = x.into
        ? db.pantry_items.find((p) => p.id === x.into)
        : db.pantry_items.find((p) => !p.finished_at && (x.ingredient_id ? p.ingredient_id === x.ingredient_id : normalizeName(p.name) === normalizeName(x.name)) && p.unit === x.unit && p.location === (x.location ?? p.location) && (p.expires_on ?? null) === (x.expires_on ?? null))
      if (target) {
        const add = convert(x.quantity, x.unit, target.unit, ing) ?? x.quantity
        const next = round(Number(target.quantity) + add, 4)
        await update('pantry_items', target.id, { quantity: next, finished_at: null })
        await logMove(target, add, target.unit, reason, { shopping_item_id })
        return target.id
      }
      const row = await insert('pantry_items', {
        ingredient_id: x.ingredient_id, name: ing?.name ?? x.name, quantity: round(x.quantity, 4), unit: x.unit, location: x.location ?? 'cupboard',
        expires_on: x.expires_on ?? null, category_id: x.category_id ?? ing?.shop_category_id ?? null,
      } as Partial<PantryItem>)
      if (row) await logMove(row, x.quantity, x.unit, reason, { shopping_item_id })
      return row?.id ?? null
    },
    [db.pantry_items, db.ingredients, insert, update, logMove],
  )

  const adjustPantry = useCallback(
    async (p: PantryItem, delta: number) => {
      const next = Math.max(0, round(Number(p.quantity) + delta, 4))
      const change = next - Number(p.quantity)
      if (!change) return
      await update('pantry_items', p.id, { quantity: next })
      await logMove(p, change, p.unit, 'manual')
    },
    [update, logMove],
  )
  const finishPantry = useCallback(
    async (p: PantryItem) => {
      const before = Number(p.quantity)
      await update('pantry_items', p.id, { quantity: 0, finished_at: new Date().toISOString() })
      if (before) await logMove(p, -before, p.unit, 'finished')
      toast.show(`${p.name} marked as finished`, {
        undo: async () => {
          await update('pantry_items', p.id, { quantity: before, finished_at: null })
          if (before) await logMove(p, before, p.unit, 'manual')
        },
      })
    },
    [update, logMove, toast],
  )

  /** What a meal would take out of the pantry (shown before anything changes). */
  const previewDeduction = useCallback(
    (m: PlannedMeal) => {
      const recipes = new Map(db.recipes.map((r) => [r.id, r]))
      const need = mealNeeds(m, recipes, db.recipe_ingredients, today)
      if (!need) return []
      return need.lines
        .filter((l) => l.quantity != null && !l.to_taste && l.ingredient_id && unitDef(l.unit).dim !== 'none')
        .map((l) => {
          const ing = db.ingredients.find((i) => i.id === l.ingredient_id) ?? null
          const batches = db.pantry_items.filter((p) => p.ingredient_id === l.ingredient_id)
          const plan = planDeduction(Number(l.quantity), l.unit, batches, ing)
          return { line: l, ing, plan, inPantry: batches.some((b) => !b.finished_at && Number(b.quantity) > 0) }
        })
        .filter((x) => x.inPantry)
    },
    [db, today],
  )
  const deductMeal = useCallback(
    async (m: PlannedMeal, amounts: { ingredient_id: string; quantity: number; unit: string | null }[]) => {
      if (m.deducted_at) return toast.show('This meal was already taken out of the pantry')
      let missing = 0
      for (const a of amounts) {
        if (!(a.quantity > 0)) continue
        const ing = db.ingredients.find((i) => i.id === a.ingredient_id) ?? null
        const plan = planDeduction(a.quantity, a.unit, db.pantry_items.filter((p) => p.ingredient_id === a.ingredient_id), ing)
        if (plan.missing > 0) missing++
        for (const c of plan.changes) {
          await update('pantry_items', c.item.id, { quantity: c.next })
          await logMove(c.item, -c.take, c.item.unit, 'meal', { meal_id: m.id })
        }
      }
      await update('planned_meals', m.id, { deducted_at: new Date().toISOString(), deducted_by: data.user?.id ?? null })
      toast.show(missing ? `Pantry updated · ${missing} ingredient${missing > 1 ? 's' : ''} ran out (nothing goes below zero)` : 'Pantry updated')
    },
    [db, update, logMove, toast, data.user],
  )

  // ---------------------------------------------------------------- shopping list
  /** Works out what the plan needs from `start` to `end` (inclusive), minus the pantry. */
  const computeNeeds = useCallback(
    (start: string, end: string) => {
      const recipes = new Map(db.recipes.map((r) => [r.id, r]))
      const ings = new Map(db.ingredients.map((i) => [i.id, i]))
      const meals = db.planned_meals.filter((m) => m.meal_date >= start && m.meal_date <= end && m.kind === 'recipe' && m.status !== 'skipped' && m.status !== 'changed' && !m.deducted_at)
      const needs = aggregate(meals, recipes, db.recipe_ingredients, ings, today)
      return needs.map((n) => {
        const ing = n.ingredient_id ? ings.get(n.ingredient_id) ?? null : null
        const cover = pantryCover(n, db.pantry_items, ing)
        const buy = n.unmeasured ? (cover.have > 0 ? 0 : null) : toBuy(Number(n.quantity), cover.have, n.unit)
        return { need: n, ing, cover, buy }
      })
    },
    [db, today],
  )

  const generateList = useCallback(
    async (list: ShoppingList | null, start: string, end: string, name?: string) => {
      let l = list
      if (!l) l = await insert('shopping_lists', { name: name || 'Shopping list', period_start: start, period_end: end, status: 'active' } as Partial<ShoppingList>)
      else if (l.period_start !== start || l.period_end !== end) await update('shopping_lists', l.id, { period_start: start, period_end: end })
      if (!l) return null
      const rows = computeNeeds(start, end)
      const items = db.shopping_items.filter((i) => i.list_id === l!.id)
      let added = 0, changed = 0, kept = 0, removed = 0
      const seen = new Set<string>()
      let pos = Math.max(0, ...items.map((i) => i.position))
      for (const { need, ing, cover, buy } of rows) {
        seen.add(need.key)
        const calc: ShoppingCalc = { need: need.quantity, have: cover.have, unit: need.unit, comparable: cover.comparable, sources: need.sources, pantry: cover.used, suggested: buy }
        const cur = items.find((i) => i.gen_key === need.key)
        if (cur) {
          if (cur.purchased) continue // bought already: never touched
          if (cur.manual_edit) {
            await update('shopping_items', cur.id, { calc })
            kept++
          } else if (buy === 0) {
            await removeSilently('shopping_items', [cur.id])
            removed++
          } else if (cur.quantity !== buy || cur.unit !== need.unit) {
            await update('shopping_items', cur.id, { quantity: buy, unit: need.unit, calc, name: ing?.name ?? need.name })
            changed++
          } else await update('shopping_items', cur.id, { calc })
          continue
        }
        if (buy === 0) continue // the pantry covers it
        await insert('shopping_items', {
          list_id: l.id, ingredient_id: need.ingredient_id, name: ing?.name ?? need.name, quantity: buy, unit: buy == null ? null : need.unit,
          category_id: ing?.shop_category_id ?? null, source: 'recipes', gen_key: need.key, calc, manual_edit: false, purchased: false, position: ++pos,
          note: need.unmeasured ? (need.optional ? 'optional · to taste' : 'to taste') : need.optional ? 'optional' : null,
        } as Partial<ShoppingItem>)
        added++
      }
      // generated lines the plan no longer needs (untouched and not bought) go away; edited ones stay
      for (const i of items) {
        if (i.source !== 'recipes' || !i.gen_key || seen.has(i.gen_key) || i.purchased) continue
        if (i.manual_edit) {
          await update('shopping_items', i.id, { calc: i.calc ? { ...i.calc, suggested: 0, sources: [] } : null })
          kept++
        } else {
          await removeSilently('shopping_items', [i.id])
          removed++
        }
      }
      const bits = [added && `${added} added`, changed && `${changed} updated`, removed && `${removed} no longer needed`, kept && `${kept} edited by hand kept`].filter(Boolean)
      toast.show(bits.length ? `List updated · ${bits.join(' · ')}` : 'The list already matches the plan')
      return l
    },
    [db.shopping_items, insert, update, removeSilently, computeNeeds, toast],
  )

  const togglePurchased = useCallback(
    (i: ShoppingItem, on: boolean) => updateQueued('shopping_items', i.id, { purchased: on, purchased_at: on ? new Date().toISOString() : null, purchased_by: on ? data.user?.id ?? null : null }),
    [updateQueued, data.user],
  )

  return {
    ensureIngredient, addAlias, mergeIngredients,
    saveRecipe, duplicateRecipe, toggleFavourite, setArchived, deleteRecipe,
    addMeal, saveMeal, deleteMeal, copyWeek, addToCalendar, syncEvent, mealTimes,
    addToPantry, adjustPantry, finishPantry, previewDeduction, deductMeal,
    computeNeeds, generateList, togglePurchased,
    fmtQty,
  }
}
