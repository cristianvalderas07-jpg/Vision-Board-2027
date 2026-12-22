import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, Copy, Plus, ShoppingCart, Store, Utensils, HelpCircle, PenLine, Search, Clock } from 'lucide-react'
import { KitchenShell } from '../../components/kitchen/KitchenShell'
import { MealEditor } from '../../components/kitchen/MealEditor'
import { StoredImage } from '../../components/ui'
import { useData } from '../../store/data'
import { useKitchen, useKitchenMaps, mealTitle } from '../../store/kitchen'
import { SLOTS, SLOT_LABEL, addDaysISO, weekDays, weekStart, freshness, totalMinutes, recipeLines, normalizeName, type Slot } from '../../lib/kitchen'
import type { PlannedMeal, Recipe } from '../../lib/types'
import { cx, todayISO } from '../../lib/utils'

const STATUS_STYLE: Record<PlannedMeal['status'], string> = {
  planned: 'border-line',
  prepared: 'border-[#6FA36B] bg-[#6FA36B]/10',
  skipped: 'border-line opacity-60 line-through',
  changed: 'border-[#d08a3c] bg-[#d08a3c]/10',
}
const KIND_ICON = { recipe: Utensils, custom: PenLine, eat_out: Store, undecided: HelpCircle }

type Draft = { meal: PlannedMeal | null; date: string; slot: Slot; recipe_id?: string | null }

export default function PlannerPage() {
  const { db } = useData()
  const k = useKitchen()
  const maps = useKitchenMaps()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const today = todayISO()
  const [monday, setMonday] = useState(() => weekStart(params.get('date') ?? today))
  const days = weekDays(monday)
  const [day, setDay] = useState(() => (days.includes(today) ? today : days[0]))
  const [snacks, setSnacks] = useState(() => localStorage.getItem('ours-plan-snacks') === '1')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const slots = SLOTS.filter((s) => s !== 'snack' || snacks)

  // ?recipe=… (from "Plan it") opens a new meal with that recipe; ?meal=… opens one
  useEffect(() => {
    const r = params.get('recipe')
    const m = params.get('meal')
    if (r) {
      const date = params.get('date') ?? today
      setMonday(weekStart(date))
      setDraft({ meal: null, date, slot: 'dinner', recipe_id: r })
    } else if (m) {
      const meal = db.planned_meals.find((x) => x.id === m)
      if (meal) {
        setMonday(weekStart(meal.meal_date))
        setDay(meal.meal_date)
        setDraft({ meal, date: meal.meal_date, slot: meal.slot })
      }
    }
    if (r || m) setParams({}, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!days.includes(day)) setDay(days.includes(today) ? today : days[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monday])

  const week = useMemo(() => db.planned_meals.filter((m) => m.meal_date >= days[0] && m.meal_date <= days[6]), [db.planned_meals, days])
  const at = (date: string, slot: Slot) => week.filter((m) => m.meal_date === date && m.slot === slot).sort((a, b) => a.position - b.position)
  const counts = { planned: week.length, prepared: week.filter((m) => m.status === 'prepared').length, skipped: week.filter((m) => m.status === 'skipped').length, changed: week.filter((m) => m.status === 'changed').length }
  const isPastWeek = days[6] < today

  const drop = async (date: string, slot: Slot, e: React.DragEvent) => {
    e.preventDefault()
    setOver(null)
    const mealId = e.dataTransfer.getData('text/ours-meal')
    const recipeId = e.dataTransfer.getData('text/ours-recipe')
    if (mealId) {
      const m = db.planned_meals.find((x) => x.id === mealId)
      if (m && (m.meal_date !== date || m.slot !== slot)) await k.saveMeal(m, { meal_date: date, slot })
    } else if (recipeId) await k.addMeal({ meal_date: date, slot, recipe_id: recipeId })
    setDragging(null)
  }

  const fmtDay = (iso: string, style: 'short' | 'long' = 'short') => new Date(iso + 'T12:00:00').toLocaleDateString(undefined, style === 'short' ? { weekday: 'short', day: 'numeric' } : { weekday: 'long', day: 'numeric', month: 'short' })
  const label = `${new Date(days[0] + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${new Date(days[6] + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`

  const chip = (m: PlannedMeal) => {
    const Icon = KIND_ICON[m.kind]
    const r = m.recipe_id ? maps.recipes.get(m.recipe_id) : undefined
    const cover = r?.cover_path ?? m.snapshot?.cover_path
    return (
      <button
        key={m.id}
        draggable
        onDragStart={(e) => (e.dataTransfer.setData('text/ours-meal', m.id), (e.dataTransfer.effectAllowed = 'move'), setDragging(m.id))}
        onDragEnd={() => setDragging(null)}
        onClick={() => setDraft({ meal: m, date: m.meal_date, slot: m.slot })}
        className={cx('group flex w-full items-start gap-1.5 rounded-sm border bg-card px-2 py-1.5 text-left text-[13px] shadow-paper transition hover:border-ink/30', STATUS_STYLE[m.status], dragging === m.id && 'opacity-40')}
        aria-label={`${mealTitle(m, maps.recipes)}, ${SLOT_LABEL[m.slot]}, ${m.status}`}
      >
        {cover ? <StoredImage path={cover} className="mt-0.5 h-7 w-7 shrink-0 rounded-sm md:hidden xl:block" /> : <Icon size={13} className="mt-0.5 shrink-0 text-ink-soft" />}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-3 break-words leading-tight [hyphens:auto]">{mealTitle(m, maps.recipes)}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1 text-[10.5px] leading-tight text-ink-soft">
            {m.kind === 'recipe' && <span>{Number(m.servings)} serv.</span>}
            {m.status !== 'planned' && <span className="capitalize">{m.status}</span>}
            {m.calendar_event_id && <CalendarDays size={10} aria-label="In Our Calendar" />}
          </span>
        </span>
      </button>
    )
  }

  const cell = (date: string, slot: Slot) => {
    const key = `${date}|${slot}`
    const meals = at(date, slot)
    return (
      <div
        key={key}
        onDragOver={(e) => (e.preventDefault(), setOver(key))}
        onDragLeave={() => setOver((o) => (o === key ? null : o))}
        onDrop={(e) => drop(date, slot, e)}
        className={cx('flex min-h-[64px] flex-col gap-1 rounded-sm border border-dashed p-1 transition', over === key ? 'border-accent bg-accent/10' : 'border-line/70', date === today && 'bg-accent/[.04]')}
        data-cell={key}
      >
        {meals.map((m) => chip(m))}
        <button className="flex min-h-[30px] flex-1 items-center justify-center rounded-sm text-ink-soft/60 transition hover:bg-ink/5 hover:text-ink" aria-label={`Add ${SLOT_LABEL[slot].toLowerCase()} on ${fmtDay(date, 'long')}`} onClick={() => setDraft({ meal: null, date, slot })}>
          <Plus size={15} />
        </button>
      </div>
    )
  }

  return (
    <KitchenShell
      title="Meal Planner"
      wide
      actions={
        <button className="btn-ghost rounded-full" onClick={() => nav(`/kitchen/shopping?start=${days[0]}&end=${days[6]}`)}>
          <ShoppingCart size={15} /> Shopping list for this week
        </button>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-icon" aria-label="Previous week" onClick={() => setMonday(addDaysISO(monday, -7))}><ChevronLeft size={18} /></button>
        <button className="chip min-h-[36px]" onClick={() => (setMonday(weekStart(today)), setDay(today))}>Today</button>
        <button className="btn-icon" aria-label="Next week" onClick={() => setMonday(addDaysISO(monday, 7))}><ChevronRight size={18} /></button>
        <h2 className="font-serif text-xl" aria-live="polite">{label}</h2>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label className="chip min-h-[36px] cursor-pointer">
            <input type="checkbox" className="accent-[rgb(var(--accent))]" checked={snacks} onChange={(e) => (setSnacks(e.target.checked), localStorage.setItem('ours-plan-snacks', e.target.checked ? '1' : '0'))} /> Snacks
          </label>
          <button className="chip min-h-[36px]" onClick={() => k.copyWeek(addDaysISO(monday, -7), monday)}><Copy size={13} /> Copy last week here</button>
        </div>
      </div>

      {week.length > 0 && (
        <p className="mt-2 text-sm text-ink-soft" aria-label="Planned versus done">
          {counts.planned} meal{counts.planned === 1 ? '' : 's'} planned · <b className="text-ink">{counts.prepared} prepared</b>
          {counts.skipped > 0 && ` · ${counts.skipped} skipped`}
          {counts.changed > 0 && ` · ${counts.changed} changed`}
          {isPastWeek && counts.planned - counts.prepared - counts.skipped - counts.changed > 0 && ` · ${counts.planned - counts.prepared - counts.skipped - counts.changed} never marked`}
        </p>
      )}

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_250px]">
        {/* ---- desktop week grid */}
        <div className="hidden overflow-x-auto md:block">
          <div className="grid min-w-[760px] grid-cols-[78px_repeat(7,minmax(0,1fr))] gap-1.5" role="grid" aria-label="Week plan">
            <div />
            {days.map((d) => (
              <div key={d} role="columnheader" className={cx('rounded-sm px-1 pb-1 text-center text-[12.5px] font-medium', d === today ? 'text-accent' : 'text-ink-soft')}>
                {fmtDay(d)}
              </div>
            ))}
            {slots.map((s) => (
              <div key={s} className="contents" role="row">
                <div role="rowheader" className="pt-2 text-[12px] font-semibold uppercase tracking-wide text-ink-soft">{SLOT_LABEL[s]}</div>
                {days.map((d) => cell(d, s))}
              </div>
            ))}
          </div>
        </div>

        {/* ---- mobile: one day at a time */}
        <div className="md:hidden">
          <div className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-2 no-scrollbar" role="tablist" aria-label="Day">
            {days.map((d) => {
              const n = week.filter((m) => m.meal_date === d).length
              return (
                <button key={d} role="tab" aria-selected={day === d} className={cx('flex min-w-[52px] flex-col items-center rounded-md border px-2 py-1.5 text-xs', day === d ? 'border-ink bg-ink text-card' : 'border-line bg-card', d === today && day !== d && 'border-accent text-accent')} onClick={() => setDay(d)}>
                  <span>{new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' })}</span>
                  <span className="text-base font-semibold">{Number(d.slice(8))}</span>
                  <span className={cx('h-1 w-1 rounded-full', n ? (day === d ? 'bg-card' : 'bg-accent') : 'bg-transparent')} />
                </button>
              )
            })}
          </div>
          <div className="space-y-3" aria-label={fmtDay(day, 'long')}>
            {slots.map((s) => (
              <section key={s}>
                <h3 className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-ink-soft">{SLOT_LABEL[s]}</h3>
                {cell(day, s)}
              </section>
            ))}
          </div>
        </div>

        <RecipeShelf onPick={(r) => setDraft({ meal: null, date: days.includes(today) ? today : days[0], slot: 'dinner', recipe_id: r.id })} />
      </div>

      {draft && <MealEditor key={draft.meal?.id ?? `${draft.date}-${draft.slot}-${draft.recipe_id ?? ''}`} draft={draft} onClose={() => setDraft(null)} />}
    </KitchenShell>
  )
}

/** Recipes to drag into the week (desktop) or tap to plan, plus “use it before it goes off”. */
function RecipeShelf({ onPick }: { onPick: (r: Recipe) => void }) {
  const { db } = useData()
  const [tab, setTab] = useState<'all' | 'soon'>('all')
  const [q, setQ] = useState('')
  const today = todayISO()
  const soonIngredients = useMemo(() => new Set(db.pantry_items.filter((p) => !p.finished_at && Number(p.quantity) > 0 && p.ingredient_id && ['soon', 'expired'].includes(freshness(p, today))).map((p) => p.ingredient_id!)), [db.pantry_items, today])
  const soonNames = db.pantry_items.filter((p) => p.ingredient_id && soonIngredients.has(p.ingredient_id)).map((p) => p.name)
  const usesSoon = (r: Recipe) => recipeLines(r.id, db.recipe_ingredients).filter((l) => l.ingredient_id && soonIngredients.has(l.ingredient_id))
  const needle = normalizeName(q)
  const list = db.recipes
    .filter((r) => !r.archived_at && (!needle || normalizeName(r.title).includes(needle)))
    .filter((r) => tab === 'all' || usesSoon(r).length > 0)
    .sort((a, b) => (tab === 'soon' ? usesSoon(b).length - usesSoon(a).length : 0) || a.title.localeCompare(b.title))
  return (
    <aside className="rounded-md border border-line bg-card/60 p-3 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-110px)] lg:overflow-y-auto" aria-label="Recipes to plan">
      <div className="mb-2 flex gap-1" role="tablist">
        <button role="tab" aria-selected={tab === 'all'} className={cx('chip', tab === 'all' && 'chip-on')} onClick={() => setTab('all')}>Recipes</button>
        <button role="tab" aria-selected={tab === 'soon'} className={cx('chip', tab === 'soon' && 'chip-on')} onClick={() => setTab('soon')}>Use before it expires{soonIngredients.size ? ` · ${soonIngredients.size}` : ''}</button>
      </div>
      {tab === 'soon' && <p className="mb-2 text-xs text-ink-soft">{soonIngredients.size ? `Expiring within 3 days: ${[...new Set(soonNames)].join(', ')}.` : 'Nothing in the pantry expires in the next 3 days.'}</p>}
      <div className="relative mb-2">
        <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-soft" />
        <input className="field py-1.5 pl-8 text-sm" placeholder="Find a recipe" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a recipe to plan" />
      </div>
      <p className="mb-2 hidden text-[11px] text-ink-soft md:block">Drag a recipe onto a day, or tap it.</p>
      {list.length === 0 ? (
        <p className="text-sm text-ink-soft">{db.recipes.length ? 'Nothing here.' : <>No recipes yet. <Link className="underline" to="/kitchen/recipes">Add one</Link>.</>}</p>
      ) : (
        <ul className="space-y-1">
          {list.slice(0, 60).map((r) => {
            const t = totalMinutes(r)
            const soon = usesSoon(r)
            return (
              <li key={r.id}>
                <button draggable onDragStart={(e) => (e.dataTransfer.setData('text/ours-recipe', r.id), (e.dataTransfer.effectAllowed = 'copy'))} onClick={() => onPick(r)} className="flex w-full items-center gap-2 rounded-sm px-1.5 py-1.5 text-left text-sm hover:bg-ink/5">
                  {r.cover_path ? <StoredImage path={r.cover_path} className="h-8 w-8 shrink-0 rounded-sm" /> : <Utensils size={14} className="m-2 shrink-0 text-ink-soft" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{r.title}</span>
                    <span className="text-[10.5px] text-ink-soft">{t != null && <><Clock size={9} className="inline" /> {t} min</>}{soon.length > 0 && ` · uses ${soon.map((l) => l.name).join(', ')}`}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </aside>
  )
}
