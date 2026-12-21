import { useCallback } from 'react'
import { useData } from './data'
import { useCelebrate } from './celebrate'
import { useConfirm, fireConfetti } from '../components/ui'
import { play } from '../lib/sound'
import { useToast } from './toast'
import { allCardStates, boardObjectives } from '../lib/bingo'
import type { Objective, Status } from '../lib/types'

/** Shared objective actions used by every view, so both views stay in sync. */
export function useObjectiveActions() {
  const { db, user, update, log, removeWithUndo, insert } = useData()
  const celebrate = useCelebrate()
  const confirm = useConfirm()
  const toast = useToast()

  const scopeOf = useCallback((o: Objective) => db.boards.find((b) => b.id === o.board_id)?.theme ?? null, [db.boards])

  const setStatus = useCallback(
    async (o: Objective, status: Status) => {
      if (status === o.status) return
      const completing = status === 'completed'
      const before = completing ? allCardStates(db) : null
      const patch: Partial<Objective> = completing
        ? { status, completed_by: user?.id ?? null, completed_at: new Date().toISOString() }
        : { status, completed_by: null, completed_at: null }
      update('objectives', o.id, patch)
      if (completing) log('completed', 'objective', `completed “${o.title}”`, o.id, scopeOf(o))
      // a goal that grew from a dream: offer to mark the dream as lived (never automatic)
      const dream = completing && o.dream_id ? db.dream_jar_items.find((d) => d.id === o.dream_id) : null
      if (dream && (dream.status ?? 'saved') !== 'completed') {
        setTimeout(
          () =>
            toast.show(`“${dream.title}” came from the Dream Jar.`, {
              action: {
                label: 'Mark dream as lived',
                run: () => update('dream_jar_items', dream.id, { status: 'completed', completed_at: new Date().toISOString(), completed_by: user?.id ?? null }),
              },
              ms: 10000,
            }),
          1200,
        )
      }
      else if (o.status === 'completed') log('reopened', 'objective', `reopened “${o.title}”`, o.id, scopeOf(o))
      else log('status', 'objective', `moved “${o.title}” to ${status.replace('_', ' ')}`, o.id, scopeOf(o))

      if (completing && before) {
        const after = allCardStates(db, new Map([[o.id, { ...o, status }]]))
        const anyBingoBefore = before.some((c) => c.lines.length > 0)
        let shown = false
        for (let i = 0; i < before.length && !shown; i++) {
          const b = before[i]
          const a = after[i]
          if (!b.cells.some((c) => c?.id === o.id)) continue
          const theme = db.boards.find((x) => x.id === b.card.board_id)?.theme
          if (a.full && !b.full) {
            celebrate({ eyebrow: `Full house · ${b.card.title}`, title: 'Every square, done.', message: 'A whole bingo card of 2027 dreams made real. Take a moment for this one.', art: 'house', theme })
            shown = true
          } else if (a.lines.length > b.lines.length) {
            celebrate({
              eyebrow: anyBingoBefore ? `Bingo · ${b.card.title}` : 'First bingo',
              title: anyBingoBefore ? 'Another line complete!' : 'Your first bingo!',
              message: `${a.lines.length} line${a.lines.length > 1 ? 's' : ''} complete on ${b.card.title}.`,
              art: 'line',
              theme,
            })
            shown = true
          } else if (a.half && !b.half) {
            celebrate({ eyebrow: `Half way there · ${b.card.title}`, title: 'Half the card, done.', message: 'The second half always goes faster.', art: 'half', theme })
            shown = true
          }
        }
        if (!shown) {
          play('complete')
          fireConfetti()
        }
      }
    },
    [db, user, update, log, celebrate, scopeOf, toast],
  )

  const toggleComplete = useCallback((o: Objective) => setStatus(o, o.status === 'completed' ? 'in_progress' : 'completed'), [setStatus])

  const deleteObjective = useCallback(
    async (o: Objective) => {
      const ok = await confirm({ title: `Delete “${o.title}”?`, body: 'Its photos and notes will be removed too. You can undo for a few seconds.', confirm: 'Delete', danger: true })
      if (!ok) return false
      const imgs = db.objective_images.filter((im) => im.objective_id === o.id)
      // everything that disappears with the goal comes back with Undo
      const steps = (db.goal_milestones ?? []).filter((m) => m.objective_id === o.id)
      const history = (db.goal_progress_entries ?? []).filter((e) => e.objective_id === o.id)
      const cardItems = db.bingo_card_items.filter((i) => i.objective_id === o.id)
      await removeWithUndo('objectives', o, {
        label: 'Goal',
        children: [
          { table: 'objective_images', rows: imgs },
          { table: 'goal_milestones', rows: steps },
          { table: 'goal_progress_entries', rows: history },
          { table: 'bingo_card_items', rows: cardItems },
        ],
        files: imgs.map((i) => i.path),
      })
      log('deleted', 'objective', `removed “${o.title}”`, null, scopeOf(o))
      return true
    },
    [confirm, db, removeWithUndo, log, scopeOf],
  )

  const createObjective = useCallback(
    async (boardId: string, fields: Partial<Objective>) => {
      const last = boardObjectives(db, boardId).at(-1)
      if (fields.status === 'completed') fields = { completed_by: user?.id ?? null, completed_at: new Date().toISOString(), ...fields }
      const row = await insert('objectives', { board_id: boardId, status: 'dreaming', position: (last?.position ?? 0) + 1, ...fields })
      if (row) log('added', 'objective', `added a new goal: “${row.title}”`, row.id, db.boards.find((b) => b.id === boardId)?.theme)
      return row
    },
    [db, insert, log, user],
  )

  const toggleFeatured = useCallback(
    (o: Objective) => {
      update('objectives', o.id, { featured: !o.featured })
      if (!o.featured) log('featured', 'objective', `pinned “${o.title}” to the top`, o.id, scopeOf(o))
    },
    [update, log, scopeOf],
  )

  return { setStatus, toggleComplete, deleteObjective, createObjective, toggleFeatured }
}
