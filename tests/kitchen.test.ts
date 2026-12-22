import { describe, it, expect } from 'vitest'
import {
  parseLine, normalizeName, findIngredient, suggestIngredients, fmtQty, convert, aggregate, pantryCover, toBuy, planDeduction,
  mealNeeds, makeSnapshot, estimateNutrition, estimateCost, freshness, weekStart, isLow, scaleLine,
} from '../src/lib/kitchen'
import type { Ingredient, PlannedMeal, Recipe, RecipeIngredient, PantryItem } from '../src/lib/types'

const T = '2027-01-01T00:00:00Z'
let n = 0
const id = () => `id${++n}`
const ing = (name: string, extra: Partial<Ingredient> = {}): Ingredient => ({
  id: id(), name, name_key: normalizeName(name), aliases: [], default_unit: null, shop_category_id: null, grams_per_unit: null, grams_per_ml: null,
  price: null, price_quantity: null, price_unit: null, price_updated_at: null, nutrition: null, low_stock: null, low_stock_unit: null, notes: null,
  archived: false, created_by: null, created_at: T, updated_at: T, ...extra,
})
const recipe = (title: string, servings = 2, extra: Partial<Recipe> = {}): Recipe => ({
  id: id(), title, description: null, cover_path: null, photo_paths: [], category_ids: [], tags: [], cuisine: null, prep_minutes: null, cook_minutes: null,
  total_minutes: null, difficulty: null, servings, steps: [], tips: null, nutrition: null, source_url: null, favourite_by: [], archived_at: null, version: 1,
  created_by: null, updated_by: null, created_at: T, updated_at: T, ...extra,
})
const line = (r: Recipe, i: Ingredient | null, quantity: number | null, unit: string | null, extra: Partial<RecipeIngredient> = {}): RecipeIngredient => ({
  id: id(), recipe_id: r.id, position: n, section: null, ingredient_id: i?.id ?? null, name: i?.name ?? 'thing', raw_text: null, quantity, quantity_max: null, unit,
  note: null, optional: false, to_taste: false, created_at: T, updated_at: T, ...extra,
})
const meal = (r: Recipe | null, date: string, servings: number, extra: Partial<PlannedMeal> = {}): PlannedMeal => ({
  id: id(), meal_date: date, slot: 'dinner', position: 0, kind: 'recipe', recipe_id: r?.id ?? null, title: null, servings, status: 'planned', notes: null,
  snapshot: null, place_id: null, calendar_event_id: null, deducted_at: null, deducted_by: null, created_by: null, updated_by: null, created_at: T, updated_at: T, ...extra,
})
const pantryItem = (i: Ingredient, quantity: number, unit: string, extra: Partial<PantryItem> = {}): PantryItem => ({
  id: id(), ingredient_id: i.id, name: i.name, quantity, unit, category_id: null, location: 'cupboard', expires_on: null, finished_at: null, notes: null,
  created_by: null, updated_by: null, created_at: T, updated_at: T, ...extra,
})
const maps = (rs: Recipe[], is: Ingredient[]) => [new Map(rs.map((r) => [r.id, r])), new Map(is.map((i) => [i.id, i]))] as const

describe('reading ingredient lines', () => {
  it.each([
    ['200 g pasta', 200, 'g', 'pasta', null],
    ['200g pasta', 200, 'g', 'pasta', null],
    ['2 eggs', 2, 'pc', 'eggs', null],
    ['1/2 cup milk', 0.5, 'cup', 'milk', null],
    ['1 1/2 cups flour', 1.5, 'cup', 'flour', null],
    ['1½ tbsp olive oil', 1.5, 'tbsp', 'olive oil', null],
    ['1,5 kg potatoes', 1.5, 'kg', 'potatoes', null],
    ['100 g parmesan, grated', 100, 'g', 'parmesan', 'grated'],
    ['50 g grated parmesan', 50, 'g', 'parmesan', 'grated'],
    ['3 cloves garlic, crushed', 3, 'clove', 'garlic', 'crushed'],
    ['1 (400 g) can chopped tomatoes', 1, 'can', 'tomatoes', 'chopped, 400 g'],
    ['- 2 tins chickpeas', 2, 'can', 'chickpeas', null],
  ])('%s', (raw, q, u, name, note) => {
    const p = parseLine(raw)
    expect(p.quantity).toBe(q)
    expect(p.unit).toBe(u)
    expect(p.name).toBe(name)
    expect(p.note).toBe(note)
  })
  it('ranges, to taste, pinch, optional', () => {
    expect(parseLine('2-3 cloves garlic')).toMatchObject({ quantity: 2, quantity_max: 3, unit: 'clove' })
    expect(parseLine('salt to taste')).toMatchObject({ name: 'salt', quantity: null, to_taste: true })
    expect(parseLine('a pinch of salt')).toMatchObject({ name: 'salt', quantity: 1, unit: 'pinch' })
    expect(parseLine('fresh basil (optional)')).toMatchObject({ name: 'fresh basil', optional: true, quantity: null })
    expect(parseLine('Salt and pepper')).toMatchObject({ name: 'Salt and pepper', quantity: null, unit: null })
  })
  it('a lone letter after a number is a unit only if something follows', () => {
    expect(parseLine('1 l milk')).toMatchObject({ quantity: 1, unit: 'l', name: 'milk' })
  })
})

describe('ingredient identity', () => {
  const pasta = ing('Pasta')
  const tomato = ing('Tomato', { aliases: ['roma tomato'] })
  const cheddar = ing('Cheddar cheese')
  const cat = [pasta, tomato, cheddar]
  it('normalises case, accents and plurals', () => {
    expect(normalizeName('Tomatoes')).toBe('tomato')
    expect(normalizeName('Jalapeños')).toBe('jalapeno')
    expect(normalizeName('Berries')).toBe('berry')
    expect(normalizeName('Couscous')).toBe('couscous')
    expect(normalizeName('Hummus')).toBe('hummus')
  })
  it('matches exactly or by a saved alias', () => {
    expect(findIngredient(cat, 'tomatoes')?.id).toBe(tomato.id)
    expect(findIngredient(cat, 'Roma tomatoes')?.id).toBe(tomato.id)
  })
  it('never links by similarity — only suggests', () => {
    expect(findIngredient(cat, 'cheese')).toBeNull()
    expect(findIngredient(cat, 'pasta sauce')).toBeNull()
    expect(suggestIngredients(cat, 'cheese').map((i) => i.name)).toContain('Cheddar cheese')
  })
})

describe('units and scaling', () => {
  it('formats readable quantities', () => {
    expect(fmtQty(400, 'g')).toBe('400 g')
    expect(fmtQty(2, 'clove')).toBe('2 cloves')
    expect(fmtQty(1.5, 'pc')).toBe('1½')
    expect(fmtQty(0.75, 'cup')).toBe('¾ cup')
    expect(fmtQty(2, 'clove', 3)).toBe('2–3 cloves')
  })
  it('converts only within a kind, or through data the members entered', () => {
    expect(convert(1.2, 'kg', 'g')).toBe(1200)
    expect(convert(2, 'tbsp', 'ml')).toBe(30)
    expect(convert(1, 'cup', 'g')).toBeNull()
    expect(convert(1, 'cup', 'g', ing('Flour', { grams_per_ml: 0.5 }))).toBe(125)
    expect(convert(2, 'pc', 'g', ing('Egg', { grams_per_unit: 60 }))).toBe(120)
    expect(convert(2, 'can', 'pc')).toBeNull()
  })
  it('the spec example: 2 → 4 servings doubles everything, recipe untouched', () => {
    const pasta = ing('Pasta'), cheese = ing('Cheese'), egg = ing('Egg')
    const r = recipe('Pasta bake', 2)
    const ls = [line(r, pasta, 200, 'g'), line(r, cheese, 100, 'g'), line(r, egg, 2, 'pc')]
    const [rm] = maps([r], [pasta, cheese, egg])
    const need = mealNeeds(meal(r, '2027-01-04', 4), rm, ls, '2027-01-01')!
    expect(need.lines.map((l) => l.quantity)).toEqual([400, 200, 4])
    expect(ls.map((l) => l.quantity)).toEqual([200, 100, 2])
    expect(scaleLine({ quantity: 2, quantity_max: 3 }, 1.5)).toEqual({ quantity: 3, quantity_max: 4.5 })
  })
})

describe('history: planned meals and recipe edits', () => {
  const pasta = ing('Pasta')
  const r = recipe('Pasta', 2)
  const old = [line(r, pasta, 200, 'g')]
  const snap = makeSnapshot(r, old)
  const edited = { ...r, title: 'Pasta v2', version: 2 }
  const newLines = [line(edited, pasta, 300, 'g')]
  const [rm] = maps([edited], [pasta])
  it('a future planned meal follows the latest recipe', () => {
    expect(mealNeeds(meal(r, '2027-02-01', 2, { snapshot: snap }), rm, newLines, '2027-01-01')!.lines[0].quantity).toBe(300)
  })
  it('a past or prepared meal keeps its copy', () => {
    expect(mealNeeds(meal(r, '2026-12-01', 2, { snapshot: snap }), rm, newLines, '2027-01-01')!.title).toBe('Pasta')
    expect(mealNeeds(meal(r, '2027-02-01', 2, { snapshot: snap, status: 'prepared' }), rm, newLines, '2027-01-01')!.lines[0].quantity).toBe(200)
  })
  it('a deleted recipe still has its copy', () => {
    expect(mealNeeds(meal(null, '2027-02-01', 4, { snapshot: snap }), new Map(), [], '2027-01-01')!.lines[0].quantity).toBe(400)
  })
})

describe('shopping list: adding up the plan', () => {
  const pasta = ing('Pasta'), cheese = ing('Cheese'), egg = ing('Egg', { grams_per_unit: 60 }), flour = ing('Flour'), salt = ing('Salt'), garlic = ing('Garlic')
  const r1 = recipe('Mon dinner', 2), r2 = recipe('Wed lunch', 2)
  const lines = [
    line(r1, pasta, 200, 'g'), line(r1, cheese, 100, 'g'), line(r1, salt, null, null, { to_taste: true }), line(r1, flour, 500, 'g'), line(r1, garlic, 2, 'clove'),
    line(r2, pasta, 300, 'g'), line(r2, cheese, 50, 'g'), line(r2, salt, 1, 'pinch'), line(r2, flour, 1, 'cup'), line(r2, garlic, 1, 'pc'),
  ]
  const [rm, im] = maps([r1, r2], [pasta, cheese, egg, flour, salt, garlic])
  const meals = [meal(r1, '2027-01-04', 2), meal(r2, '2027-01-06', 2)]
  const out = aggregate(meals, rm, lines, im, '2027-01-01')
  const find = (name: string, dim?: string) => out.filter((l) => l.name === name && (!dim || l.dim === dim))
  it('the spec example: 200 g + 300 g pasta = 500 g, 100 g + 50 g cheese = 150 g', () => {
    expect(find('Pasta')).toMatchObject([{ quantity: 500, unit: 'g' }])
    expect(find('Cheese')).toMatchObject([{ quantity: 150, unit: 'g' }])
    expect(find('Pasta')[0].sources).toHaveLength(2)
  })
  it('incompatible units stay as separate lines of the same ingredient', () => {
    expect(find('Flour').map((l) => `${l.quantity} ${l.unit}`).sort()).toEqual(['1 cup', '500 g'])
    expect(find('Garlic')).toHaveLength(2)
  })
  it('to-taste and pinch appear once, unmeasured', () => {
    expect(find('Salt')).toMatchObject([{ unmeasured: true, quantity: null }])
    expect(find('Salt')[0].sources).toHaveLength(2)
  })
  it('converts to kilos and merges kinds only with member data', () => {
    const r3 = recipe('Bake', 2)
    const ls = [line(r3, pasta, 700, 'g'), line(r3, pasta, 0.5, 'kg'), line(r3, egg, 2, 'pc'), line(r3, egg, 100, 'g')]
    const [rm3, im3] = maps([r3], [pasta, egg])
    const o = aggregate([meal(r3, '2027-01-04', 2)], rm3, ls, im3, '2027-01-01')
    expect(o.find((l) => l.name === 'Pasta')).toMatchObject({ quantity: 1.2, unit: 'kg' })
    expect(o.filter((l) => l.name === 'Egg')).toMatchObject([{ quantity: 220, unit: 'g' }])
  })
  it('custom and eat-out meals add nothing', () => {
    expect(aggregate([meal(null, '2027-01-04', 2, { kind: 'eat_out' })], rm, lines, im, '2027-01-01')).toEqual([])
  })
})

describe('pantry', () => {
  const pasta = ing('Pasta'), cheese = ing('Cheese'), egg = ing('Egg')
  it('the spec example: need 500 g pasta, have 300 g → buy 200 g; cheese 200−100 → 100 g', () => {
    const p = [pantryItem(pasta, 300, 'g'), pantryItem(cheese, 100, 'g')]
    const c1 = pantryCover({ ingredient_id: pasta.id, name: 'Pasta', unit: 'g', dim: 'mass' }, p, pasta)
    expect(toBuy(500, c1.have, 'g')).toBe(200)
    const c2 = pantryCover({ ingredient_id: cheese.id, name: 'Cheese', unit: 'g', dim: 'mass' }, p, cheese)
    expect(toBuy(200, c2.have, 'g')).toBe(100)
  })
  it('converts kg in the pantry; ignores finished batches; never buys a negative amount', () => {
    const p = [pantryItem(pasta, 1, 'kg'), pantryItem(pasta, 900, 'g', { finished_at: T })]
    const c = pantryCover({ ingredient_id: pasta.id, name: 'Pasta', unit: 'g', dim: 'mass' }, p, pasta)
    expect(c.have).toBe(1000)
    expect(toBuy(500, c.have, 'g')).toBe(0)
  })
  it('says when the pantry can’t be compared', () => {
    const c = pantryCover({ ingredient_id: pasta.id, name: 'Pasta', unit: 'g', dim: 'mass' }, [pantryItem(pasta, 2, 'pack')], pasta)
    expect(c).toMatchObject({ have: 0, comparable: false })
  })
  it('buys whole pieces', () => {
    expect(toBuy(4.5, 1, 'pc')).toBe(4)
    expect(toBuy(3.2, 0, 'pc')).toBe(4)
  })
  it('deducts soonest-expiring first and never below zero', () => {
    const a = pantryItem(egg, 4, 'pc', { expires_on: '2027-01-10' })
    const b = pantryItem(egg, 6, 'pc', { expires_on: '2027-01-05' })
    const d = planDeduction(8, 'pc', [a, b], egg)
    expect(d.changes.map((c) => [c.item.id, c.next])).toEqual([[b.id, 0], [a.id, 2]])
    expect(d.missing).toBe(0)
    const d2 = planDeduction(20, 'pc', [a, b], egg)
    expect(d2.changes.every((c) => c.next >= 0)).toBe(true)
    expect(d2.missing).toBe(10)
  })
  it('expiry and low stock', () => {
    expect(freshness({ expires_on: '2026-12-31' }, '2027-01-01')).toBe('expired')
    expect(freshness({ expires_on: '2027-01-03' }, '2027-01-01')).toBe('soon')
    expect(freshness({ expires_on: '2027-02-01' }, '2027-01-01')).toBe('ok')
    expect(isLow(pantryItem(egg, 2, 'pc'), { ...egg, low_stock: 2, low_stock_unit: 'pc' })).toBe(true)
    expect(isLow(pantryItem(egg, 5, 'pc'), { ...egg, low_stock: 2, low_stock_unit: 'pc' })).toBe(false)
  })
})

describe('estimates', () => {
  it('nutrition counts only ingredients with label values and a weight', () => {
    const pasta = ing('Pasta', { nutrition: { kcal: 350, protein: 12 } })
    const egg = ing('Egg', { nutrition: { kcal: 143 } }) // no weight per egg → not counted
    const r = recipe('x', 2)
    const e = estimateNutrition([line(r, pasta, 200, 'g'), line(r, egg, 2, 'pc')], 2, new Map([[pasta.id, pasta], [egg.id, egg]]))
    expect(e.perServing.kcal).toBe(350)
    expect(e.perServing.protein).toBe(12)
    expect(e).toMatchObject({ counted: 1, measured: 2 })
  })
  it('cost converts to the price unit and reports missing prices', () => {
    const pasta = ing('Pasta', { price: 2, price_quantity: 1, price_unit: 'kg' })
    const egg = ing('Egg')
    const r = recipe('x', 2)
    const c = estimateCost([line(r, pasta, 500, 'g'), line(r, egg, 2, 'pc')], new Map([[pasta.id, pasta], [egg.id, egg]]))
    expect(c).toMatchObject({ total: 1, priced: 1, measured: 2, complete: false })
  })
  it('weeks start on Monday', () => {
    expect(weekStart('2027-01-03')).toBe('2026-12-28') // Sunday
    expect(weekStart('2027-01-04')).toBe('2027-01-04')
  })
})
