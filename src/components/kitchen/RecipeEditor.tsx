import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, Link2, Plus, Sparkles, Trash2, X, ArrowUp, ArrowDown } from 'lucide-react'
import { Sheet } from '../ui'
import { SingleImageField, MultiImageField } from '../ImageFields'
import { useData } from '../../store/data'
import { useToast } from '../../store/toast'
import { useKitchen, type LineDraft, type RecipeDraft } from '../../store/kitchen'
import { parseLine, normalizeName, findIngredient, suggestIngredients, fmtQty, UNIT_CHOICES, recipeLines, NUTRIENTS } from '../../lib/kitchen'
import type { Recipe, RecipeStep } from '../../lib/types'
import { cx } from '../../lib/utils'

type Row = LineDraft & { key: string; link: 'linked' | 'new'; typed: string }

const blank = (): RecipeDraft => ({
  title: '', description: null, cover_path: null, photo_paths: [], category_ids: [], tags: [], cuisine: null, prep_minutes: null, cook_minutes: null,
  total_minutes: null, difficulty: null, servings: 2, steps: [], tips: null, nutrition: null, source_url: null,
})

/** minutes mentioned in a step ("simmer for 10 min") become its timer */
export function stepTimer(text: string): number | null {
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*(?:-|–|to)?\s*(?:\d+\s*)?(min|mins|minute|minutes|hour|hours|hr|hrs)\b/i)
  if (!m) return null
  const n = parseFloat(m[1].replace(',', '.'))
  return /^h/i.test(m[2]) ? Math.round(n * 60) : Math.round(n)
}

export function RecipeEditor({ open, onClose, recipe, onSaved }: { open: boolean; onClose: () => void; recipe: Recipe | null; onSaved?: (r: Recipe) => void }) {
  const { db } = useData()
  const toast = useToast()
  const k = useKitchen()
  const [d, setD] = useState<RecipeDraft>(blank)
  const [rows, setRows] = useState<Row[]>([])
  const [paste, setPaste] = useState('')
  const [steps, setSteps] = useState('')
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [tags, setTags] = useState('')

  const toRow = (l: LineDraft): Row => {
    const ing = l.ingredient_id ? db.ingredients.find((i) => i.id === l.ingredient_id) : findIngredient(db.ingredients, l.name)
    return { ...l, ingredient_id: ing?.id ?? null, key: crypto.randomUUID(), link: ing ? 'linked' : 'new', typed: l.name }
  }

  useEffect(() => {
    if (!open) return
    if (recipe) {
      const { id: _a, created_at: _b, updated_at: _c, created_by: _d, updated_by: _e, version: _f, favourite_by: _g, archived_at: _h, ...rest } = recipe
      setD(rest)
      setRows(recipeLines(recipe.id, db.recipe_ingredients).map((l) => toRow({ ...l })))
      setSteps((recipe.steps ?? []).map((s) => s.text).join('\n'))
      setTags(recipe.tags.join(', '))
      setMore(false)
    } else {
      setD(blank())
      setRows([])
      setSteps('')
      setTags('')
      setMore(false)
    }
    setPaste('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, recipe?.id])

  const set = <K extends keyof RecipeDraft>(key: K, v: RecipeDraft[K]) => setD((x) => ({ ...x, [key]: v }))
  const parsePaste = (): Row[] => {
    const lines = paste.split('\n').map((x) => x.trim()).filter(Boolean)
    let section: string | null = null
    const out: Row[] = []
    for (const raw of lines) {
      // "For the sauce:" starts a section
      if (/:$/.test(raw) && !/\d/.test(raw)) {
        section = raw.replace(/:$/, '')
        continue
      }
      const p = parseLine(raw)
      out.push(toRow({ ingredient_id: null, name: p.name, raw_text: p.raw_text, quantity: p.quantity, quantity_max: p.quantity_max, unit: p.unit, note: p.note, optional: p.optional, to_taste: p.to_taste, section }))
    }
    return out
  }
  const addPasted = () => {
    const out = parsePaste()
    if (!out.length) return
    setRows((r) => [...r, ...out])
    setPaste('')
  }
  const patchRow = (key: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)))
  const rename = (key: string, name: string) => {
    const ing = findIngredient(db.ingredients, name)
    patchRow(key, { name, typed: name, ingredient_id: ing?.id ?? null, link: ing ? 'linked' : 'new' })
  }
  const moveRow = (i: number, dir: -1 | 1) => setRows((rs) => {
    const j = i + dir
    if (j < 0 || j >= rs.length) return rs
    const c = rs.slice()
    ;[c[i], c[j]] = [c[j], c[i]]
    return c
  })

  const recipeCats = useMemo(() => db.kitchen_categories.filter((c) => c.kind === 'recipe' && (!c.hidden || d.category_ids.includes(c.id))).sort((a, b) => a.position - b.position), [db.kitchen_categories, d.category_ids])
  const unlinked = rows.filter((r) => r.link === 'new').length

  const save = async () => {
    if (!d.title.trim()) return toast.show('Give the recipe a name first', { tone: 'error' })
    const all = [...rows, ...parsePaste()]
    setBusy(true)
    try {
      const lines: LineDraft[] = []
      const made = new Map<string, string>() // two lines with the same new ingredient → one catalogue entry
      for (const r of all) {
        if (!r.name.trim()) continue
        let ingredient_id = r.ingredient_id
        if (!ingredient_id) {
          const key = normalizeName(r.name)
          ingredient_id = made.get(key) ?? (await k.ensureIngredient(r.name))?.id ?? null
          if (ingredient_id) made.set(key, ingredient_id)
        }
        else {
          const ing = db.ingredients.find((i) => i.id === ingredient_id)
          if (ing && r.typed && r.link === 'linked') await k.addAlias(ing, r.typed)
        }
        lines.push({ id: r.id, ingredient_id, name: r.name.trim(), raw_text: r.raw_text, quantity: r.quantity, quantity_max: r.quantity_max, unit: r.quantity == null ? null : r.unit, note: r.note, optional: r.optional, to_taste: r.to_taste, section: r.section })
      }
      const stepList: RecipeStep[] = steps.split('\n').map((t) => t.trim()).filter(Boolean).map((text) => ({ text: text.replace(/^\d+[.)]\s*/, ''), timer_minutes: stepTimer(text) }))
      const saved = await k.saveRecipe(recipe, { ...d, title: d.title.trim(), steps: stepList, tags: tags.split(',').map((t) => t.trim()).filter(Boolean) }, lines)
      if (saved) {
        toast.show(recipe ? 'Recipe saved' : 'Recipe added')
        onSaved?.(saved)
        onClose()
      }
    } finally {
      setBusy(false)
    }
  }

  const num = (v: string) => (v.trim() === '' ? null : Math.max(0, Number(v.replace(',', '.'))))
  return (
    <Sheet
      open={open}
      onClose={onClose}
      eyebrow={recipe ? 'Edit recipe' : 'New recipe'}
      title={d.title || (recipe ? recipe.title : 'A new recipe')}
      theme="home"
      footer={
        <div className="flex items-center gap-2">
          <span className="flex-1 text-xs text-ink-soft">{rows.length ? `${rows.length} ingredient${rows.length > 1 ? 's' : ''}${unlinked ? ` · ${unlinked} new to the catalogue` : ''}` : 'Only the name is needed — add the rest any time'}</span>
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || uploading || !d.title.trim()} onClick={save}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      }
    >
      <div className="space-y-5 pb-4">
        <div>
          <label className="label" htmlFor="rec-title">Name</label>
          <input id="rec-title" className="field" value={d.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Spaghetti carbonara" maxLength={120} autoFocus={!recipe} />
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
          <div>
            <span className="label">Cover photo</span>
            <SingleImageField value={d.cover_path} onChange={(p) => set('cover_path', p)} folder="recipes" label="Recipe photo" onBusy={setUploading} />
          </div>
          <div>
            <label className="label" htmlFor="rec-serv">Servings</label>
            <input id="rec-serv" className="field" inputMode="decimal" value={d.servings} onChange={(e) => set('servings', Math.max(0.5, Number(e.target.value.replace(',', '.')) || 1))} />
          </div>
        </div>

        {/* ---- ingredients */}
        <section aria-labelledby="ing-h">
          <h3 id="ing-h" className="label">Ingredients</h3>
          {rows.length > 0 && (
            <ul className="mb-3 space-y-2" aria-label="Ingredient lines">
              {rows.map((r, i) => {
                const sugg = r.link === 'new' ? suggestIngredients(db.ingredients, r.name).filter((s) => s.id !== r.ingredient_id) : []
                const linked = r.ingredient_id ? db.ingredients.find((x) => x.id === r.ingredient_id) : null
                return (
                  <li key={r.key} className="rounded-md border border-line bg-card/60 p-2">
                    {r.section && (i === 0 || rows[i - 1].section !== r.section) && <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">{r.section}</div>}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input className="field w-[72px] px-2 py-1.5" inputMode="decimal" aria-label="Quantity" value={r.quantity ?? ''} placeholder="qty" onChange={(e) => patchRow(r.key, { quantity: num(e.target.value), unit: r.unit ?? 'pc' })} />
                      <select className="field w-[92px] px-2 py-1.5" aria-label="Unit" value={r.quantity == null ? '' : r.unit ?? 'pc'} onChange={(e) => patchRow(r.key, { unit: e.target.value || null, quantity: r.quantity ?? (e.target.value ? 1 : null) })}>
                        <option value="">—</option>
                        {UNIT_CHOICES.map((u) => <option key={u.code} value={u.code}>{u.code === 'pc' ? 'pieces' : u.label}</option>)}
                      </select>
                      <input className="field min-w-[120px] flex-1 px-2 py-1.5" aria-label="Ingredient" value={r.name} onChange={(e) => rename(r.key, e.target.value)} />
                      <button type="button" className="btn-icon h-8 w-8" aria-label="Move up" disabled={i === 0} onClick={() => moveRow(i, -1)}><ArrowUp size={14} /></button>
                      <button type="button" className="btn-icon h-8 w-8" aria-label="Move down" disabled={i === rows.length - 1} onClick={() => moveRow(i, 1)}><ArrowDown size={14} /></button>
                      <button type="button" className="btn-icon h-8 w-8 hover:text-burgundy" aria-label={`Remove ${r.name}`} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Trash2 size={14} /></button>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                      {linked ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#6FA36B]/15 px-2 py-0.5 text-[#3f7a3b] dark:text-[#9fd19b]" title="Linked to the ingredient catalogue">
                          <Link2 size={11} /> {linked.name}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-accent"><Sparkles size={11} /> new ingredient</span>
                      )}
                      {sugg.length > 0 && <span className="text-ink-soft">Same as</span>}
                      {sugg.map((s) => (
                        <button key={s.id} type="button" className="chip min-h-[26px] px-2" onClick={() => patchRow(r.key, { ingredient_id: s.id, link: 'linked' })}>
                          {s.name}?
                        </button>
                      ))}
                      {linked && r.link === 'linked' && !findIngredient(db.ingredients, r.name) && (
                        <button type="button" className="chip min-h-[26px] px-2" onClick={() => patchRow(r.key, { ingredient_id: null, link: 'new' })}>
                          <X size={11} /> not the same
                        </button>
                      )}
                      <label className="ml-auto inline-flex items-center gap-1"><input type="checkbox" checked={r.optional} onChange={(e) => patchRow(r.key, { optional: e.target.checked })} /> optional</label>
                      <label className="inline-flex items-center gap-1"><input type="checkbox" checked={r.to_taste} onChange={(e) => patchRow(r.key, { to_taste: e.target.checked })} /> to taste</label>
                    </div>
                    <input className="mt-1.5 w-full bg-transparent text-xs text-ink-soft outline-none placeholder:text-ink-soft/50" aria-label="Note" placeholder="note (e.g. finely chopped)" value={r.note ?? ''} onChange={(e) => patchRow(r.key, { note: e.target.value || null })} />
                  </li>
                )
              })}
            </ul>
          )}
          <textarea
            className="field min-h-[96px] font-mono text-[13px]"
            aria-label="Paste ingredients, one per line"
            placeholder={'One per line, e.g.\n200 g spaghetti\n2 eggs\nsalt to taste'}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
          />
          {paste.trim() && (
            <div className="mt-2 rounded-md border border-dashed border-line p-2 text-xs text-ink-soft">
              <div className="mb-1 font-medium text-ink">This is how I read it:</div>
              <ul className="space-y-0.5">
                {paste.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 12).map((x, i) => {
                  if (/:$/.test(x) && !/\d/.test(x)) return <li key={i} className="font-semibold">{x}</li>
                  const p = parseLine(x)
                  return (
                    <li key={i}>
                      <b className="text-ink">{p.name}</b> {p.quantity != null && `· ${fmtQty(p.quantity, p.unit, p.quantity_max)}`} {p.note && `· ${p.note}`} {p.to_taste && '· to taste'} {p.optional && '· optional'}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          <button type="button" className="btn-ghost mt-2 min-h-[40px]" disabled={!paste.trim()} onClick={addPasted}>
            <Plus size={15} /> Add these lines
          </button>
        </section>

        <section>
          <label className="label" htmlFor="rec-steps">Steps</label>
          <textarea id="rec-steps" className="field min-h-[110px]" placeholder={'One step per line. Times like “simmer 10 min” get a timer.'} value={steps} onChange={(e) => setSteps(e.target.value)} />
        </section>

        <button type="button" className="flex w-full items-center justify-between border-t border-line pt-3 text-sm font-medium" aria-expanded={more} onClick={() => setMore((m) => !m)}>
          More details — categories, times, photos, nutrition
          <ChevronDown size={16} className={cx('transition', more && 'rotate-180')} />
        </button>
        {more && (
          <div className="space-y-4">
            <div>
              <span className="label">Categories</span>
              <div className="flex flex-wrap gap-1.5">
                {recipeCats.map((c) => {
                  const on = d.category_ids.includes(c.id)
                  return (
                    <button key={c.id} type="button" aria-pressed={on} className={cx('chip', on && 'chip-on')} onClick={() => set('category_ids', on ? d.category_ids.filter((x) => x !== c.id) : [...d.category_ids, c.id])}>
                      <span className="h-2 w-2 rounded-full" style={{ background: c.color }} /> {c.name}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div><label className="label" htmlFor="rec-prep">Prep (min)</label><input id="rec-prep" className="field" inputMode="numeric" value={d.prep_minutes ?? ''} onChange={(e) => set('prep_minutes', num(e.target.value))} /></div>
              <div><label className="label" htmlFor="rec-cook">Cook (min)</label><input id="rec-cook" className="field" inputMode="numeric" value={d.cook_minutes ?? ''} onChange={(e) => set('cook_minutes', num(e.target.value))} /></div>
              <div><label className="label" htmlFor="rec-total">Total (min)</label><input id="rec-total" className="field" inputMode="numeric" placeholder={d.prep_minutes != null || d.cook_minutes != null ? String((d.prep_minutes ?? 0) + (d.cook_minutes ?? 0)) : 'auto'} value={d.total_minutes ?? ''} onChange={(e) => set('total_minutes', num(e.target.value))} /></div>
              <div>
                <label className="label" htmlFor="rec-diff">Difficulty</label>
                <select id="rec-diff" className="field" value={d.difficulty ?? ''} onChange={(e) => set('difficulty', (e.target.value || null) as RecipeDraft['difficulty'])}>
                  <option value="">—</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label" htmlFor="rec-cuisine">Cuisine</label><input id="rec-cuisine" className="field" value={d.cuisine ?? ''} onChange={(e) => set('cuisine', e.target.value || null)} placeholder="Italian, Thai…" /></div>
              <div><label className="label" htmlFor="rec-tags">Tags</label><input id="rec-tags" className="field" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="spicy, grandma’s, date night" /></div>
            </div>
            <div><label className="label" htmlFor="rec-desc">Short description</label><textarea id="rec-desc" className="field min-h-[64px]" value={d.description ?? ''} onChange={(e) => set('description', e.target.value || null)} /></div>
            <div><label className="label" htmlFor="rec-tips">Tips</label><textarea id="rec-tips" className="field min-h-[64px]" value={d.tips ?? ''} onChange={(e) => set('tips', e.target.value || null)} /></div>
            <div><label className="label" htmlFor="rec-src">Source link</label><input id="rec-src" className="field" type="url" value={d.source_url ?? ''} onChange={(e) => set('source_url', e.target.value || null)} placeholder="https://" /></div>
            <div>
              <span className="label">More photos</span>
              <MultiImageField value={d.photo_paths} onChange={(fn) => setD((x) => ({ ...x, photo_paths: fn(x.photo_paths) }))} folder="recipes" label="Recipe photo" onBusy={setUploading} />
            </div>
            <div>
              <span className="label">Nutrition per serving (optional, from a label or your own numbers)</span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {NUTRIENTS.map((n) => (
                  <label key={n.key} className="text-xs text-ink-soft">
                    {n.label} ({n.unit})
                    <input className="field mt-1" inputMode="decimal" value={d.nutrition?.[n.key] ?? ''} onChange={(e) => {
                      const v = num(e.target.value)
                      const next = { ...(d.nutrition ?? {}) }
                      if (v == null) delete next[n.key]
                      else next[n.key] = v
                      set('nutrition', Object.keys(next).length ? next : null)
                    }} />
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  )
}
