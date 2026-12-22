// Our Kitchen — the pure logic: units, reading ingredient lines, matching ingredients,
// scaling, adding up a plan, subtracting the pantry, nutrition and cost estimates.
// No React and no database here, so every rule can be unit-tested.
import type { Ingredient, PlannedMeal, Recipe, RecipeIngredient, PantryItem, MealSnapshot, SnapshotLine } from './types'

// ------------------------------------------------------------------ units
export type Dim = 'mass' | 'volume' | 'count' | 'none'
export interface UnitDef { code: string; label: string; plural?: string; dim: Dim; factor: number }

/** factor = how many base units (g, ml, 1) one of these is */
export const UNITS: UnitDef[] = [
  { code: 'g', label: 'g', dim: 'mass', factor: 1 },
  { code: 'kg', label: 'kg', dim: 'mass', factor: 1000 },
  { code: 'oz', label: 'oz', dim: 'mass', factor: 28.3495 },
  { code: 'lb', label: 'lb', dim: 'mass', factor: 453.592 },
  { code: 'ml', label: 'ml', dim: 'volume', factor: 1 },
  { code: 'l', label: 'l', dim: 'volume', factor: 1000 },
  { code: 'tsp', label: 'tsp', dim: 'volume', factor: 5 },
  { code: 'tbsp', label: 'tbsp', dim: 'volume', factor: 15 },
  { code: 'cup', label: 'cup', plural: 'cups', dim: 'volume', factor: 250 },
  { code: 'pc', label: '', dim: 'count', factor: 1 },
  // named counts: only ever added to the same unit
  { code: 'clove', label: 'clove', plural: 'cloves', dim: 'count', factor: 1 },
  { code: 'can', label: 'can', plural: 'cans', dim: 'count', factor: 1 },
  { code: 'pack', label: 'pack', plural: 'packs', dim: 'count', factor: 1 },
  { code: 'slice', label: 'slice', plural: 'slices', dim: 'count', factor: 1 },
  { code: 'bunch', label: 'bunch', plural: 'bunches', dim: 'count', factor: 1 },
  { code: 'jar', label: 'jar', plural: 'jars', dim: 'count', factor: 1 },
  { code: 'bottle', label: 'bottle', plural: 'bottles', dim: 'count', factor: 1 },
  { code: 'bag', label: 'bag', plural: 'bags', dim: 'count', factor: 1 },
  { code: 'sprig', label: 'sprig', plural: 'sprigs', dim: 'count', factor: 1 },
  { code: 'handful', label: 'handful', plural: 'handfuls', dim: 'count', factor: 1 },
  { code: 'roll', label: 'roll', plural: 'rolls', dim: 'count', factor: 1 },
  { code: 'pinch', label: 'pinch', plural: 'pinches', dim: 'none', factor: 1 },
]
const BY_CODE = new Map(UNITS.map((u) => [u.code, u]))
export const unitDef = (code: string | null | undefined): UnitDef => BY_CODE.get(code || 'pc') ?? BY_CODE.get('pc')!
/** units offered in pickers */
export const UNIT_CHOICES = UNITS.filter((u) => !['oz', 'lb'].includes(u.code))

const UNIT_WORDS: Record<string, string> = {
  g: 'g', gr: 'g', gram: 'g', grams: 'g', gramme: 'g', grammes: 'g',
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg',
  oz: 'oz', ounce: 'oz', ounces: 'oz', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  ml: 'ml', millilitre: 'ml', millilitres: 'ml', milliliter: 'ml', milliliters: 'ml',
  l: 'l', litre: 'l', litres: 'l', liter: 'l', liters: 'l', lt: 'l',
  tsp: 'tsp', tsps: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
  tbsp: 'tbsp', tbsps: 'tbsp', tbs: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp',
  cup: 'cup', cups: 'cup',
  clove: 'clove', cloves: 'clove', can: 'can', cans: 'can', tin: 'can', tins: 'can',
  pack: 'pack', packs: 'pack', packet: 'pack', packets: 'pack', slice: 'slice', slices: 'slice',
  bunch: 'bunch', bunches: 'bunch', jar: 'jar', jars: 'jar', bottle: 'bottle', bottles: 'bottle',
  bag: 'bag', bags: 'bag', sprig: 'sprig', sprigs: 'sprig', handful: 'handful', handfuls: 'handful',
  roll: 'roll', rolls: 'roll', pinch: 'pinch', pinches: 'pinch',
  piece: 'pc', pieces: 'pc', pc: 'pc', pcs: 'pc', unit: 'pc', units: 'pc',
}

/** the group a quantity can be added within: mass, volume, plain count, or one named count */
export function dimKey(unit: string | null | undefined): string {
  const u = unitDef(unit)
  if (u.dim === 'count' && u.code !== 'pc') return `count:${u.code}`
  return u.dim
}

// ------------------------------------------------------------------ names
const KEEP_S = new Set(['asparagus', 'couscous', 'hummus', 'molasses', 'swiss', 'grass', 'citrus', 'octopus', 'quinoa'])
function singular(w: string): string {
  if (w.length < 4 || KEEP_S.has(w)) return w
  if (/(ss|us|is)$/.test(w)) return w
  if (w.endsWith('ies')) return w.slice(0, -3) + 'y'
  if (w.endsWith('oes')) return w.slice(0, -2)
  if (/(ches|shes|xes|sses)$/.test(w)) return w.slice(0, -2)
  if (w.endsWith('s')) return w.slice(0, -1)
  return w
}
/** The matching key: lower case, no accents or punctuation, single spaces, last word singular. */
export function normalizeName(s: string): string {
  const words = s
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/-/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  if (!words.length) return ''
  words[words.length - 1] = singular(words[words.length - 1])
  return words.join(' ')
}

/** Exact identity only: the normalised name or one of the saved aliases. Never "looks similar". */
export function findIngredient(catalog: Ingredient[], name: string): Ingredient | null {
  const key = normalizeName(name)
  if (!key) return null
  return catalog.find((i) => i.name_key === key) ?? catalog.find((i) => (i.aliases ?? []).includes(key)) ?? null
}

/** Suggestions for the person to choose from (never applied automatically). */
export function suggestIngredients(catalog: Ingredient[], name: string, max = 4): Ingredient[] {
  const key = normalizeName(name)
  if (!key) return []
  const words = key.split(' ').filter((w) => w.length > 2)
  const scored = catalog
    .filter((i) => !i.archived)
    .map((i) => {
      const k = i.name_key
      let s = 0
      if (k.includes(key) || key.includes(k)) s += 3
      for (const w of words) if (k.split(' ').includes(w)) s += 2
      return { i, s }
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i.name.localeCompare(b.i.name))
  return scored.slice(0, max).map((x) => x.i)
}

// ------------------------------------------------------------------ reading a typed line
export interface ParsedLine {
  name: string
  quantity: number | null
  quantity_max: number | null
  unit: string | null
  note: string | null
  optional: boolean
  to_taste: boolean
  raw_text: string
}
const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875, '⅕': 0.2 }
const PREP = ['finely chopped', 'roughly chopped', 'chopped', 'finely sliced', 'thinly sliced', 'sliced', 'grated', 'diced', 'minced', 'crushed', 'peeled', 'melted', 'softened', 'beaten', 'shredded', 'cubed', 'halved', 'drained', 'rinsed']

function readNumber(s: string): { value: number; rest: string } | null {
  const F = '½¼¾⅓⅔⅛⅜⅝⅞⅕'
  const m = s.match(new RegExp(`^(?:(\\d+)\\s*/\\s*(\\d+)|(\\d+(?:[.,]\\d+)?)(?:\\s+(\\d+)/(\\d+)|\\s*([${F}]))?|([${F}]))`))
  if (!m || !m[0]) return null
  let v: number
  if (m[1]) v = parseInt(m[1]) / parseInt(m[2])
  else if (m[3]) {
    v = parseFloat(m[3].replace(',', '.'))
    if (m[4]) v += parseInt(m[4]) / parseInt(m[5])
    if (m[6]) v += FRACTIONS[m[6]]
  } else v = FRACTIONS[m[7]]
  if (!isFinite(v)) return null
  return { value: v, rest: s.slice(m[0].length) }
}

export function parseLine(raw: string): ParsedLine {
  let s = raw.replace(/^[\s\-–•*·]+/, '').trim()
  const out: ParsedLine = { name: '', quantity: null, quantity_max: null, unit: null, note: null, optional: false, to_taste: false, raw_text: raw.trim() }
  const notes: string[] = []
  if (/\(optional\)|,?\s*\boptional\b\.?$/i.test(s)) {
    out.optional = true
    s = s.replace(/\(optional\)/i, '').replace(/,?\s*\boptional\b\.?$/i, '').trim()
  }
  if (/\b(to taste|as needed|as required)\b/i.test(s)) {
    out.to_taste = true
    s = s.replace(/,?\s*\b(to taste|as needed|as required)\b/i, '').trim()
  }
  // quantity: "2", "1.5", "1,5", "1 1/2", "½", "2-3", "2 to 3", "a"/"an"
  const n = readNumber(s)
  if (n) {
    out.quantity = round(n.value, 4)
    s = n.rest.trim()
    const r = s.match(/^(?:-|–|to)\s*/)
    if (r) {
      const n2 = readNumber(s.slice(r[0].length))
      if (n2) {
        out.quantity_max = round(n2.value, 4)
        s = n2.rest.trim()
      }
    }
  } else {
    const a = s.match(/^(a|an|one)\s+/i)
    if (a) {
      const after = s.slice(a[0].length).match(/^([a-zA-Z]+)/)
      if (after && UNIT_WORDS[after[1].toLowerCase()]) {
        out.quantity = 1
        s = s.slice(a[0].length)
      }
    }
  }
  // "(400 g)" right after the number goes into the note: "1 (400 g) can tomatoes"
  const paren = s.match(/^\(([^)]*)\)\s*/)
  if (paren) {
    notes.push(paren[1].trim())
    s = s.slice(paren[0].length)
  }
  // unit
  const u = s.match(/^([a-zA-Z]+)\.?(?=\s|$)/)
  if (u && UNIT_WORDS[u[1].toLowerCase()] && (out.quantity !== null || UNIT_WORDS[u[1].toLowerCase()] === 'pinch')) {
    // "l" or "g" alone only count as units right after a number
    const code = UNIT_WORDS[u[1].toLowerCase()]
    const rest = s.slice(u[0].length).trim()
    if (rest || code !== 'pc') {
      out.unit = code
      s = rest
      if (code === 'pinch') {
        out.to_taste = out.to_taste || out.quantity === null
        if (out.quantity === null) out.quantity = 1
      }
    }
  }
  s = s.replace(/^of\s+/i, '')
  // other brackets and anything after the first comma are notes
  s = s.replace(/\(([^)]*)\)/g, (_m, inner) => {
    notes.push(String(inner).trim())
    return ''
  })
  const comma = s.indexOf(',')
  if (comma >= 0) {
    notes.push(s.slice(comma + 1).trim())
    s = s.slice(0, comma)
  }
  s = s.replace(/\s+/g, ' ').trim()
  for (const p of PREP) {
    const re = new RegExp(`^${p}\\s+`, 'i')
    if (re.test(s)) {
      notes.unshift(p)
      s = s.replace(re, '')
      break
    }
  }
  out.name = s || out.raw_text
  out.note = notes.filter(Boolean).join(', ') || null
  if (out.quantity !== null && out.unit === null) out.unit = 'pc'
  return out
}

// ------------------------------------------------------------------ formatting
const NICE_FRACTIONS: [number, string][] = [[0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾']]
export function round(n: number, d = 2) {
  const f = 10 ** d
  return Math.round(n * f) / f
}
export function fmtNumber(n: number, countLike = false): string {
  if (countLike) {
    const whole = Math.floor(n + 1e-9)
    const frac = n - whole
    if (frac < 0.02) return String(whole)
    for (const [v, s] of NICE_FRACTIONS) if (Math.abs(frac - v) < 0.04) return whole ? `${whole}${s}` : s
    return String(round(n, 1))
  }
  if (n >= 100) return String(Math.round(n))
  if (n >= 10) return String(round(n, 1)).replace(/\.0$/, '')
  return String(round(n, 2))
}
/** "400 g", "1.2 kg", "2 cloves", "1½ cups", "3" */
export function fmtQty(q: number | null | undefined, unit: string | null | undefined, max?: number | null): string {
  if (q === null || q === undefined) return ''
  const u = unitDef(unit)
  const countLike = u.dim === 'count' || ['cup', 'tsp', 'tbsp', 'pinch'].includes(u.code)
  const num = fmtNumber(q, countLike) + (max != null && max > q ? `–${fmtNumber(max, countLike)}` : '')
  if (u.code === 'pc') return num
  const label = (max ?? q) > 1 && u.plural ? u.plural : u.label
  return `${num} ${label}`
}

/** Turns a total in base units (g or ml) into the most readable unit. */
export function prettyBase(total: number, dim: 'mass' | 'volume'): { quantity: number; unit: string } {
  if (dim === 'mass') return total >= 1000 ? { quantity: round(total / 1000, 3), unit: 'kg' } : { quantity: round(total, 1), unit: 'g' }
  return total >= 1000 ? { quantity: round(total / 1000, 3), unit: 'l' } : { quantity: round(total, 1), unit: 'ml' }
}

// ------------------------------------------------------------------ conversions
/** quantity in grams, if it can be worked out from what the members entered (never guessed) */
export function toGrams(q: number, unit: string | null, ing?: Ingredient | null): number | null {
  const u = unitDef(unit)
  if (u.dim === 'mass') return q * u.factor
  if (u.dim === 'volume' && ing?.grams_per_ml) return q * u.factor * Number(ing.grams_per_ml)
  if (u.code === 'pc' && ing?.grams_per_unit) return q * Number(ing.grams_per_unit)
  return null
}
/** Converts a quantity into another unit when both are the same kind (or the ingredient has the data). */
export function convert(q: number, from: string | null, to: string | null, ing?: Ingredient | null): number | null {
  const a = unitDef(from)
  const b = unitDef(to)
  if (a.code === b.code) return q
  if (dimKey(a.code) === dimKey(b.code) && a.dim !== 'none' && a.dim !== 'count') return (q * a.factor) / b.factor
  // across kinds, only through grams the members gave us
  const g = toGrams(q, a.code, ing)
  if (g === null) return null
  if (b.dim === 'mass') return g / b.factor
  if (b.dim === 'volume' && ing?.grams_per_ml) return g / Number(ing.grams_per_ml) / b.factor
  if (b.code === 'pc' && ing?.grams_per_unit) return g / Number(ing.grams_per_unit)
  return null
}

// ------------------------------------------------------------------ recipes and meals
export function recipeLines(recipeId: string, all: RecipeIngredient[]) {
  return all.filter((l) => l.recipe_id === recipeId).sort((a, b) => a.position - b.position)
}
export function totalMinutes(r: Pick<Recipe, 'prep_minutes' | 'cook_minutes' | 'total_minutes'>): number | null {
  if (r.total_minutes != null) return r.total_minutes
  if (r.prep_minutes == null && r.cook_minutes == null) return null
  return (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0)
}
export function makeSnapshot(r: Recipe, lines: RecipeIngredient[]): MealSnapshot {
  return {
    recipe_id: r.id,
    title: r.title,
    servings: Number(r.servings),
    version: r.version ?? 1,
    cover_path: r.cover_path ?? null,
    prep_minutes: totalMinutes(r),
    ingredients: lines.map((l) => ({
      ingredient_id: l.ingredient_id, name: l.name, quantity: l.quantity, quantity_max: l.quantity_max, unit: l.unit,
      note: l.note, optional: l.optional, to_taste: l.to_taste, section: l.section,
    })),
  }
}
/** A meal follows the current recipe only while it's still in the future and just planned. */
export function isLive(m: Pick<PlannedMeal, 'meal_date' | 'status'>, today: string) {
  return m.status === 'planned' && m.meal_date >= today
}
export function scaleFactor(meal: Pick<PlannedMeal, 'servings'>, base: number) {
  const b = Number(base) > 0 ? Number(base) : 1
  return Number(meal.servings) / b
}
export function scaleLine<T extends { quantity: number | null; quantity_max?: number | null }>(l: T, f: number): T {
  return { ...l, quantity: l.quantity == null ? null : round(l.quantity * f, 4), quantity_max: l.quantity_max == null ? null : round(l.quantity_max * f, 4) }
}
/** The ingredient lines a meal needs (already scaled to its servings). */
export function mealNeeds(meal: PlannedMeal, recipes: Map<string, Recipe>, lines: RecipeIngredient[], today: string): { title: string; servingsBase: number; lines: SnapshotLine[] } | null {
  if (meal.kind !== 'recipe') return null
  const r = meal.recipe_id ? recipes.get(meal.recipe_id) : undefined
  let base: MealSnapshot | null = meal.snapshot ?? null
  if (r && (isLive(meal, today) || !base)) base = makeSnapshot(r, recipeLines(r.id, lines))
  if (!base) return null
  const f = scaleFactor(meal, base.servings)
  return { title: base.title, servingsBase: base.servings, lines: base.ingredients.map((l) => scaleLine(l, f)) }
}

// ------------------------------------------------------------------ adding up the plan
export interface NeedSource { meal_id: string; date: string; slot: string; title: string; servings: number; quantity: number | null; unit: string | null; to_taste?: boolean }
export interface NeedLine {
  /** the identity group: ingredient id (or the exact normalised name if a line isn't linked yet) + the unit kind */
  key: string
  ingredient_id: string | null
  name: string
  quantity: number | null
  unit: string | null
  dim: string
  /** optional or "to taste" only — nothing to weigh */
  unmeasured: boolean
  optional: boolean
  sources: NeedSource[]
}

export function aggregate(meals: PlannedMeal[], recipes: Map<string, Recipe>, lines: RecipeIngredient[], ingredients: Map<string, Ingredient>, today: string): NeedLine[] {
  // 1. every scaled line, with its identity
  type Entry = { ident: string; line: SnapshotLine; src: NeedSource; unmeasured: boolean }
  const byIdent = new Map<string, Entry[]>()
  for (const m of meals) {
    const need = mealNeeds(m, recipes, lines, today)
    if (!need) continue
    for (const l of need.lines) {
      const ident = l.ingredient_id ?? `name:${normalizeName(l.name)}`
      const unmeasured = l.quantity == null || !!l.to_taste || unitDef(l.unit).dim === 'none'
      const e: Entry = { ident, line: l, unmeasured, src: { meal_id: m.id, date: m.meal_date, slot: m.slot, title: need.title, servings: Number(m.servings), quantity: l.quantity, unit: l.unit, to_taste: l.to_taste } }
      byIdent.set(ident, [...(byIdent.get(ident) ?? []), e])
    }
  }
  // 2. per ingredient: one line per kind of unit — or one line in grams when the members
  //    gave the conversion for every kind that appears (e.g. 1 egg ≈ 60 g)
  const out: NeedLine[] = []
  for (const [ident, entries] of byIdent) {
    const first = entries[0].line
    const ing = first.ingredient_id ? ingredients.get(first.ingredient_id) ?? null : null
    const name = ing?.name ?? first.name
    const measured = entries.filter((e) => !e.unmeasured)
    const kinds = new Set(measured.map((e) => dimKey(e.line.unit)))
    const allToGrams = kinds.size > 1 && measured.every((e) => toGrams(1, e.line.unit, ing) !== null)
    const groups = new Map<string, Entry[]>()
    for (const e of measured) {
      const k = allToGrams ? 'mass' : dimKey(e.line.unit)
      groups.set(k, [...(groups.get(k) ?? []), e])
    }
    for (const [dim, es] of groups) {
      const units = new Set(es.map((e) => e.line.unit ?? 'pc'))
      let quantity: number
      let unit: string
      if (units.size === 1 && !allToGrams) {
        unit = [...units][0]
        quantity = round(es.reduce((a, e) => a + Number(e.line.quantity), 0), 4)
        if ((unit === 'g' || unit === 'ml') && quantity >= 1000) ({ quantity, unit } = prettyBase(quantity, unit === 'g' ? 'mass' : 'volume'))
      } else if (dim === 'mass') {
        const g = es.reduce((a, e) => a + toGrams(Number(e.line.quantity), e.line.unit, ing)!, 0)
        ;({ quantity, unit } = prettyBase(g, 'mass'))
      } else {
        const ml = es.reduce((a, e) => a + Number(e.line.quantity) * unitDef(e.line.unit).factor, 0)
        ;({ quantity, unit } = prettyBase(ml, 'volume'))
      }
      out.push({ key: `${ident}|${dim}`, ingredient_id: first.ingredient_id, name, quantity, unit, dim, unmeasured: false, optional: es.every((e) => !!e.line.optional), sources: es.map((e) => e.src) })
    }
    const loose = entries.filter((e) => e.unmeasured)
    // "salt to taste" appears once, and only if nothing measurable already covers it
    if (loose.length && !groups.size)
      out.push({ key: `${ident}|none`, ingredient_id: first.ingredient_id, name, quantity: null, unit: null, dim: 'none', unmeasured: true, optional: loose.every((e) => !!e.line.optional), sources: loose.map((e) => e.src) })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.dim.localeCompare(b.dim))
}

// ------------------------------------------------------------------ the pantry
export interface PantryCalc { have: number; used: { pantry_item_id: string; quantity: number; unit: string | null }[]; comparable: boolean }
/** How much of a need the pantry already covers, in the need's unit. */
export function pantryCover(need: Pick<NeedLine, 'ingredient_id' | 'name' | 'unit' | 'dim'>, pantry: PantryItem[], ing?: Ingredient | null): PantryCalc {
  const ident = need.ingredient_id
  const same = pantry.filter((p) => !p.finished_at && Number(p.quantity) > 0 && (ident ? p.ingredient_id === ident : !p.ingredient_id && normalizeName(p.name) === normalizeName(need.name)))
  if (!same.length) return { have: 0, used: [], comparable: true }
  if (need.dim === 'none') return { have: 1, used: same.map((p) => ({ pantry_item_id: p.id, quantity: 0, unit: p.unit })), comparable: true }
  let have = 0
  let comparable = false
  const used: PantryCalc['used'] = []
  for (const p of same) {
    const c = convert(Number(p.quantity), p.unit, need.unit, ing)
    if (c === null) continue
    comparable = true
    have += c
    used.push({ pantry_item_id: p.id, quantity: Number(p.quantity), unit: p.unit })
  }
  return { have: round(have, 4), used, comparable }
}

/** What to buy: never negative; whole numbers for things you buy by the piece. */
export function toBuy(need: number, have: number, unit: string | null): number {
  const left = Math.max(0, need - have)
  if (left <= 1e-9) return 0
  return unitDef(unit).dim === 'count' ? Math.ceil(left - 1e-9) : round(left, 2)
}

/**
 * Takes `amount` (in `unit`) out of the pantry, soonest-expiring batch first, never below zero.
 * Returns the new quantity of each batch touched and anything that couldn't be covered.
 */
export function planDeduction(amount: number, unit: string | null, batches: PantryItem[], ing?: Ingredient | null): { changes: { item: PantryItem; take: number; next: number }[]; missing: number } {
  const order = batches
    .filter((p) => !p.finished_at && Number(p.quantity) > 0)
    .sort((a, b) => (a.expires_on ?? '9999') .localeCompare(b.expires_on ?? '9999') || a.created_at.localeCompare(b.created_at))
  let left = amount
  const changes: { item: PantryItem; take: number; next: number }[] = []
  for (const p of order) {
    if (left <= 1e-9) break
    const perUnit = convert(1, unit, p.unit, ing) // 1 need-unit in this batch's unit
    if (perUnit === null) continue
    const want = left * perUnit
    const take = Math.min(Number(p.quantity), want)
    changes.push({ item: p, take: round(take, 4), next: round(Number(p.quantity) - take, 4) })
    left -= take / perUnit
  }
  return { changes, missing: round(Math.max(0, left), 4) }
}

// ------------------------------------------------------------------ expiry
export function daysUntil(date: string, today: string) {
  return Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000)
}
export type Freshness = 'expired' | 'soon' | 'ok' | 'none'
export function freshness(p: Pick<PantryItem, 'expires_on'>, today: string, soonDays = 3): Freshness {
  if (!p.expires_on) return 'none'
  const d = daysUntil(p.expires_on, today)
  if (d < 0) return 'expired'
  if (d <= soonDays) return 'soon'
  return 'ok'
}
export function isLow(p: PantryItem, ing?: Ingredient | null): boolean {
  if (!ing || ing.low_stock == null || p.finished_at) return false
  const c = convert(Number(p.quantity), p.unit, ing.low_stock_unit ?? p.unit, ing)
  return c !== null && c <= Number(ing.low_stock)
}

// ------------------------------------------------------------------ nutrition & cost (always estimates)
export const NUTRIENTS = [
  { key: 'kcal', label: 'Calories', unit: 'kcal' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'carbs', label: 'Carbohydrates', unit: 'g' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'fibre', label: 'Fibre', unit: 'g' },
] as const
export type Nutrition = Partial<Record<(typeof NUTRIENTS)[number]['key'], number>>

/** Per-serving estimate from ingredients that have label values and a weight we can work out. */
export function estimateNutrition(lines: SnapshotLine[] | RecipeIngredient[], servings: number, ingredients: Map<string, Ingredient>) {
  const total: Nutrition = {}
  let counted = 0
  let measured = 0
  for (const l of lines) {
    if (l.quantity == null || l.to_taste) continue
    measured++
    const ing = l.ingredient_id ? ingredients.get(l.ingredient_id) : undefined
    const n = ing?.nutrition as Nutrition | null | undefined
    if (!n || !Object.keys(n).length) continue
    const g = toGrams(Number(l.quantity), l.unit, ing)
    if (g === null) continue
    counted++
    for (const k of NUTRIENTS) if (n[k.key] != null) total[k.key] = (total[k.key] ?? 0) + (Number(n[k.key]) * g) / 100
  }
  const s = servings > 0 ? servings : 1
  const per: Nutrition = {}
  for (const k of NUTRIENTS) if (total[k.key] != null) per[k.key] = round(total[k.key]! / s, k.key === 'kcal' ? 0 : 1)
  return { perServing: per, counted, measured }
}

export function lineCost(q: number | null, unit: string | null, ing?: Ingredient | null): number | null {
  if (q == null || !ing || ing.price == null) return null
  const inPriceUnit = convert(q, unit, ing.price_unit ?? unit, ing)
  if (inPriceUnit === null) return null
  return (inPriceUnit / Number(ing.price_quantity || 1)) * Number(ing.price)
}
export function estimateCost(lines: { ingredient_id: string | null; quantity: number | null; unit: string | null; to_taste?: boolean; optional?: boolean }[], ingredients: Map<string, Ingredient>) {
  let total = 0
  let priced = 0
  let measured = 0
  for (const l of lines) {
    if (l.quantity == null || l.to_taste) continue
    measured++
    const c = lineCost(Number(l.quantity), l.unit, l.ingredient_id ? ingredients.get(l.ingredient_id) : null)
    if (c === null) continue
    priced++
    total += c
  }
  return { total: round(total, 2), priced, measured, complete: measured > 0 && priced === measured }
}

// ------------------------------------------------------------------ weeks
export const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'] as const
export type Slot = (typeof SLOTS)[number]
export const SLOT_LABEL: Record<Slot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' }
export const MEAL_STATUS = ['planned', 'prepared', 'skipped', 'changed'] as const
export const STATUS_LABEL: Record<(typeof MEAL_STATUS)[number], string> = { planned: 'Planned', prepared: 'Prepared', skipped: 'Skipped', changed: 'Changed' }

export function isoDay(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export function addDaysISO(iso: string, n: number) {
  const [y, m, d] = iso.split('-').map(Number)
  return isoDay(new Date(y, m - 1, d + n))
}
/** Monday of the week that contains `iso` */
export function weekStart(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  const dow = (dt.getDay() + 6) % 7
  return isoDay(new Date(y, m - 1, d - dow))
}
export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDaysISO(monday, i))
