import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Archive, ArchiveRestore, ArrowLeft, CalendarPlus, ChefHat, Clock, Copy, Heart, Minus, Pencil, Plus, Search, SlidersHorizontal, Tags, Timer, Trash2, Users, X, BookOpen, Carrot } from 'lucide-react'
import { KitchenShell, money } from '../../components/kitchen/KitchenShell'
import { RecipeEditor } from '../../components/kitchen/RecipeEditor'
import { IngredientManager } from '../../components/kitchen/IngredientManager'
import { CategoryManager } from '../../components/calendar/CategoryManager'
import { EmptyState, Sheet, StoredImage, useConfirm } from '../../components/ui'
import { useData } from '../../store/data'
import { useKitchen, useKitchenMaps } from '../../store/kitchen'
import { estimateCost, estimateNutrition, fmtQty, recipeLines, scaleLine, totalMinutes, NUTRIENTS, normalizeName } from '../../lib/kitchen'
import type { Recipe } from '../../lib/types'
import { cx, fmtDate } from '../../lib/utils'

type Sort = 'recent' | 'alpha' | 'time'
const DIFF = { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as const

export default function RecipesPage() {
  const { id } = useParams()
  return id ? <RecipeDetail id={id} /> : <RecipeList />
}

// ------------------------------------------------------------------ list
function RecipeList() {
  const { db, me, ownerOf } = useData()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [cats, setCats] = useState<string[]>([])
  const [maxTime, setMaxTime] = useState<number | null>(null)
  const [diff, setDiff] = useState<string | null>(null)
  const [creator, setCreator] = useState<string | null>(null)
  const [fav, setFav] = useState<'none' | 'mine' | 'both'>('none')
  const [archived, setArchived] = useState(false)
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem('ours-recipes-sort') as Sort) || 'recent')
  const [filters, setFilters] = useState(false)
  const [editing, setEditing] = useState(false)
  const [manage, setManage] = useState<null | 'ingredients' | 'categories'>(null)

  const recipeCats = db.kitchen_categories.filter((c) => c.kind === 'recipe' && !c.hidden).sort((a, b) => a.position - b.position)
  const needle = normalizeName(q)
  const list = useMemo(() => {
    const ingNames = new Map<string, string>()
    for (const l of db.recipe_ingredients) ingNames.set(l.recipe_id, `${ingNames.get(l.recipe_id) ?? ''} ${normalizeName(l.name)}`)
    const out = db.recipes.filter((r) => {
      if (!!r.archived_at !== archived) return false
      if (needle && !normalizeName(r.title).includes(needle) && !(ingNames.get(r.id) ?? '').includes(needle) && !r.tags.some((t) => normalizeName(t).includes(needle))) return false
      if (cats.length && !cats.some((c) => r.category_ids.includes(c))) return false
      if (maxTime != null) {
        const t = totalMinutes(r)
        if (t == null || t > maxTime) return false
      }
      if (diff && r.difficulty !== diff) return false
      if (creator && r.created_by !== creator) return false
      if (fav === 'mine' && !r.favourite_by.includes(me?.theme ?? '')) return false
      if (fav === 'both' && !(r.favourite_by.includes('blue') && r.favourite_by.includes('green'))) return false
      return true
    })
    return out.sort((a, b) =>
      sort === 'alpha' ? a.title.localeCompare(b.title) : sort === 'time' ? (totalMinutes(a) ?? 9999) - (totalMinutes(b) ?? 9999) || a.title.localeCompare(b.title) : b.created_at.localeCompare(a.created_at),
    )
  }, [db.recipes, db.recipe_ingredients, needle, cats, maxTime, diff, creator, fav, archived, sort, me])
  const active = cats.length + (maxTime != null ? 1 : 0) + (diff ? 1 : 0) + (creator ? 1 : 0) + (fav !== 'none' ? 1 : 0) + (archived ? 1 : 0)
  const people = (['blue', 'green'] as const).map((t) => ownerOf(t)).filter(Boolean)

  return (
    <KitchenShell
      title="Our Recipes"
      actions={
        <button className="btn-accent rounded-full" onClick={() => setEditing(true)}>
          <Plus size={16} /> New recipe
        </button>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input className="field rounded-full pl-9 pr-9" placeholder="Search by name or ingredient…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search recipes" />
          {q && (
            <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-ink-soft" aria-label="Clear search" onClick={() => setQ('')}>
              <X size={14} />
            </button>
          )}
        </div>
        <button className={cx('chip min-h-[40px]', filters && 'chip-on')} aria-expanded={filters} onClick={() => setFilters((f) => !f)}>
          <SlidersHorizontal size={14} /> Filters{active ? ` · ${active}` : ''}
        </button>
        <select className="field w-auto rounded-full py-2" aria-label="Sort recipes" value={sort} onChange={(e) => (setSort(e.target.value as Sort), localStorage.setItem('ours-recipes-sort', e.target.value))}>
          <option value="recent">Recently added</option>
          <option value="alpha">A → Z</option>
          <option value="time">Quickest first</option>
        </select>
        <button className="chip min-h-[40px]" onClick={() => setManage('ingredients')}><Carrot size={14} /> Ingredients</button>
        <button className="chip min-h-[40px]" onClick={() => setManage('categories')}><Tags size={14} /> Categories</button>
      </div>

      {filters && (
        <div className="mt-3 space-y-2 rounded-md border border-line bg-card/60 p-3 text-sm">
          <Row label="Category">
            {recipeCats.map((c) => {
              const on = cats.includes(c.id)
              return (
                <button key={c.id} aria-pressed={on} className={cx('chip', on && 'chip-on')} onClick={() => setCats(on ? cats.filter((x) => x !== c.id) : [...cats, c.id])}>
                  <span className="h-2 w-2 rounded-full" style={{ background: c.color }} /> {c.name}
                </button>
              )
            })}
          </Row>
          <Row label="Time">
            {[null, 15, 30, 60].map((t) => (
              <button key={String(t)} aria-pressed={maxTime === t} className={cx('chip', maxTime === t && 'chip-on')} onClick={() => setMaxTime(t)}>
                {t == null ? 'Any' : `≤ ${t} min`}
              </button>
            ))}
          </Row>
          <Row label="Difficulty">
            {[null, 'easy', 'medium', 'hard'].map((t) => (
              <button key={String(t)} aria-pressed={diff === t} className={cx('chip', diff === t && 'chip-on')} onClick={() => setDiff(t)}>
                {t == null ? 'Any' : DIFF[t as keyof typeof DIFF]}
              </button>
            ))}
          </Row>
          <Row label="Added by">
            <button aria-pressed={!creator} className={cx('chip', !creator && 'chip-on')} onClick={() => setCreator(null)}>Anyone</button>
            {people.map((p) => (
              <button key={p!.id} aria-pressed={creator === p!.id} className={cx('chip', creator === p!.id && 'chip-on')} onClick={() => setCreator(p!.id)}>{p!.display_name}</button>
            ))}
          </Row>
          <Row label="Favourites">
            {(['none', 'mine', 'both'] as const).map((f) => (
              <button key={f} aria-pressed={fav === f} className={cx('chip', fav === f && 'chip-on')} onClick={() => setFav(f)}>
                {f === 'none' ? 'All' : f === 'mine' ? 'My favourites' : 'Favourites of both'}
              </button>
            ))}
          </Row>
          <label className="flex min-h-[36px] items-center gap-2">
            <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived recipes instead
          </label>
        </div>
      )}

      <div className="mt-5">
        {list.length === 0 ? (
          db.recipes.length === 0 ? (
            <EmptyState art={<ChefHat size={40} className="text-accent" />} title="No recipes yet" body="Save the first one — a name is enough, the rest can wait." action={<button className="btn-primary" onClick={() => setEditing(true)}><Plus size={16} /> New recipe</button>} />
          ) : (
            <EmptyState title="Nothing matches" body={archived ? 'No archived recipes match these filters.' : 'Try fewer filters or another word.'} />
          )
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Recipes">
            {list.map((r) => (
              <li key={r.id}>
                <RecipeCard r={r} onOpen={() => nav(`/kitchen/recipes/${r.id}`)} />
              </li>
            ))}
          </ul>
        )}
      </div>

      <RecipeEditor open={editing} onClose={() => setEditing(false)} recipe={null} onSaved={(r) => nav(`/kitchen/recipes/${r.id}`)} />
      <Sheet open={manage === 'ingredients'} onClose={() => setManage(null)} title="Ingredients" eyebrow="Our Kitchen" theme="home">
        <IngredientManager />
      </Sheet>
      <Sheet open={manage === 'categories'} onClose={() => setManage(null)} title="Recipe categories" eyebrow="Our Kitchen" theme="home">
        <CategoryManager table="kitchen_categories" kind="recipe" />
      </Sheet>
    </KitchenShell>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 w-[78px] text-xs text-ink-soft">{label}</span>
      {children}
    </div>
  )
}

export function RecipeCard({ r, onOpen, compact }: { r: Recipe; onOpen: () => void; compact?: boolean }) {
  const { me } = useData()
  const t = totalMinutes(r)
  const mine = r.favourite_by.includes(me?.theme ?? '')
  return (
    <button onClick={onOpen} className="group block w-full overflow-hidden rounded-md border border-line bg-card text-left shadow-paper transition hover:-translate-y-0.5">
      <div className={cx('relative w-full overflow-hidden bg-accent/10', compact ? 'aspect-[4/3]' : 'aspect-[4/3]')}>
        {r.cover_path ? <StoredImage path={r.cover_path} className="h-full w-full" /> : <Placeholder title={r.title} />}
        {mine && <Heart size={18} className="absolute right-2 top-2 fill-[#c0607a] text-[#c0607a] drop-shadow" aria-label="Favourite" />}
        {r.archived_at && <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] text-white">Archived</span>}
      </div>
      <div className="p-2.5">
        <div className="line-clamp-2 font-serif text-[16px] leading-tight">{r.title}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11.5px] text-ink-soft">
          {t != null && <span className="inline-flex items-center gap-0.5"><Clock size={11} /> {t} min</span>}
          {r.difficulty && <span>{DIFF[r.difficulty]}</span>}
          <span className="inline-flex items-center gap-0.5"><Users size={11} /> {Number(r.servings)}</span>
        </div>
      </div>
    </button>
  )
}

function Placeholder({ title }: { title: string }) {
  const hue = [...title].reduce((a, c) => a + c.charCodeAt(0), 0) % 360
  return (
    <div className="flex h-full w-full items-center justify-center" style={{ background: `linear-gradient(135deg, hsl(${hue} 45% 82% / .55), hsl(${(hue + 40) % 360} 50% 70% / .45))` }}>
      <BookOpen size={28} className="text-ink/30" />
    </div>
  )
}

// ------------------------------------------------------------------ detail
function RecipeDetail({ id }: { id: string }) {
  const { db, me, nameOf, setting } = useData()
  const k = useKitchen()
  const maps = useKitchenMaps()
  const nav = useNavigate()
  const confirm = useConfirm()
  const r = db.recipes.find((x) => x.id === id)
  const [servings, setServings] = useState<number | null>(null)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState(false)
  const [cook, setCook] = useState(false)
  const [step, setStep] = useState(0)
  const lock = useRef<any>(null)
  const currency = setting<string>('currency', 'AUD')

  // cook mode: keep the screen on where the browser allows it
  useEffect(() => {
    if (!cook) return
    let released = false
    ;(navigator as any).wakeLock?.request?.('screen').then((l: any) => (released ? l.release() : (lock.current = l))).catch(() => {})
    return () => {
      released = true
      lock.current?.release?.().catch?.(() => {})
      lock.current = null
    }
  }, [cook])

  if (!r)
    return (
      <KitchenShell title="Recipe">
        <EmptyState title="This recipe isn’t here" body="It may have been deleted. Planned meals that used it keep their own copy." action={<Link className="btn-primary" to="/kitchen/recipes">All recipes</Link>} />
      </KitchenShell>
    )

  const lines = recipeLines(r.id, db.recipe_ingredients)
  const base = Number(r.servings) || 1
  const s = servings ?? base
  const f = s / base
  const scaled = lines.map((l) => scaleLine(l, f))
  const cats = r.category_ids.map((c) => maps.cats.get(c)).filter(Boolean)
  const t = totalMinutes(r)
  const est = estimateNutrition(lines, base, maps.ingredients)
  const cost = estimateCost(lines, maps.ingredients)
  const mine = r.favourite_by.includes(me?.theme ?? '')
  const cooked = db.planned_meals.filter((m) => m.recipe_id === r.id && m.status === 'prepared').length
  const planned = db.planned_meals.filter((m) => m.recipe_id === r.id && m.status === 'planned' && m.meal_date >= new Date().toISOString().slice(0, 10)).length
  const hasManual = r.nutrition && Object.keys(r.nutrition).length > 0

  return (
    <KitchenShell
      title={r.title}
      eyebrow="Our Recipes"
      actions={
        <>
          <button className="btn-icon" aria-pressed={mine} aria-label={mine ? 'Remove from my favourites' : 'Add to my favourites'} onClick={() => k.toggleFavourite(r)}>
            <Heart size={20} className={cx(mine && 'fill-[#c0607a] text-[#c0607a]')} />
          </button>
          <button className="btn-ghost" onClick={() => setEditing(true)}><Pencil size={15} /> Edit</button>
          <button className="btn-accent" onClick={() => nav(`/kitchen/plan?recipe=${r.id}`)}><CalendarPlus size={15} /> Plan it</button>
        </>
      }
    >
      <Link to="/kitchen/recipes" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink"><ArrowLeft size={15} /> All recipes</Link>
      <div className="grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="space-y-4">
          <div className="overflow-hidden rounded-md border border-line">
            <div className="aspect-[4/3]">{r.cover_path ? <StoredImage path={r.cover_path} className="h-full w-full" /> : <Placeholder title={r.title} />}</div>
          </div>
          {r.photo_paths.length > 0 && (
            <div className="grid grid-cols-4 gap-2">
              {r.photo_paths.map((p) => <StoredImage key={p} path={p} className="aspect-square w-full rounded-sm" />)}
            </div>
          )}
          {r.description && <p className="font-serif text-lg leading-snug">{r.description}</p>}
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {r.prep_minutes != null && <Meta k="Prep" v={`${r.prep_minutes} min`} />}
            {r.cook_minutes != null && <Meta k="Cook" v={`${r.cook_minutes} min`} />}
            {t != null && <Meta k="Total" v={`${t} min`} />}
            {r.difficulty && <Meta k="Difficulty" v={DIFF[r.difficulty]} />}
            {r.cuisine && <Meta k="Cuisine" v={r.cuisine} />}
            <Meta k="Cooked" v={`${cooked} time${cooked === 1 ? '' : 's'}${planned ? ` · ${planned} planned` : ''}`} />
          </dl>
          {(cats.length > 0 || r.tags.length > 0) && (
            <div className="flex flex-wrap gap-1.5">
              {cats.map((c) => <span key={c!.id} className="chip"><span className="h-2 w-2 rounded-full" style={{ background: c!.color }} /> {c!.name}</span>)}
              {r.tags.map((tg) => <span key={tg} className="chip">#{tg}</span>)}
            </div>
          )}
          <section className="rounded-md border border-line bg-card/60 p-3 text-sm" aria-label="Nutrition and cost">
            <div className="mb-1 font-medium">Per serving</div>
            {hasManual ? (
              <NutritionRow n={r.nutrition!} label="Entered by you" />
            ) : est.counted > 0 ? (
              <NutritionRow n={est.perServing} label={`Estimate · ${est.counted} of ${est.measured} ingredients have label values`} />
            ) : (
              <p className="text-xs text-ink-soft">No nutrition yet. Add it in Edit, or give ingredients their label values (Ingredients) for an estimate.</p>
            )}
            <div className="mt-2 border-t border-line pt-2 text-xs text-ink-soft">
              {cost.priced > 0 ? (
                <>Estimated cost <b className="text-ink">{money(cost.total * f, currency)}</b> for {s} · {money(cost.total / base, currency)} per serving{!cost.complete && ` · incomplete: ${cost.measured - cost.priced} ingredient${cost.measured - cost.priced > 1 ? 's have' : ' has'} no price`}</>
              ) : (
                'No prices yet — add them to ingredients for a cost estimate.'
              )}
            </div>
          </section>
          <p className="text-xs text-ink-soft">
            {r.created_by ? `Added by ${nameOf(r.created_by)} · ` : "Added "}{fmtDate(r.created_at.slice(0, 10))}
            {r.updated_at.slice(0, 10) !== r.created_at.slice(0, 10) && ` · edited ${fmtDate(r.updated_at.slice(0, 10))}`}
            {r.source_url && <> · <a className="underline" href={r.source_url} target="_blank" rel="noreferrer">source</a></>}
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost min-h-[40px]" onClick={async () => { const c = await k.duplicateRecipe(r); if (c) nav(`/kitchen/recipes/${c.id}`) }}><Copy size={15} /> Duplicate</button>
            <button className="btn-ghost min-h-[40px]" onClick={() => k.setArchived(r, !r.archived_at)}>{r.archived_at ? <><ArchiveRestore size={15} /> Unarchive</> : <><Archive size={15} /> Archive</>}</button>
            <button
              className="btn-ghost min-h-[40px] hover:text-burgundy"
              onClick={async () => {
                const used = db.planned_meals.filter((m) => m.recipe_id === r.id).length
                if (!(await confirm({ title: `Delete “${r.title}”?`, body: used ? `It’s in ${used} planned meal${used > 1 ? 's' : ''}. Those keep their own copy, so your plan history doesn’t change. Archiving hides it without deleting.` : 'Archiving hides it without deleting.', confirm: 'Delete', danger: true }))) return
                await k.deleteRecipe(r)
                nav('/kitchen/recipes')
              }}
            >
              <Trash2 size={15} /> Delete
            </button>
          </div>
        </div>

        <div className="space-y-6">
          <section aria-labelledby="ri-h">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h2 id="ri-h" className="h-display flex-1 text-2xl">Ingredients</h2>
              <div className="flex items-center gap-1 rounded-full border border-line bg-card px-1" role="group" aria-label="Servings">
                <button className="btn-icon h-9 w-9" aria-label="Fewer servings" onClick={() => setServings(Math.max(0.5, s - (s > 1 ? 1 : 0.5)))}><Minus size={15} /></button>
                <span className="min-w-[82px] text-center text-sm" aria-live="polite">{s} serving{s === 1 ? '' : 's'}</span>
                <button className="btn-icon h-9 w-9" aria-label="More servings" onClick={() => setServings(s + 1)}><Plus size={15} /></button>
              </div>
            </div>
            {f !== 1 && <p className="mb-2 text-xs text-ink-soft">Scaled from {base} — the recipe itself isn’t changed.</p>}
            {lines.length === 0 ? (
              <p className="text-sm text-ink-soft">No ingredients yet.</p>
            ) : (
              <ul className="divide-y divide-line rounded-md border border-line bg-card/60" aria-label="Ingredient list">
                {scaled.map((l, i) => (
                  <li key={l.id}>
                    {l.section && (i === 0 || scaled[i - 1].section !== l.section) && <div className="bg-ink/[.03] px-3 pt-2 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">{l.section}</div>}
                    <label className={cx('flex min-h-[48px] cursor-pointer items-center gap-3 px-3 py-2', checked.has(l.id) && 'text-ink-soft line-through')}>
                      <input type="checkbox" className="h-5 w-5 shrink-0 accent-[rgb(var(--accent))]" checked={checked.has(l.id)} onChange={() => setChecked((c) => { const n = new Set(c); n.has(l.id) ? n.delete(l.id) : n.add(l.id); return n })} />
                      <span className="w-[92px] shrink-0 text-sm font-medium tabular-nums">{l.to_taste && l.quantity == null ? '' : fmtQty(l.quantity, l.unit, l.quantity_max)}</span>
                      <span className="text-[15px]">
                        {l.name}
                        {(l.note || l.to_taste || l.optional) && <span className="text-ink-soft">{[l.note, l.to_taste && 'to taste', l.optional && 'optional'].filter(Boolean).map((x) => `, ${x}`).join('')}</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="rs-h">
            <div className="mb-2 flex items-center gap-2">
              <h2 id="rs-h" className="h-display flex-1 text-2xl">Method</h2>
              {r.steps.length > 0 && <button className="btn-ghost min-h-[40px]" onClick={() => (setStep(0), setCook(true))}><ChefHat size={15} /> Cook mode</button>}
            </div>
            {r.steps.length === 0 ? (
              <p className="text-sm text-ink-soft">No steps yet.</p>
            ) : (
              <ol className="space-y-3">
                {r.steps.map((st, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-white">{i + 1}</span>
                    <p className="text-[16px] leading-relaxed">{st.text}{st.timer_minutes ? <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-ink/5 px-2 py-0.5 text-xs text-ink-soft"><Timer size={11} /> {st.timer_minutes} min</span> : null}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>
          {r.tips && (
            <section className="rounded-md border border-dashed border-line p-3">
              <h3 className="label">Tips</h3>
              <p className="whitespace-pre-line text-[15px]">{r.tips}</p>
            </section>
          )}
        </div>
      </div>

      <RecipeEditor open={editing} onClose={() => setEditing(false)} recipe={r} />
      {cook && <CookMode r={r} lines={scaled} step={step} setStep={setStep} onClose={() => setCook(false)} />}
    </KitchenShell>
  )
}

function Meta({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-sm border border-line bg-card/60 px-2.5 py-1.5">
      <dt className="text-[10.5px] uppercase tracking-wide text-ink-soft">{k}</dt>
      <dd className="text-sm">{v}</dd>
    </div>
  )
}

const SHORT: Record<string, string> = { kcal: 'kcal', protein: 'protein g', carbs: 'carbs g', fat: 'fat g', fibre: 'fibre g' }
function NutritionRow({ n, label }: { n: Record<string, number>; label: string }) {
  return (
    <>
      <div className="grid grid-cols-5 gap-1 text-center">
        {NUTRIENTS.map((x) => (
          <div key={x.key}>
            <div className="text-[15px] font-medium">{n[x.key] != null ? `${n[x.key]}` : '—'}</div>
            <div className="text-[10px] text-ink-soft">{SHORT[x.key]}</div>
          </div>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-ink-soft">{label}. Not a medical measurement.</p>
    </>
  )
}

function CookMode({ r, lines, step, setStep, onClose }: { r: Recipe; lines: ReturnType<typeof scaleLine<any>>[]; step: number; setStep: (n: number) => void; onClose: () => void }) {
  const st = r.steps[step]
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    if (left == null || left <= 0) return
    const t = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(t)
  }, [left])
  useEffect(() => setLeft(null), [step])
  return (
    <Sheet open onClose={onClose} title={r.title} eyebrow={`Step ${step + 1} of ${r.steps.length}`} theme="home" variant="dialog"
      footer={
        <div className="flex gap-2">
          <button className="btn-ghost flex-1" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
          {step < r.steps.length - 1 ? <button className="btn-primary flex-1" onClick={() => setStep(step + 1)}>Next step</button> : <button className="btn-primary flex-1" onClick={onClose}>Done</button>}
        </div>
      }
    >
      <p className="py-4 font-serif text-[26px] leading-snug">{st?.text}</p>
      {st?.timer_minutes ? (
        <button className="btn-ghost" onClick={() => setLeft(left && left > 0 ? null : st.timer_minutes! * 60)}>
          <Timer size={16} /> {left != null && left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} — stop` : left === 0 ? 'Time’s up!' : `Start ${st.timer_minutes} min timer`}
        </button>
      ) : null}
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-ink-soft">Ingredients</summary>
        <ul className="mt-2 space-y-1">{lines.map((l: any) => <li key={l.id}>{fmtQty(l.quantity, l.unit, l.quantity_max)} {l.name}</li>)}</ul>
      </details>
      <p className="mt-4 text-xs text-ink-soft">The screen stays on while this is open, if your browser allows it.</p>
    </Sheet>
  )
}
