import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Files live in two private buckets. A path that starts with "finance/" is in the "finance" bucket
 * (receipts and savings covers; personal/<user id>/… is readable only by that person, shared/… by both);
 * every other path is in "vision", as before.
 */
/** App paths → Storage bucket: "finance/…" and "letters/…" live in their own private buckets (migrations 011, 012). */
export function whereIs(path: string): { bucket: 'vision' | 'finance' | 'letters'; name: string } {
  for (const b of ['finance', 'letters'] as const) if (path.startsWith(b + '/')) return { bucket: b, name: path.slice(b.length + 1) }
  return { bucket: 'vision', name: path }
}
function byBucket(paths: string[]) {
  const m = new Map<string, string[]>()
  for (const p of paths) {
    const b = whereIs(p).bucket
    m.set(b, [...(m.get(b) ?? []), p])
  }
  return m
}
import type { DB, SessionUser, TableName, Tables, PersonTheme } from './types'
import { TABLES } from './types'
import { demoSeed, DEMO_PROFILES, demoArtUrl, upgradeDemoDB } from './demoSeed'
import { letterVisible, letterReadable, letterWritable, letterDeletable, zonedMidnight } from './future'

export type ChangeEvent = 'INSERT' | 'UPDATE' | 'DELETE'
export type ChangeHandler = (table: TableName, event: ChangeEvent, row: any, old: any) => void

export interface Backend {
  mode: 'supabase' | 'demo'
  getUser(): Promise<SessionUser | null>
  onAuthChange(cb: (u: SessionUser | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  updatePassword(pw: string): Promise<void>
  fetchAll(): Promise<DB>
  insert<T extends TableName>(table: T, row: Partial<Tables[T]>): Promise<Tables[T]>
  /** several rows in ONE statement (all or nothing) — e.g. the two legs of a transfer */
  insertMany<T extends TableName>(table: T, rows: Partial<Tables[T]>[]): Promise<Tables[T][]>
  /** several rows deleted in ONE statement */
  removeMany(table: TableName, ids: string[]): Promise<void>
  update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>): Promise<Tables[T]>
  remove(table: TableName, id: string): Promise<void>
  insertIgnore<T extends TableName>(table: T, row: Partial<Tables[T]>, conflict: string): Promise<void>
  subscribe(cb: ChangeHandler, onStatus?: (ok: boolean) => void): () => void
  uploadImage(path: string, blob: Blob): Promise<void>
  removeImages(paths: string[]): Promise<void>
  imageUrls(paths: string[]): Promise<Record<string, string>>
  /** Call a database function (e.g. letter_seal) as the signed-in user */
  rpc<T = any>(fn: string, args?: Record<string, any>): Promise<T>
  /** Fresh rows of one table whose column is one of the values (what the database lets this user read NOW) */
  selectIn<T extends TableName>(table: T, column: string, values: string[]): Promise<Tables[T][]>
  /** Call a Supabase Edge Function as the signed-in user (not available in demo mode) */
  invoke<T = any>(fn: string, body: Record<string, any>): Promise<T>
}

const ORDER: Partial<Record<TableName, string>> = {
  objectives: 'position',
  objective_images: 'position',
  categories: 'position',
  bucket_list_items: 'position',
  timeline_events: 'event_date',
  bingo_cards: 'position',
  sticky_notes: 'position',
  home_inspiration: 'position',
  home_items: 'position',
  shared_experiences: 'position',
  relationship_milestones: 'milestone_date',
  music_collections: 'position',
  playlist_items: 'position',
  songs_of_the_month: 'selected_at',
  albums_of_the_month: 'selected_at',
  music_diary_entries: 'entry_date',
  goal_milestones: 'position',
  goal_progress_entries: 'logged_at',
  calendar_categories: 'position',
  map_place_categories: 'position',
  calendar_event_places: 'position',
  map_place_visits: 'visited_on',
  kitchen_categories: 'position',
  fin_transactions: 'date',
  fin_accounts: 'position',
  fin_categories: 'position',
  recipe_ingredients: 'position',
  planned_meals: 'meal_date',
  shopping_items: 'position',
  experience_categories: 'position',
  rewards: 'position',
  future_letters: 'unlock_at',
}

const FIN_OWNED = new Set<string>(['fin_accounts', 'fin_categories', 'fin_budgets', 'fin_goals', 'fin_recurring', 'fin_imports', 'fin_transactions', 'fin_scenarios'])
const LETTER_CONTENT = new Set<string>(['future_letter_details', 'future_letter_parts', 'future_letter_files'])
const PHASE2 = new Set<TableName>(['experience_categories', 'rewards', 'reward_redemptions', 'future_letters', 'future_letter_details', 'future_letter_parts', 'future_letter_files', 'future_letter_marks', 'fin_accounts', 'fin_categories', 'fin_budgets', 'fin_budget_amounts', 'fin_goals', 'fin_goal_entries', 'fin_recurring', 'fin_imports', 'fin_transactions', 'fin_splits', 'fin_settlements', 'fin_scenarios', 'fin_fx_rates', 'bingo_cards', 'bingo_card_items', 'sticky_notes', 'app_settings', 'home_inspiration', 'home_items', 'shared_experiences', 'experience_logs', 'relationship_milestones', 'music_tracks', 'music_collections', 'playlist_items', 'songs_of_the_month', 'albums_of_the_month', 'music_memories', 'music_diary_entries', 'goal_milestones', 'goal_progress_entries', 'calendar_categories', 'calendar_events', 'calendar_event_exceptions', 'calendar_event_places', 'map_place_categories', 'map_places', 'map_place_visits', 'kitchen_categories', 'ingredients', 'recipes', 'recipe_ingredients', 'planned_meals', 'shopping_lists', 'pantry_items', 'shopping_items', 'pantry_movements'])
/** Tables the database doesn't have yet (a migration such as 004 or 008 not run) */
export const missingTables = new Set<TableName>()

// ---------------------------------------------------------------------------
// Supabase
// ---------------------------------------------------------------------------
class SupabaseBackend implements Backend {
  mode = 'supabase' as const
  sb: SupabaseClient
  private channelSeq = 0
  constructor(url: string, key: string) {
    this.sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } })
  }
  async getUser() {
    const { data } = await this.sb.auth.getSession()
    const u = data.session?.user
    return u ? { id: u.id, email: u.email ?? '' } : null
  }
  onAuthChange(cb: (u: SessionUser | null) => void) {
    const { data } = this.sb.auth.onAuthStateChange((_e, s) => {
      const u = s?.user
      cb(u ? { id: u.id, email: u.email ?? '' } : null)
    })
    return () => data.subscription.unsubscribe()
  }
  async signIn(email: string, password: string) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password })
    if (error) throw new Error(error.message === 'Invalid login credentials' ? 'That e-mail and password don’t match.' : error.message)
  }
  async signOut() {
    await this.sb.auth.signOut()
  }
  async updatePassword(pw: string) {
    const { error } = await this.sb.auth.updateUser({ password: pw })
    if (error) throw error
  }
  async fetchAll() {
    const entries = await Promise.all(
      TABLES.map(async (t) => {
        // Supabase answers at most 1,000 rows per request (the API's max-rows setting), so anything bigger
        // is read in pages; the id is a tie-breaker so the pages never overlap or skip a row.
        const PAGE = 1000
        const rows: any[] = []
        let error: any = null
        for (let from = 0; ; from += PAGE) {
          let q = this.sb.from(t).select('*')
          if (t === 'activity_log') q = q.order('created_at', { ascending: false }).order('id', { ascending: true })
          else if (ORDER[t]) q = q.order(ORDER[t]!, { ascending: true }).order('id', { ascending: true })
          else q = q.order('created_at', { ascending: true }).order('id', { ascending: true })
          const end = t === 'activity_log' ? Math.min(from + PAGE, 300) - 1 : from + PAGE - 1
          const r = await q.range(from, end)
          if (r.error) { error = r.error; break }
          rows.push(...(r.data ?? []))
          if ((r.data?.length ?? 0) < end - from + 1 || (t === 'activity_log' && rows.length >= 300)) break
        }
        const data = rows
        if (error) {
          // Phase-2 tables don't exist until migration 004 has been run:
          // keep the app working and tell the UI instead of failing to load.
          if (PHASE2.has(t) && /does not exist|schema cache|PGRST205|42P01/i.test(`${error.code} ${error.message}`)) {
            missingTables.add(t)
            return [t, []] as const
          }
          throw new Error(`${t}: ${error.message}`)
        }
        return [t, data ?? []] as const
      }),
    )
    return Object.fromEntries(entries) as unknown as DB
  }
  async insert<T extends TableName>(table: T, row: Partial<Tables[T]>) {
    const { data, error } = await this.sb.from(table).insert(row as any).select().single()
    if (error) throw error
    return data as Tables[T]
  }
  async insertMany<T extends TableName>(table: T, rows: Partial<Tables[T]>[]) {
    const { data, error } = await this.sb.from(table).insert(rows as any).select()
    if (error) throw error
    return (data ?? []) as Tables[T][]
  }
  async removeMany(table: TableName, ids: string[]) {
    const { error } = await this.sb.from(table).delete().in('id', ids)
    if (error) throw error
  }
  async update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>) {
    const { data, error } = await this.sb.from(table).update(patch as any).eq('id', id).select().single()
    if (error) throw error
    return data as Tables[T]
  }
  async remove(table: TableName, id: string) {
    const { error } = await this.sb.from(table).delete().eq('id', id)
    if (error) throw error
  }
  async insertIgnore<T extends TableName>(table: T, row: Partial<Tables[T]>, conflict: string) {
    const { error } = await this.sb.from(table).upsert(row as any, { onConflict: conflict, ignoreDuplicates: true })
    if (error) throw error
  }
  subscribe(cb: ChangeHandler, onStatus?: (ok: boolean) => void) {
    const ch = this.sb
      .channel(`vision-board-db-${++this.channelSeq}`)
      .on('postgres_changes', { event: '*', schema: 'public' }, (p: any) => {
        cb(p.table as TableName, p.eventType as ChangeEvent, p.new, p.old)
      })
      .subscribe((status) => onStatus?.(status === 'SUBSCRIBED'))
    // keep realtime authorised with the latest access token
    this.sb.auth.getSession().then(({ data }) => data.session && this.sb.realtime.setAuth(data.session.access_token))
    return () => {
      this.sb.removeChannel(ch)
    }
  }
  async uploadImage(path: string, blob: Blob) {
    const w = whereIs(path)
    const { error } = await this.sb.storage.from(w.bucket).upload(w.name, blob, {
      contentType: blob.type || 'image/jpeg',
      cacheControl: '31536000',
      upsert: false,
    })
    if (error) throw error
  }
  async removeImages(paths: string[]) {
    if (!paths.length) return
    for (const [bucket, names] of byBucket(paths)) await this.sb.storage.from(bucket).remove(names.map((p) => whereIs(p).name))
  }
  async rpc<T = any>(fn: string, args: Record<string, any> = {}): Promise<T> {
    const { data, error } = await this.sb.rpc(fn, args)
    if (error) throw new Error(error.message)
    return data as T
  }
  async selectIn<T extends TableName>(table: T, column: string, values: string[]) {
    if (!values.length) return []
    const { data, error } = await this.sb.from(table).select('*').in(column, values)
    if (error) throw error
    return (data ?? []) as Tables[T][]
  }
  async invoke<T = any>(fn: string, body: Record<string, any>): Promise<T> {
    const { data, error } = await this.sb.functions.invoke(fn, { body })
    if (error) {
      let msg = error.message
      let code: string | null = null
      try {
        const ctx = (error as any).context
        if (ctx?.json) {
          const j = await ctx.json()
          msg = j?.error ?? msg
          code = j?.code ?? null
        }
      } catch {}
      // FunctionsFetchError = the function isn't deployed / unreachable
      if (!code && /Failed to send a request|FunctionsFetchError|404/i.test(`${error.name} ${error.message}`)) code = 'FUNCTION_UNAVAILABLE'
      throw Object.assign(new Error(msg), { code })
    }
    if ((data as any)?.error) throw new Error((data as any).error)
    return data as T
  }
  async imageUrls(paths: string[]) {
    const out: Record<string, string> = {}
    if (!paths.length) return out
    for (const [bucket, list] of byBucket(paths)) {
      const { data, error } = await this.sb.storage.from(bucket).createSignedUrls(list.map((p) => whereIs(p).name), 60 * 60 * 24 * 7)
      if (error) throw error
      for (const d of data ?? []) if (d.path && d.signedUrl) out[bucket === 'vision' ? d.path : `${bucket}/${d.path}`] = d.signedUrl
    }
    return out
  }
}

// ---------------------------------------------------------------------------
// Demo — runs entirely in this browser (localStorage + IndexedDB).
// Used automatically when no Supabase keys are configured, so the design
// can be explored before setup. Tabs in the same browser stay in sync.
// ---------------------------------------------------------------------------
const DB_KEY = 'vb27-demo-db-v1'
const USER_KEY = 'vb27-demo-user'

function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('vb27-demo-images', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('img')
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
async function idbOp<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await idb()
  return new Promise((res, rej) => {
    const tx = db.transaction('img', mode)
    const req = fn(tx.objectStore('img'))
    req.onsuccess = () => res(req.result)
    req.onerror = () => rej(req.error)
  })
}

class DemoBackend implements Backend {
  mode = 'demo' as const
  private authCbs = new Set<(u: SessionUser | null) => void>()
  private changeCbs = new Set<ChangeHandler>()
  private bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('vb27-demo') : null
  private urlCache: Record<string, string> = {}

  constructor() {
    this.bc?.addEventListener('message', (e) => {
      const { table, event, row, old } = e.data
      // another tab may be signed in as the other person: never pass on their personal finance rows
      if (row && !this.visible(this.load(), table, row)) return
      this.changeCbs.forEach((cb) => cb(table, event, row, old))
    })
  }
  private load(): DB {
    const raw = localStorage.getItem(DB_KEY)
    if (raw) {
      try {
        const parsed = JSON.parse(raw)
        if (upgradeDemoDB(parsed)) localStorage.setItem(DB_KEY, JSON.stringify(parsed))
        return parsed
      } catch {}
    }
    const seeded = demoSeed()
    localStorage.setItem(DB_KEY, JSON.stringify(seeded))
    return seeded
  }
  private save(db: DB) {
    localStorage.setItem(DB_KEY, JSON.stringify(db))
  }
  private emit(table: TableName, event: ChangeEvent, row: any, old: any) {
    this.bc?.postMessage({ table, event, row, old })
    // echo to this tab too, like Supabase Realtime does
    queueMicrotask(() => this.changeCbs.forEach((cb) => cb(table, event, row, old)))
  }
  async getUser() {
    const t = localStorage.getItem(USER_KEY) as PersonTheme | null
    if (!t) return null
    const p = DEMO_PROFILES.find((x) => x.theme === t)!
    return { id: p.id, email: p.email }
  }
  onAuthChange(cb: (u: SessionUser | null) => void) {
    this.authCbs.add(cb)
    return () => this.authCbs.delete(cb)
  }
  async signIn(email: string) {
    const theme: PersonTheme = email === 'green' ? 'green' : 'blue'
    localStorage.setItem(USER_KEY, theme)
    const u = await this.getUser()
    this.authCbs.forEach((cb) => cb(u))
  }
  async signOut() {
    localStorage.removeItem(USER_KEY)
    this.authCbs.forEach((cb) => cb(null))
  }
  async updatePassword() {}
  /** Demo stand-in for the finance privacy rules (the real ones are RLS in migration 011). */
  private me(): string | null {
    const t = localStorage.getItem(USER_KEY)
    return t ? DEMO_PROFILES.find((x) => x.theme === t)?.id ?? null : null
  }
  private visible(db: DB, table: string, row: any): boolean {
    const me = this.me()
    if (FIN_OWNED.has(table)) return row.visibility === 'shared' || row.owner_id === me
    if (table === 'fin_goal_entries') {
      const g = db.fin_goals.find((x) => x.id === row.goal_id)
      return !g || g.visibility === 'shared' || g.owner_id === me
    }
    if (table === 'fin_budget_amounts') {
      const b = db.fin_budgets.find((x) => x.id === row.budget_id)
      return !b || b.visibility === 'shared' || b.owner_id === me
    }
    // Our Future (migration 012) — demo only: uses this device's clock. The real lock is the database's.
    if (table === 'future_letters') return letterVisible(row, me)
    if (LETTER_CONTENT.has(table)) return letterReadable(db.future_letters.find((l) => l.id === row.letter_id), me, Date.now())
    if (table === 'future_letter_marks') return row.user_id === me
    return true
  }
  private refuse(msg = 'new row violates row-level security policy'): never {
    throw new Error(msg)
  }
  async fetchAll() {
    const db = this.load()
    const out = structuredClone(db) as any
    for (const t of [...FIN_OWNED, 'fin_goal_entries', 'fin_budget_amounts', 'future_letters', ...LETTER_CONTENT, 'future_letter_marks'])
      if (out[t]) out[t] = out[t].filter((r: any) => this.visible(db, t, r))
    return out as DB
  }
  async selectIn<T extends TableName>(table: T, column: string, values: string[]) {
    const db = this.load()
    return structuredClone((db[table] as any[]).filter((r) => values.includes(r[column]) && this.visible(db, table, r))) as Tables[T][]
  }
  /** Demo stand-ins for the database functions of migration 012 (same rules, this device's clock). */
  async rpc<T = any>(fn: string, args: Record<string, any> = {}): Promise<T> {
    if (fn === 'server_now') return new Date().toISOString() as T
    const db = this.load()
    const me = this.me()
    const l = db.future_letters.find((x) => x.id === args.p_letter)
    if (!l || !me || !letterVisible(l, me)) throw new Error('Letter not found')
    const hasText = db.future_letter_parts.some((p) => p.letter_id === l.id && p.body.trim()) || db.future_letter_files.some((f) => f.letter_id === l.id)
    const now = new Date().toISOString()
    if (fn === 'letter_seal') {
      if (l.author_id !== me) throw new Error('Letter not found')
      if (l.kind === 'shared') throw new Error('A shared letter is sealed when both of you mark it ready')
      if (l.status !== 'draft') throw new Error('This letter is already sealed')
      if (Date.parse(l.unlock_at) <= Date.now()) throw new Error('The opening date must be in the future')
      if (!hasText) throw new Error('Write something before sealing')
      Object.assign(l, { status: 'sealed', sealed_at: now, sealed_by: me, ready_by: [], updated_at: now })
    } else if (fn === 'letter_set_ready') {
      if (l.kind !== 'shared') throw new Error('Letter not found')
      if (l.status !== 'draft') throw new Error('This letter is already sealed')
      let r = l.ready_by.filter((x) => x !== me)
      if (args.p_ready) {
        if (Date.parse(l.unlock_at) <= Date.now()) throw new Error('The opening date must be in the future')
        if (!hasText) throw new Error('Write something before sealing')
        r = [...r, me]
      }
      const all = db.profiles.every((p) => r.includes(p.id))
      Object.assign(l, all ? { status: 'sealed', sealed_at: now, sealed_by: me, ready_by: r } : { ready_by: r }, { updated_at: now })
    } else if (fn === 'letter_unseal') {
      if (l.author_id !== me) throw new Error('Letter not found')
      if (l.kind === 'shared') throw new Error('A shared letter can’t be unsealed')
      if (l.status !== 'sealed') throw new Error('This letter isn’t sealed')
      if (Date.now() >= Date.parse(l.unlock_at)) throw new Error('This letter has already opened')
      Object.assign(l, { status: 'draft', sealed_at: null, sealed_by: null, ready_by: [], updated_at: now })
    } else throw new Error(`Unknown function ${fn}`)
    this.save(db)
    this.emit('future_letters', 'UPDATE', l, null)
    return structuredClone(l) as T
  }
  /** Demo stand-in for the 012 triggers and write policies. */
  private future(db: DB, table: string, row: any, old: any | null) {
    const me = this.me()
    const letterOf = (id: string) => db.future_letters.find((l) => l.id === id)
    if (table === 'future_letters') {
      if (!old) {
        Object.assign(row, { author_id: me, status: 'draft', ready_by: [], sealed_at: null, sealed_by: null })
        if (row.kind === 'to_partner' && (!row.recipient_id || row.recipient_id === me)) this.refuse('A letter to the other person needs the other person as recipient')
        if (row.kind !== 'to_partner') row.recipient_id = null
      } else {
        if (!letterWritable(old, me)) this.refuse()
        for (const k of ['kind', 'author_id', 'recipient_id', 'status', 'ready_by', 'sealed_at', 'sealed_by'])
          if (k in row && JSON.stringify(row[k]) !== JSON.stringify(old[k])) this.refuse(`permission denied for column ${k}`)
        if (row.unlock_date !== old.unlock_date || row.unlock_tz !== old.unlock_tz) row.ready_by = []
      }
      row.unlock_at = zonedMidnight(row.unlock_date, row.unlock_tz)
    } else if (LETTER_CONTENT.has(table)) {
      const l = letterOf(row.letter_id)
      if (!letterWritable(l, me)) this.refuse()
      if (table === 'future_letter_parts') {
        if (!old) row.writer_id = me
        else if (old.writer_id !== me) this.refuse()
      }
      if (table === 'future_letter_files' && !old) {
        row.added_by = me
        if (!String(row.path).startsWith(`letters/${row.letter_id}/`)) this.refuse('Attachments must be stored in the letter’s own folder')
      }
      if (table === 'future_letter_details') row.updated_by = me
      if (l && l.status === 'draft' && l.ready_by.length) l.ready_by = []
    } else if (table === 'future_letter_marks') {
      if (!old) row.user_id = me
      else if (old.user_id !== me) this.refuse()
    } else if (table === 'reward_redemptions' && !old) {
      const r = db.rewards.find((x) => x.id === row.reward_id)
      if (r?.archived_at) this.refuse('This reward is archived')
      if (r && !r.repeatable && db.reward_redemptions.some((x) => x.reward_id === r.id)) this.refuse('This reward has already been redeemed')
      if (row.client_key && db.reward_redemptions.some((x) => x.client_key === row.client_key)) this.refuse('duplicate key value')
      row.redeemed_by = me
    } else if (table === 'bucket_list_items') {
      // mirror of experience_sync_done
      const statusChanged = !old || row.status !== old.status
      if (statusChanged && row.status != null) {
        if (row.status === 'completed') {
          row.done = true
          row.done_at = row.done_at ?? new Date().toISOString()
          row.completed_on = row.completed_on ?? row.done_at.slice(0, 10)
        } else Object.assign(row, { done: false, done_at: null, completed_on: null })
      } else if (old && row.done !== old.done) {
        if (row.done) {
          row.done_at = row.done_at ?? new Date().toISOString()
          if (row.status != null) ((row.status = 'completed'), (row.completed_on = row.completed_on ?? row.done_at.slice(0, 10)))
        } else {
          if (row.status === 'completed') row.status = 'planned'
          Object.assign(row, { done_at: null, completed_on: null })
        }
      }
    }
  }
  async insertMany<T extends TableName>(table: T, rows: Partial<Tables[T]>[]) {
    const out: Tables[T][] = []
    for (const r of rows) out.push(await this.insert(table, r))
    return out
  }
  async removeMany(table: TableName, ids: string[]) {
    for (const id of ids) await this.remove(table, id)
  }
  async insert<T extends TableName>(table: T, row: Partial<Tables[T]>) {
    const db = this.load()
    const now = new Date().toISOString()
    // like the database trigger: the creator owns finance rows
    const owner = FIN_OWNED.has(table) ? { owner_id: this.me(), created_by: this.me() } : {}
    const full = { id: crypto.randomUUID(), created_at: now, updated_at: now, ...row, ...owner } as Tables[T]
    this.future(db, table, full, null)
    ;(db[table] as any[]).push(full)
    this.save(db)
    this.emit(table, 'INSERT', full, null)
    return full
  }
  async update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>) {
    const db = this.load()
    const list = db[table] as any[]
    const i = list.findIndex((r) => r.id === id)
    if (i < 0 || !this.visible(db, table, list[i])) throw new Error('Not found')
    const next = { ...list[i], ...patch, updated_at: new Date().toISOString() }
    this.future(db, table, next, list[i])
    list[i] = next
    this.save(db)
    this.emit(table, 'UPDATE', list[i], null)
    return list[i]
  }
  async remove(table: TableName, id: string) {
    const db = this.load()
    const me = this.me()
    const victim = (db[table] as any[]).find((r) => r.id === id)
    if (victim) {
      if (table === 'future_letters' && !letterDeletable(victim, me, Date.now())) this.refuse('This letter can’t be deleted now')
      if (LETTER_CONTENT.has(table) && !letterWritable(db.future_letters.find((l) => l.id === victim.letter_id), me)) this.refuse()
      if (table === 'future_letter_marks' && victim.user_id !== me) this.refuse()
      if (table === 'rewards' && db.reward_redemptions.some((x) => x.reward_id === id)) this.refuse('This reward has been redeemed: archive it instead')
    }
    ;(db as any)[table] = (db[table] as any[]).filter((r) => r.id !== id)
    // Our Future (migration 012) cascades and cleared links
    if (table === 'future_letters') for (const t of [...LETTER_CONTENT, 'future_letter_marks']) (db as any)[t] = (db as any)[t].filter((r: any) => r.letter_id !== id)
    if (table === 'bucket_list_items') {
      db.memories.forEach((m) => m.experience_id === id && (m.experience_id = null))
      db.fin_transactions.forEach((t) => t.experience_id === id && (t.experience_id = null))
      db.rewards.forEach((r) => r.experience_id === id && (r.experience_id = null))
      db.future_letter_details.forEach((d) => d.experience_id === id && (d.experience_id = null))
    }
    if (table === 'experience_categories') db.bucket_list_items.forEach((e) => e.category_id === id && (e.category_id = null))
    if (table === 'map_places') db.bucket_list_items.forEach((e) => e.place_id === id && (e.place_id = null))
    if (table === 'calendar_events') db.bucket_list_items.forEach((e) => e.event_id === id && (e.event_id = null))
    if (table === 'dream_jar_items') db.bucket_list_items.forEach((e) => e.dream_id === id && (e.dream_id = null))
    if (table === 'objectives') {
      db.bucket_list_items.forEach((e) => e.objective_id === id && (e.objective_id = null))
      db.rewards.forEach((r) => r.objective_id === id && (r.objective_id = null))
    }
    if (table === 'goal_milestones') db.rewards.forEach((r) => r.milestone_id === id && (r.milestone_id = null))
    if (table === 'fin_transactions') db.reward_redemptions.forEach((x) => x.transaction_id === id && (x.transaction_id = null))
    if (table === 'fin_goals') db.bucket_list_items.forEach((e) => e.fin_goal_id === id && (e.fin_goal_id = null))
    // emulate FK cascades
    if (table === 'objectives') {
      db.objective_images = db.objective_images.filter((r) => r.objective_id !== id)
      db.bingo_card_items = db.bingo_card_items.filter((r) => r.objective_id !== id)
      db.goal_milestones = db.goal_milestones.filter((r) => r.objective_id !== id)
      db.goal_progress_entries = db.goal_progress_entries.filter((r) => r.objective_id !== id)
      db.memories.forEach((m) => m.objective_id === id && (m.objective_id = null))
    }
    if (table === 'calendar_events') {
      db.calendar_event_exceptions = db.calendar_event_exceptions.filter((r) => r.event_id !== id)
      db.calendar_event_places = db.calendar_event_places.filter((r) => r.event_id !== id)
      db.map_place_visits.forEach((v) => v.event_id === id && (v.event_id = null))
      db.calendar_events.forEach((e) => e.split_from_id === id && (e.split_from_id = null))
    }
    if (table === 'map_places') {
      db.map_place_visits = db.map_place_visits.filter((r) => r.place_id !== id)
      db.calendar_event_places.forEach((l) => l.place_id === id && (l.place_id = null))
    }
    if (table === 'calendar_categories') db.calendar_events.forEach((e) => e.category_id === id && (e.category_id = null))
    if (table === 'map_place_categories') db.map_places.forEach((p) => p.category_id === id && (p.category_id = null))
    // Our Kitchen (migration 010)
    if (table === 'recipes') {
      db.recipe_ingredients = db.recipe_ingredients.filter((r) => r.recipe_id !== id)
      db.planned_meals.forEach((m) => m.recipe_id === id && (m.recipe_id = null))
    }
    if (table === 'ingredients') {
      db.recipe_ingredients.forEach((r) => r.ingredient_id === id && (r.ingredient_id = null))
      db.shopping_items.forEach((r) => r.ingredient_id === id && (r.ingredient_id = null))
      db.pantry_items.forEach((r) => r.ingredient_id === id && (r.ingredient_id = null))
      db.pantry_movements.forEach((r) => r.ingredient_id === id && (r.ingredient_id = null))
    }
    if (table === 'kitchen_categories') {
      db.ingredients.forEach((r) => r.shop_category_id === id && (r.shop_category_id = null))
      db.shopping_items.forEach((r) => r.category_id === id && (r.category_id = null))
      db.pantry_items.forEach((r) => r.category_id === id && (r.category_id = null))
    }
    if (table === 'shopping_lists') db.shopping_items = db.shopping_items.filter((r) => r.list_id !== id)
    if (table === 'shopping_items') db.pantry_movements.forEach((r) => r.shopping_item_id === id && (r.shopping_item_id = null))
    if (table === 'pantry_items') {
      db.shopping_items.forEach((r) => r.pantry_item_id === id && (r.pantry_item_id = null))
      db.pantry_movements.forEach((r) => r.pantry_item_id === id && (r.pantry_item_id = null))
    }
    if (table === 'planned_meals') db.pantry_movements.forEach((r) => r.meal_id === id && (r.meal_id = null))
    if (table === 'calendar_events') db.planned_meals.forEach((m) => m.calendar_event_id === id && (m.calendar_event_id = null))
    if (table === 'map_places') db.planned_meals.forEach((m) => m.place_id === id && (m.place_id = null))
    if (table === 'dream_jar_items') {
      db.objectives.forEach((o) => o.dream_id === id && (o.dream_id = null))
      db.memories.forEach((m) => m.dream_id === id && (m.dream_id = null))
    }
    if (table === 'bingo_cards') db.bingo_card_items = db.bingo_card_items.filter((r) => r.card_id !== id)
    if (table === 'shared_experiences') db.experience_logs = db.experience_logs.filter((r) => r.experience_id !== id)
    if (table === 'music_collections') db.playlist_items = db.playlist_items.filter((r) => r.collection_id !== id)
    if (table === 'music_tracks') {
      db.playlist_items = db.playlist_items.filter((r) => r.track_id !== id)
      db.songs_of_the_month = db.songs_of_the_month.filter((r) => r.track_id !== id)
      db.albums_of_the_month = db.albums_of_the_month.filter((r) => r.track_id !== id)
      db.music_memories = db.music_memories.filter((r) => r.track_id !== id)
    }
    if (table === 'categories') db.objectives.forEach((o) => o.category_id === id && (o.category_id = null))
    this.save(db)
    this.emit(table, 'DELETE', null, { id })
  }
  async insertIgnore<T extends TableName>(table: T, row: Partial<Tables[T]>, conflict: string) {
    const db = this.load()
    if ((db[table] as any[]).some((r) => r[conflict] === (row as any)[conflict])) return
    await this.insert(table, row)
  }
  subscribe(cb: ChangeHandler, onStatus?: (ok: boolean) => void) {
    this.changeCbs.add(cb)
    onStatus?.(true)
    return () => this.changeCbs.delete(cb)
  }
  async uploadImage(path: string, blob: Blob) {
    await idbOp('readwrite', (s) => s.put(blob, path))
  }
  async removeImages(paths: string[]) {
    for (const p of paths) await idbOp('readwrite', (s) => s.delete(p))
  }
  async imageUrls(paths: string[]) {
    const out: Record<string, string> = {}
    for (const p of paths) {
      if (p.startsWith('demo:')) {
        out[p] = demoArtUrl(p)
        continue
      }
      if (!this.urlCache[p]) {
        const blob = await idbOp<Blob | undefined>('readonly', (s) => s.get(p) as IDBRequest<Blob | undefined>)
        if (blob) this.urlCache[p] = URL.createObjectURL(blob)
      }
      if (this.urlCache[p]) out[p] = this.urlCache[p]
    }
    return out
  }
  async invoke<T = any>(): Promise<T> {
    throw new Error('Spotify isn’t available in demo mode — paste a Spotify link or type the song in.')
  }
  reset() {
    localStorage.removeItem(DB_KEY)
  }
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const backend: Backend = url && key ? new SupabaseBackend(url, key) : new DemoBackend()
export const isDemo = backend.mode === 'demo'
export function resetDemo() {
  if (backend instanceof DemoBackend) backend.reset()
}
