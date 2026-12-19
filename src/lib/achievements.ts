import type { DB } from './types'
import { allCardStates } from './bingo'

export interface BadgeDef {
  key: string
  title: string
  description: string
  art: 'star' | 'line' | 'half' | 'five' | 'heart' | 'calendar' | 'sun' | 'house' | 'camera' | 'ten' | 'jar' | 'compass'
  check: (db: DB) => boolean
  hint: string
}

const completed = (db: DB) => db.objectives.filter((o) => o.status === 'completed')
const bingos = (db: DB) => allCardStates(db)
const today = () => new Date().toISOString().slice(0, 10)

export const BADGES: BadgeDef[] = [
  { key: 'first_goal', title: 'First Goal Completed', art: 'star', description: 'The very first tick of 2027.', hint: 'Complete any objective', check: (db) => completed(db).length >= 1 },
  { key: 'first_bingo', title: 'First Bingo', art: 'line', description: 'A full row, column or diagonal.', hint: 'Complete a line on any bingo card', check: (db) => bingos(db).some((s) => s.lines.length > 0) },
  { key: 'half_way', title: 'Half Way There', art: 'half', description: 'Half a bingo card complete.', hint: 'Complete half the squares on one card', check: (db) => bingos(db).some((s) => s.half) },
  { key: 'five_goals', title: 'Five Goals Completed', art: 'five', description: 'Five dreams made real.', hint: 'Complete 5 objectives', check: (db) => completed(db).length >= 5 },
  { key: 'first_shared', title: 'First Shared Goal', art: 'heart', description: 'Something you did together.', hint: 'Complete a goal on Our Vision', check: (db) => { const s = db.boards.find((b) => b.theme === 'shared'); return !!s && completed(db).some((o) => o.board_id === s.id) } },
  { key: 'ten_goals', title: 'Double Digits', art: 'ten', description: 'Ten objectives completed.', hint: 'Complete 10 objectives', check: (db) => completed(db).length >= 10 },
  { key: 'full_house', title: 'Full House', art: 'house', description: 'An entire bingo card, done.', hint: 'Complete every square on a card', check: (db) => bingos(db).some((s) => s.full) },
  { key: 'first_month', title: 'First Month Completed', art: 'calendar', description: 'January 2027 lived and reflected on.', hint: 'Write a monthly reset once January 2027 is over', check: (db) => today() >= '2027-02-01' && db.monthly_reflections.length > 0 },
  { key: 'half_year', title: 'Half Year Milestone', art: 'sun', description: 'Six months into 2027 together.', hint: 'Unlocks on 1 July 2027', check: () => today() >= '2027-07-01' },
  { key: 'memory_maker', title: '2027 Memory Maker', art: 'camera', description: 'Ten memories on the wall.', hint: 'Add 10 memories', check: (db) => db.memories.length >= 10 },
  { key: 'dream_collector', title: 'Dream Collector', art: 'jar', description: 'Five dreams in the jar.', hint: 'Put 5 dreams in the dream jar', check: (db) => db.dream_jar_items.length >= 5 },
  { key: 'explorer', title: 'Bucket List Explorer', art: 'compass', description: 'Three bucket-list adventures done.', hint: 'Tick off 3 bucket-list items', check: (db) => db.bucket_list_items.filter((b) => b.done).length >= 3 },
]

export const badgeByKey = (k: string) => BADGES.find((b) => b.key === k)
