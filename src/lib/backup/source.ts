// Read-only data sources for the backup. Every method here only READS:
// SELECT queries, Storage listing and Storage downloads. There is no code
// path that inserts, updates, deletes, uploads, moves or removes anything.
// (backup.test.ts runs the Supabase source against a client that throws on
// any write method, to prove it.)
import type { SupabaseClient } from '@supabase/supabase-js'

export type SourceErrorKind = 'auth' | 'permission' | 'missing' | 'transient' | 'other'

export class SourceError extends Error {
  constructor(public kind: SourceErrorKind, message: string, public status?: number) {
    super(message)
  }
}

export interface StorageItem {
  name: string
  isFolder: boolean
  size?: number
  mimetype?: string
  updatedAt?: string
}

export interface PageRequest {
  /** keyset: rows with id greater than this, ordered by id. */
  afterId?: string | null
  /** offset mode (only for tables without an `id` column). */
  offset?: number
  /** offset mode: columns to sort by so pages are stable (all columns of the table). */
  orderBy?: string[]
  limit: number
}

export interface BackupSource {
  kind: 'supabase' | 'demo' | 'mock'
  bucket: string
  /** Tables the server says exist (may be empty if the server won't say). */
  discoverTables(): Promise<{ tables: string[]; method: string; note?: string }>
  count(table: string): Promise<number>
  /** Newest value of a timestamp column (e.g. updated_at), or null if the table is empty. Read-only. */
  latest(table: string, column: string): Promise<string | null>
  page(table: string, req: PageRequest): Promise<any[]>
  list(prefix: string, offset: number, limit: number): Promise<StorageItem[]>
  download(path: string): Promise<Blob>
  /** Other buckets shown as top-level folders (e.g. "finance"); walked after the main bucket. */
  extraRoots?: string[]
  /** Try to renew an expired session. Returns false if the person must sign in again. */
  refreshAuth(): Promise<boolean>
  /** Who is running the backup (for the manifest). */
  who(): Promise<{ id: string; email: string } | null>
}

// ---------------------------------------------------------------- Supabase
function classify(status: number | undefined, code: string | undefined, message: string): SourceErrorKind {
  const m = message || ''
  if (status === 401 || code === 'PGRST301' || code === 'PGRST302' || /jwt|token.*expired|not authenticated|invalid.*token/i.test(m)) return 'auth'
  if (code === '42501' || status === 403 || /permission denied|row-level security/i.test(m)) return 'permission'
  if (code === 'PGRST205' || code === '42P01' || status === 404 || /does not exist|not found|schema cache/i.test(m)) return 'missing'
  if (!status || status === 408 || status === 429 || status >= 500 || /fetch|network|timeout|load failed|aborted/i.test(m)) return 'transient'
  return 'other'
}

function pgError(e: any, status?: number): SourceError {
  const msg = e?.message || String(e)
  return new SourceError(classify(status, e?.code, msg), msg, status)
}

export class SupabaseSource implements BackupSource {
  kind = 'supabase' as const
  constructor(private sb: SupabaseClient, private url: string, private anonKey: string, public bucket = 'vision') {}
  /** extra top-level folders that are really other buckets (walked by the exporter after the main bucket) */
  extraRoots = ['finance', 'letters']

  async who() {
    const { data } = await this.sb.auth.getSession()
    const u = data.session?.user
    return u ? { id: u.id, email: u.email ?? '' } : null
  }

  async discoverTables() {
    try {
      const { data } = await this.sb.auth.getSession()
      const token = data.session?.access_token
      const res = await fetch(`${this.url.replace(/\/$/, '')}/rest/v1/`, {
        headers: { apikey: this.anonKey, Authorization: `Bearer ${token ?? this.anonKey}`, Accept: 'application/openapi+json, application/json' },
      })
      if (!res.ok) return { tables: [], method: 'migrations', note: `The server did not list its tables (HTTP ${res.status}); the list comes from the project's migration files.` }
      const spec = await res.json()
      const names = Object.keys(spec?.definitions ?? {}).filter((n) => /^[a-z0-9_]+$/.test(n))
      return { tables: names, method: 'openapi+migrations' }
    } catch (e: any) {
      return { tables: [], method: 'migrations', note: `The server's table list could not be read (${e?.message ?? e}); the list comes from the project's migration files.` }
    }
  }

  async count(table: string) {
    let res: any
    try {
      res = await this.sb.from(table).select('*', { count: 'exact', head: true })
    } catch (e: any) {
      throw pgError(e)
    }
    if (res.error) throw pgError(res.error, res.status)
    if (typeof res.count !== 'number') throw new SourceError('other', `No row count returned for ${table}`)
    return res.count as number
  }

  async latest(table: string, column: string) {
    let res: any
    try {
      res = await this.sb.from(table).select(column).order(column, { ascending: false, nullsFirst: false }).limit(1)
    } catch (e: any) {
      throw pgError(e)
    }
    if (res.error) throw pgError(res.error, res.status)
    const v = res.data?.[0]?.[column]
    return v == null ? null : String(v)
  }

  async page(table: string, req: PageRequest) {
    let q: any = this.sb.from(table).select('*')
    if (req.offset !== undefined) {
      for (const c of req.orderBy ?? []) q = q.order(c, { ascending: true })
      q = q.range(req.offset, req.offset + req.limit - 1)
    } else {
      q = q.order('id', { ascending: true })
      if (req.afterId) q = q.gt('id', req.afterId)
      q = q.limit(req.limit)
    }
    let res: any
    try {
      res = await q
    } catch (e: any) {
      throw pgError(e)
    }
    if (res.error) throw pgError(res.error, res.status)
    return (res.data ?? []) as any[]
  }

  /**
   * Two buckets appear as one tree: the "finance" bucket (receipts) is shown as a top-level "finance" folder,
   * exactly the path the app stores ("finance/shared/…", "finance/personal/<your id>/…"). Storage only lists
   * what this person may read, so the other person's personal receipts never appear.
   */
  private route(path: string) {
    // "letters" (migration 012) works the same way: only letters this person may read right now are listed
    for (const b of ['finance', 'letters'])
      if (path === b || path.startsWith(b + '/')) return { bucket: b, name: path.slice(b.length).replace(/^\//, '') }
    return { bucket: this.bucket, name: path }
  }
  async list(prefix: string, offset: number, limit: number) {
    const w = this.route(prefix)
    let res: any
    try {
      res = await this.sb.storage.from(w.bucket).list(w.name, { limit, offset, sortBy: { column: 'name', order: 'asc' } })
    } catch (e: any) {
      throw pgError(e)
    }
    if (res.error) {
      // a project without migration 011 has no finance bucket: nothing to list there
      if ((w.bucket === 'finance' || w.bucket === 'letters') && /not found|does not exist/i.test(res.error.message ?? '')) return []
      throw pgError(res.error, Number(res.error.status ?? res.error.statusCode) || undefined)
    }
    const items = ((res.data ?? []) as any[]).map((it) => ({
      name: it.name as string,
      // Storage reports folders as entries without an id
      isFolder: it.id == null,
      size: typeof it.metadata?.size === 'number' ? it.metadata.size : undefined,
      mimetype: it.metadata?.mimetype,
      updatedAt: it.updated_at ?? it.created_at,
    }))
    return items
  }

  async download(path: string) {
    let res: any
    try {
      const w = this.route(path)
      res = await this.sb.storage.from(w.bucket).download(w.name)
    } catch (e: any) {
      throw pgError(e)
    }
    if (res.error) {
      const e = res.error
      const status = Number(e.status ?? e.statusCode ?? e.originalError?.status) || undefined
      throw pgError(e, status)
    }
    if (!(res.data instanceof Blob)) throw new SourceError('other', 'The download returned no file data')
    return res.data as Blob
  }

  async refreshAuth() {
    try {
      const { data, error } = await this.sb.auth.refreshSession()
      return !error && !!data.session
    } catch {
      return false
    }
  }
}

// ---------------------------------------------------------------- Demo (this browser)
/** Reads the demo data kept in this browser, so the backup can be tried without Supabase. */
export class DemoSource implements BackupSource {
  kind = 'demo' as const
  bucket = 'vision (demo: this browser)'
  private snapshot: Record<string, any[]>
  constructor() {
    try {
      this.snapshot = JSON.parse(localStorage.getItem('vb27-demo-db-v1') || '{}')
    } catch {
      this.snapshot = {}
    }
  }
  async who() {
    const t = localStorage.getItem('vb27-demo-user')
    const p = (this.snapshot.profiles ?? []).find((x: any) => x.theme === t)
    return p ? { id: p.id, email: p.email } : null
  }
  async discoverTables() {
    return { tables: Object.keys(this.snapshot), method: 'demo' }
  }
  private rows(table: string) {
    // Like production: allowed_members exists but Row Level Security shows no rows to the app.
    if (table === 'allowed_members') return []
    const r = this.snapshot[table]
    if (!r) throw new SourceError('missing', `Table ${table} does not exist in the demo data`)
    return r
  }
  async count(table: string) {
    return this.rows(table).length
  }
  async latest(table: string, column: string) {
    const vals = this.rows(table).map((r) => r[column]).filter((v) => v != null).map(String).sort()
    return vals.length ? vals[vals.length - 1] : null
  }
  async page(table: string, req: PageRequest) {
    const all = [...this.rows(table)].sort((a, b) => String(a.id).localeCompare(String(b.id)))
    if (req.offset !== undefined) return all.slice(req.offset, req.offset + req.limit)
    return all.filter((r) => !req.afterId || String(r.id) > req.afterId).slice(0, req.limit)
  }
  private keys: Promise<string[]> | null = null
  private allKeys() {
    if (!this.keys)
      this.keys = new Promise((res) => {
        const r = indexedDB.open('vb27-demo-images', 1)
        r.onupgradeneeded = () => r.result.createObjectStore('img')
        r.onerror = () => res([])
        r.onsuccess = () => {
          const tx = r.result.transaction('img', 'readonly')
          const q = tx.objectStore('img').getAllKeys()
          q.onsuccess = () => res((q.result as IDBValidKey[]).map(String).sort())
          q.onerror = () => res([])
        }
      })
    return this.keys
  }
  private get(path: string): Promise<Blob | undefined> {
    return new Promise((res, rej) => {
      const r = indexedDB.open('vb27-demo-images', 1)
      r.onerror = () => rej(r.error)
      r.onsuccess = () => {
        const q = r.result.transaction('img', 'readonly').objectStore('img').get(path)
        q.onsuccess = () => res(q.result as Blob | undefined)
        q.onerror = () => rej(q.error)
      }
    })
  }
  async list(prefix: string, offset: number, limit: number) {
    const keys = await this.allKeys()
    const base = prefix ? prefix.replace(/\/$/, '') + '/' : ''
    const seen = new Map<string, StorageItem>()
    for (const k of keys) {
      if (!k.startsWith(base)) continue
      const rest = k.slice(base.length)
      const slash = rest.indexOf('/')
      const name = slash < 0 ? rest : rest.slice(0, slash)
      if (seen.has(name)) continue
      if (slash < 0) {
        const b = await this.get(k)
        seen.set(name, { name, isFolder: false, size: b?.size, mimetype: b?.type })
      } else seen.set(name, { name, isFolder: true })
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(offset, offset + limit)
  }
  async download(path: string) {
    const b = await this.get(path)
    if (!b) throw new SourceError('missing', 'Object not found')
    return b
  }
  async refreshAuth() {
    return true
  }
}
