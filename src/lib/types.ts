export type Theme = 'blue' | 'green' | 'shared'
export type PersonTheme = 'blue' | 'green'
export type Status = 'dreaming' | 'planned' | 'in_progress' | 'completed' | 'on_hold'
export type Priority = 'low' | 'medium' | 'high'

interface Base {
  id: string
  created_at: string
  updated_at: string
}

export interface Profile extends Base {
  email: string
  display_name: string
  theme: PersonTheme
}

export interface Board extends Base {
  theme: Theme
  title: string
  tagline: string | null
  cover_path: string | null
  grid_size: 3 | 4 | 5
}

export interface Category extends Base {
  board_id: string
  name: string
  position: number
  created_by: string | null
}

export interface Objective extends Base {
  board_id: string
  title: string
  description: string | null
  notes: string | null
  category_id: string | null
  status: Status
  priority: Priority | null
  target_date: string | null
  sticker: string | null
  featured: boolean
  position: number
  created_by: string | null
  updated_by: string | null
  completed_by: string | null
  completed_at: string | null
}

export interface ObjectiveImage extends Base {
  objective_id: string
  path: string
  width: number | null
  height: number | null
  caption: string | null
  note: string | null
  position: number
  created_by: string | null
}

export interface TimelineEvent extends Base {
  title: string
  event_date: string
  kind: 'milestone' | 'date' | 'achievement'
  status: 'expected' | 'completed'
  scope: Theme
  notes: string | null
  image_paths: string[]
  created_by: string | null
  updated_by: string | null
}

export interface MonthlyReflection extends Base {
  month: string
  scope: Theme
  achieve: string | null
  excited: string | null
  focus: string | null
  accomplished: string | null
  improve: string | null
  updated_by: string | null
}

export interface Memory extends Base {
  path: string
  width: number | null
  height: number | null
  caption: string | null
  memory_date: string
  tags: string[]
  scope: Theme
  in_wrapped: boolean
  created_by: string | null
}

export interface BucketItem extends Base {
  title: string
  notes: string | null
  done: boolean
  done_at: string | null
  done_by: string | null
  position: number
  created_by: string | null
}

export interface DreamItem extends Base {
  title: string
  description: string | null
  image_path: string | null
  category: string | null
  picked_at: string | null
  created_by: string | null
}

export interface Achievement extends Base {
  key: string
  unlocked_by: string | null
  unlocked_at: string
}

export interface Quote extends Base {
  text: string
  author: string | null
  created_by: string | null
}

export interface Activity extends Base {
  actor_id: string | null
  verb: string
  entity_type: string
  entity_id: string | null
  summary: string
  scope: string | null
}

export interface BingoCard extends Base {
  board_id: string
  title: string
  grid_size: 3 | 4 | 5
  free_center: boolean
  center_label: string | null
  position: number
  created_by: string | null
}

export interface BingoCardItem extends Base {
  card_id: string
  objective_id: string
  slot: number
}

export type NoteColor = 'yellow' | 'blue' | 'green' | 'pink'
export interface StickyNote extends Base {
  board_id: string
  text: string
  color: NoteColor
  position: number
  created_by: string | null
}

export interface AppSetting extends Base {
  key: string
  value: any
  updated_by: string | null
}

export interface HomeInspiration extends Base {
  room: string
  path: string
  width: number | null
  height: number | null
  caption: string | null
  note: string | null
  position: number
  created_by: string | null
}

export type HomeCategory = 'furniture' | 'appliances' | 'decoration' | 'kitchen' | 'other'
export type HomeStatus = 'wishlist' | 'planning' | 'purchased'
export interface HomeItem extends Base {
  name: string
  description: string | null
  image_path: string | null
  category: HomeCategory
  estimated_price: number | null
  actual_price: number | null
  priority: Priority | null
  status: HomeStatus
  purchased_at: string | null
  position: number
  created_by: string | null
  updated_by: string | null
}

export interface SharedExperience extends Base {
  title: string
  description: string | null
  recurring: boolean
  done: boolean
  done_at: string | null
  done_by: string | null
  position: number
  created_by: string | null
}

export interface ExperienceLog extends Base {
  experience_id: string
  month: string
  note: string | null
  done_by: string | null
}

export interface RelationshipMilestone extends Base {
  title: string
  milestone_date: string
  message: string | null
  notes: string | null
  image_paths: string[]
  memory_ids: string[]
  created_by: string | null
  updated_by: string | null
}

export interface Tables {
  profiles: Profile
  boards: Board
  categories: Category
  objectives: Objective
  objective_images: ObjectiveImage
  timeline_events: TimelineEvent
  monthly_reflections: MonthlyReflection
  memories: Memory
  bucket_list_items: BucketItem
  dream_jar_items: DreamItem
  achievements: Achievement
  quotes: Quote
  activity_log: Activity
  bingo_cards: BingoCard
  bingo_card_items: BingoCardItem
  sticky_notes: StickyNote
  app_settings: AppSetting
  home_inspiration: HomeInspiration
  home_items: HomeItem
  shared_experiences: SharedExperience
  experience_logs: ExperienceLog
  relationship_milestones: RelationshipMilestone
}
export type TableName = keyof Tables
export const TABLES: TableName[] = [
  'profiles', 'boards', 'categories', 'objectives', 'objective_images', 'timeline_events',
  'monthly_reflections', 'memories', 'bucket_list_items', 'dream_jar_items', 'achievements',
  'quotes', 'activity_log', 'bingo_cards', 'bingo_card_items', 'sticky_notes', 'app_settings', 'home_inspiration',
  'home_items', 'shared_experiences', 'experience_logs', 'relationship_milestones',
]

export type DB = { [K in TableName]: Tables[K][] }

export interface SessionUser {
  id: string
  email: string
}

export const STATUS_LABEL: Record<Status, string> = {
  dreaming: 'Dreaming',
  planned: 'Planned',
  in_progress: 'In Progress',
  completed: 'Completed',
  on_hold: 'On Hold',
}
export const STATUSES: Status[] = ['dreaming', 'planned', 'in_progress', 'completed', 'on_hold']
export const PRIORITY_LABEL: Record<Priority, string> = { low: 'Low', medium: 'Medium', high: 'High' }
