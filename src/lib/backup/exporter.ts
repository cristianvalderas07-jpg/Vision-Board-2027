// The backup exporter. READ-ONLY: it only calls the read methods of a
// BackupSource (count, select, latest timestamp, Storage list, Storage
// download) and writes a ZIP on the person's own computer.
import { SourceError, type BackupSource, type StorageItem, type PageRequest } from './source'
import { ZipWriter, TableBuffer, type ZipSink } from './zip'
import { Sha256 } from './sha256'
import {
  EXCLUDED, RESTRICTED, MUST_HAVE_ROWS, RELATIONS, PERSON_COLUMNS, FILE_COLUMNS, RESTORE_ORDER,
  migrationOfTables, migrationFiles, latestMigration, isStoragePath,
} from './schema'
import { classify, allowListFromProfiles, type BackupStatus, type TableStatus, type Classification } from './status'
import { buildReadme, allowListSql } from './readme'

export const FORMAT = 'vision-board-backup'
export const FORMAT_VERSION = 2
export const PAGE_SIZE = 1000
const LIST_PAGE = 100
const READ_ATTEMPTS = 3 // a table that changes while being read is read again, at most this many times in total
const DOWNLOADS_AHEAD = 3
const BYTES_IN_FLIGHT = 48 * 1024 * 1024
export const ZIP_LIMIT = 3.8 * 1024 ** 3 // the classic ZIP format tops out at 4 GB

export type { BackupStatus }
export type StageId = 'prepare' | 'tables' | 'files' | 'reports' | 'zip' | 'validate' | 'ready'
export const STAGES: { id: StageId; label: string }[] = [
  { id: 'prepare', label: 'Preparing backup' },
  { id: 'tables', label: 'Exporting database tables' },
  { id: 'files', label: 'Exporting Storage files' },
  { id: 'reports', label: 'Generating integrity reports' },
  { id: 'zip', label: 'Creating ZIP' },
  { id: 'validate', label: 'Validating backup' },
  { id: 'ready', label: 'Ready to download' },
]
const WEIGHT: Record<StageId, [number, number]> = {
  prepare: [0, 0.05], tables: [0.05, 0.3], files: [0.3, 0.85], reports: [0.85, 0.87], zip: [0.87, 0.9], validate: [0.9, 1], ready: [1, 1],
}

export interface Issue {
  level: 'error' | 'warning'
  stage: StageId
  target: string
  message: string
  attempts?: number
}

export interface Progress {
  stage: StageId
  overall: number
  operation: string
  current?: string
  records: number
  tablesDone: number
  tablesTotal: number
  filesDone: number
  filesTotal: number
  bytes: number
  issues: Issue[]
}

export interface TableResult {
  name: string
  migration: string | null
  status: TableStatus
  records: number
  db_count_before: number | null
  db_count_after: number | null
  /** newest updated_at (or created_at) before and after reading, used to detect changes */
  stamp_column: string | null
  stamp_before: string | null
  stamp_after: string | null
  count_verified: boolean
  read_attempts: number
  pagination: 'keyset:id' | 'offset:all-columns' | 'none'
  pages: number
  duplicates_skipped: number
  file: string | null
  sha256: string | null
  bytes: number
  columns: string[]
  note?: string
}

export interface FileResult {
  path: string
  zip_path: string | null
  listed_size: number | null
  size: number | null
  sha256: string | null
  content_type: string | null
  status: 'exported' | 'failed'
  attempts: number
  error?: string
}

export interface Plan {
  tables: { name: string; count: number | null; status: 'ok' | TableStatus; note?: string }[]
  discovery: { method: string; note?: string }
  files: { path: string; size?: number; mimetype?: string }[]
  listingErrors: string[]
  records: number
  fileBytes: number
  estimatedBytes: number
  tooLarge: boolean
}

export interface RunOptions {
  signal?: AbortSignal
  onProgress?: (p: Progress) => void
  /** Called when some files failed after retries. Resolve 'retry' to try them again or 'continue' to finish as INCOMPLETE. */
  onFailedFiles?: (failed: FileResult[]) => Promise<'retry' | 'continue'>
  /** For tests: replaces real waiting between retries. */
  sleep?: (ms: number) => Promise<void>
  app?: { version: string; commit: string | null }
  now?: () => Date
}

export interface RunResult {
  status: BackupStatus
  reasons: string[]
  exclusions: Classification['exclusions']
  manifest: any
  zip: Blob | null
  issues: Issue[]
}

class Fatal extends Error {}
const BACKOFF = [1000, 3000, 9000]
const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

// ---------------------------------------------------------------- shared helpers
async function withRetry<T>(
  source: BackupSource,
  what: string,
  fn: () => Promise<T>,
  ctx: { sleep: (ms: number) => Promise<void>; signal?: AbortSignal; onRetry?: (attempt: number, e: SourceError) => void },
): Promise<{ value: T; attempts: number }> {
  let refreshed = false
  let attempt = 0
  for (;;) {
    if (ctx.signal?.aborted) throw new Fatal('The backup was cancelled.')
    attempt++
    try {
      return { value: await fn(), attempts: attempt }
    } catch (raw) {
      const e = raw instanceof SourceError ? raw : new SourceError('transient', (raw as any)?.message ?? String(raw))
      if (e.kind === 'auth') {
        if (refreshed) throw new Fatal(`Your session expired while reading ${what} and could not be renewed. Sign in again and create a new backup.`)
        refreshed = true
        if (!(await source.refreshAuth())) throw new Fatal(`Your session expired while reading ${what}. Sign in again and create a new backup.`)
        attempt--
        continue
      }
      if (e.kind === 'transient' && attempt <= BACKOFF.length) {
        ctx.onRetry?.(attempt, e)
        await ctx.sleep(BACKOFF[attempt - 1])
        continue
      }
      ;(e as any).attempts = attempt
      throw e
    }
  }
}

async function listAll(source: BackupSource, sleep: (ms: number) => Promise<void>, signal?: AbortSignal, onFolder?: (p: string) => void) {
  const files: { path: string; size?: number; mimetype?: string }[] = []
  const errors: string[] = []
  const walk = async (prefix: string) => {
    onFolder?.(prefix || '/')
    let offset = 0
    const seen = new Set<string>()
    for (;;) {
      let page: StorageItem[]
      try {
        page = (await withRetry(source, `the folder “${prefix || '/'}”`, () => source.list(prefix, offset, LIST_PAGE), { sleep, signal })).value
      } catch (e: any) {
        if (e instanceof Fatal) throw e
        errors.push(`${prefix || '/'}: ${e.message}`)
        return
      }
      if (!page.length) break
      for (const it of page) {
        if (seen.has(it.name)) continue // overlapping pages: never count a file twice
        seen.add(it.name)
        const path = prefix ? `${prefix}/${it.name}` : it.name
        if (it.isFolder) await walk(path)
        else if (it.name !== '.emptyFolderPlaceholder') files.push({ path, size: it.size, mimetype: it.mimetype })
      }
      offset += page.length
    }
  }
  await walk('')
  // other buckets (Our Finances receipts) appear as a top-level folder of the same name
  for (const root of source.extraRoots ?? []) if (!files.some((f) => f.path.startsWith(root + '/'))) await walk(root)
  files.sort((a, b) => a.path.localeCompare(b.path))
  return { files, errors }
}

function tableList(discovered: string[]) {
  const known = Object.keys(migrationOfTables())
  const extra = discovered.filter((t) => !known.includes(t)).sort()
  return [...known, ...extra]
}

const isMissingIdColumn = (e: any) => /column\s+\S*\.?"?id"?\s+does not exist|42703/i.test(`${e?.message ?? ''} ${e?.code ?? ''}`)

// ---------------------------------------------------------------- plan (before starting)
export async function planBackup(source: BackupSource, opts: { signal?: AbortSignal; sleep?: (ms: number) => Promise<void>; onStep?: (s: string) => void } = {}): Promise<Plan> {
  const sleep = opts.sleep ?? realSleep
  opts.onStep?.('Looking for tables…')
  const disc = await source.discoverTables()
  const names = tableList(disc.tables)
  const tables: Plan['tables'] = []
  for (const name of names) {
    if (EXCLUDED[name]) {
      tables.push({ name, count: null, status: 'excluded', note: EXCLUDED[name] })
      continue
    }
    opts.onStep?.(`Counting ${name}…`)
    try {
      const n = (await withRetry(source, name, () => source.count(name), { sleep, signal: opts.signal })).value
      tables.push({ name, count: n, status: RESTRICTED[name] && n === 0 ? 'restricted' : 'ok', note: RESTRICTED[name] && n === 0 ? RESTRICTED[name] : undefined })
    } catch (e: any) {
      if (e instanceof Fatal) throw e
      const kind = (e as SourceError).kind
      tables.push({
        name, count: null,
        status: kind === 'missing' ? 'missing' : kind === 'permission' ? (RESTRICTED[name] ? 'restricted' : 'inaccessible') : 'failed',
        note: kind === 'missing' ? 'Not in this database (its migration may not have been run).' : RESTRICTED[name] ?? e.message,
      })
    }
  }
  opts.onStep?.('Listing photos and files…')
  const { files, errors } = await listAll(source, sleep, opts.signal, (p) => opts.onStep?.(`Listing ${p}…`))
  const records = tables.reduce((n, t) => n + (t.count ?? 0), 0)
  const fileBytes = files.reduce((n, f) => n + (f.size ?? 0), 0)
  const estimatedBytes = Math.round(fileBytes + records * 700 + 50_000)
  return { tables, discovery: { method: disc.method, note: disc.note }, files, listingErrors: errors, records, fileBytes, estimatedBytes, tooLarge: estimatedBytes > ZIP_LIMIT }
}

// ---------------------------------------------------------------- run
export async function runBackup(source: BackupSource, sink: ZipSink, opts: RunOptions = {}): Promise<RunResult> {
  const sleep = opts.sleep ?? realSleep
  const now = opts.now ?? (() => new Date())
  const startedAt = now()
  const issues: Issue[] = []
  const zip = new ZipWriter(sink, startedAt)
  const entries: string[] = []
  const tables: TableResult[] = []
  const files: FileResult[] = []
  const p: Progress = { stage: 'prepare', overall: 0, operation: 'Preparing backup', records: 0, tablesDone: 0, tablesTotal: 0, filesDone: 0, filesTotal: 0, bytes: 0, issues }
  const emit = (stage: StageId, frac: number, operation: string, current?: string) => {
    const [a, b] = WEIGHT[stage]
    Object.assign(p, { stage, overall: a + (b - a) * Math.max(0, Math.min(1, frac)), operation, current })
    opts.onProgress?.({ ...p, issues: [...issues] })
  }
  const issue = (i: Issue) => {
    issues.push(i)
    opts.onProgress?.({ ...p, issues: [...issues] })
  }
  const ctx = { sleep, signal: opts.signal }
  const add = async (name: string, data: Uint8Array, compress: boolean) => {
    await zip.add(name, data, compress)
    entries.push(name)
  }
  const addText = async (name: string, text: string) => {
    await zip.addText(name, text)
    entries.push(name)
  }

  // Only ids, references and paths are remembered for the integrity checks — never whole rows
  const ids = new Map<string, Set<string>>()
  const refs: { table: string; id: string; column: string; path: string }[] = []
  const fkValues = new Map<string, { id: string; value: string }[]>()
  const personRefs: { table: string; id: string; column: string; value: string }[] = []
  const pathsAnywhere = new Set<string>()
  let profileRows: any[] | null = null

  const migrationOf = migrationOfTables()
  let discovery = { method: 'unknown', note: undefined as string | undefined }
  let who: { id: string; email: string } | null = null
  let storageListing: { path: string; size?: number; mimetype?: string }[] = []
  let listingErrors: string[] = []

  // newest updated_at/created_at of a table (read-only); null column = the table has neither
  const stampColumn = new Map<string, string | null>()
  const fingerprint = async (name: string) => {
    const count = (await withRetry(source, name, () => source.count(name), ctx)).value
    let col = stampColumn.get(name)
    let stamp: string | null = null
    if (col === undefined) {
      col = null
      for (const c of ['updated_at', 'created_at']) {
        try {
          stamp = (await withRetry(source, name, () => source.latest(name, c), ctx)).value
          col = c
          break
        } catch (e) {
          if (e instanceof Fatal) throw e
        }
      }
      stampColumn.set(name, col)
    } else if (col) {
      stamp = (await withRetry(source, name, () => source.latest(name, col!), ctx)).value
    }
    return { count, stamp }
  }

  try {
    // 1. Prepare -----------------------------------------------------------
    emit('prepare', 0, 'Preparing backup', 'Checking your session')
    who = await source.who().catch(() => null)
    if (source.kind === 'supabase' && !who) throw new Fatal('You are not signed in. Sign in and try again.')
    emit('prepare', 0.3, 'Preparing backup', 'Looking for tables')
    const disc = await source.discoverTables()
    discovery = { method: disc.method, note: disc.note }
    if (disc.note) issue({ level: 'warning', stage: 'prepare', target: 'table discovery', message: disc.note })
    const names = tableList(disc.tables)
    p.tablesTotal = names.length

    // 2. Tables -------------------------------------------------------------
    for (const [ti, name] of names.entries()) {
      emit('tables', ti / names.length, 'Exporting database tables', name)
      const res: TableResult = {
        name, migration: migrationOf[name] ?? null, status: 'exported', records: 0, db_count_before: null, db_count_after: null,
        stamp_column: null, stamp_before: null, stamp_after: null, count_verified: false, read_attempts: 0, pagination: 'none', pages: 0,
        duplicates_skipped: 0, file: null, sha256: null, bytes: 0, columns: [],
      }
      tables.push(res)
      if (EXCLUDED[name]) {
        // never queried at all
        res.status = 'excluded'
        res.note = EXCLUDED[name]
        p.tablesDone++
        continue
      }

      let done = false
      for (let attempt = 1; attempt <= READ_ATTEMPTS && !done; attempt++) {
        res.read_attempts = attempt
        // fingerprint BEFORE reading (also tells whether the table can be read at all)
        let before: { count: number; stamp: string | null }
        try {
          before = await fingerprint(name)
        } catch (e: any) {
          if (e instanceof Fatal) throw e
          const kind = (e as SourceError).kind
          if (kind === 'missing') {
            res.status = 'missing'
            res.note = `Not found in the database${res.migration ? ` (it is created by ${res.migration})` : ''}.`
            issue({ level: 'error', stage: 'tables', target: name, message: res.note })
          } else if (kind === 'permission' && RESTRICTED[name]) {
            res.status = 'restricted'
            res.note = RESTRICTED[name]
          } else if (kind === 'permission') {
            res.status = 'inaccessible'
            res.note = `The database refused access: ${e.message}`
            issue({ level: 'error', stage: 'tables', target: name, message: res.note })
          } else {
            res.status = 'failed'
            res.note = `Could not be read: ${e.message}`
            issue({ level: 'error', stage: 'tables', target: name, message: res.note, attempts: e.attempts })
          }
          break
        }
        res.db_count_before = before.count
        res.stamp_before = before.stamp
        res.stamp_column = stampColumn.get(name) ?? null

        // read every row into a compressed buffer, remembering only ids and references
        const buf = new TableBuffer()
        const local = { ids: new Set<string>(), fk: new Map<string, { id: string; value: string }[]>(), person: [] as typeof personRefs, refs: [] as typeof refs, paths: new Set<string>(), profiles: name === 'profiles' ? ([] as any[]) : null }
        const cols = new Set<string>()
        let rows = 0
        let duplicates = 0
        let maxStamp: string | null = null
        let mode: 'keyset' | 'offset' = 'keyset'
        let orderBy: string[] = []
        let after: string | null = null
        let offset = 0
        let pages = 0
        const seen = new Set<string>()
        buf.push('[\n')
        try {
          for (;;) {
            emit('tables', (ti + 0.5) / names.length, 'Exporting database tables', `${name} · ${rows} rows`)
            const req: PageRequest = mode === 'offset' ? { offset, orderBy, limit: PAGE_SIZE } : { afterId: after, limit: PAGE_SIZE }
            let page: any[]
            try {
              page = (await withRetry<any[]>(source, name, () => source.page(name, req), {
                ...ctx,
                onRetry: (a, e) => issue({ level: 'warning', stage: 'tables', target: name, message: `Page request failed (${e.message}); retry ${a} of ${BACKOFF.length}.` }),
              })).value
            } catch (e: any) {
              if (mode === 'keyset' && pages === 0 && isMissingIdColumn(e)) {
                // no id column: learn the columns from one row, then page by position in a stable order
                const probe = (await withRetry<any[]>(source, name, () => source.page(name, { offset: 0, limit: 1 }), ctx)).value
                mode = 'offset'
                orderBy = probe.length ? Object.keys(probe[0]) : []
                continue
              }
              throw e
            }
            pages++
            if (!page.length) break
            for (const r of page) {
              let key: string
              if (mode === 'keyset') {
                if (r == null || r.id == null) throw new SourceError('other', 'A row came back without an id; paging stopped to avoid a gap.')
                key = String(r.id)
              } else key = JSON.stringify(r)
              if (seen.has(key)) {
                duplicates++
                continue
              }
              seen.add(key)
              Object.keys(r).forEach((k) => cols.add(k))
              buf.push((rows ? ',\n' : '') + JSON.stringify(r))
              rows++
              const st = res.stamp_column ? r[res.stamp_column] : null
              if (st != null && (maxStamp === null || String(st) > maxStamp)) maxStamp = String(st)
              track(name, r, local)
            }
            if (mode === 'offset') offset += page.length
            else {
              const last: string = String(page[page.length - 1].id)
              if (after !== null && UUID.test(last) && UUID.test(after) && last <= after) throw new SourceError('other', 'The server returned rows out of order; paging stopped to avoid a gap.')
              after = last
            }
            p.records += page.length
            if (rows > before.count * 3 + 100_000) throw new SourceError('other', 'Far more rows than counted; stopped to avoid an endless loop.')
          }
          buf.push((rows ? '\n' : '') + ']\n')
        } catch (e: any) {
          if (e instanceof Fatal) throw e
          res.status = 'failed'
          res.records = rows
          res.note = `Export stopped after ${rows} rows: ${e.message}`
          issue({ level: 'error', stage: 'tables', target: name, message: res.note, attempts: e.attempts })
          break
        }

        // fingerprint AFTER reading: the table must not have changed while we read it
        let afterFp: { count: number; stamp: string | null } | null = null
        try {
          afterFp = await fingerprint(name)
        } catch (e: any) {
          if (e instanceof Fatal) throw e
        }
        res.db_count_after = afterFp?.count ?? null
        res.stamp_after = afterFp?.stamp ?? null
        res.records = rows
        res.pages = pages
        res.duplicates_skipped = duplicates
        res.pagination = mode === 'offset' ? 'offset:all-columns' : 'keyset:id'
        const stable =
          afterFp !== null &&
          before.count === afterFp.count &&
          rows === before.count &&
          before.stamp === afterFp.stamp &&
          (!res.stamp_column || maxStamp === afterFp.stamp)
        if (!stable) {
          const what = afterFp === null ? 'the count after reading could not be obtained' : `rows ${before.count} → ${afterFp.count}, exported ${rows}${before.stamp !== afterFp.stamp ? ', and rows were edited' : ''}`
          if (attempt < READ_ATTEMPTS) {
            issue({ level: 'warning', stage: 'tables', target: name, message: `Changed while being read (${what}); reading it again (${attempt + 1} of ${READ_ATTEMPTS}).` })
            p.records -= rows
            continue
          }
          res.status = 'failed'
          res.count_verified = false
          res.note = `Kept changing while being read (${what}). Try again when nobody is using OURS.`
          issue({ level: 'error', stage: 'tables', target: name, message: res.note })
          break
        }
        res.count_verified = true
        if (duplicates) issue({ level: 'warning', stage: 'tables', target: name, message: `${duplicates} duplicate row(s) returned by the server were skipped; the remaining rows match the database count.` })
        if (mode === 'offset') issue({ level: 'warning', stage: 'tables', target: name, message: 'This table has no id column; it was paged by position, sorted by every column, and verified by its row count.' })
        if (RESTRICTED[name] && rows === 0) {
          // Row Level Security hides every row from the app (by design)
          res.status = 'restricted'
          res.note = RESTRICTED[name]
          done = true
          break
        }

        const t = buf.finish()
        res.columns = [...cols]
        res.file = `data/${name}.json`
        res.bytes = t.size
        res.sha256 = t.sha256
        await zip.addPrecompressed(res.file, t)
        entries.push(res.file)
        ids.set(name, local.ids)
        for (const [k, v] of local.fk) fkValues.set(k, v)
        personRefs.push(...local.person)
        refs.push(...local.refs)
        local.paths.forEach((x) => pathsAnywhere.add(x))
        if (local.profiles) profileRows = local.profiles
        done = true
      }
      p.tablesDone++
    }
    emit('tables', 1, 'Exporting database tables', `${p.records} records`)
    if (!tables.some((t) => t.status === 'exported')) throw new Fatal('No table could be read. Check that you are signed in to the real OURS app (not the demo).')

    // 3. Storage -------------------------------------------------------------
    emit('files', 0, 'Exporting Storage files', 'Listing the vision and finance buckets')
    const listing = await listAll(source, sleep, opts.signal, (f) => emit('files', 0, 'Exporting Storage files', `Listing ${f}`))
    storageListing = listing.files
    listingErrors = listing.errors
    for (const e of listing.errors) issue({ level: 'error', stage: 'files', target: e.split(':')[0], message: `Folder could not be listed, so its files could not be inspected: ${e}` })
    p.filesTotal = listing.files.length
    const totalBytes = listing.files.reduce((n, f) => n + (f.size ?? 0), 0) || 1
    if (totalBytes > ZIP_LIMIT) throw new Fatal(`The photos add up to ${(totalBytes / 1024 ** 3).toFixed(1)} GB, beyond what one ZIP file can hold (4 GB). Nothing misleading was produced; a split backup is needed.`)
    let doneBytes = 0

    const fetchOne = async (f: { path: string; size?: number; mimetype?: string }): Promise<{ meta: FileResult; data: Uint8Array | null }> => {
      const meta: FileResult = { path: f.path, zip_path: null, listed_size: f.size ?? null, size: null, sha256: null, content_type: f.mimetype ?? null, status: 'failed', attempts: 0 }
      let attempts = 0
      for (;;) {
        try {
          const r = await withRetry(source, f.path, () => source.download(f.path), ctx)
          attempts += r.attempts
          // one copy of the file's bytes; it is handed to the ZIP as-is and released after writing
          const data = new Uint8Array(await r.value.arrayBuffer())
          if (f.size != null && data.length !== f.size) {
            if (attempts < 3) {
              await sleep(BACKOFF[Math.min(attempts, BACKOFF.length) - 1])
              continue
            }
            meta.attempts = attempts
            meta.error = `Downloaded ${data.length} bytes but Storage lists ${f.size}.`
            return { meta, data: null }
          }
          meta.attempts = attempts
          meta.size = data.length
          meta.content_type = r.value.type || f.mimetype || null
          meta.sha256 = await sha256Fast(data)
          meta.status = 'exported'
          meta.zip_path = `files/${f.path}`
          return { meta, data }
        } catch (e: any) {
          if (e instanceof Fatal) throw e
          meta.attempts = attempts + (e.attempts ?? 1)
          meta.error = e.message
          return { meta, data: null }
        }
      }
    }

    const exportFiles = async (list: typeof listing.files) => {
      // at most 3 downloads and ~48 MB waiting at once; written to the ZIP strictly in order
      const queue: { size: number; job: Promise<{ meta: FileResult; data: Uint8Array | null }> }[] = []
      let next = 0
      const inFlight = () => queue.reduce((n, q) => n + q.size, 0)
      const fill = () => {
        while (next < list.length && queue.length < DOWNLOADS_AHEAD && (queue.length === 0 || inFlight() + (list[next].size ?? 0) <= BYTES_IN_FLIGHT)) {
          const f = list[next++]
          queue.push({ size: f.size ?? 0, job: fetchOne(f) })
        }
      }
      fill()
      while (queue.length) {
        const { meta, data } = await queue.shift()!.job
        fill()
        const prev = files.findIndex((x) => x.path === meta.path)
        if (prev >= 0) files.splice(prev, 1)
        files.push(meta)
        if (data) {
          await add(meta.zip_path!, data, false)
          p.bytes += data.length
        }
        doneBytes += meta.listed_size ?? meta.size ?? 0
        p.filesDone = files.filter((x) => x.status === 'exported').length
        emit('files', doneBytes / totalBytes, 'Exporting Storage files', meta.path)
      }
    }

    await exportFiles(listing.files)
    for (;;) {
      const failed = files.filter((f) => f.status === 'failed')
      if (!failed.length || !opts.onFailedFiles) break
      emit('files', 1, 'Some files could not be downloaded', `${failed.length} failed`)
      const choice = await opts.onFailedFiles(failed)
      if (choice !== 'retry') break
      const again = listing.files.filter((f) => failed.some((x) => x.path === f.path))
      doneBytes -= again.reduce((n, f) => n + (f.size ?? 0), 0)
      await exportFiles(again)
    }
    for (const f of files.filter((x) => x.status === 'failed'))
      issue({ level: 'error', stage: 'files', target: f.path, message: `Not downloaded after ${f.attempts} attempts: ${f.error}`, attempts: f.attempts })

    // 4. Reports -------------------------------------------------------------
    emit('reports', 0, 'Generating integrity reports', 'Checking for changes since each table was read')
    const changedAfter: { table: string; count_then: number; count_now: number | null; edited: boolean }[] = []
    for (const t of tables.filter((x) => x.status === 'exported')) {
      try {
        const fp = await fingerprint(t.name)
        if (fp.count !== t.records || fp.stamp !== t.stamp_after) changedAfter.push({ table: t.name, count_then: t.records, count_now: fp.count, edited: fp.stamp !== t.stamp_after })
      } catch (e: any) {
        if (e instanceof Fatal) throw e
        changedAfter.push({ table: t.name, count_then: t.records, count_now: null, edited: false })
      }
    }
    for (const c of changedAfter)
      issue({ level: 'warning', stage: 'reports', target: c.table, message: `Changed after it was exported (${c.count_then} → ${c.count_now ?? '?'} rows${c.edited ? ', rows edited' : ''}). The backup holds the earlier state of this table.` })

    emit('reports', 0.4, 'Generating integrity reports')
    const listed = new Set(storageListing.map((f) => f.path))
    const missing = refs.filter((r) => !listed.has(r.path))
    for (const m of missing) issue({ level: 'warning', stage: 'reports', target: `${m.table}.${m.column}`, message: `Row ${m.id} points to “${m.path}”, which is not in Storage.` })
    const referenced = new Set(refs.map((r) => r.path))
    const orphans = storageListing.filter((f) => !referenced.has(f.path) && !pathsAnywhere.has(f.path)).map((f) => ({ path: f.path, size: f.size ?? null }))

    const relationships = RELATIONS.map((rel) => {
      const vals = fkValues.get(`${rel.table}.${rel.column}`)
      const parent = ids.get(rel.parent)
      if (!vals || !parent) return { ...rel, checked: 0, dangling: 0, samples: [] as any[], note: 'Not checked: one of the two tables was not exported.' }
      const bad = vals.filter((v) => !parent.has(v.value))
      return { ...rel, checked: vals.length, dangling: bad.length, samples: bad.slice(0, 20) }
    })
    // 012 — Future Letters: envelopes are exported, but a letter's content only if this person could read it now
    const letterIds = ids.get('future_letters')
    const withContent = new Set((fkValues.get('future_letter_details.letter_id') ?? []).map((v: any) => v.value))
    const lettersWithoutContent = letterIds ? [...letterIds].filter((id) => !withContent.has(id)).length : 0
    if (lettersWithoutContent)
      issue({ level: 'warning', stage: 'reports', target: 'future_letters', message: `${lettersWithoutContent} sealed letter(s) are in this backup only as envelopes: their text and attachments can’t be read by you yet, so they are NOT included. Only the database itself holds them.` })
    const profiles = ids.get('profiles')
    const personDangling = profiles ? personRefs.filter((r) => !profiles.has(r.value)) : []
    for (const r of relationships) {
      if (r.dangling) issue({ level: 'warning', stage: 'reports', target: `${r.table}.${r.column}`, message: `${r.dangling} reference(s) to ${r.parent} that do not exist${r.enforced ? ' (unexpected: the database enforces this link)' : ' (allowed: this link is not enforced by the database)'}.` })
    }

    const unexpectedEmpty = MUST_HAVE_ROWS.filter((t) => tables.some((x) => x.name === t && x.status === 'exported' && x.records === 0))
    for (const t of unexpectedEmpty) issue({ level: 'error', stage: 'tables', target: t, message: `${t} exported with 0 rows, which never happens in a working installation.` })
    const allowList = allowListFromProfiles(profileRows)
    const allowListNeeded = tables.some((t) => t.name === 'allowed_members' && t.status === 'restricted')
    if (allowListNeeded && !allowList.ok) issue({ level: 'error', stage: 'reports', target: 'allowed_members', message: `Cannot be rebuilt from profiles: ${allowList.problems.join('; ')}` })

    const cls = classify({
      migrationTables: Object.keys(migrationOf),
      tables,
      files,
      filesFound: storageListing.length,
      listingErrors,
      unexpectedEmpty,
      allowListRebuildable: allowList.ok,
    })

    const okFiles = files.filter((f) => f.status === 'exported')
    const exportedTables = tables.filter((t) => t.status === 'exported')
    const integrity = {
      count_checks: tables.map((t) => ({ table: t.name, status: t.status, exported: t.records, db_count_before: t.db_count_before, db_count_after: t.db_count_after, stamp_before: t.stamp_before, stamp_after: t.stamp_after, verified: t.count_verified, read_attempts: t.read_attempts })),
      changed_after_export: changedAfter,
      size_checks: { files_listed: storageListing.length, files_exported: okFiles.length, files_failed: files.length - okFiles.length, size_mismatches: files.filter((f) => /bytes but Storage lists/.test(f.error ?? '')).length },
      unexpected_empty: unexpectedEmpty,
      relationships,
      person_references: { checked: personRefs.length, dangling: personDangling.length, samples: personDangling.slice(0, 20), note: 'Columns such as created_by point to profiles. A dangling value means the person no longer has a profile.' },
      file_references: { checked: refs.length, missing: missing.length, orphans: orphans.length },
      allowed_members_reconstruction: { needed: allowListNeeded, possible: allowList.ok, rows: allowList.rows.length, problems: allowList.problems },
    }

    // 5. ZIP -----------------------------------------------------------------
    emit('zip', 0, 'Creating ZIP', 'Writing reports')
    const finishedAt = now()
    const reports: [string, any][] = [
      ['report/database_summary.json', { generated_at: finishedAt.toISOString(), tables: tables.map(({ name, migration, status, records, db_count_before, db_count_after, count_verified, read_attempts, pagination, pages, duplicates_skipped, note }) => ({ name, migration, status, records, db_count_before, db_count_after, count_verified, read_attempts, pagination, pages, duplicates_skipped, note })), total_records: exportedTables.reduce((n, t) => n + t.records, 0) }],
      ['report/storage_summary.json', { bucket: source.bucket, files_found: storageListing.length, files_exported: okFiles.length, files_failed: files.length - okFiles.length, bytes_exported: okFiles.reduce((n, f) => n + (f.size ?? 0), 0), listing_errors: listingErrors, by_folder: byFolder(storageListing) }],
      ['report/missing_files.json', { note: 'Database rows that point to a file that is not in Storage. Nothing was changed.', items: missing }],
      ['report/orphan_files.json', { note: 'Files in Storage that no database row points to (for example a photo uploaded in a form that was then cancelled). They ARE included in files/. Nothing was deleted.', items: orphans }],
      ['report/export_errors.json', { errors: issues.filter((i) => i.level === 'error'), warnings: issues.filter((i) => i.level === 'warning'), failed_files: files.filter((f) => f.status === 'failed'), listing_errors: listingErrors }],
      ['report/integrity_report.json', integrity],
    ]
    for (const [name, obj] of reports) await addText(name, JSON.stringify(obj, null, 2))
    for (const [f, sql] of migrationFiles) await addText(`schema/migrations/${f}`, sql)
    if (allowListNeeded && allowList.ok) {
      await addText('reconstruction/allowed_members.json', JSON.stringify({ note: 'PARTIAL rebuild of allowed_members from data/profiles.json (the table itself cannot be read by the app). One row per person who has already created an account. E-mails that were allowed but never signed up are NOT here and cannot be recovered from this backup. This is not an exact copy of the original list.', rows: allowList.rows }, null, 2))
      await addText('reconstruction/allowed_members.sql', allowListSql(allowList.rows))
    }

    const manifest = {
      format: FORMAT,
      format_version: FORMAT_VERSION,
      created_at: startedAt.toISOString(),
      finished_at: finishedAt.toISOString(),
      status: cls.status,
      status_reasons: cls.reasons,
      exclusions: cls.exclusions,
      ...(letterIds ? { future_letters: { envelopes: letterIds.size, content_not_included: lettersWithoutContent, note: 'Sealed letters you could not read when this backup was made are included only as envelopes (who, when it opens). Their title, text and attachments are not in this backup.' } } : {}),
      status_note: 'Export status. The app then re-reads the finished ZIP and re-applies the same rules; the final result on screen is the stricter of the two.',
      app: { name: 'Vision Board 2027', version: opts.app?.version ?? 'unknown', commit: opts.app?.commit ?? null },
      source: { kind: source.kind, bucket: source.bucket, exported_by: who },
      schema: { latest_migration: latestMigration, migrations: migrationFiles.map(([f]) => f), migration_tables: Object.keys(migrationOf), discovery },
      consistency: {
        point_in_time: false,
        note: 'This is NOT a point-in-time snapshot of the database. Tables are read one after another. Each table is checked before and after it is read; if it changed it is read again (up to 3 times), otherwise it is marked failed. Relationships between tables read at different moments can therefore differ slightly; they are checked in report/integrity_report.json. Changes made after a table was read are listed in changed_after_export.',
        method: 'Fingerprint = row count + newest value of updated_at (or created_at if the table has no updated_at). All tables created by the migrations have updated_at, set on insert and kept current by a trigger on every update.',
        tables_by_check: {
          count_and_updated_at: tables.filter((t) => t.status === 'exported' && t.stamp_column === 'updated_at').map((t) => t.name),
          count_and_created_at: tables.filter((t) => t.status === 'exported' && t.stamp_column === 'created_at').map((t) => t.name),
          count_only: tables.filter((t) => t.status === 'exported' && !t.stamp_column).map((t) => t.name),
        },
        limitations: [
          'count + updated_at detects inserts, deletes and edits. It cannot see an edit committed within milliseconds of a check by a transaction that started before it (the app only makes short single-statement writes).',
          'count + created_at (tables without updated_at) detects inserts and deletes, but NOT edits of existing rows.',
          'count only (tables with neither column) detects only changes in the number of rows: an edit, or a delete plus an insert, is NOT detected.',
        ],
        changed_after_export: changedAfter.map((c) => c.table),
      },
      totals: {
        tables_seen: tables.length,
        tables_included: exportedTables.length,
        records: exportedTables.reduce((n, t) => n + t.records, 0),
        storage_files_found: storageListing.length,
        storage_files_exported: okFiles.length,
        storage_bytes_exported: okFiles.reduce((n, f) => n + (f.size ?? 0), 0),
      },
      tables,
      files,
      listing_errors: listingErrors,
      missing: { tables: tables.filter((t) => ['missing', 'failed', 'inaccessible'].includes(t.status)).map((t) => t.name), files: files.filter((f) => f.status === 'failed').map((f) => f.path), referenced_but_not_in_storage: missing.length },
      failed_operations: issues.filter((i) => i.level === 'error'),
      not_included: NOT_INCLUDED,
      restore_order: RESTORE_ORDER,
      entries: [] as string[],
    }
    await addText('README.txt', buildReadme(manifest))
    manifest.entries = [...entries]
    await zip.addText('manifest.json', JSON.stringify(manifest, null, 2))
    emit('zip', 0.5, 'Creating ZIP', 'Finishing the file')
    const finished = await zip.finish()
    emit('zip', 1, 'Creating ZIP', 'Done')
    return { status: cls.status, reasons: cls.reasons, exclusions: cls.exclusions, manifest, zip: finished, issues }
  } catch (e: any) {
    const fatal = e instanceof Fatal ? e.message : `Unexpected problem: ${e?.message ?? e}`
    issues.push({ level: 'error', stage: p.stage, target: 'backup', message: fatal })
    await zip.abort()
    return { status: 'FAILED', reasons: [fatal], exclusions: [], manifest: null, zip: null, issues }
  }
}

export const NOT_INCLUDED = [
  'Passwords and sign-in sessions. Supabase Auth keeps them; they cannot and must not be exported. After a restore the two accounts are created again with the same e-mail addresses and new passwords.',
  'The auth.users table itself. Each person’s id, e-mail, name and theme are in data/profiles.json.',
  'spotify_connections (Spotify access and refresh tokens). Secrets, never exported. After a restore each person opens Settings → Spotify → Connect.',
  'allowed_members (the sign-up allow-list). Unreadable by the app by design. reconstruction/allowed_members.sql is a PARTIAL rebuild from profiles: only people who already have an account. E-mails that were allowed but never signed up are not recoverable from this backup.',
  'Secrets and configuration outside the database: Vercel environment variables, Supabase API keys, Edge Function secrets (Spotify Client Secret), the Edge Function code deployment, Supabase Auth settings and the Storage bucket settings.',
  'Pictures that are only a link to Spotify (music_tracks.artwork_url): the link is kept, the picture lives at Spotify.',
  'Preferences kept only inside each browser (board layout, “hide completed”, a local copy of the theme, this backup history).',
]

// ---------------------------------------------------------------- helpers
function track(
  name: string,
  r: any,
  local: { ids: Set<string>; fk: Map<string, { id: string; value: string }[]>; person: { table: string; id: string; column: string; value: string }[]; refs: { table: string; id: string; column: string; path: string }[]; paths: Set<string>; profiles: any[] | null },
) {
  const id = r.id != null ? String(r.id) : ''
  if (id) local.ids.add(id)
  if (local.profiles) local.profiles.push({ id: r.id, email: r.email, display_name: r.display_name, theme: r.theme })
  for (const rel of RELATIONS) {
    if (rel.table !== name) continue
    const key = `${name}.${rel.column}`
    let list = local.fk.get(key)
    if (!list) local.fk.set(key, (list = []))
    const v = r[rel.column]
    if (rel.array && Array.isArray(v)) v.forEach((x: any) => x != null && list!.push({ id, value: String(x) }))
    else if (v != null) list.push({ id, value: String(v) })
  }
  for (const c of PERSON_COLUMNS) if (r[c] != null) local.person.push({ table: name, id, column: c, value: String(r[c]) })
  for (const fc of FILE_COLUMNS) {
    if (fc.table !== name || (fc.when && !fc.when(r))) continue
    const v = r[fc.column]
    const vals = fc.array ? (Array.isArray(v) ? v : []) : [v]
    for (const x of vals) if (isStoragePath(x)) local.refs.push({ table: name, id, column: fc.column, path: x })
  }
  scanStrings(r, local.paths)
}

async function sha256Fast(data: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (subtle) {
    const d = new Uint8Array(await subtle.digest('SHA-256', data as BufferSource))
    return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('')
  }
  return new Sha256().update(data).hex()
}

function scanStrings(v: any, out: Set<string>, depth = 0) {
  if (depth > 6 || v == null) return
  if (typeof v === 'string') {
    if (isStoragePath(v)) out.add(v)
  } else if (Array.isArray(v)) v.forEach((x) => scanStrings(x, out, depth + 1))
  else if (typeof v === 'object') Object.values(v).forEach((x) => scanStrings(x, out, depth + 1))
}

function byFolder(list: { path: string; size?: number }[]) {
  const m: Record<string, { files: number; bytes: number }> = {}
  for (const f of list) {
    const k = f.path.split('/')[0]
    m[k] ??= { files: 0, bytes: 0 }
    m[k].files++
    m[k].bytes += f.size ?? 0
  }
  return m
}

export function backupFileName(d = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `VisionBoard_Backup_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.zip`
}
