import { describe, it, expect } from 'vitest'
import { goalProgress, goalState, monthStats, monthOf, shiftMonth, fmtNum, progressTypeOf } from '../src/lib/goals'
import { computeWrapped } from '../src/lib/wrapped'
import { TABLES, type DB, type Objective } from '../src/lib/types'

const T = '2027-01-01T10:00:00.000Z'
const empty = (): DB => Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as DB
const goal = (p: Partial<Objective>): Objective => ({
  id: 'g1', board_id: 'b-shared', title: 'Goal', description: null, notes: null, category_id: null, status: 'in_progress', priority: null,
  target_date: null, sticker: null, featured: false, position: 1, created_by: null, updated_by: null, completed_by: null, completed_at: null,
  created_at: T, updated_at: T, ...p,
})
const withBoards = (db: DB) => {
  db.boards = (['blue', 'green', 'shared'] as const).map((t) => ({ id: `b-${t}`, theme: t, title: t, tagline: null, cover_path: null, grid_size: 4, created_at: T, updated_at: T }))
  return db
}

describe('goal progress', () => {
  it('existing goals without the new columns behave exactly like before (simple)', () => {
    const o = goal({})
    expect(progressTypeOf(o)).toBe('simple')
    expect(goalProgress(o, empty())).toMatchObject({ type: 'simple', pct: 0, reached: false })
    expect(goalProgress(goal({ status: 'completed' }), empty())).toMatchObject({ pct: 100, reached: true, label: 'Done' })
  })

  it('numeric: 7 / 20 books is 35%', () => {
    const p = goalProgress(goal({ progress_type: 'numeric', target_value: 20, current_value: 7, unit: 'books' }), empty())
    expect(p.pct).toBe(35)
    expect(p.label).toBe('7 / 20 books')
    expect(p.reached).toBe(false)
  })

  it('numeric edge cases: no target, zero/negative target, overshoot, negatives, currency, decimals', () => {
    expect(goalProgress(goal({ progress_type: 'numeric', target_value: null, current_value: 3, unit: 'km' }), empty())).toMatchObject({ pct: null, label: '3 km so far' })
    expect(goalProgress(goal({ progress_type: 'numeric', target_value: 0, current_value: 3 }), empty()).pct).toBeNull()
    expect(goalProgress(goal({ progress_type: 'numeric', target_value: -5, current_value: 3 }), empty()).pct).toBeNull()
    const over = goalProgress(goal({ progress_type: 'numeric', target_value: 10, current_value: 14 }), empty())
    expect(over.pct).toBe(100)
    expect(over.reached).toBe(true)
    expect(goalProgress(goal({ progress_type: 'numeric', target_value: 10, current_value: -2 }), empty()).pct).toBe(0)
    expect(goalProgress(goal({ progress_type: 'numeric', target_value: 5000, current_value: 1250, unit: '€' }), empty()).label).toBe('1,250 / €5,000')
    // 0.1 + 0.2 style float noise never shows, and 1/3 rounds down (never claims more than done)
    expect(goalProgress(goal({ progress_type: 'numeric', target_value: 3, current_value: 1 }), empty()).pct).toBe(33)
    expect(fmtNum(0.1 + 0.2)).toBe('0.3')
    // missing current value counts as 0
    expect(goalProgress(goal({ progress_type: 'numeric', target_value: 4, current_value: null }), empty()).pct).toBe(0)
  })

  it('milestones: progress from completed steps only for that goal', () => {
    const db = empty()
    const step = (id: string, done: boolean, objective_id = 'g1') => ({ id, objective_id, title: id, done, done_at: done ? T : null, done_by: null, position: 1, created_by: null, created_at: T, updated_at: T })
    db.goal_milestones = [step('a', true), step('b', true), step('c', false), step('d', false), step('e', false), step('x', true, 'other')]
    const p = goalProgress(goal({ progress_type: 'milestones' }), db)
    expect(p).toMatchObject({ pct: 40, label: '2 of 5 steps', reached: false })
    db.goal_milestones = db.goal_milestones.map((m) => ({ ...m, done: true }))
    expect(goalProgress(goal({ progress_type: 'milestones' }), db).reached).toBe(true)
    expect(goalProgress(goal({ progress_type: 'milestones', id: 'nosteps' }), db)).toMatchObject({ pct: null, label: 'No steps yet' })
  })

  it('active / paused / completed', () => {
    expect(goalState(goal({ status: 'dreaming' }))).toBe('active')
    expect(goalState(goal({ status: 'on_hold' }))).toBe('paused')
    expect(goalState(goal({ status: 'completed' }))).toBe('completed')
  })
})

describe('months', () => {
  it('month helpers', () => {
    expect(monthOf('2027-03-31')).toBe('2027-03')
    expect(monthOf(null)).toBeNull()
    expect(monthOf('nonsense')).toBeNull()
    expect(shiftMonth('2027-12', 1)).toBe('2028-01')
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
  })

  it('monthly stats count only dated, in-scope records', () => {
    const db = withBoards(empty())
    db.objectives = [
      goal({ id: 'done-mar', status: 'completed', completed_at: '2027-03-10T12:00:00Z' }),
      goal({ id: 'done-apr', status: 'completed', completed_at: '2027-04-02T12:00:00Z' }), // still in progress at end of March
      goal({ id: 'open', status: 'in_progress', progress_type: 'numeric', target_value: 20, current_value: 7, unit: 'books' }),
      goal({ id: 'paused', status: 'on_hold' }),
      goal({ id: 'later', created_at: '2027-05-01T12:00:00Z' }), // didn't exist in March
      goal({ id: 'blue', board_id: 'b-blue', status: 'completed', completed_at: '2027-03-05T12:00:00Z' }),
    ]
    db.goal_progress_entries = [
      { id: 'e1', objective_id: 'open', delta: 3, value_after: 3, note: null, logged_at: '2027-03-02T12:00:00Z', created_by: null, created_at: T, updated_at: T },
      { id: 'e2', objective_id: 'open', delta: 4, value_after: 7, note: null, logged_at: '2027-03-20T12:00:00Z', created_by: null, created_at: T, updated_at: T },
      { id: 'e3', objective_id: 'open', delta: 1, value_after: 8, note: null, logged_at: '2027-04-01T12:00:00Z', created_by: null, created_at: T, updated_at: T },
    ]
    db.memories = [
      { id: 'm1', path: null, width: null, height: null, caption: 'x', memory_date: '2027-03-09', tags: [], scope: 'shared', in_wrapped: false, created_by: null, created_at: T, updated_at: T },
      { id: 'm2', path: 'p/x.jpg', width: 1, height: 1, caption: null, memory_date: '2027-03-11', tags: [], scope: 'blue', in_wrapped: false, created_by: null, created_at: T, updated_at: T },
    ]
    const s = monthStats(db, '2027-03', 'shared')
    expect(s.goalsCompleted.map((g) => g.id)).toEqual(['done-mar'])
    expect(s.goalsInProgress).toBe(2) // done-apr + open (not paused, not later)
    expect(s.numericProgress).toEqual([{ id: 'open', title: 'Goal', delta: 7, unit: 'books' }])
    expect(s.memoriesAdded).toBe(1)
    expect(s.dreamsCompleted).toEqual([])
    expect(monthStats(db, '2027-03', 'blue').goalsCompleted.map((g) => g.id)).toEqual(['blue'])
  })
})

describe('wrapped', () => {
  it('works on data without any Phase 2 fields and never invents numbers', () => {
    const w = computeWrapped(withBoards(empty()), (_k, f) => f)
    expect(w).toMatchObject({ totalDone: 0, memories: 0, goalsCreated: 0, stepsDone: 0, progress: [], dreamsLived: [], monthNotes: [] })
    expect(w.topMonth).toBeNull()
  })

  it('counts dreams lived in 2027 only and uses favourites when nothing was picked', () => {
    const db = withBoards(empty())
    const dream = (id: string, completed_at: string | null, status: 'saved' | 'completed') => ({ id, title: id, description: null, image_path: null, category: null, picked_at: null, created_by: null, created_at: T, updated_at: T, status, completed_at })
    db.dream_jar_items = [dream('a', '2027-06-01T10:00:00Z', 'completed'), dream('b', '2026-12-31T10:00:00Z', 'completed'), dream('c', null, 'saved')]
    db.memories = [{ id: 'm', path: 'p/a.jpg', width: 1, height: 1, caption: null, memory_date: '2027-02-02', tags: [], scope: 'shared', in_wrapped: false, favorite: true, created_by: null, created_at: T, updated_at: T }]
    const w = computeWrapped(db, (_k, f) => f)
    expect(w.dreamsLived.map((d) => d.title)).toEqual(['a'])
    expect(w.favourites.map((f) => f.path)).toEqual(['p/a.jpg'])
  })
})
