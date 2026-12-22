import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { KitchenShell, Stat, money } from '../../components/kitchen/KitchenShell'
import { useData } from '../../store/data'
import { useKitchenMaps, DEFAULT_MEAL_TIMES } from '../../store/kitchen'
import { addDaysISO, estimateCost, mealNeeds, totalMinutes, weekStart, SLOTS, SLOT_LABEL, type Slot } from '../../lib/kitchen'
import { cx, todayISO } from '../../lib/utils'

type Range = '4w' | '12w' | 'year'

export default function InsightsPage() {
  const { db, setting, saveSetting } = useData()
  const maps = useKitchenMaps()
  const today = todayISO()
  const [range, setRange] = useState<Range>('4w')
  const currency = setting<string>('currency', 'AUD')
  const from = range === 'year' ? `${today.slice(0, 4)}-01-01` : addDaysISO(today, range === '4w' ? -28 : -84)
  const meals = db.planned_meals.filter((m) => m.meal_date >= from && m.meal_date <= today)
  const prepared = meals.filter((m) => m.status === 'prepared')

  const top = useMemo(() => {
    const c = new Map<string, { title: string; n: number; id: string | null }>()
    for (const m of prepared) {
      if (m.kind !== 'recipe') continue
      const key = m.recipe_id ?? m.snapshot?.title ?? '?'
      const title = (m.recipe_id && maps.recipes.get(m.recipe_id)?.title) || m.snapshot?.title || 'Recipe'
      c.set(key, { title, n: (c.get(key)?.n ?? 0) + 1, id: m.recipe_id })
    }
    return [...c.values()].sort((a, b) => b.n - a.n).slice(0, 5)
  }, [prepared, maps.recipes])
  const cats = useMemo(() => {
    const c = new Map<string, number>()
    for (const m of prepared) {
      const r = m.recipe_id ? maps.recipes.get(m.recipe_id) : undefined
      for (const id of r?.category_ids ?? []) c.set(id, (c.get(id) ?? 0) + 1)
    }
    return [...c.entries()].map(([id, n]) => ({ cat: maps.cats.get(id), n })).filter((x) => x.cat).sort((a, b) => b.n - a.n).slice(0, 5)
  }, [prepared, maps])
  const times = prepared.map((m) => (m.recipe_id && maps.recipes.get(m.recipe_id) ? totalMinutes(maps.recipes.get(m.recipe_id)!) : m.snapshot?.prep_minutes ?? null)).filter((t): t is number => t != null)
  const avg = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null

  // estimated cost of this week's plan (only ingredients with prices)
  const mon = weekStart(today)
  const weekCost = useMemo(() => {
    const ms = db.planned_meals.filter((m) => m.meal_date >= mon && m.meal_date <= addDaysISO(mon, 6) && m.kind === 'recipe' && m.status !== 'skipped')
    let total = 0, priced = 0, measured = 0
    for (const m of ms) {
      const need = mealNeeds(m, maps.recipes, db.recipe_ingredients, today)
      if (!need) continue
      const c = estimateCost(need.lines, maps.ingredients)
      total += c.total
      priced += c.priced
      measured += c.measured
    }
    return { total, priced, measured, meals: ms.length }
  }, [db.planned_meals, db.recipe_ingredients, maps, mon, today])
  const spent = db.shopping_lists.filter((l) => l.status === 'completed' && (l.completed_at ?? '') >= from && l.total_cost).reduce((a, l) => a + Number(l.total_cost), 0)
  const moves = db.pantry_movements.filter((m) => m.created_at.slice(0, 10) >= from)
  const usedInMeals = new Set(moves.filter((m) => m.reason === 'meal').map((m) => m.meal_id)).size
  const bought = moves.filter((m) => m.reason === 'purchase').length
  const finished = moves.filter((m) => m.reason === 'finished').length
  const mealTimes = setting<Record<Slot, string>>('kitchen_meal_times', DEFAULT_MEAL_TIMES)

  return (
    <KitchenShell title="Insights">
      <div className="mb-4 flex gap-1.5" role="radiogroup" aria-label="Period">
        {([['4w', 'Last 4 weeks'], ['12w', 'Last 12 weeks'], ['year', 'This year']] as [Range, string][]).map(([v, l]) => (
          <button key={v} role="radio" aria-checked={range === v} className={cx('chip min-h-[36px]', range === v && 'chip-on')} onClick={() => setRange(v)}>{l}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Meals planned" value={meals.length} />
        <Stat label="Prepared" value={prepared.length} sub={meals.length ? `${Math.round((prepared.length / meals.length) * 100)}% of planned · only ones you marked` : undefined} />
        <Stat label="Average time" value={avg != null ? `${avg} min` : '—'} sub="recipes you cooked" />
        <Stat label="This week’s food" value={weekCost.priced ? money(weekCost.total, currency) : '—'} sub={weekCost.priced ? `estimate · ${weekCost.measured - weekCost.priced} ingredient lines without a price` : 'add prices to ingredients for an estimate'} />
      </div>
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <section>
          <h2 className="label">Most cooked</h2>
          {top.length ? (
            <ol className="space-y-1 text-sm">{top.map((t, i) => <li key={i} className="flex justify-between gap-2">{t.id ? <Link className="hover:underline" to={`/kitchen/recipes/${t.id}`}>{t.title}</Link> : <span>{t.title}</span>}<span className="text-ink-soft">{t.n}×</span></li>)}</ol>
          ) : <p className="text-sm text-ink-soft">Mark meals as Prepared in the planner to see this.</p>}
        </section>
        <section>
          <h2 className="label">Most common categories</h2>
          {cats.length ? (
            <ul className="space-y-1 text-sm">{cats.map((c) => <li key={c.cat!.id} className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: c.cat!.color }} /><span className="flex-1">{c.cat!.name}</span><span className="text-ink-soft">{c.n}</span></li>)}</ul>
          ) : <p className="text-sm text-ink-soft">Nothing yet.</p>}
        </section>
        <section>
          <h2 className="label">Pantry</h2>
          <ul className="space-y-1 text-sm">
            <li className="flex justify-between"><span>Meals taken out of the pantry</span><span className="text-ink-soft">{usedInMeals}</span></li>
            <li className="flex justify-between"><span>Purchases put away</span><span className="text-ink-soft">{bought}</span></li>
            <li className="flex justify-between"><span>Things finished</span><span className="text-ink-soft">{finished}</span></li>
            <li className="flex justify-between"><span>Spent (finished lists with prices)</span><span className="text-ink-soft">{spent ? money(spent, currency) : '—'}</span></li>
          </ul>
        </section>
      </div>
      <p className="mt-6 text-xs text-ink-soft">Costs and nutrition are estimates from the prices and label values you enter; they’re incomplete wherever those are missing. Currency comes from Settings ({currency}).</p>

      <section className="mt-8 rounded-md border border-line bg-card/60 p-4" aria-labelledby="mt-h">
        <h2 id="mt-h" className="label">Meal times in Our Calendar</h2>
        <p className="mb-3 text-sm text-ink-soft">Used for the calendar’s Meals layer and for meals you add as events.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {SLOTS.map((s) => (
            <label key={s} className="text-xs text-ink-soft">{SLOT_LABEL[s]}
              <input type="time" className="field mt-1" value={mealTimes?.[s] ?? DEFAULT_MEAL_TIMES[s]} onChange={(e) => e.target.value && saveSetting('kitchen_meal_times', { ...DEFAULT_MEAL_TIMES, ...(mealTimes ?? {}), [s]: e.target.value })} />
            </label>
          ))}
        </div>
      </section>
    </KitchenShell>
  )
}
