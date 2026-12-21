import type { DB, Objective, ProgressType, Theme } from './types'

/**
 * Goal progress — one place that answers "how far along is this goal?".
 *
 *  simple      done / not done (the original behaviour)
 *  numeric     current_value / target_value, e.g. 7 / 20 books
 *  milestones  completed steps / all steps
 *
 * Future modules (Our Fitness, Our Finances, Our Map, habits) can feed a numeric
 * goal by registering a source below — the goal UI, Monthly Reset and Wrapped
 * all read progress through goalProgress(), so nothing else has to change.
 */
export type ProgressSource = (goal: Objective, db: DB) => number | null
export const PROGRESS_SOURCES: Record<string, ProgressSource> = {}

export const progressTypeOf = (o: Objective): ProgressType => o.progress_type ?? 'simple'

export type GoalState = 'active' | 'paused' | 'completed'
export const goalState = (o: Objective): GoalState => (o.status === 'completed' ? 'completed' : o.status === 'on_hold' ? 'paused' : 'active')
export const GOAL_STATE_LABEL: Record<GoalState, string> = { active: 'Active', paused: 'Paused', completed: 'Completed' }

export interface GoalProgress {
  type: ProgressType
  /** 0…1, or null when it can't be measured yet (e.g. no target set) */
  ratio: number | null
  /** whole-number percentage for display, or null */
  pct: number | null
  /** "7 / 20 books", "3 of 5 steps", "Done" … */
  label: string
  /** the measurable part says "reached" (target hit / every step done) */
  reached: boolean
}

/** Numbers without float noise: 7, 7.5, 1,250 */
export function fmtNum(n: number | null | undefined) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '0'
  return Number(n.toFixed(2)).toLocaleString('en-GB', { maximumFractionDigits: 2 })
}

const withUnit = (n: string, unit?: string | null) => {
  const u = (unit ?? '').trim()
  if (!u) return n
  return /^[€$£¥]$/.test(u) ? `${u}${n}` : `${n} ${u}`
}

export function goalProgress(o: Objective, db: Pick<DB, 'goal_milestones'> & Partial<DB>): GoalProgress {
  const type = progressTypeOf(o)
  const completed = o.status === 'completed'

  if (type === 'numeric') {
    const target = o.target_value ?? null
    const current = o.current_value ?? 0
    if (target === null || !Number.isFinite(target) || target <= 0) {
      return { type, ratio: null, pct: null, label: target === null ? `${withUnit(fmtNum(current), o.unit)} so far` : 'Set a target above 0', reached: false }
    }
    const ratio = Math.max(0, Math.min(1, current / target))
    return {
      type,
      ratio,
      pct: Math.floor(ratio * 100 + 1e-9),
      label: `${fmtNum(current)} / ${withUnit(fmtNum(target), o.unit)}`,
      reached: current >= target,
    }
  }

  if (type === 'milestones') {
    const steps = (db.goal_milestones ?? []).filter((m) => m.objective_id === o.id)
    if (!steps.length) return { type, ratio: null, pct: null, label: 'No steps yet', reached: false }
    const done = steps.filter((m) => m.done).length
    const ratio = done / steps.length
    return { type, ratio, pct: Math.floor(ratio * 100 + 1e-9), label: `${done} of ${steps.length} step${steps.length === 1 ? '' : 's'}`, reached: done === steps.length }
  }

  return { type: 'simple', ratio: completed ? 1 : 0, pct: completed ? 100 : 0, label: completed ? 'Done' : 'Not done yet', reached: completed }
}

/** Board theme (blue/green/shared) a goal belongs to. */
export const goalScope = (o: Objective, db: Pick<DB, 'boards'>): Theme | null => db.boards.find((b) => b.id === o.board_id)?.theme ?? null

// ---------------------------------------------------------------- months
/** '2027-03' for an ISO date/timestamp (local time for timestamps). */
export function monthOf(iso: string | null | undefined): string | null {
  if (!iso) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso.slice(0, 7)
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + by, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export interface MonthStats {
  goalsCompleted: { id: string; title: string }[]
  /** goals active at the end of the month (created by then, not completed by then, not paused) */
  goalsInProgress: number
  numericProgress: { id: string; title: string; delta: number; unit: string | null }[]
  stepsCompleted: number
  memoriesAdded: number
  dreamsCompleted: { id: string; title: string }[]
  experiencesLogged: number
}

/**
 * Real numbers for one month, for one scope (Cristian's, Paige's or shared).
 * Only counts things with a reliable date; nothing is estimated.
 */
export function monthStats(db: DB, month: string, scope: Theme): MonthStats {
  const inScope = (o: Objective) => goalScope(o, db) === scope
  const goals = db.objectives.filter(inScope)
  const ids = new Set(goals.map((g) => g.id))
  const endOfMonth = shiftMonth(month, 1) // exclusive

  const goalsCompleted = goals.filter((g) => g.status === 'completed' && monthOf(g.completed_at) === month).map((g) => ({ id: g.id, title: g.title }))
  const goalsInProgress = goals.filter((g) => {
    const created = monthOf(g.created_at)
    if (created && created >= endOfMonth) return false
    if (g.status === 'on_hold') return false
    if (g.status === 'completed') {
      const c = monthOf(g.completed_at)
      return !!c && c >= endOfMonth // finished later → was still in progress then
    }
    return true
  }).length

  const byGoal = new Map<string, number>()
  for (const e of db.goal_progress_entries ?? []) {
    if (!ids.has(e.objective_id) || monthOf(e.logged_at) !== month) continue
    byGoal.set(e.objective_id, (byGoal.get(e.objective_id) ?? 0) + Number(e.delta))
  }
  const numericProgress = [...byGoal]
    .filter(([, d]) => d !== 0)
    .map(([id, delta]) => {
      const g = goals.find((x) => x.id === id)!
      return { id, title: g.title, delta, unit: g.unit ?? null }
    })

  const stepsCompleted = (db.goal_milestones ?? []).filter((m) => m.done && ids.has(m.objective_id) && monthOf(m.done_at) === month).length
  const memoriesAdded = db.memories.filter((m) => m.scope === scope && monthOf(m.memory_date) === month).length
  const dreamsCompleted = db.dream_jar_items
    .filter((d) => (d.status ?? 'saved') === 'completed' && (d.scope ?? 'shared') === scope && monthOf(d.completed_at) === month)
    .map((d) => ({ id: d.id, title: d.title }))
  const experiencesLogged = scope === 'shared' ? db.experience_logs.filter((l) => l.month === month).length : 0

  return { goalsCompleted, goalsInProgress, numericProgress, stepsCompleted, memoriesAdded, dreamsCompleted, experiencesLogged }
}
