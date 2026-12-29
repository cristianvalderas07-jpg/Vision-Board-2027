// What the backup knows about the database. Table names are read from the
// project's own migration files (bundled at build time), so a table added in
// a future migration is picked up automatically.

const MIGRATIONS = import.meta.glob('../../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** [file name, SQL text] in order, e.g. ['001_schema.sql', '…'] */
export const migrationFiles: [string, string][] = Object.entries(MIGRATIONS)
  .map(([p, sql]) => [p.split('/').pop()!, sql] as [string, string])
  .sort((a, b) => a[0].localeCompare(b[0]))

export const latestMigration = migrationFiles.length ? migrationFiles[migrationFiles.length - 1][0].slice(0, 3) : 'unknown'

/** Every `public.*` table created by the migrations, in order of first appearance. */
export function tablesFromMigrations(files = migrationFiles): string[] {
  return Object.keys(migrationOfTables(files))
}

/** table → the migration file that creates it, e.g. { music_tracks: '006_soundtrack_prefs.sql' } */
export function migrationOfTables(files = migrationFiles): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [file, sql] of files) {
    for (const m of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z0-9_]+)/gi)) {
      if (!(m[1] in out)) out[m[1]] = file
    }
  }
  return out
}

/** Tables that are never exported, and why. */
export const EXCLUDED: Record<string, string> = {
  spotify_connections:
    'Holds Spotify access and refresh tokens (secrets). Deliberately never exported; the browser has no permission to read it anyway. After a restore each person reconnects Spotify in Settings.',
  // 014 — devices registered for push notifications
  push_subscriptions:
    'Push-notification addresses and encryption keys of each person’s devices (device secrets). Deliberately never exported. They only work on the device that created them: after a restore each person allows notifications again on each device.',
}

/** Tables whose rows the signed-in app cannot see by design (RLS with no read policy). */
export const RESTRICTED: Record<string, string> = {
  allowed_members:
    'The sign-up allow-list (email, display_name, theme). Row Level Security gives the app no read access by design, so it cannot be exported. The backup can only PARTLY rebuild it, from profiles, into reconstruction/allowed_members.sql: it contains only people who already created an account. An e-mail that was allowed to register but never signed up cannot be recovered from any backup made by the app, and must be added by hand. The original list is not reproduced exactly.',
}

/**
 * Tables whose rows depend on WHO makes the backup (Row Level Security on purpose, migration 009).
 * Everything the signed-in person may see is exported; the other person's PRIVATE calendar events
 * are not, by design. Each person's own backup holds their own private events.
 */
export const PER_PERSON: Record<string, string> = {
  calendar_events:
    'Private calendar events are visible only to their owner, so this backup contains the private events of the person who made it, plus every shared and non-private event — not the other person’s private ones. For a copy of everything, each of you downloads a backup.',
  calendar_event_exceptions: 'Changes to single days of the other person’s PRIVATE repeating events are not included (same rule as calendar_events).',
  calendar_event_places: 'Place links of the other person’s PRIVATE events are not included (same rule as calendar_events).',
  // 011 — Our Finances: personal money is visible only to its owner, so it is backed up only by its owner
  fin_accounts: 'Personal accounts are visible only to their owner: this backup has yours and the shared ones, not the other person’s. Each of you downloads a backup for a copy of everything.',
  fin_categories: 'Personal categories of the other person are not included (shared and your own are).',
  fin_transactions: 'Personal movements are visible only to their owner: this backup has yours and every shared one, not the other person’s personal ones.',
  fin_budgets: 'The other person’s personal budgets are not included.',
  fin_budget_amounts: 'Amount history of the other person’s personal budgets is not included.',
  fin_goals: 'The other person’s personal savings goals are not included.',
  fin_goal_entries: 'Contributions to the other person’s personal goals are not included.',
  fin_recurring: 'The other person’s personal recurring payments are not included.',
  fin_imports: 'The other person’s import history is not included.',
  fin_scenarios: 'The other person’s personal What-If scenarios are not included.',
  // 012 — Future Letters: what a person may read depends on who they are AND on the database clock
  future_letters: 'Envelopes you can see: your own letters, shared ones, and sealed letters addressed to you. The other person’s personal letters and their unsealed drafts to you are not included.',
  future_letter_details: 'Titles, tags and links of a letter are included only if you could read the letter when this backup was made. SEALED LETTERS YOU CAN’T READ YET (your own personal ones, shared ones, and ones written to you) ARE NOT IN THIS BACKUP — only the database itself holds them.',
  future_letter_parts: 'The text of a letter is included only if you could read it when this backup was made (drafts you write, letters you wrote to the other person, letters already opened). Sealed letters you can’t read yet are NOT in this backup.',
  future_letter_files: 'Attachments of a letter follow the same rule as its text: sealed letters you can’t read yet are not included.',
  future_letter_marks: 'Each person’s own “opened / archived” marks only.',
  // 014 — notifications: each person sees only their own
  notifications: 'Only the notifications addressed to the person who made this backup (their inbox and read / unread state). The other person’s notifications are in their own backup.',
  notification_prefs: 'Only the notification settings of the person who made this backup. The other person’s settings are in their own backup.',
}

/** Tables that are never legitimately empty in a working installation. */
export const MUST_HAVE_ROWS = ['profiles', 'boards']

/** Foreign keys between app tables (from migrations 001–011), for the integrity report. */
export const RELATIONS: { table: string; column: string; parent: string; array?: boolean; enforced: boolean }[] = [
  { table: 'categories', column: 'board_id', parent: 'boards', enforced: true },
  { table: 'objectives', column: 'board_id', parent: 'boards', enforced: true },
  { table: 'objectives', column: 'category_id', parent: 'categories', enforced: true },
  { table: 'objective_images', column: 'objective_id', parent: 'objectives', enforced: true },
  { table: 'bingo_cards', column: 'board_id', parent: 'boards', enforced: true },
  { table: 'bingo_card_items', column: 'card_id', parent: 'bingo_cards', enforced: true },
  { table: 'bingo_card_items', column: 'objective_id', parent: 'objectives', enforced: true },
  { table: 'sticky_notes', column: 'board_id', parent: 'boards', enforced: true },
  { table: 'experience_logs', column: 'experience_id', parent: 'shared_experiences', enforced: true },
  { table: 'playlist_items', column: 'collection_id', parent: 'music_collections', enforced: true },
  { table: 'playlist_items', column: 'track_id', parent: 'music_tracks', enforced: true },
  { table: 'songs_of_the_month', column: 'track_id', parent: 'music_tracks', enforced: true },
  { table: 'albums_of_the_month', column: 'track_id', parent: 'music_tracks', enforced: true },
  { table: 'music_memories', column: 'track_id', parent: 'music_tracks', enforced: true },
  { table: 'music_memories', column: 'memory_id', parent: 'memories', enforced: true },
  { table: 'music_diary_entries', column: 'track_id', parent: 'music_tracks', enforced: true },
  { table: 'relationship_milestones', column: 'memory_ids', parent: 'memories', array: true, enforced: false },
  // 008
  { table: 'objectives', column: 'dream_id', parent: 'dream_jar_items', enforced: true },
  { table: 'goal_milestones', column: 'objective_id', parent: 'objectives', enforced: true },
  { table: 'goal_progress_entries', column: 'objective_id', parent: 'objectives', enforced: true },
  { table: 'memories', column: 'objective_id', parent: 'objectives', enforced: true },
  { table: 'memories', column: 'dream_id', parent: 'dream_jar_items', enforced: true },
  { table: 'monthly_reflections', column: 'focus_goal_ids', parent: 'objectives', array: true, enforced: false },
  // 009
  { table: 'calendar_events', column: 'category_id', parent: 'calendar_categories', enforced: true },
  { table: 'calendar_events', column: 'split_from_id', parent: 'calendar_events', enforced: true },
  { table: 'calendar_event_exceptions', column: 'event_id', parent: 'calendar_events', enforced: true },
  { table: 'calendar_event_places', column: 'event_id', parent: 'calendar_events', enforced: true },
  { table: 'calendar_event_places', column: 'place_id', parent: 'map_places', enforced: true },
  { table: 'map_places', column: 'category_id', parent: 'map_place_categories', enforced: true },
  { table: 'map_place_visits', column: 'place_id', parent: 'map_places', enforced: true },
  { table: 'map_place_visits', column: 'event_id', parent: 'calendar_events', enforced: true },
  // 010 (Our Kitchen)
  { table: 'ingredients', column: 'shop_category_id', parent: 'kitchen_categories', enforced: true },
  { table: 'recipes', column: 'category_ids', parent: 'kitchen_categories', array: true, enforced: false },
  { table: 'recipe_ingredients', column: 'recipe_id', parent: 'recipes', enforced: true },
  { table: 'recipe_ingredients', column: 'ingredient_id', parent: 'ingredients', enforced: true },
  { table: 'planned_meals', column: 'recipe_id', parent: 'recipes', enforced: true },
  { table: 'planned_meals', column: 'place_id', parent: 'map_places', enforced: true },
  { table: 'planned_meals', column: 'calendar_event_id', parent: 'calendar_events', enforced: true },
  { table: 'pantry_items', column: 'ingredient_id', parent: 'ingredients', enforced: true },
  { table: 'pantry_items', column: 'category_id', parent: 'kitchen_categories', enforced: true },
  { table: 'shopping_items', column: 'list_id', parent: 'shopping_lists', enforced: true },
  { table: 'shopping_items', column: 'ingredient_id', parent: 'ingredients', enforced: true },
  { table: 'shopping_items', column: 'category_id', parent: 'kitchen_categories', enforced: true },
  { table: 'shopping_items', column: 'pantry_item_id', parent: 'pantry_items', enforced: true },
  { table: 'pantry_movements', column: 'pantry_item_id', parent: 'pantry_items', enforced: true },
  { table: 'pantry_movements', column: 'ingredient_id', parent: 'ingredients', enforced: true },
  { table: 'pantry_movements', column: 'meal_id', parent: 'planned_meals', enforced: true },
  { table: 'pantry_movements', column: 'shopping_item_id', parent: 'shopping_items', enforced: true },
  // 011 (Our Finances)
  { table: 'fin_categories', column: 'parent_id', parent: 'fin_categories', enforced: true },
  { table: 'fin_budgets', column: 'category_ids', parent: 'fin_categories', array: true, enforced: false },
  { table: 'fin_budget_amounts', column: 'budget_id', parent: 'fin_budgets', enforced: true },
  { table: 'fin_goals', column: 'account_id', parent: 'fin_accounts', enforced: true },
  { table: 'fin_goals', column: 'objective_id', parent: 'objectives', enforced: true },
  { table: 'fin_goal_entries', column: 'goal_id', parent: 'fin_goals', enforced: true },
  { table: 'fin_goal_entries', column: 'transaction_id', parent: 'fin_transactions', enforced: true },
  { table: 'fin_recurring', column: 'category_id', parent: 'fin_categories', enforced: true },
  { table: 'fin_recurring', column: 'account_id', parent: 'fin_accounts', enforced: true },
  { table: 'fin_recurring', column: 'calendar_event_id', parent: 'calendar_events', enforced: true },
  { table: 'fin_imports', column: 'account_id', parent: 'fin_accounts', enforced: true },
  { table: 'fin_transactions', column: 'account_id', parent: 'fin_accounts', enforced: true },
  { table: 'fin_transactions', column: 'category_id', parent: 'fin_categories', enforced: true },
  { table: 'fin_transactions', column: 'refund_of', parent: 'fin_transactions', enforced: true },
  { table: 'fin_transactions', column: 'budget_id', parent: 'fin_budgets', enforced: true },
  { table: 'fin_transactions', column: 'goal_id', parent: 'fin_goals', enforced: true },
  { table: 'fin_transactions', column: 'recurring_id', parent: 'fin_recurring', enforced: true },
  { table: 'fin_transactions', column: 'shopping_list_id', parent: 'shopping_lists', enforced: true },
  { table: 'fin_transactions', column: 'place_id', parent: 'map_places', enforced: true },
  { table: 'fin_transactions', column: 'event_id', parent: 'calendar_events', enforced: true },
  { table: 'fin_transactions', column: 'import_id', parent: 'fin_imports', enforced: true },
  { table: 'fin_splits', column: 'category_id', parent: 'fin_categories', enforced: true },
  { table: 'fin_splits', column: 'transaction_id', parent: 'fin_transactions', enforced: true },
  { table: 'fin_settlements', column: 'from_tx', parent: 'fin_transactions', enforced: true },
  { table: 'fin_settlements', column: 'to_tx', parent: 'fin_transactions', enforced: true },
  // 012 — Our Future
  { table: 'bucket_list_items', column: 'category_id', parent: 'experience_categories', enforced: true },
  { table: 'bucket_list_items', column: 'place_id', parent: 'map_places', enforced: true },
  { table: 'bucket_list_items', column: 'event_id', parent: 'calendar_events', enforced: true },
  { table: 'bucket_list_items', column: 'dream_id', parent: 'dream_jar_items', enforced: true },
  { table: 'bucket_list_items', column: 'objective_id', parent: 'objectives', enforced: true },
  { table: 'bucket_list_items', column: 'fin_goal_id', parent: 'fin_goals', enforced: true },
  { table: 'memories', column: 'experience_id', parent: 'bucket_list_items', enforced: true },
  { table: 'fin_transactions', column: 'experience_id', parent: 'bucket_list_items', enforced: true },
  { table: 'rewards', column: 'objective_id', parent: 'objectives', enforced: true },
  { table: 'rewards', column: 'milestone_id', parent: 'goal_milestones', enforced: true },
  { table: 'rewards', column: 'experience_id', parent: 'bucket_list_items', enforced: true },
  { table: 'reward_redemptions', column: 'reward_id', parent: 'rewards', enforced: true },
  { table: 'reward_redemptions', column: 'transaction_id', parent: 'fin_transactions', enforced: true },
  { table: 'future_letter_details', column: 'letter_id', parent: 'future_letters', enforced: true },
  { table: 'future_letter_details', column: 'objective_id', parent: 'objectives', enforced: true },
  { table: 'future_letter_details', column: 'dream_id', parent: 'dream_jar_items', enforced: true },
  { table: 'future_letter_details', column: 'experience_id', parent: 'bucket_list_items', enforced: true },
  { table: 'future_letter_parts', column: 'letter_id', parent: 'future_letters', enforced: true },
  { table: 'future_letter_files', column: 'letter_id', parent: 'future_letters', enforced: true },
  { table: 'future_letter_marks', column: 'letter_id', parent: 'future_letters', enforced: true },
  // 014 — notifications (entity_id points at different tables, so it is not listed)
]

/** Columns that point at a person (profiles.id). Checked in every table that has them. */
export const PERSON_COLUMNS = [
  'created_by', 'updated_by', 'completed_by', 'done_by', 'unlocked_by', 'actor_id',
  'selected_by', 'added_by', 'spotify_synced_by', 'picked_by', 'purchased_by', 'deducted_by',
  'owner_id', 'paid_by', 'other_user', 'from_user', 'to_user',
  'author_id', 'recipient_id', 'sealed_by', 'writer_id', 'user_id', 'redeemed_by',
]

/** Columns that hold paths of files in the `vision` Storage bucket. */
export const FILE_COLUMNS: { table: string; column: string; array?: boolean; when?: (row: any) => boolean }[] = [
  { table: 'objective_images', column: 'path' },
  { table: 'memories', column: 'path' },
  { table: 'home_inspiration', column: 'path' },
  { table: 'boards', column: 'cover_path' },
  { table: 'dream_jar_items', column: 'image_path' },
  { table: 'map_places', column: 'photo_path' },
  { table: 'recipes', column: 'cover_path' },
  { table: 'recipes', column: 'photo_paths', array: true },
  // in the "finance" bucket (paths start with "finance/")
  { table: 'fin_transactions', column: 'receipt_path' },
  { table: 'fin_goals', column: 'cover_path' },
  // 012 — Our Future (letters: paths start with "letters/", the private bucket "letters")
  { table: 'bucket_list_items', column: 'cover_path' },
  { table: 'rewards', column: 'image_path' },
  { table: 'future_letter_details', column: 'cover_path' },
  { table: 'future_letter_files', column: 'path' },
  { table: 'home_items', column: 'image_path' },
  { table: 'music_tracks', column: 'artwork_path' },
  { table: 'timeline_events', column: 'image_paths', array: true },
  { table: 'relationship_milestones', column: 'image_paths', array: true },
  { table: 'app_settings', column: 'value', when: (r) => r?.key === 'home_photo' },
]

/** A value that is a real Storage path (not a built-in demo picture or a web link). */
export const isStoragePath = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 3 && !v.startsWith('demo:') && !/^[a-z]+:\/\//i.test(v) && v.includes('/')

/** Suggested order for a future restore (parents before children). */
export const RESTORE_ORDER = [
  'profiles', 'boards', 'categories', 'dream_jar_items', 'objectives', 'objective_images', 'goal_milestones', 'goal_progress_entries', 'bingo_cards', 'bingo_card_items',
  'sticky_notes', 'timeline_events', 'monthly_reflections',
  'achievements', 'quotes', 'app_settings', 'home_inspiration', 'home_items', 'shared_experiences', 'experience_logs',
  'relationship_milestones', 'music_tracks', 'music_collections', 'playlist_items', 'songs_of_the_month',
  'albums_of_the_month', 'music_memories', 'music_diary_entries',
  'calendar_categories', 'map_place_categories', 'map_places', 'calendar_events', 'calendar_event_exceptions', 'calendar_event_places', 'map_place_visits',
  'kitchen_categories', 'ingredients', 'recipes', 'recipe_ingredients', 'planned_meals', 'shopping_lists', 'pantry_items', 'shopping_items', 'pantry_movements',
  'fin_categories', 'fin_accounts', 'fin_budgets', 'fin_budget_amounts', 'fin_goals',
  'experience_categories', 'bucket_list_items', 'memories',
  'fin_recurring', 'fin_imports', 'fin_transactions',
  'fin_goal_entries', 'fin_splits', 'fin_settlements', 'fin_scenarios', 'fin_fx_rates',
  'rewards', 'reward_redemptions', 'future_letters', 'future_letter_details', 'future_letter_parts', 'future_letter_files', 'future_letter_marks',
  'notification_prefs', 'notifications',
  'activity_log',
]
