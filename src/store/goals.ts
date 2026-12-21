import { useCallback } from 'react'
import { useData } from './data'
import { useToast } from './toast'
import { goalScope } from '../lib/goals'
import type { GoalMilestone, Objective, ProgressType } from '../lib/types'

/** True once migration 008 has been run (or in the demo). Until then the new goal, reset, memory and dream fields stay hidden. */
export function useHas008() {
  const { missing } = useData()
  return !missing.has('goal_milestones') && !missing.has('goal_progress_entries')
}

/** Actions for measurable goals: numbers with a history, and ordered steps. */
export function useGoalProgress() {
  const { db, user, insert, update, removeWithUndo, log } = useData()
  const toast = useToast()

  const setType = useCallback(
    (o: Objective, progress_type: ProgressType) => {
      if ((o.progress_type ?? 'simple') === progress_type) return
      // switching type never deletes steps or history — switching back brings them back
      update('objectives', o.id, { progress_type })
    },
    [update],
  )

  /** Set the current value to `next`, recording the change in the history. */
  const setValue = useCallback(
    async (o: Objective, next: number, note: string | null = null) => {
      if (!Number.isFinite(next)) return
      const current = o.current_value ?? 0
      const delta = Number((next - current).toFixed(6))
      if (delta === 0) return
      update('objectives', o.id, { current_value: next })
      await insert('goal_progress_entries', { objective_id: o.id, delta, value_after: next, note, logged_at: new Date().toISOString(), created_by: user?.id ?? null })
      const target = o.target_value ?? null
      if (target !== null && target > 0 && current < target && next >= target && o.status !== 'completed') {
        toast.show(`Target reached on “${o.title}” — mark it completed when you’re ready.`, { ms: 6000 })
      }
      log('progress', 'objective', `updated “${o.title}” to ${Number(next.toFixed(2))}${o.unit ? ` ${o.unit}` : ''}`, o.id, goalScope(o, db))
    },
    [update, insert, user, toast, log, db],
  )

  const addStep = useCallback(
    async (o: Objective, title: string) => {
      const t = title.trim()
      if (!t) return
      const last = db.goal_milestones.filter((m) => m.objective_id === o.id).reduce((mx, m) => Math.max(mx, m.position), 0)
      await insert('goal_milestones', { objective_id: o.id, title: t, done: false, position: last + 1, created_by: user?.id ?? null })
    },
    [db.goal_milestones, insert, user],
  )

  const toggleStep = useCallback(
    (o: Objective, m: GoalMilestone) => {
      const done = !m.done
      update('goal_milestones', m.id, done ? { done, done_at: new Date().toISOString(), done_by: user?.id ?? null } : { done, done_at: null, done_by: null })
      if (done) {
        log('step', 'objective', `ticked off “${m.title}” for “${o.title}”`, o.id, goalScope(o, db))
        const rest = db.goal_milestones.filter((x) => x.objective_id === o.id && x.id !== m.id)
        if (rest.length && rest.every((x) => x.done) && o.status !== 'completed') toast.show('Every step is done — mark the goal completed when you’re ready.', { ms: 6000 })
      }
    },
    [update, user, log, db, toast],
  )

  const renameStep = useCallback((m: GoalMilestone, title: string) => title.trim() && update('goal_milestones', m.id, { title: title.trim() }), [update])

  const moveStep = useCallback(
    (o: Objective, m: GoalMilestone, dir: -1 | 1) => {
      const steps = db.goal_milestones.filter((x) => x.objective_id === o.id).sort((a, b) => a.position - b.position)
      const i = steps.findIndex((x) => x.id === m.id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= steps.length) return
      const other = steps[j]
      update('goal_milestones', m.id, { position: other.position })
      update('goal_milestones', other.id, { position: m.position === other.position ? m.position + dir * 0.5 : m.position })
    },
    [db.goal_milestones, update],
  )

  const removeStep = useCallback((m: GoalMilestone) => removeWithUndo('goal_milestones', m, { label: 'Step' }), [removeWithUndo])

  return { setType, setValue, addStep, toggleStep, renameStep, moveStep, removeStep }
}
