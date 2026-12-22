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
  // added by migration 006 (may be missing on older databases)
  appearance?: 'light' | 'dark' | null
  sound_enabled?: boolean
  sound_volume?: number
  spotify_name?: string | null
  spotify_connected_at?: string | null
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
  // --- migration 008 (absent on databases that haven't run it yet) ---
  /** how progress is measured; missing = 'simple' */
  progress_type?: ProgressType
  target_value?: number | null
  current_value?: number | null
  unit?: string | null
  /** the dream this goal grew from */
  dream_id?: string | null
}

export type ProgressType = 'simple' | 'numeric' | 'milestones'

export interface GoalMilestone extends Base {
  objective_id: string
  title: string
  done: boolean
  done_at: string | null
  done_by: string | null
  position: number
  created_by: string | null
}

export interface GoalProgressEntry extends Base {
  objective_id: string
  /** change applied (+3, -1…) */
  delta: number
  /** the goal's current value right after this entry */
  value_after: number
  note: string | null
  logged_at: string
  created_by: string | null
}

// ---------------------------------------------------------------- Phase 3 (migration 009)
export type EventOwner = Theme
export interface CalendarCategory extends Base {
  name: string
  color: string
  icon: string | null
  position: number
  hidden: boolean
  created_by: string | null
}
export interface CalendarEvent extends Base {
  title: string
  description: string | null
  notes: string | null
  all_day: boolean
  starts_at: string | null
  ends_at: string | null
  start_date: string | null
  end_date: string | null
  timezone: string
  owner: EventOwner
  is_private: boolean
  category_id: string | null
  location_text: string | null
  url: string | null
  color: string | null
  rrule: string | null
  split_from_id: string | null
  reminder_minutes: number | null
  created_by: string | null
  updated_by: string | null
}
export interface CalendarEventException extends Base {
  event_id: string
  occurrence_key: string
  cancelled: boolean
  title: string | null
  description: string | null
  notes: string | null
  location_text: string | null
  starts_at: string | null
  ends_at: string | null
  start_date: string | null
  end_date: string | null
  created_by: string | null
  updated_by: string | null
}
export interface CalendarEventPlace extends Base {
  event_id: string
  place_id: string | null
  position: number
  label: string
  address: string | null
}
export type PlaceStatus = 'want_to_go' | 'visited' | 'favourite' | 'not_interested'
export interface MapPlaceCategory extends Base {
  name: string
  color: string
  icon: string | null
  position: number
  hidden: boolean
  created_by: string | null
}
export interface MapPlace extends Base {
  name: string
  lat: number
  lng: number
  original_lat: number | null
  original_lng: number | null
  source: 'search' | 'manual'
  source_ref: string | null
  address: string | null
  city: string | null
  country: string | null
  country_code: string | null
  category_id: string | null
  status: PlaceStatus
  description: string | null
  notes: string | null
  photo_path: string | null
  website: string | null
  price_level: number | null
  duration_minutes: number | null
  rating: number | null
  created_by: string | null
  updated_by: string | null
}
export interface MapPlaceVisit extends Base {
  place_id: string
  visited_on: string
  notes: string | null
  rating: number | null
  event_id: string | null
  created_by: string | null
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
  // --- migration 008 ---
  proud?: string | null
  struggled?: string | null
  learned?: string | null
  favourite_memory?: string | null
  habits?: string | null
  important_dates?: string | null
  focus_goal_ids?: string[]
  closed_at?: string | null
}

export interface Memory extends Base {
  /** null = a text-only memory (migration 008) */
  path: string | null
  width: number | null
  height: number | null
  caption: string | null
  memory_date: string
  tags: string[]
  scope: Theme
  in_wrapped: boolean
  created_by: string | null
  // --- migration 008 ---
  title?: string | null
  favorite?: boolean
  objective_id?: string | null
  dream_id?: string | null
  // --- migration 012 ---
  experience_id?: string | null
}

export interface BucketItem extends Base {
  title: string
  /** the experience's description */
  notes: string | null
  done: boolean
  done_at: string | null
  done_by: string | null
  position: number
  created_by: string | null
  // --- migration 012: the Bucket List is "Our Experiences" (all optional, empty on old rows) ---
  status?: ExperienceStatus | null
  category_id?: string | null
  priority?: 'low' | 'medium' | 'high' | null
  owner?: Theme
  cover_path?: string | null
  target_date?: string | null
  estimated_budget?: number | null
  actual_cost?: number | null
  currency?: string | null
  location?: string | null
  place_id?: string | null
  event_id?: string | null
  dream_id?: string | null
  objective_id?: string | null
  fin_goal_id?: string | null
  outcome_notes?: string | null
  completed_on?: string | null
  archived_at?: string | null
  updated_by?: string | null
}
export type ExperienceStatus = 'idea' | 'planned' | 'booked' | 'in_progress' | 'completed' | 'cancelled' | 'postponed'

export interface DreamItem extends Base {
  title: string
  description: string | null
  image_path: string | null
  category: string | null
  picked_at: string | null
  created_by: string | null
  // --- migration 008 ---
  status?: DreamStatus
  scope?: Theme
  target_date?: string | null
  completed_at?: string | null
  completed_by?: string | null
}
export type DreamStatus = 'saved' | 'planned' | 'completed'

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

export type MusicKind = 'track' | 'album' | 'playlist' | 'artist' | 'other'
export interface MusicTrack extends Base {
  kind: MusicKind
  title: string
  artist: string | null
  album: string | null
  artwork_url: string | null
  artwork_path: string | null
  spotify_url: string | null
  spotify_id: string | null
  spotify_uri: string | null
  duration_ms: number | null
  release_date: string | null
  source: 'spotify' | 'link' | 'manual'
  created_by: string | null
}
export interface MusicCollection extends Base {
  title: string
  description: string | null
  color: string | null
  position: number
  spotify_playlist_id: string | null
  spotify_playlist_url: string | null
  spotify_synced_at: string | null
  spotify_synced_by: string | null
  created_by: string | null
}
export interface PlaylistItem extends Base {
  collection_id: string
  track_id: string
  note: string | null
  favourite: boolean
  position: number
  added_by: string | null
}
export interface SongOfMonth extends Base {
  month: string
  scope: Theme
  track_id: string
  note: string | null
  selected_by: string | null
  selected_at: string
}
export interface AlbumOfMonth extends Base {
  month: string
  scope: PersonTheme
  track_id: string
  rating: number | null
  review: string | null
  favourite_track: string | null
  selected_by: string | null
  selected_at: string
}
export interface MusicMemory extends Base {
  track_id: string
  title: string
  story: string | null
  memory_date: string | null
  memory_id: string | null
  added_by: string | null
}
export interface MusicDiaryEntry extends Base {
  entry_date: string
  scope: Theme
  prompt: string | null
  body: string
  track_id: string | null
  created_by: string | null
  updated_by: string | null
}

// ---------------------------------------------------------------- Our Kitchen (migration 010)
export interface KitchenCategory extends Base {
  kind: 'recipe' | 'shop'
  name: string
  color: string
  icon: string | null
  position: number
  hidden: boolean
  created_by: string | null
}
export interface Ingredient extends Base {
  name: string
  name_key: string
  aliases: string[]
  default_unit: string | null
  shop_category_id: string | null
  grams_per_unit: number | null
  grams_per_ml: number | null
  price: number | null
  price_quantity: number | null
  price_unit: string | null
  price_updated_at: string | null
  nutrition: Record<string, number> | null
  low_stock: number | null
  low_stock_unit: string | null
  notes: string | null
  archived: boolean
  created_by: string | null
}
export interface RecipeStep { text: string; timer_minutes?: number | null }
export interface Recipe extends Base {
  title: string
  description: string | null
  cover_path: string | null
  photo_paths: string[]
  category_ids: string[]
  tags: string[]
  cuisine: string | null
  prep_minutes: number | null
  cook_minutes: number | null
  total_minutes: number | null
  difficulty: 'easy' | 'medium' | 'hard' | null
  servings: number
  steps: RecipeStep[]
  tips: string | null
  nutrition: Record<string, number> | null
  source_url: string | null
  favourite_by: string[]
  archived_at: string | null
  version: number
  created_by: string | null
  updated_by: string | null
}
export interface RecipeIngredient extends Base {
  recipe_id: string
  position: number
  section: string | null
  ingredient_id: string | null
  name: string
  raw_text: string | null
  quantity: number | null
  quantity_max: number | null
  unit: string | null
  note: string | null
  optional: boolean
  to_taste: boolean
}
export interface SnapshotLine {
  ingredient_id: string | null
  name: string
  quantity: number | null
  quantity_max?: number | null
  unit: string | null
  note?: string | null
  optional?: boolean
  to_taste?: boolean
  section?: string | null
}
export interface MealSnapshot {
  recipe_id: string
  title: string
  servings: number
  version: number
  cover_path: string | null
  prep_minutes: number | null
  ingredients: SnapshotLine[]
}
export type MealKind = 'recipe' | 'custom' | 'eat_out' | 'undecided'
export type MealStatus = 'planned' | 'prepared' | 'skipped' | 'changed'
export interface PlannedMeal extends Base {
  meal_date: string
  slot: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  position: number
  kind: MealKind
  recipe_id: string | null
  title: string | null
  servings: number
  status: MealStatus
  notes: string | null
  snapshot: MealSnapshot | null
  place_id: string | null
  calendar_event_id: string | null
  deducted_at: string | null
  deducted_by: string | null
  created_by: string | null
  updated_by: string | null
}
export interface ShoppingList extends Base {
  name: string
  period_start: string | null
  period_end: string | null
  status: 'active' | 'completed'
  completed_at: string | null
  total_cost: number | null
  notes: string | null
  created_by: string | null
  updated_by: string | null
}
export interface ShoppingCalc {
  need: number | null
  have: number
  unit: string | null
  comparable: boolean
  sources: { meal_id: string; date: string; slot: string; title: string; servings: number; quantity: number | null; unit: string | null }[]
  pantry: { pantry_item_id: string; quantity: number; unit: string | null }[]
  /** what generation last suggested (to tell when a hand edit differs) */
  suggested: number | null
}
export interface ShoppingItem extends Base {
  list_id: string
  ingredient_id: string | null
  name: string
  quantity: number | null
  unit: string | null
  category_id: string | null
  source: 'manual' | 'recipes'
  gen_key: string | null
  calc: ShoppingCalc | null
  manual_edit: boolean
  purchased: boolean
  purchased_at: string | null
  purchased_by: string | null
  price: number | null
  note: string | null
  pantry_item_id: string | null
  position: number
  created_by: string | null
}
export type PantryLocation = 'fridge' | 'freezer' | 'cupboard' | 'other'
export interface PantryItem extends Base {
  ingredient_id: string | null
  name: string
  quantity: number
  unit: string | null
  category_id: string | null
  location: PantryLocation
  expires_on: string | null
  finished_at: string | null
  notes: string | null
  created_by: string | null
  updated_by: string | null
}
export interface PantryMovement extends Base {
  pantry_item_id: string | null
  ingredient_id: string | null
  name: string
  change: number
  unit: string | null
  reason: 'purchase' | 'meal' | 'manual' | 'finished'
  meal_id: string | null
  shopping_item_id: string | null
  created_by: string | null
}

// ---------------------------------------------------------------- Our Finances (migration 011)
type Vis = 'personal' | 'shared'
interface Owned extends Base { visibility: Vis; owner_id: string | null; created_by: string | null; updated_by: string | null }
export interface FinAccount extends Owned {
  name: string
  kind: 'cash' | 'current' | 'savings' | 'shared' | 'credit_card' | 'other'
  currency: string
  initial_balance: number
  opening_date: string | null
  institution: string | null
  notes: string | null
  color: string | null
  position: number
  archived: boolean
}
export interface FinCategory extends Owned {
  kind: 'income' | 'expense'
  name: string
  parent_id: string | null
  color: string
  icon: string | null
  position: number
  archived: boolean
}
export type FinKind = 'income' | 'expense' | 'transfer' | 'refund' | 'adjustment' | 'settlement'
export interface FinTransaction extends Owned {
  kind: FinKind
  direction: 'in' | 'out'
  title: string
  amount: number
  currency: string
  date: string
  account_id: string
  category_id: string | null
  notes: string | null
  receipt_path: string | null
  original_amount: number | null
  original_currency: string | null
  fx_rate: number | null
  fx_base: string | null
  fx_date: string | null
  fx_source: 'frankfurter' | 'manual' | null
  transfer_id: string | null
  counterparty_label: string | null
  refund_of: string | null
  budget_id: string | null
  goal_id: string | null
  recurring_id: string | null
  occurrence_date: string | null
  shopping_list_id: string | null
  place_id: string | null
  event_id: string | null
  import_id: string | null
  /** migration 012 */
  experience_id?: string | null
}
export interface FinBudget extends Owned {
  name: string
  amount: number
  currency: string
  period: 'week' | 'month' | 'year' | 'custom'
  start_date: string
  end_date: string | null
  category_ids: string[]
  thresholds: number[]
  description: string | null
  archived: boolean
}
export interface FinBudgetAmount extends Base { budget_id: string; effective_from: string; amount: number; created_by: string | null }
export interface FinGoal extends Owned {
  name: string
  description: string | null
  target_amount: number
  currency: string
  target_date: string | null
  category: string | null
  cover_path: string | null
  priority: 1 | 2 | 3
  status: 'active' | 'completed' | 'paused' | 'cancelled'
  account_id: string | null
  objective_id: string | null
}
export interface FinGoalEntry extends Base { goal_id: string; kind: 'contribution' | 'withdrawal'; amount: number; date: string; notes: string | null; transaction_id: string | null; created_by: string | null }
export interface FinRecurring extends Owned {
  name: string
  kind: 'income' | 'expense'
  amount: number
  currency: string
  category_id: string | null
  account_id: string | null
  frequency: 'weekly' | 'fortnightly' | 'monthly' | 'bimonthly' | 'quarterly' | 'yearly' | 'custom'
  custom_every: number | null
  custom_unit: 'day' | 'week' | 'month' | 'year' | null
  start_date: string
  end_date: string | null
  status: 'active' | 'paused' | 'cancelled'
  is_subscription: boolean
  notes: string | null
  calendar_event_id: string | null
}
export interface FinImport extends Owned { account_id: string | null; file_name: string | null; row_count: number; imported_count: number; rejected_count: number; mapping: Record<string, unknown> | null }
export interface FinSplit extends Base {
  title: string
  date: string
  total: number
  currency: string
  category_id: string | null
  paid_by: string
  other_user: string
  payer_share: number
  other_share: number
  method: 'equal' | 'percent' | 'amount'
  payer_percent: number | null
  transaction_id: string | null
  notes: string | null
  created_by: string | null
  updated_by: string | null
}
export interface FinSettlement extends Base { from_user: string; to_user: string; amount: number; currency: string; date: string; notes: string | null; from_tx: string | null; to_tx: string | null; created_by: string | null; updated_by: string | null }
export interface FinScenario extends Owned { name: string; params: Record<string, unknown>; notes: string | null }
export interface FinFxRate extends Base { date: string; base: string; quote: string; rate: number; source: 'frankfurter' | 'manual'; created_by: string | null }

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
  music_tracks: MusicTrack
  music_collections: MusicCollection
  playlist_items: PlaylistItem
  songs_of_the_month: SongOfMonth
  albums_of_the_month: AlbumOfMonth
  music_memories: MusicMemory
  music_diary_entries: MusicDiaryEntry
  goal_milestones: GoalMilestone
  goal_progress_entries: GoalProgressEntry
  calendar_categories: CalendarCategory
  calendar_events: CalendarEvent
  calendar_event_exceptions: CalendarEventException
  calendar_event_places: CalendarEventPlace
  map_place_categories: MapPlaceCategory
  map_places: MapPlace
  map_place_visits: MapPlaceVisit
  kitchen_categories: KitchenCategory
  ingredients: Ingredient
  recipes: Recipe
  recipe_ingredients: RecipeIngredient
  planned_meals: PlannedMeal
  shopping_lists: ShoppingList
  pantry_items: PantryItem
  shopping_items: ShoppingItem
  pantry_movements: PantryMovement
  fin_accounts: FinAccount
  fin_categories: FinCategory
  fin_budgets: FinBudget
  fin_budget_amounts: FinBudgetAmount
  fin_goals: FinGoal
  fin_goal_entries: FinGoalEntry
  fin_recurring: FinRecurring
  fin_imports: FinImport
  fin_transactions: FinTransaction
  fin_splits: FinSplit
  fin_settlements: FinSettlement
  fin_scenarios: FinScenario
  fin_fx_rates: FinFxRate
  experience_categories: ExperienceCategory
  rewards: Reward
  reward_redemptions: RewardRedemption
  future_letters: FutureLetter
  future_letter_details: FutureLetterDetails
  future_letter_parts: FutureLetterPart
  future_letter_files: FutureLetterFile
  future_letter_marks: FutureLetterMark
}
// ---------------------------------------------------------------- Our Future (migration 012)
export interface ExperienceCategory extends Base {
  name: string
  color: string
  icon: string | null
  position: number
  is_default: boolean
  created_by: string | null
}
export type RewardCondition = 'manual' | 'objective' | 'milestone' | 'experience' | 'badge'
export interface Reward extends Base {
  name: string
  description: string | null
  image_path: string | null
  category: string | null
  owner: Theme
  estimated_cost: number | null
  currency: string | null
  effort: 'small' | 'medium' | 'big' | null
  condition_kind: RewardCondition
  objective_id: string | null
  milestone_id: string | null
  experience_id: string | null
  badge_key: string | null
  unlocked_at: string | null
  unlocked_by: string | null
  repeatable: boolean
  archived_at: string | null
  notes: string | null
  position: number
  created_by: string | null
  updated_by: string | null
}
export interface RewardRedemption extends Base {
  reward_id: string
  redeemed_by: string | null
  redeemed_on: string
  notes: string | null
  transaction_id: string | null
  client_key: string | null
}
export type LetterKind = 'personal' | 'to_partner' | 'shared'
export type LetterOccasion = 'end_2027' | 'birthday' | 'anniversary' | 'milestone' | 'date'
/** The envelope: no title, no text (those are only returned when the database allows it). */
export interface FutureLetter extends Base {
  kind: LetterKind
  author_id: string
  recipient_id: string | null
  status: 'draft' | 'sealed'
  unlock_date: string
  unlock_tz: string
  /** worked out by the database: 00:00 of unlock_date in unlock_tz */
  unlock_at: string
  occasion: LetterOccasion
  occasion_label: string | null
  ready_by: string[]
  sealed_at: string | null
  sealed_by: string | null
}
export interface FutureLetterDetails extends Base {
  letter_id: string
  title: string
  tags: string[]
  cover_path: string | null
  objective_id: string | null
  dream_id: string | null
  experience_id: string | null
  updated_by: string | null
}
export interface FutureLetterPart extends Base {
  letter_id: string
  writer_id: string
  body: string
}
export interface FutureLetterFile extends Base {
  letter_id: string
  path: string
  name: string | null
  mime: string | null
  size: number | null
  added_by: string | null
}
export interface FutureLetterMark extends Base {
  letter_id: string
  user_id: string
  opened_at: string | null
  archived_at: string | null
}

export type TableName = keyof Tables
export const TABLES: TableName[] = [
  'profiles', 'boards', 'categories', 'objectives', 'objective_images', 'timeline_events',
  'monthly_reflections', 'memories', 'bucket_list_items', 'dream_jar_items', 'achievements',
  'quotes', 'activity_log', 'bingo_cards', 'bingo_card_items', 'sticky_notes', 'app_settings', 'home_inspiration',
  'home_items', 'shared_experiences', 'experience_logs', 'relationship_milestones',
  'music_tracks', 'music_collections', 'playlist_items', 'songs_of_the_month', 'albums_of_the_month', 'music_memories', 'music_diary_entries',
  'goal_milestones', 'goal_progress_entries',
  'calendar_categories', 'calendar_events', 'calendar_event_exceptions', 'calendar_event_places',
  'map_place_categories', 'map_places', 'map_place_visits',
  'kitchen_categories', 'ingredients', 'recipes', 'recipe_ingredients', 'planned_meals',
  'shopping_lists', 'pantry_items', 'shopping_items', 'pantry_movements',
  'fin_accounts', 'fin_categories', 'fin_budgets', 'fin_budget_amounts', 'fin_goals', 'fin_goal_entries', 'fin_recurring',
  'fin_imports', 'fin_transactions', 'fin_splits', 'fin_settlements', 'fin_scenarios', 'fin_fx_rates',
  'experience_categories', 'rewards', 'reward_redemptions',
  'future_letters', 'future_letter_details', 'future_letter_parts', 'future_letter_files', 'future_letter_marks',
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
  on_hold: 'Paused',
}
export const STATUSES: Status[] = ['dreaming', 'planned', 'in_progress', 'completed', 'on_hold']
export const PRIORITY_LABEL: Record<Priority, string> = { low: 'Low', medium: 'Medium', high: 'High' }
