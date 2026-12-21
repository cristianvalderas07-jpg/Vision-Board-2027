// The single place that decides whether a backup is COMPLETE.
// Used by the exporter (from what it did) and by the validator (from what is
// actually inside the ZIP), so the two judgements use identical rules.
import { EXCLUDED, RESTRICTED, PER_PERSON } from './schema'

export type BackupStatus = 'COMPLETE' | 'COMPLETE_WITH_EXCLUSIONS' | 'INCOMPLETE' | 'FAILED'

/**
 * exported     – every row read, counted and verified
 * excluded     – deliberately left out (secrets), documented
 * restricted   – unreadable by design, documented, rebuildable from another table
 * inaccessible – unexpectedly refused by the database (permissions)
 * missing      – defined by a migration but not found in the database
 * failed       – read error, partial read, count mismatch or kept changing
 */
export type TableStatus = 'exported' | 'excluded' | 'restricted' | 'inaccessible' | 'missing' | 'failed'

export const STATUS_RANK: Record<BackupStatus, number> = { COMPLETE: 3, COMPLETE_WITH_EXCLUSIONS: 2, INCOMPLETE: 1, FAILED: 0 }
export const worst = (...s: BackupStatus[]) => s.reduce((a, b) => (STATUS_RANK[b] < STATUS_RANK[a] ? b : a))
export const isUsable = (s: BackupStatus) => s === 'COMPLETE' || s === 'COMPLETE_WITH_EXCLUSIONS'

export const STATUS_TEXT: Record<BackupStatus, { title: string; short: string }> = {
  COMPLETE: { title: 'COMPLETE', short: 'Everything was exported and verified.' },
  COMPLETE_WITH_EXCLUSIONS: {
    title: 'COMPLETE WITH EXCLUSIONS',
    short: 'All the data the app can read was exported and verified. A few documented items cannot be part of any backup (listed below).',
  },
  INCOMPLETE: { title: 'INCOMPLETE', short: 'Required data is missing from this backup. Do not rely on it as your only copy.' },
  FAILED: { title: 'FAILED', short: 'No usable backup was produced.' },
}

export interface ClassifyInput {
  fatal?: string | null
  migrationTables: string[]
  tables: { name: string; status: TableStatus; count_verified?: boolean; note?: string; migration?: string | null }[]
  files: { path: string; status: 'exported' | 'failed' }[]
  filesFound: number
  listingErrors: string[]
  unexpectedEmpty: string[]
  /** allowed_members can be rebuilt from profiles (checked by the caller). */
  allowListRebuildable: boolean
}

export interface Classification {
  status: BackupStatus
  reasons: string[]
  exclusions: { table: string; kind: 'excluded' | 'restricted' | 'per_person'; why: string }[]
}

export function classify(i: ClassifyInput): Classification {
  if (i.fatal) return { status: 'FAILED', reasons: [i.fatal], exclusions: [] }
  const reasons: string[] = []
  const exclusions: Classification['exclusions'] = []
  const byName = new Map(i.tables.map((t) => [t.name, t]))

  for (const m of i.migrationTables) if (!byName.has(m)) reasons.push(`Table ${m} (defined by the migrations) is not accounted for in the backup.`)

  for (const t of i.tables) {
    switch (t.status) {
      case 'exported':
        if (!t.count_verified) reasons.push(`Table ${t.name}: exported rows were not verified against the database count.`)
        else if (PER_PERSON[t.name]) exclusions.push({ table: t.name, kind: 'per_person', why: PER_PERSON[t.name] })
        break
      case 'excluded':
        if (EXCLUDED[t.name]) exclusions.push({ table: t.name, kind: 'excluded', why: EXCLUDED[t.name] })
        else reasons.push(`Table ${t.name} was left out without a documented reason.`)
        break
      case 'restricted':
        if (!RESTRICTED[t.name]) reasons.push(`Table ${t.name} could not be read and has no documented way to rebuild it.`)
        else if (t.name === 'allowed_members' && !i.allowListRebuildable) reasons.push('allowed_members cannot be read and could NOT be rebuilt from profiles (profiles missing or incomplete).')
        else exclusions.push({ table: t.name, kind: 'restricted', why: RESTRICTED[t.name] })
        break
      case 'inaccessible':
        reasons.push(`Table ${t.name} was refused by the database (permissions): ${t.note ?? ''}`.trim())
        break
      case 'missing':
        reasons.push(`Table ${t.name}${t.migration ? ` (from migration ${t.migration})` : ''} was not found in the database. If that migration was never run this is expected, but it cannot be confirmed from here.`)
        break
      case 'failed':
        reasons.push(`Table ${t.name} was not fully exported: ${t.note ?? 'see report'}`)
        break
    }
  }
  const failedFiles = i.files.filter((f) => f.status === 'failed')
  if (failedFiles.length) reasons.push(`${failedFiles.length} Storage file(s) could not be downloaded.`)
  if (i.files.length !== i.filesFound) reasons.push(`Storage listed ${i.filesFound} files but the backup accounts for ${i.files.length}.`)
  if (i.listingErrors.length) reasons.push(`${i.listingErrors.length} Storage folder(s) could not be listed, so their files could not be inspected.`)
  for (const t of i.unexpectedEmpty) reasons.push(`${t} is empty, which never happens in a working installation.`)

  const status: BackupStatus = reasons.length ? 'INCOMPLETE' : exclusions.length ? 'COMPLETE_WITH_EXCLUSIONS' : 'COMPLETE'
  return { status, reasons, exclusions }
}

/** Checks that profiles rows contain everything needed to rebuild allowed_members. */
export function allowListFromProfiles(profiles: any[] | null): { ok: boolean; rows: { email: string; display_name: string; theme: string }[]; problems: string[] } {
  const problems: string[] = []
  if (!profiles || !profiles.length) return { ok: false, rows: [], problems: ['profiles is empty or was not exported.'] }
  const rows: { email: string; display_name: string; theme: string }[] = []
  for (const p of profiles) {
    if (typeof p.email !== 'string' || !p.email.includes('@')) problems.push(`profile ${p.id}: missing e-mail`)
    else if (typeof p.display_name !== 'string' || !p.display_name.trim()) problems.push(`profile ${p.id}: missing display name`)
    else if (p.theme !== 'blue' && p.theme !== 'green') problems.push(`profile ${p.id}: theme is not blue/green`)
    else rows.push({ email: p.email.toLowerCase(), display_name: p.display_name, theme: p.theme })
  }
  const themes = rows.map((r) => r.theme)
  if (new Set(themes).size !== themes.length) problems.push('two profiles share the same theme')
  return { ok: !problems.length && rows.length > 0, rows, problems }
}

/**
 * Final status shown to the person: the stricter of what the export found,
 * what the independent re-check of the finished ZIP found, and the ZIP's own integrity.
 */
export function finalStatus(exportStatus: BackupStatus, check: { status: BackupStatus; result: string; zipFailed: boolean } | null): BackupStatus {
  if (!check) return exportStatus === 'FAILED' ? 'FAILED' : worst(exportStatus, 'INCOMPLETE') // never trust an unchecked ZIP
  const integrity: BackupStatus = check.zipFailed ? 'FAILED' : check.result === 'INVALID' ? 'INCOMPLETE' : 'COMPLETE'
  return worst(exportStatus, check.status, integrity)
}

/** The newest history entry that is a usable backup made by this version. */
export function pickLastGood<T extends { v?: number; status: string; validation: string }>(history: T[]): T | undefined {
  return history.find((h) => h.v === 2 && isUsable(h.status as BackupStatus) && h.validation !== 'INVALID')
}
