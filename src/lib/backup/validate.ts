// Read-only validation of a backup ZIP.
// - Opens the archive with its own reader (zip.ts), checking every entry's CRC-32.
// - Re-reads every table file line by line (no whole-file parse) and every photo.
// - Re-computes the completeness status from what is really inside, with the
//   same rules as the exporter (status.ts), and flags a manifest that claims more.
import { readZipIndex, readZipEntry, readZipText, type ZipEntry } from './zip'
import { Sha256 } from './sha256'
import { FORMAT, FORMAT_VERSION } from './exporter'
import { MUST_HAVE_ROWS, RELATIONS, RESTRICTED, EXCLUDED, tablesFromMigrations } from './schema'
import { classify, allowListFromProfiles, STATUS_RANK, type BackupStatus, type TableStatus } from './status'

export type ValidationResult = 'VALID' | 'VALID_WITH_WARNINGS' | 'INVALID'
export type CheckState = 'pass' | 'warn' | 'fail'
export type CheckId = 'zip' | 'json' | 'counts' | 'files' | 'completeness' | 'exclusions' | 'relationships' | 'limitations'

export const CHECK_LABELS: Record<CheckId, string> = {
  zip: 'ZIP integrity',
  json: 'JSON integrity',
  counts: 'Record counts',
  files: 'Storage files',
  completeness: 'Table completeness',
  exclusions: 'Documented exclusions',
  relationships: 'Relationships',
  limitations: 'Recovery limitations',
}

export interface ValidationReport {
  /** Is the ZIP sound and does it agree with itself? (says nothing about completeness) */
  result: ValidationResult
  /** Completeness re-computed from the ZIP's contents — this is the status to show. */
  status: BackupStatus
  claimedStatus: string | null
  reasons: string[]
  exclusions: { table: string; kind: string; why: string }[]
  createdAt: string | null
  checks: Record<CheckId, { state: CheckState; messages: string[] }>
  tablesChecked: number
  recordsChecked: number
  filesExpected: number
  filesChecked: number
  filesOk: number
  bytes: number
  errors: string[]
  warnings: string[]
}

const REQUIRED_REPORTS = ['database_summary', 'storage_summary', 'missing_files', 'orphan_files', 'export_errors', 'integrity_report']
const WHOLE_PARSE_LIMIT = 64 * 1024 * 1024

export async function validateBackup(blob: Blob, onProgress?: (frac: number, current: string) => void): Promise<ValidationReport> {
  const checks = Object.fromEntries((Object.keys(CHECK_LABELS) as CheckId[]).map((k) => [k, { state: 'pass' as CheckState, messages: [] as string[] }])) as ValidationReport['checks']
  const r: ValidationReport = {
    result: 'INVALID', status: 'FAILED', claimedStatus: null, reasons: [], exclusions: [], createdAt: null, checks,
    tablesChecked: 0, recordsChecked: 0, filesExpected: 0, filesChecked: 0, filesOk: 0, bytes: blob.size, errors: [], warnings: [],
  }
  const fail = (c: CheckId, msg: string) => {
    checks[c].state = 'fail'
    checks[c].messages.push(msg)
  }
  const warn = (c: CheckId, msg: string) => {
    if (checks[c].state === 'pass') checks[c].state = 'warn'
    checks[c].messages.push(msg)
  }
  const info = (c: CheckId, msg: string) => checks[c].messages.push(msg)
  const finish = (fatal?: string) => {
    for (const [, v] of Object.entries(checks)) {
      if (v.state === 'fail') r.errors.push(...v.messages)
      else if (v.state === 'warn') r.warnings.push(...v.messages)
    }
    r.result = Object.values(checks).some((c) => c.state === 'fail') ? 'INVALID' : Object.values(checks).some((c) => c.state === 'warn') ? 'VALID_WITH_WARNINGS' : 'VALID'
    if (fatal) {
      r.status = 'FAILED'
      r.reasons = [fatal, ...r.reasons]
    }
    return r
  }

  // 1. ZIP opens --------------------------------------------------------------
  let index: ZipEntry[]
  try {
    index = await readZipIndex(blob)
  } catch (e: any) {
    fail('zip', `The ZIP cannot be opened: ${e.message}`)
    return finish('The file is not a readable ZIP.')
  }
  const byName = new Map(index.map((e) => [e.name, e]))
  if (byName.size !== index.length) fail('zip', 'The ZIP contains duplicate entry names.')

  // 2. manifest ---------------------------------------------------------------
  const me = byName.get('manifest.json')
  if (!me) {
    fail('zip', 'manifest.json is missing — this is not a complete OURS / Vision Board backup.')
    return finish('No manifest.')
  }
  let m: any
  try {
    m = JSON.parse(await readZipText(blob, me))
  } catch (e: any) {
    fail('json', `manifest.json cannot be read: ${e.message}`)
    return finish('The manifest is damaged.')
  }
  if (m?.format !== 'vision-board-backup' && m?.format !== FORMAT) fail('json', 'manifest.json is not an OURS / Vision Board backup manifest.')
  if (!(m?.format_version <= FORMAT_VERSION)) fail('json', `This backup uses format version ${m?.format_version}; this app understands up to ${FORMAT_VERSION}.`)
  r.claimedStatus = m?.status ?? null
  r.createdAt = m?.created_at ?? null

  // every entry the manifest lists is present, and nothing unexpected is inside
  if (Array.isArray(m?.entries)) {
    const listed = new Set<string>(m.entries)
    for (const n of m.entries) if (!byName.has(n)) fail('zip', `${n} is listed in the manifest but missing from the ZIP.`)
    for (const e of index) if (e.name !== 'manifest.json' && !e.name.endsWith('/') && !listed.has(e.name)) fail('zip', `${e.name} is in the ZIP but not in the manifest.`)
  } else warn('zip', 'This backup was made by an older version that did not list its entries; extra or missing entries cannot be fully checked.')
  if (!byName.has('README.txt')) warn('zip', 'README.txt is missing.')

  for (const rep of REQUIRED_REPORTS) {
    const e = byName.get(`report/${rep}.json`)
    if (!e) {
      fail('json', `report/${rep}.json is missing.`)
      continue
    }
    try {
      JSON.parse(await readZipText(blob, e))
    } catch (x: any) {
      fail(/checksum|bytes|header|cut off/.test(x?.message ?? '') ? 'zip' : 'json', `report/${rep}.json cannot be read: ${x?.message ?? x}`)
    }
  }

  // migration tables, from the SQL inside this ZIP (independent of the manifest)
  const sqlEntries = index.filter((e) => /^schema\/migrations\/[^/]+\.sql$/.test(e.name))
  let migrationTables: string[] = Array.isArray(m?.schema?.migration_tables) ? m.schema.migration_tables : []
  if (sqlEntries.length) {
    const files: [string, string][] = []
    for (const e of sqlEntries) {
      try {
        files.push([e.name.split('/').pop()!, await readZipText(blob, e)])
      } catch (x: any) {
        fail('zip', `${e.name} cannot be read: ${x.message}`)
      }
    }
    files.sort((a, b) => a[0].localeCompare(b[0]))
    const fromSql = tablesFromMigrations(files)
    for (const t of migrationTables) if (!fromSql.includes(t)) warn('completeness', `The manifest lists ${t} as a migration table but the bundled SQL does not create it.`)
    migrationTables = Array.from(new Set([...fromSql, ...migrationTables]))
  } else warn('completeness', 'The migration SQL is not in the backup; the list of required tables comes from the manifest only.')

  // 3. tables -----------------------------------------------------------------
  const tables: any[] = Array.isArray(m?.tables) ? m.tables : []
  if (!tables.length) fail('completeness', 'manifest.json lists no tables.')
  const ids = new Map<string, Set<string>>()
  const fk = new Map<string, string[]>()
  let profileRows: any[] | null = null
  const verifiedTables: { name: string; status: TableStatus; count_verified: boolean; note?: string; migration?: string | null }[] = []
  const totalWork = tables.length + (Array.isArray(m?.files) ? m.files.length : 0) || 1
  let work = 0
  let recordsSum = 0

  for (const t of tables) {
    onProgress?.(work++ / totalWork, t.name)
    const status = t.status as TableStatus
    if (status !== 'exported') {
      verifiedTables.push({ name: t.name, status, count_verified: false, note: t.note, migration: t.migration })
      continue
    }
    const entry = byName.get(t.file)
    if (!entry) {
      fail('json', `${t.file} is missing from the ZIP.`)
      verifiedTables.push({ name: t.name, status: 'failed', count_verified: false, note: 'data file missing from the ZIP' })
      continue
    }
    const wantFk = RELATIONS.filter((x) => x.table === t.name)
    const tableIds = new Set<string>()
    const fkLists = wantFk.map(() => [] as string[])
    let dup = 0
    let rows = 0
    const keepProfiles: any[] | null = t.name === 'profiles' ? [] : null
    const onRow = (row: any) => {
      rows++
      if (row?.id != null) {
        const k = String(row.id)
        if (tableIds.has(k)) dup++
        tableIds.add(k)
      }
      wantFk.forEach((rel, i) => {
        const v = row?.[rel.column]
        if (rel.array && Array.isArray(v)) v.forEach((x: any) => x != null && fkLists[i].push(String(x)))
        else if (!rel.array && v != null) fkLists[i].push(String(v))
      })
      if (keepProfiles) keepProfiles.push(row)
    }
    let ok = true
    let hash = ''
    try {
      hash = await streamRows(blob, entry, onRow)
    } catch (x: any) {
      ok = false
      const integrity = /checksum|bytes, the ZIP|header|cut off|compression/.test(x?.message ?? '')
      fail(integrity ? 'zip' : 'json', `${t.file}: ${x?.message ?? x}`)
    }
    if (ok && hash !== t.sha256) {
      ok = false
      fail('json', `${t.file}: SHA-256 does not match the manifest (the file was changed or damaged).`)
    }
    let countOk = ok
    if (ok) {
      r.tablesChecked++
      r.recordsChecked += rows
      recordsSum += t.records ?? 0
      if (rows !== t.records) {
        countOk = false
        fail('counts', `${t.name}: ${rows} rows in the file, the manifest says ${t.records}.`)
      }
      if (rows !== t.db_count_before || (t.db_count_after != null && rows !== t.db_count_after)) {
        countOk = false
        fail('counts', `${t.name}: ${rows} rows, but the database reported ${t.db_count_before}${t.db_count_after !== t.db_count_before ? ` then ${t.db_count_after}` : ''}.`)
      }
      if (t.count_verified !== true) {
        countOk = false
        fail('counts', `${t.name}: the export did not verify this table against the database.`)
      }
      if (dup) {
        countOk = false
        fail('counts', `${t.name}: ${dup} duplicate ids.`)
      }
      if (rows === 0) {
        if (MUST_HAVE_ROWS.includes(t.name)) fail('counts', `${t.name} is empty, which never happens in a working installation.`)
        else info('counts', `${t.name} is empty (fine if that section has not been used yet).`)
      }
      ids.set(t.name, tableIds)
      wantFk.forEach((rel, i) => fk.set(`${rel.table}.${rel.column}`, fkLists[i]))
      if (keepProfiles) profileRows = keepProfiles
    }
    verifiedTables.push({ name: t.name, status: ok ? 'exported' : 'failed', count_verified: ok && countOk, migration: t.migration, note: ok ? undefined : 'its data file is damaged' })
  }

  // manifest totals agree with its own lists
  const exportedCount = tables.filter((t) => t.status === 'exported').length
  if (m?.totals) {
    if (m.totals.tables_included !== exportedCount) fail('counts', `Manifest total tables_included (${m.totals.tables_included}) ≠ exported tables listed (${exportedCount}).`)
    if (m.totals.tables_seen != null && m.totals.tables_seen !== tables.length) fail('counts', `Manifest total tables_seen (${m.totals.tables_seen}) ≠ tables listed (${tables.length}).`)
    const manifestRecords = tables.filter((t) => t.status === 'exported').reduce((n, t) => n + (t.records ?? 0), 0)
    if (m.totals.records !== manifestRecords) fail('counts', `Manifest total records (${m.totals.records}) ≠ sum of its tables (${manifestRecords}).`)
  } else fail('counts', 'The manifest has no totals.')

  // 4. relationships (re-computed from the files) --------------------------------
  for (const rel of RELATIONS) {
    const vals = fk.get(`${rel.table}.${rel.column}`)
    const parent = ids.get(rel.parent)
    if (!vals || !parent) continue
    const bad = vals.filter((v) => !parent.has(v)).length
    if (bad) warn('relationships', `${rel.table}.${rel.column}: ${bad} reference(s) to ${rel.parent} that do not exist${rel.enforced ? ' (unexpected: the database enforces this link)' : ' (this link is not enforced by the database)'}.`)
  }
  fk.clear()

  // 5. files --------------------------------------------------------------------
  const files: any[] = Array.isArray(m?.files) ? m.files : []
  r.filesExpected = m?.totals?.storage_files_found ?? files.length
  const verifiedFiles: { path: string; status: 'exported' | 'failed' }[] = []
  let bytesSum = 0
  for (const f of files) {
    onProgress?.(work++ / totalWork, f.path)
    if (f.status !== 'exported') {
      warn('files', `Not in the backup: ${f.path} (${f.error ?? 'download failed'}).`)
      verifiedFiles.push({ path: f.path, status: 'failed' })
      continue
    }
    r.filesChecked++
    const e = byName.get(f.zip_path)
    if (!e) {
      fail('files', `${f.zip_path} is missing from the ZIP.`)
      verifiedFiles.push({ path: f.path, status: 'failed' })
      continue
    }
    const h = new Sha256()
    let n = 0
    try {
      n = await readZipEntry(blob, e, (c) => h.update(c))
    } catch (x: any) {
      fail('zip', `${f.zip_path}: ${x.message}`)
      verifiedFiles.push({ path: f.path, status: 'failed' })
      continue
    }
    if (n !== f.size) {
      fail('files', `${f.zip_path}: ${n} bytes, the manifest says ${f.size}.`)
      verifiedFiles.push({ path: f.path, status: 'failed' })
      continue
    }
    if (h.hex() !== f.sha256) {
      fail('files', `${f.zip_path}: SHA-256 does not match (damaged).`)
      verifiedFiles.push({ path: f.path, status: 'failed' })
      continue
    }
    r.filesOk++
    bytesSum += n
    verifiedFiles.push({ path: f.path, status: 'exported' })
  }
  const inZip = index.filter((e) => e.name.startsWith('files/') && !e.name.endsWith('/')).length
  const expectedInZip = files.filter((f) => f.status === 'exported').length
  if (inZip !== expectedInZip) fail('files', `The ZIP holds ${inZip} files under files/ but the manifest lists ${expectedInZip}.`)
  if (files.length !== r.filesExpected) fail('files', `The manifest lists ${files.length} files but says ${r.filesExpected} were found in Storage.`)
  if (m?.totals) {
    if (m.totals.storage_files_exported !== expectedInZip) fail('files', `Manifest total storage_files_exported (${m.totals.storage_files_exported}) ≠ files listed as exported (${expectedInZip}).`)
    if (!checks.files.messages.some((x) => /damaged|bytes/.test(x)) && m.totals.storage_bytes_exported !== bytesSum && r.filesOk === expectedInZip)
      fail('files', `Manifest total storage_bytes_exported (${m.totals.storage_bytes_exported}) ≠ bytes verified (${bytesSum}).`)
  }
  const listingErrors: string[] = Array.isArray(m?.listing_errors) ? m.listing_errors : []
  for (const le of listingErrors) warn('files', `Storage folder not listed during export: ${le}`)

  // 6. completeness, re-computed ------------------------------------------------
  const allow = allowListFromProfiles(profileRows)
  const allowNeeded = verifiedTables.some((t) => t.name === 'allowed_members' && t.status === 'restricted')
  const allowFile = byName.has('reconstruction/allowed_members.sql')
  if (allowNeeded && !allowFile) warn('exclusions', 'reconstruction/allowed_members.sql is missing.')
  const cls = classify({
    migrationTables,
    tables: verifiedTables,
    files: verifiedFiles,
    filesFound: r.filesExpected,
    listingErrors,
    unexpectedEmpty: MUST_HAVE_ROWS.filter((t) => verifiedTables.some((x) => x.name === t && x.status === 'exported') && ids.get(t)?.size === 0),
    allowListRebuildable: allow.ok && (!allowNeeded || allowFile),
  })
  r.status = cls.status
  r.reasons = cls.reasons
  r.exclusions = cls.exclusions
  for (const reason of cls.reasons) warn('completeness', reason)
  for (const t of verifiedTables) if (!['exported', 'excluded', 'restricted'].includes(t.status)) info('completeness', `${t.name}: ${t.status.toUpperCase()}${t.note ? ' — ' + t.note : ''}`)
  const claimed = m?.status as BackupStatus
  if (claimed in STATUS_RANK && STATUS_RANK[claimed] > STATUS_RANK[cls.status])
    fail('completeness', `The manifest claims ${claimed}, but the contents show ${cls.status}. This backup must not be trusted as complete.`)
  if (!(claimed in STATUS_RANK) && claimed !== undefined) warn('completeness', `Unknown status in the manifest: ${claimed}.`)
  if (claimed in STATUS_RANK && STATUS_RANK[claimed] < STATUS_RANK[cls.status]) r.status = claimed // never report better than the exporter did

  // 7. exclusions and limitations (documented, always shown) ------------------------
  for (const x of cls.exclusions) info('exclusions', `${x.table} (${x.kind}): ${x.why}`)
  for (const name of Object.keys(EXCLUDED)) if (!tables.some((t) => t.name === name)) warn('exclusions', `${name} is not mentioned in the manifest.`)
  for (const name of Object.keys(RESTRICTED)) if (!tables.some((t) => t.name === name)) warn('exclusions', `${name} is not mentioned in the manifest.`)
  for (const s of Array.isArray(m?.not_included) ? m.not_included : []) info('limitations', s)
  if (!Array.isArray(m?.not_included) || !m.not_included.length) warn('limitations', 'The backup does not document what it cannot contain.')
  if (m?.consistency?.changed_after_export?.length) info('limitations', `Changed after being read (the backup holds the earlier state): ${m.consistency.changed_after_export.join(', ')}.`)

  void recordsSum
  onProgress?.(1, 'Done')
  return finish()
}

/**
 * Reads a data/<table>.json entry row by row: the exporter writes one row per
 * line, so each line is parsed on its own and nothing is held whole. A file in
 * any other JSON layout (e.g. edited by hand) is parsed whole if it is small
 * enough, and rejected otherwise. Returns the SHA-256 of the exact bytes.
 */
async function streamRows(blob: Blob, entry: ZipEntry, onRow: (row: any) => void): Promise<string> {
  const h = new Sha256()
  const dec = new TextDecoder()
  let carry = ''
  let lineNo = 0
  let state: 'start' | 'rows' | 'end' | 'other' = 'start'
  const whole: Uint8Array[] = []
  let parseError: Error | null = null as Error | null
  const line = (raw: string) => {
    if (state === 'other' || parseError) return
    lineNo++
    const s = raw.trim()
    if (state === 'start') {
      if (s === '[') return void (state = 'rows')
      if (s === '[]') return void (state = 'end')
      state = 'other'
      return
    }
    if (state === 'end') {
      if (s) state = 'other'
      return
    }
    if (s === ']') return void (state = 'end')
    const body = s.endsWith(',') ? s.slice(0, -1) : s
    try {
      onRow(JSON.parse(body))
    } catch {
      parseError = new Error(`line ${lineNo} is not valid JSON (the file is damaged).`)
    }
  }
  let delivered = 0
  const deliver = onRow
  onRow = (row: any) => {
    delivered++
    deliver(row)
  }
  await readZipEntry(blob, entry, (c) => {
    h.update(c)
    const text = carry + dec.decode(c, { stream: true })
    const parts = text.split('\n')
    carry = parts.pop() ?? ''
    for (const p of parts) line(p)
    // keep raw bytes only while the layout is still unknown or not one-row-per-line
    if (state === 'start' || (state === 'other' && delivered === 0)) {
      if (entry.size > WHOLE_PARSE_LIMIT) return
      whole.push(c.slice())
    } else if (whole.length) whole.length = 0
  })
  const tail = carry + dec.decode()
  if (tail) line(tail)
  if (parseError) throw parseError
  const finalState = state as string
  if (finalState === 'end') return h.hex()
  if (finalState === 'rows') throw new Error('ends before its closing bracket (the file is cut off or damaged).')
  if (delivered > 0) throw new Error('has unexpected content after its rows (the file is damaged).')
  // not the one-row-per-line layout
  if (entry.size > WHOLE_PARSE_LIMIT) throw new Error('is not in the expected one-row-per-line layout and is too large to check whole.')
  const all = new Uint8Array(whole.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of whole) {
    all.set(p, o)
    o += p.length
  }
  let rows: any
  try {
    rows = JSON.parse(new TextDecoder().decode(all))
  } catch (e: any) {
    throw new Error(`is not valid JSON (${e.message}).`)
  }
  if (!Array.isArray(rows)) throw new Error('is not a list of rows.')
  rows.forEach(onRow)
  return h.hex()
}
