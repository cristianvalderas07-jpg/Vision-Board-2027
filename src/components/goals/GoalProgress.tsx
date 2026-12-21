import { useState } from 'react'
import { ArrowDown, ArrowUp, Check, Minus, Plus, Trash2, Target, ListChecks, CircleCheck } from 'lucide-react'
import { useData } from '../../store/data'
import { useGoalProgress, useHas008 } from '../../store/goals'
import { useObjectiveActions } from '../../store/objectives'
import { goalProgress, progressTypeOf, fmtNum } from '../../lib/goals'
import { AutoText, ProgressBar } from '../ui'
import { fmtDate, cx } from '../../lib/utils'
import type { Objective, ProgressType } from '../../lib/types'

/** Small progress line for cards and lists. Renders nothing for simple goals. */
export function GoalMeter({ o, className = '' }: { o: Objective; className?: string }) {
  const { db } = useData()
  const has = useHas008()
  if (!has || progressTypeOf(o) === 'simple') return null
  const p = goalProgress(o, db)
  return (
    <div className={cx('w-full', className)}>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-[11px] text-ink-soft">
        <span className="truncate">{p.label}</span>
        {p.pct !== null && <span className="shrink-0 font-semibold tabular-nums text-ink">{p.pct}%</span>}
      </div>
      <ProgressBar value={p.pct ?? 0} label={`${o.title}: ${p.label}`} />
    </div>
  )
}

const TYPES: { v: ProgressType; l: string; hint: string; icon: typeof Target }[] = [
  { v: 'simple', l: 'Done / not done', hint: 'Just tick it off', icon: CircleCheck },
  { v: 'numeric', l: 'A number', hint: 'e.g. 7 / 20 books', icon: Target },
  { v: 'milestones', l: 'Steps', hint: 'e.g. visa → flights → move', icon: ListChecks },
]

export function ProgressTypePicker({ value, onChange }: { value: ProgressType; onChange: (t: ProgressType) => void }) {
  return (
    <div role="radiogroup" aria-label="How is progress measured?" className="grid grid-cols-3 gap-1.5">
      {TYPES.map((t) => (
        <button
          key={t.v}
          type="button"
          role="radio"
          aria-checked={value === t.v}
          onClick={() => onChange(t.v)}
          className={cx('flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-md border px-2 py-2 text-center transition', value === t.v ? 'border-accent bg-accent/10 text-ink' : 'border-line text-ink-soft hover:border-ink/30')}
        >
          <t.icon size={17} strokeWidth={1.7} aria-hidden />
          <span className="text-[12.5px] font-medium leading-tight">{t.l}</span>
          <span className="hidden text-[10.5px] leading-tight sm:block">{t.hint}</span>
        </button>
      ))}
    </div>
  )
}

/** The "Progress" section of a goal's panel. */
export function GoalProgressEditor({ o }: { o: Objective }) {
  const has = useHas008()
  const { setType } = useGoalProgress()
  if (!has) return null
  const type = progressTypeOf(o)
  return (
    <section aria-labelledby={`prog-${o.id}`}>
      <h3 id={`prog-${o.id}`} className="label">
        Progress
      </h3>
      <ProgressTypePicker value={type} onChange={(t) => setType(o, t)} />
      <div className="mt-3">
        {type === 'numeric' && <NumericEditor o={o} />}
        {type === 'milestones' && <StepsEditor o={o} />}
      </div>
    </section>
  )
}

const num = (v: string) => {
  const n = Number(v.replace(',', '.'))
  return v.trim() === '' || !Number.isFinite(n) ? null : n
}

function NumericEditor({ o }: { o: Objective }) {
  const { db, update, nameOf } = useData()
  const { setValue } = useGoalProgress()
  const { setStatus } = useObjectiveActions()
  const [amount, setAmount] = useState('')
  const p = goalProgress(o, db)
  const current = o.current_value ?? 0
  const history = db.goal_progress_entries.filter((e) => e.objective_id === o.id).sort((a, b) => b.logged_at.localeCompare(a.logged_at))
  const add = (sign: 1 | -1) => {
    const n = num(amount)
    if (n === null || n === 0) return
    setValue(o, Number((current + sign * Math.abs(n)).toFixed(6)))
    setAmount('')
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="label">Target</span>
          <input
            className="field tabular-nums"
            inputMode="decimal"
            defaultValue={o.target_value ?? ''}
            key={`t-${o.target_value}`}
            placeholder="20"
            onBlur={(e) => {
              const n = num(e.target.value)
              if (n !== (o.target_value ?? null)) update('objectives', o.id, { target_value: n })
            }}
          />
        </label>
        <label className="block">
          <span className="label">Unit</span>
          <input className="field" defaultValue={o.unit ?? ''} key={`u-${o.unit}`} placeholder="books, €, km…" maxLength={20} onBlur={(e) => e.target.value.trim() !== (o.unit ?? '') && update('objectives', o.id, { unit: e.target.value.trim() || null })} />
        </label>
      </div>

      <div className="rounded-md border border-line bg-card/60 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-serif text-2xl tabular-nums">{p.label}</span>
          {p.pct !== null && <span className="text-lg font-semibold tabular-nums text-accent">{p.pct}%</span>}
        </div>
        <ProgressBar value={p.pct ?? 0} className="mt-2 h-2" label="Progress" />
        <div className="mt-3 flex items-center gap-2">
          <button type="button" className="btn-icon border border-line" aria-label="Take off 1" onClick={() => setValue(o, Number((current - 1).toFixed(6)))} disabled={current <= 0}>
            <Minus size={17} />
          </button>
          <input
            className="field min-w-0 flex-1 text-center tabular-nums"
            inputMode="decimal"
            placeholder="Amount"
            aria-label="Amount to add"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add(1))}
          />
          <button type="button" className="btn-accent min-h-[44px] px-4" onClick={() => (num(amount) ? add(1) : setValue(o, Number((current + 1).toFixed(6))))}>
            <Plus size={16} /> {num(amount) ? `Add ${fmtNum(Math.abs(num(amount)!))}` : 'Add 1'}
          </button>
        </div>
        {num(amount) !== null && (
          <button type="button" className="mt-2 text-xs text-ink-soft underline" onClick={() => add(-1)}>
            Subtract {fmtNum(Math.abs(num(amount)!))} instead
          </button>
        )}
        {p.reached && o.status !== 'completed' && (
          <button type="button" className="btn-ghost mt-3 w-full" onClick={() => setStatus(o, 'completed')}>
            <Check size={16} /> Target reached — mark as completed
          </button>
        )}
      </div>

      {history.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-xs font-medium text-ink-soft">History ({history.length})</summary>
          <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-[13px]">
            {history.map((e) => (
              <li key={e.id} className="flex justify-between gap-3 border-b border-dashed border-line py-1">
                <span className={cx('tabular-nums', e.delta < 0 ? 'text-burgundy' : 'text-ink')}>
                  {e.delta > 0 ? '+' : '−'}
                  {fmtNum(Math.abs(e.delta))} → {fmtNum(e.value_after)}
                </span>
                <span className="truncate text-ink-soft">
                  {nameOf(e.created_by)} · {fmtDate(e.logged_at.slice(0, 10), { day: 'numeric', month: 'short' })}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function StepsEditor({ o }: { o: Objective }) {
  const { db } = useData()
  const { addStep, toggleStep, renameStep, moveStep, removeStep } = useGoalProgress()
  const { setStatus } = useObjectiveActions()
  const [title, setTitle] = useState('')
  const steps = db.goal_milestones.filter((m) => m.objective_id === o.id).sort((a, b) => a.position - b.position)
  const p = goalProgress(o, db)
  const submit = () => {
    if (!title.trim()) return
    addStep(o, title)
    setTitle('')
  }

  return (
    <div className="space-y-3">
      {steps.length > 0 && (
        <div>
          <div className="mb-1 flex justify-between text-xs text-ink-soft">
            <span>{p.label}</span>
            {p.pct !== null && <span className="font-semibold text-ink">{p.pct}%</span>}
          </div>
          <ProgressBar value={p.pct ?? 0} className="h-2" label="Steps completed" />
        </div>
      )}
      <ol className="space-y-1.5">
        {steps.map((m, i) => (
          <li key={m.id} className="flex items-center gap-2 rounded-md border border-line bg-card/60 px-2 py-1.5">
            <button
              type="button"
              onClick={() => toggleStep(o, m)}
              aria-label={m.done ? `Mark “${m.title}” as not done` : `Mark “${m.title}” as done`}
              aria-pressed={m.done}
              className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px] transition', m.done ? 'border-accent bg-accent text-white' : 'border-ink/30 hover:border-accent')}
            >
              {m.done && <Check size={15} strokeWidth={2.5} />}
            </button>
            <AutoText
              value={m.title}
              onSave={(v) => renameStep(m, v)}
              className={cx('min-w-0 flex-1 bg-transparent py-1 text-[14px] outline-none', m.done && 'text-ink-soft line-through decoration-ink/30')}
              ariaLabel={`Step ${i + 1}`}
            />
            <span className="flex shrink-0 items-center">
              <button type="button" className="btn-icon h-8 w-8" aria-label="Move up" disabled={i === 0} onClick={() => moveStep(o, m, -1)}>
                <ArrowUp size={15} />
              </button>
              <button type="button" className="btn-icon h-8 w-8" aria-label="Move down" disabled={i === steps.length - 1} onClick={() => moveStep(o, m, 1)}>
                <ArrowDown size={15} />
              </button>
              <button type="button" className="btn-icon h-8 w-8 hover:text-burgundy" aria-label={`Delete step “${m.title}”`} onClick={() => removeStep(m)}>
                <Trash2 size={15} />
              </button>
            </span>
          </li>
        ))}
      </ol>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <input className="field flex-1" placeholder={steps.length ? 'Add another step…' : 'First step, e.g. “Get the visa”'} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} aria-label="New step" />
        <button className="btn-ghost min-h-[44px] px-4" disabled={!title.trim()}>
          <Plus size={16} /> Add
        </button>
      </form>
      {p.reached && o.status !== 'completed' && (
        <button type="button" className="btn-ghost w-full" onClick={() => setStatus(o, 'completed')}>
          <Check size={16} /> Every step done — mark as completed
        </button>
      )}
    </div>
  )
}
