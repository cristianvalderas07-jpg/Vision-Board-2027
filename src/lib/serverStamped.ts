// Rows whose created_at / updated_at must come from PostgreSQL (the column DEFAULT now()), never from
// the device clock. Migration 014 recognises a NEW memory by created_at being exactly the database
// transaction time, and treats a memory with an old created_at as a restored row ("undo").
// Only NEW rows go through forServer(): removeWithUndo re-inserts the original row unchanged, so a
// restored memory keeps its original created_at.

/** Tables whose new rows get created_at / updated_at from the database. */
export const SERVER_STAMPED: ReadonlySet<string> = new Set(['memories'])

/** The row as it should be sent to the database when it is NEW (not a restore). */
export function forServer<T extends Record<string, any>>(table: string, row: T): T {
  if (!SERVER_STAMPED.has(table)) return row
  const { created_at: _c, updated_at: _u, ...rest } = row
  return rest as T
}
