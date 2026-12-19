import type { BingoCard, DB, Objective } from './types'

export function boardObjectives(db: DB, boardId: string) {
  return db.objectives.filter((o) => o.board_id === boardId).sort((a, b) => a.position - b.position)
}

export function allLines(n: number): number[][] {
  const lines: number[][] = []
  for (let r = 0; r < n; r++) lines.push(Array.from({ length: n }, (_, c) => r * n + c))
  for (let c = 0; c < n; c++) lines.push(Array.from({ length: n }, (_, r) => r * n + c))
  lines.push(Array.from({ length: n }, (_, i) => i * n + i))
  lines.push(Array.from({ length: n }, (_, i) => i * n + (n - 1 - i)))
  return lines
}

export const centerSlot = (n: number) => (n === 5 ? 12 : -1)
export const hasFreeCenter = (card: Pick<BingoCard, 'grid_size' | 'free_center'>) => card.grid_size === 5 && card.free_center

export interface CardState {
  card: BingoCard
  n: number
  cells: (Objective | null)[] // by slot
  free: number // slot index of the free centre, or -1
  done: boolean[]
  lines: number[][]
  doneCount: number
  total: number // playable squares
  filled: number // squares that hold a goal
  half: boolean
  full: boolean
}

/** Goals on the card, by slot. Items whose slot no longer fits the grid are ignored (shown as unassigned). */
export function cardState(db: DB, card: BingoCard, override?: Map<string, Objective>): CardState {
  const n = card.grid_size
  const free = hasFreeCenter(card) ? centerSlot(n) : -1
  const cells: (Objective | null)[] = Array.from({ length: n * n }, () => null)
  for (const it of db.bingo_card_items) {
    if (it.card_id !== card.id || it.slot >= n * n || it.slot === free) continue
    const o = override?.get(it.objective_id) ?? db.objectives.find((x) => x.id === it.objective_id)
    if (o && !cells[it.slot]) cells[it.slot] = o
  }
  const done = cells.map((c, i) => i === free || c?.status === 'completed')
  const lines = allLines(n).filter((l) => l.every((i) => done[i]))
  const total = n * n - (free >= 0 ? 1 : 0)
  const doneCount = done.filter((d, i) => d && i !== free).length
  const filled = cells.filter(Boolean).length
  return { card, n, cells, free, done, lines, doneCount, total, filled, half: filled === total && doneCount >= Math.ceil(total / 2), full: filled === total && doneCount === total }
}

export const boardCards = (db: DB, boardId: string) => db.bingo_cards.filter((c) => c.board_id === boardId).sort((a, b) => a.position - b.position)

export function allCardStates(db: DB, override?: Map<string, Objective>) {
  return db.bingo_cards.map((c) => cardState(db, c, override))
}

/** Free slots in reading order (skips the free centre) */
export function emptySlots(state: CardState) {
  return state.cells.map((c, i) => (!c && i !== state.free ? i : -1)).filter((i) => i >= 0)
}
