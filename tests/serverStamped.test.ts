import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { SERVER_STAMPED, forServer } from '../src/lib/serverStamped'

const dataSrc = readFileSync(fileURLToPath(new URL('../src/store/data.tsx', import.meta.url)), 'utf8')
/** the source of one useCallback in data.tsx, e.g. block('removeWithUndo') */
function block(name: string): string {
  const start = dataSrc.indexOf(`const ${name} = useCallback`)
  expect(start, name).toBeGreaterThan(-1)
  const next = dataSrc.indexOf('\n  const ', start + 10)
  return dataSrc.slice(start, next === -1 ? undefined : next)
}

describe('server timestamps for new memories (migration 014 v4)', () => {
  it('only memories are server-stamped', () => {
    expect([...SERVER_STAMPED]).toEqual(['memories'])
  })
  it('a NEW memory is sent without created_at / updated_at; everything else is kept (memory_date included)', () => {
    const row = { id: 'm1', path: 'memories/shared/a.jpg', scope: 'shared', memory_date: '2026-06-01', caption: 'x',
                  created_at: '2026-12-29T10:00:00.000Z', updated_at: '2026-12-29T10:00:00.000Z' }
    const out = forServer('memories', row)
    expect(out).toEqual({ id: 'm1', path: 'memories/shared/a.jpg', scope: 'shared', memory_date: '2026-06-01', caption: 'x' })
    expect('created_at' in out).toBe(false)
    expect('updated_at' in out).toBe(false)
  })
  it('does not modify the row it is given (the optimistic local copy keeps its times)', () => {
    const row = { id: 'm1', created_at: 'a', updated_at: 'b' }
    forServer('memories', row)
    expect(row).toEqual({ id: 'm1', created_at: 'a', updated_at: 'b' })
  })
  it('other tables are sent exactly as before (same object)', () => {
    for (const t of ['bucket_list_items', 'monthly_reflections', 'future_letter_marks', 'activity_log', 'boards']) {
      const row = { id: 'x', created_at: 'c', updated_at: 'u' }
      expect(forServer(t, row)).toBe(row)
    }
  })
  it('data.tsx: insert() and insertMany() send new rows through forServer()', () => {
    expect(block('insert')).toMatch(/backend\.insert\(table, forServer\(table, full\)\)/)
    expect(block('insertMany')).toMatch(/backend\.insertMany\(table, full\.map\(\(r\) => forServer\(table, r\)\)\)/)
  })
  it('data.tsx: removeWithUndo() restores the ORIGINAL row (its created_at included), not through forServer()', () => {
    const undo = block('removeWithUndo')
    expect(undo).toMatch(/const restored = await backend\.insert\(table, row as any\)/)
    expect(undo).toMatch(/const rr = await backend\.insert\(c\.table, r\)/)
    expect(undo).not.toMatch(/forServer/)
  })
  it('data.tsx: no other path inserts rows without forServer() except undo and the activity log', () => {
    const calls = [...dataSrc.matchAll(/backend\.(insert|insertMany)\(([^)]*\)?)/g)].map((m) => m[0])
    expect(calls).toEqual([
      'backend.insert(table, forServer(table, full)',
      'backend.insertMany(table, full.map((r)',
      "backend.insert('activity_log', { actor_id: user.id, verb, entity_type, summary, entity_id, scope } as any)",
      'backend.insert(table, row as any)',
      'backend.insert(c.table, r)',
    ])
  })
})
