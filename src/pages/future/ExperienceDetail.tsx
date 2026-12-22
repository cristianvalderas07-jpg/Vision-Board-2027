import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarPlus, CalendarDays, MapPin, Archive, ArchiveRestore, Trash2, Receipt, Sparkles, Target, PiggyBank, Gift, Images, Link2 } from 'lucide-react'
import { useData } from '../../store/data'
import { useFuture, useFutureActions } from '../../store/future'
import { useToast } from '../../store/toast'
import { FutureShell, StatusPill } from '../../components/future/FutureShell'
import { Card } from '../../components/finance/FinanceShell'
import { TxEditor } from '../../components/finance/TxEditor'
import { AutoText, EmptyState, StoredImage, UploadButton, useConfirm } from '../../components/ui'
import { SingleImageField } from '../../components/ImageFields'
import { EXPERIENCE_STATUS, STATUS_ORDER, expStatus, experienceSpend, rewardStatus } from '../../lib/future'
import { fmtMoney, goalSaved } from '../../lib/finance'
import { cx, fmtDate } from '../../lib/utils'
import type { BucketItem, ExperienceStatus } from '../../lib/types'

const CURRENCIES = ['AUD', 'EUR', 'USD', 'GBP', 'NZD', 'JPY']

export default function ExperienceDetail() {
  const { id } = useParams()
  const { db } = useData()
  const e = db.bucket_list_items.find((x) => x.id === id)
  if (!e)
    return (
      <FutureShell title="Experience">
        <EmptyState title="Not found" body="This experience may have been deleted." action={<Link className="btn-ghost" to="/future/experiences">Back to Experiences</Link>} />
      </FutureShell>
    )
  return <Detail e={e} />
}

function Detail({ e }: { e: BucketItem }) {
  const { db, update, insert, removeWithUndo, removeSilently, setting } = useData()
  const { names } = useFuture()
  const act = useFutureActions()
  const toast = useToast()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const [paying, setPaying] = useState(false)
  const [newCat, setNewCat] = useState<string | null>(null)
  const st = expStatus(e)
  const currency = e.currency ?? setting<string>('fin_base_shared', 'AUD')
  const save = (patch: Partial<BucketItem>) => act.saveExperience(e, patch)
  const ev = e.event_id ? db.calendar_events.find((x) => x.id === e.event_id) : null
  const place = e.place_id ? db.map_places.find((p) => p.id === e.place_id) : null
  const dream = e.dream_id ? db.dream_jar_items.find((d) => d.id === e.dream_id) : null
  const goal = e.objective_id ? db.objectives.find((o) => o.id === e.objective_id) : null
  const finGoal = e.fin_goal_id ? db.fin_goals.find((g) => g.id === e.fin_goal_id) : null
  const spend = experienceSpend(e.id, currency, db.fin_transactions, db.fin_fx_rates)
  const memories = db.memories.filter((m) => m.experience_id === e.id)
  const rewards = db.rewards.filter((r) => r.experience_id === e.id || (r.condition_kind === 'experience' && r.experience_id === e.id))

  const changeStatus = async (s: ExperienceStatus) => {
    if (s === st) return
    await act.setStatus(e, s)
    if (s === 'cancelled' && ev) {
      const drop = await confirm({ title: 'Remove the calendar event too?', body: `“${ev.title}” is still in Our Calendar. Keep it, or remove it now.`, confirm: 'Remove event', danger: true })
      if (drop) await removeSilently('calendar_events', [ev.id])
    }
    if (s === 'completed') {
      toast.show('Lived! Add how it went and a few photos below.')
      if (dream && dream.status !== 'completed' && (await confirm({ title: 'Mark the dream as come true?', body: `“${dream.title}” in the Dream Jar was the start of this.`, confirm: 'Yes, it came true' })))
        await update('dream_jar_items', dream.id, { status: 'completed', completed_at: new Date().toISOString() } as any)
    }
  }
  const changeDate = async (d: string) => {
    await save({ target_date: d || null })
    if (ev && d && (await confirm({ title: 'Move the calendar event too?', body: `“${ev.title}” is on ${fmtDate(ev.start_date ?? ev.starts_at)}. Move it to ${fmtDate(d)}?`, confirm: 'Move it' }))) await act.moveEvent(e, d)
  }
  const remove = async () => {
    const extra = [ev && 'its calendar event', place && 'its place on Our Map', memories.length && 'its memories'].filter(Boolean).join(', ')
    if (!(await confirm({ title: `Delete “${e.title}”?`, body: `${extra ? `This keeps ${extra} — only the links are removed. ` : ''}Archiving keeps it in your history instead.`, confirm: 'Delete', danger: true }))) return
    navigate('/future/experiences')
    await removeWithUndo('bucket_list_items', e, { label: e.title })
  }
  const addCategory = async () => {
    const n = (newCat ?? '').trim()
    if (!n) return setNewCat(null)
    const max = Math.max(0, ...db.experience_categories.map((c) => c.position))
    const c = await insert('experience_categories', { name: n, color: '#7c8aa5', icon: null, position: max + 1, is_default: false } as any)
    if (c) await save({ category_id: c.id })
    setNewCat(null)
  }

  return (
    <FutureShell title={<span className="sr-only">Experience</span>}>
      <Link to="/future/experiences" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink"><ArrowLeft size={15} /> Experiences</Link>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <div className="relative overflow-hidden rounded-md border border-line bg-card/80 shadow-paper">
            {e.cover_path ? <StoredImage path={e.cover_path} className="h-56 w-full md:h-72" alt="" /> : <div className="h-3 w-full" style={{ background: db.experience_categories.find((c) => c.id === e.category_id)?.color ?? '#7c8aa5' }} />}
            <div className="p-5">
              <AutoText value={e.title} onSave={(v) => v.trim() && save({ title: v.trim() })} className="h-display w-full bg-transparent text-[32px] leading-tight outline-none md:text-[40px]" ariaLabel="Title" />
              <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Status">
                {STATUS_ORDER.map((s) => (
                  <button key={s} role="radio" aria-checked={st === s} onClick={() => changeStatus(s)}
                    className={cx('rounded-full border px-3 py-1 text-[12.5px] font-medium transition', st === s ? 'text-white' : 'border-line text-ink-soft hover:text-ink')}
                    style={st === s ? { background: EXPERIENCE_STATUS[s].color, borderColor: EXPERIENCE_STATUS[s].color } : undefined}>
                    {EXPERIENCE_STATUS[s].label}
                  </button>
                ))}
              </div>
              <label className="mt-4 block text-xs text-ink-soft">Description
                <AutoText multiline rows={4} value={e.notes} onSave={(v) => save({ notes: v || null })} placeholder="What is it, and why do we want it?" className="field mt-1" ariaLabel="Description" />
              </label>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <SingleImageField value={e.cover_path ?? null} onChange={(p) => save({ cover_path: p })} folder="experiences" label="Cover" />
                <span className="text-xs text-ink-soft">Cover photo</span>
              </div>
            </div>
          </div>

          {(st === 'completed' || memories.length > 0) && (
            <Card title="What actually happened" className="mt-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-ink-soft">Lived on
                  <input type="date" className="field mt-1" value={e.completed_on ?? ''} onChange={(x) => x.target.value && save({ completed_on: x.target.value })} />
                </label>
                {spend.count === 0 && (
                  <label className="text-xs text-ink-soft">What it cost, if you know ({currency})
                    <input type="number" min="0" step="0.01" inputMode="decimal" className="field mt-1" value={e.actual_cost ?? ''} onChange={(x) => save({ actual_cost: x.target.value === '' ? null : Number(x.target.value) })} />
                  </label>
                )}
              </div>
              <label className="mt-3 block text-xs text-ink-soft">How it went
                <AutoText multiline rows={4} value={e.outcome_notes} onSave={(v) => save({ outcome_notes: v || null })} placeholder="What we'll want to remember…" className="field mt-1" ariaLabel="How it went" />
              </label>
              <div className="mt-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] text-ink-soft"><Images size={13} /> Photos & memories</div>
                {memories.length > 0 && (
                  <div className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {memories.map((m) => m.path ? <StoredImage key={m.id} path={m.path} className="aspect-square rounded-sm" alt={m.caption ?? ''} /> : <div key={m.id} className="flex aspect-square items-center rounded-sm bg-soft p-2 text-xs">{m.title ?? m.caption}</div>)}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <UploadButton multiple className="btn-ghost text-sm" onFiles={(f) => act.addMemories(e, f, e.title)}>Add photos to the Memory Wall</UploadButton>
                  {db.memories.some((m) => !m.experience_id) && (
                    <select className="field w-auto text-sm" aria-label="Link an existing memory" value="" onChange={(x) => x.target.value && act.linkMemory(x.target.value, e.id)}>
                      <option value="">Link an existing memory…</option>
                      {[...db.memories].filter((m) => !m.experience_id).sort((a, b) => b.memory_date.localeCompare(a.memory_date)).slice(0, 80).map((m) => <option key={m.id} value={m.id}>{fmtDate(m.memory_date)} · {m.title ?? m.caption ?? 'Photo'}</option>)}
                    </select>
                  )}
                </div>
                <p className="mt-2 text-[11px] text-ink-soft">Nothing is added to the Memory Wall unless you add it here.</p>
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card title="Details">
            <div className="grid gap-3">
              <label className="text-xs text-ink-soft">Date (if there is one)
                <input type="date" className="field mt-1" value={e.target_date ?? ''} onChange={(x) => changeDate(x.target.value)} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-ink-soft">Whose
                  <select className="field mt-1" value={e.owner ?? 'shared'} onChange={(x) => save({ owner: x.target.value as any })}>
                    <option value="shared">Both of us</option>
                    <option value="blue">{names.blue}</option>
                    <option value="green">{names.green}</option>
                  </select>
                </label>
                <label className="text-xs text-ink-soft">Priority
                  <select className="field mt-1" value={e.priority ?? ''} onChange={(x) => save({ priority: (x.target.value || null) as any })}>
                    <option value="">—</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
                  </select>
                </label>
              </div>
              <label className="text-xs text-ink-soft">Category
                {newCat === null ? (
                  <select className="field mt-1" value={e.category_id ?? ''} onChange={(x) => (x.target.value === '__new' ? setNewCat('') : save({ category_id: x.target.value || null }))}>
                    <option value="">—</option>
                    {[...db.experience_categories].sort((a, b) => a.position - b.position).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    <option value="__new">+ New category…</option>
                  </select>
                ) : (
                  <span className="mt-1 flex gap-2">
                    <input autoFocus className="field" placeholder="Category name" value={newCat} onChange={(x) => setNewCat(x.target.value)} onKeyDown={(x) => x.key === 'Enter' && addCategory()} />
                    <button className="btn-accent" onClick={addCategory}>Add</button>
                  </span>
                )}
              </label>
              <label className="text-xs text-ink-soft">Location (in words)
                <AutoText value={e.location} onSave={(v) => save({ location: v || null })} placeholder="e.g. Kyoto, Japan" className="field mt-1" ariaLabel="Location" />
              </label>
              <div className="grid grid-cols-[1fr_auto] gap-3">
                <label className="text-xs text-ink-soft">Estimated budget
                  <input type="number" min="0" step="1" inputMode="decimal" className="field mt-1" value={e.estimated_budget ?? ''} onChange={(x) => save({ estimated_budget: x.target.value === '' ? null : Number(x.target.value), currency })} />
                </label>
                <label className="text-xs text-ink-soft">Currency
                  <select className="field mt-1" value={currency} onChange={(x) => save({ currency: x.target.value })}>
                    {[...new Set([currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
                  </select>
                </label>
              </div>
            </div>
          </Card>

          <Card title="Connected to">
            <ul className="space-y-4 text-sm">
              <li>
                <div className="mb-1 flex items-center gap-1.5 font-medium"><CalendarDays size={15} /> Our Calendar</div>
                {ev ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Link className="underline decoration-line underline-offset-2" to={`/calendar?event=${ev.id}`}>{ev.title} · {fmtDate(ev.start_date ?? ev.starts_at)}</Link>
                    <button className="chip text-xs" onClick={() => save({ event_id: null })}>Unlink</button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button className="btn-ghost text-sm" onClick={() => act.addToCalendar(e)} disabled={!e.target_date} title={e.target_date ? '' : 'Choose a date first'}><CalendarPlus size={15} /> Add to Our Calendar</button>
                    <select className="field w-auto text-sm" aria-label="Link an existing event" value="" onChange={(x) => x.target.value && save({ event_id: x.target.value })}>
                      <option value="">Link an existing event…</option>
                      {[...db.calendar_events].sort((a, b) => (a.start_date ?? a.starts_at ?? '').localeCompare(b.start_date ?? b.starts_at ?? '')).slice(-120).map((x) => <option key={x.id} value={x.id}>{fmtDate(x.start_date ?? x.starts_at)} · {x.title}</option>)}
                    </select>
                  </div>
                )}
              </li>
              <li>
                <div className="mb-1 flex items-center gap-1.5 font-medium"><MapPin size={15} /> Our Map</div>
                {place ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Link className="underline decoration-line underline-offset-2" to={`/map?place=${place.id}`}>{place.name}{place.city ? ` · ${place.city}` : ''}</Link>
                    <button className="chip text-xs" onClick={() => save({ place_id: null })}>Unlink</button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <select className="field w-auto max-w-full text-sm" aria-label="Link a place" value="" onChange={(x) => x.target.value && save({ place_id: x.target.value })}>
                      <option value="">Link one of our places…</option>
                      {[...db.map_places].sort((a, b) => a.name.localeCompare(b.name)).map((p) => <option key={p.id} value={p.id}>{p.name}{p.city ? ` · ${p.city}` : ''}</option>)}
                    </select>
                    <Link className="btn-ghost text-sm" to={`/map?for=${e.id}&q=${encodeURIComponent(e.location || e.title)}`}><MapPin size={15} /> Find & add on Our Map</Link>
                  </div>
                )}
              </li>
              <li>
                <div className="mb-1 flex items-center gap-1.5 font-medium"><Target size={15} /> Vision Board</div>
                <div className="grid gap-2">
                  <select className="field text-sm" aria-label="Goal" value={e.objective_id ?? ''} onChange={(x) => save({ objective_id: x.target.value || null })}>
                    <option value="">No goal linked</option>
                    {db.objectives.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
                  </select>
                  {goal && <Link className="text-xs underline" to={`/vision/${db.boards.find((b) => b.id === goal.board_id)?.theme ?? 'shared'}?o=${goal.id}`}>Open “{goal.title}”</Link>}
                  <select className="field text-sm" aria-label="Dream" value={e.dream_id ?? ''} onChange={(x) => save({ dream_id: x.target.value || null })}>
                    <option value="">No dream linked</option>
                    {db.dream_jar_items.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
                  </select>
                  {dream && <span className="inline-flex items-center gap-1 text-xs text-ink-soft"><Sparkles size={12} /> Started as a dream in the Dream Jar</span>}
                </div>
              </li>
              <li>
                <div className="mb-1 flex items-center gap-1.5 font-medium"><PiggyBank size={15} /> Our Finances</div>
                <div className="space-y-2">
                  <div className="text-[13px]">
                    {spend.count > 0 ? (
                      <>Spent <b className="tabular-nums">{fmtMoney(spend.total, currency)}</b>{e.estimated_budget != null && <> of an estimated <span className="tabular-nums">{fmtMoney(e.estimated_budget, currency)}</span></>}{spend.approx && ' (approx.)'} · {spend.count} movement{spend.count > 1 ? 's' : ''}</>
                    ) : e.estimated_budget != null ? (
                      <>Estimated <span className="tabular-nums">{fmtMoney(e.estimated_budget, currency)}</span> · no spending linked yet</>
                    ) : 'No budget or spending yet'}
                  </div>
                  {spend.missing.length > 0 && <p className="text-[11px] text-burgundy">Some movements need an exchange rate ({spend.missing.join(', ')}) and aren’t counted.</p>}
                  <p className="text-[11px] text-ink-soft">Counts the linked movements you can see (the other person’s personal ones are never shown).</p>
                  <button className="btn-ghost text-sm" onClick={() => setPaying(true)}><Receipt size={15} /> Record an expense for it</button>
                  {db.fin_goals.length > 0 && (
                    <select className="field text-sm" aria-label="Savings goal" value={e.fin_goal_id ?? ''} onChange={(x) => save({ fin_goal_id: x.target.value || null })}>
                      <option value="">No savings goal linked</option>
                      {db.fin_goals.filter((g) => g.status === 'active' || g.id === e.fin_goal_id).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </select>
                  )}
                  {finGoal && <Link className="block text-xs underline" to="/finances/savings">Savings “{finGoal.name}”: {fmtMoney(goalSaved(finGoal, db.fin_goal_entries), finGoal.currency)} of {fmtMoney(Number(finGoal.target_amount), finGoal.currency)}</Link>}
                </div>
              </li>
              {rewards.length > 0 && (
                <li>
                  <div className="mb-1 flex items-center gap-1.5 font-medium"><Gift size={15} /> Rewards</div>
                  {rewards.map((r) => <div key={r.id} className="text-[13px]">{r.name} · <span className="text-ink-soft">{rewardStatus(r, db, db.reward_redemptions)}</span></div>)}
                </li>
              )}
            </ul>
          </Card>

          <div className="flex flex-wrap gap-2">
            <StatusPill status={st} />
            <span className="flex-1" />
            <button className="btn-ghost text-sm" onClick={() => act.archiveExperience(e, !e.archived_at)}>{e.archived_at ? <><ArchiveRestore size={15} /> Unarchive</> : <><Archive size={15} /> Archive</>}</button>
            <button className="btn-ghost text-sm text-[#b8452f]" onClick={remove}><Trash2 size={15} /> Delete</button>
          </div>
          <p className="flex items-center gap-1 text-[11px] text-ink-soft"><Link2 size={11} /> Links point at the original records: nothing is copied, and deleting this never deletes them.</p>
        </div>
      </div>
      {paying && <TxEditor tx={null} defaultSpace={(e.owner ?? 'shared') === 'shared' ? 'shared' : 'personal'} preset={{ kind: 'expense', title: e.title, experience_id: e.id, place_id: e.place_id ?? null } as any} onClose={() => setPaying(false)} />}
    </FutureShell>
  )
}
