// Backup system tests. Mock data only — nothing here talks to a real Supabase project.
import { describe, it, expect, beforeAll } from 'vitest'
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate'
import { Sha256 } from '../src/lib/backup/sha256'
import { memorySink, readZipIndex, readZipText } from '../src/lib/backup/zip'
import { runBackup, planBackup, type RunOptions } from '../src/lib/backup/exporter'
import { validateBackup } from '../src/lib/backup/validate'
import { SourceError, SupabaseSource, type BackupSource, type PageRequest, type StorageItem } from '../src/lib/backup/source'
import { tablesFromMigrations, migrationFiles } from '../src/lib/backup/schema'
import { classify, finalStatus, pickLastGood } from '../src/lib/backup/status'

const noSleep = async () => {}
const hex = async (d: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', d)), (b) => b.toString(16).padStart(2, '0')).join('')
const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`
const ts = (n: number) => `2027-01-01T00:00:00.${String(n).padStart(6, '0')}+00:00` // increasing, like now() in Postgres
const MIGRATION_TABLES = tablesFromMigrations()

// ------------------------------------------------------------------ fixture: every migration table present
function fixture(opts: { memories?: number } = {}) {
  const p1 = uuid(900001), p2 = uuid(900002)
  const data: Record<string, any[]> = {}
  for (const t of MIGRATION_TABLES) if (t !== 'spotify_connections' && t !== 'push_subscriptions') data[t] = []
  data.allowed_members = [] // RLS: the app sees no rows
  data.profiles = [
    { id: p1, email: 'cristian@x.test', display_name: 'Cristian', theme: 'blue', updated_at: ts(1) },
    { id: p2, email: 'paige@x.test', display_name: 'Paige', theme: 'green', updated_at: ts(2) },
  ]
  data.boards = [uuid(1), uuid(2), uuid(3)].map((id, i) => ({ id, theme: ['blue', 'green', 'shared'][i], title: 'B' + i, cover_path: i === 0 ? 'covers/blue/2027-01/c.jpg' : null, updated_at: ts(10 + i) }))
  data.objectives = Array.from({ length: 5 }, (_, i) => ({ id: uuid(100 + i), board_id: data.boards[i % 3].id, title: 'Goal ' + i, created_by: p1, updated_at: ts(20 + i) }))
  data.objective_images = data.objectives.map((o, i) => ({ id: uuid(200 + i), objective_id: o.id, path: `objectives/${o.id}/2027-01/${i}.jpg`, updated_at: ts(30 + i) }))
  data.memories = Array.from({ length: opts.memories ?? 2537 }, (_, i) => ({ id: uuid(10000 + i), path: i < 3 ? `memories/2027-02/m${i}.jpg` : 'demo:sunset', caption: 'm' + i, created_by: i % 2 ? p1 : p2, updated_at: ts(100 + i) }))
  data.app_settings = [{ id: uuid(300), key: 'home_photo', value: 'home/2027-01/us.jpg', updated_at: ts(40) }]
  data.relationship_milestones = [{ id: uuid(400), memory_ids: [data.memories[0].id, uuid(999999)], image_paths: [], updated_at: ts(41) }]
  data.activity_log = Array.from({ length: 1205 }, (_, i) => ({ id: uuid(50000 + i), action: 'x', actor_id: p1, updated_at: ts(5000 + i) }))
  const files: Record<string, Uint8Array> = {}
  const mk = (path: string, n: number) => (files[path] = Uint8Array.from({ length: n }, (_, i) => (i * 31 + path.length) & 255))
  mk('covers/blue/2027-01/c.jpg', 5000)
  data.objective_images.forEach((im, i) => mk(im.path, 2000 + i))
  mk('memories/2027-02/m0.jpg', 70000)
  mk('memories/2027-02/m1.jpg', 300)
  // m2 is referenced but not in Storage
  mk('home/2027-01/us.jpg', 1234)
  mk('home/2027-01/orphan.jpg', 99)
  // 009: a place with a photo, linked to an event, with a visit
  data.map_places = [{ id: uuid(600), name: 'Bondi', lat: -33.89, lng: 151.27, photo_path: 'places/2027-03/bondi.jpg', created_by: p2, updated_at: ts(60) }]
  data.calendar_events = [{ id: uuid(700), title: 'Swim', owner: 'shared', is_private: false, created_by: p1, updated_at: ts(61) }]
  data.calendar_event_places = [{ id: uuid(701), event_id: uuid(700), place_id: uuid(600), label: 'Bondi', updated_at: ts(62) }]
  data.map_place_visits = [{ id: uuid(602), place_id: uuid(600), event_id: uuid(700), visited_on: '2027-03-01', created_by: p2, updated_at: ts(63) }]
  mk('places/2027-03/bondi.jpg', 4321)
  // 010: a recipe with a cover and a gallery photo, planned (at Bondi, with an event), a list, the pantry
  data.kitchen_categories = [{ id: uuid(800), kind: 'shop', name: 'Dairy & Eggs', updated_at: ts(70) }, { id: uuid(801), kind: 'recipe', name: 'Dinner', updated_at: ts(70) }]
  data.ingredients = [{ id: uuid(810), name: 'Egg', name_key: 'egg', shop_category_id: uuid(800), created_by: p1, updated_at: ts(71) }]
  data.recipes = [{ id: uuid(820), title: 'Omelette', cover_path: 'recipes/2027-04/omelette.jpg', photo_paths: ['recipes/2027-04/step.jpg'], category_ids: [uuid(801)], created_by: p1, updated_at: ts(72) }]
  data.recipe_ingredients = [{ id: uuid(821), recipe_id: uuid(820), ingredient_id: uuid(810), name: 'eggs', quantity: 3, unit: 'pc', updated_at: ts(73) }]
  data.planned_meals = [{ id: uuid(830), meal_date: '2027-04-02', slot: 'dinner', recipe_id: uuid(820), place_id: uuid(600), calendar_event_id: uuid(700), snapshot: { title: 'Omelette' }, deducted_by: p2, created_by: p2, updated_at: ts(74) }]
  data.shopping_lists = [{ id: uuid(840), name: 'Week', created_by: p1, updated_at: ts(75) }]
  data.pantry_items = [{ id: uuid(850), ingredient_id: uuid(810), name: 'Egg', quantity: 6, unit: 'pc', category_id: uuid(800), created_by: p1, updated_at: ts(76) }]
  data.shopping_items = [{ id: uuid(841), list_id: uuid(840), ingredient_id: uuid(810), name: 'Egg', quantity: 6, unit: 'pc', category_id: uuid(800), pantry_item_id: uuid(850), purchased: true, purchased_by: p2, updated_at: ts(77) }]
  data.pantry_movements = [{ id: uuid(860), pantry_item_id: uuid(850), ingredient_id: uuid(810), name: 'Egg', change: 6, unit: 'pc', reason: 'purchase', shopping_item_id: uuid(841), meal_id: uuid(830), created_by: p2, updated_at: ts(78) }]
  mk('recipes/2027-04/omelette.jpg', 3210)
  // 011: the person making the backup (p1) sees their personal money and the shared money
  data.fin_categories = [{ id: uuid(900), visibility: 'shared', owner_id: null, kind: 'expense', name: 'Restaurants', updated_at: ts(80) }]
  data.fin_accounts = [{ id: uuid(901), visibility: 'personal', owner_id: p1, name: 'Mine', currency: 'EUR', updated_at: ts(81) }, { id: uuid(902), visibility: 'shared', owner_id: p2, name: 'Joint', currency: 'EUR', updated_at: ts(81) }]
  data.fin_transactions = [
    { id: uuid(910), visibility: 'personal', owner_id: p1, kind: 'expense', direction: 'out', title: 'Dinner', amount: 100, currency: 'EUR', date: '2027-04-02', account_id: uuid(901), category_id: uuid(900), receipt_path: `finance/personal/${p1}/2027-04/dinner.jpg`, place_id: uuid(600), updated_at: ts(82) },
    { id: uuid(911), visibility: 'personal', owner_id: p1, kind: 'transfer', direction: 'out', title: 'To joint', amount: 500, currency: 'EUR', date: '2027-04-03', account_id: uuid(901), transfer_id: uuid(919), updated_at: ts(82) },
    { id: uuid(912), visibility: 'shared', owner_id: p1, kind: 'transfer', direction: 'in', title: 'From me', amount: 500, currency: 'EUR', date: '2027-04-03', account_id: uuid(902), transfer_id: uuid(919), updated_at: ts(82) },
    { id: uuid(913), visibility: 'shared', owner_id: p2, kind: 'expense', direction: 'out', title: 'Rent', amount: 1200, currency: 'EUR', date: '2027-04-01', account_id: uuid(902), receipt_path: 'finance/shared/2027-04/rent.jpg', updated_at: ts(82) },
  ]
  data.fin_splits = [{ id: uuid(920), title: 'Dinner', date: '2027-04-02', total: 100, currency: 'EUR', category_id: uuid(900), paid_by: p1, other_user: p2, payer_share: 60, other_share: 40, transaction_id: uuid(910), updated_at: ts(83) }]
  data.fin_settlements = [{ id: uuid(921), from_user: p2, to_user: p1, amount: 40, currency: 'EUR', date: '2027-04-05', updated_at: ts(84) }]
  data.fin_goals = [{ id: uuid(930), visibility: 'shared', owner_id: p2, name: 'Japan', target_amount: 6000, currency: 'EUR', objective_id: null, updated_at: ts(85) }]
  data.fin_goal_entries = [{ id: uuid(931), goal_id: uuid(930), kind: 'contribution', amount: 500, date: '2027-04-03', transaction_id: uuid(912), updated_at: ts(86) }]
  for (const t of ['fin_budgets', 'fin_budget_amounts', 'fin_recurring', 'fin_imports', 'fin_scenarios', 'fin_fx_rates']) data[t] = []
  // 012: Our Future — an opened letter (content readable) and a sealed one for p1 (envelope only)
  data.experience_categories = [{ id: uuid(940), name: 'Travel', color: '#3f9c9c', position: 1, is_default: true, updated_at: ts(87) }]
  data.bucket_list_items = [{ id: uuid(941), title: 'Japan', status: 'planned', category_id: uuid(940), place_id: uuid(600), cover_path: 'experiences/2027-04/japan.jpg', done: false, created_by: p1, updated_at: ts(88) }]
  data.rewards = [{ id: uuid(950), name: 'Dinner out', owner: 'shared', condition_kind: 'experience', experience_id: uuid(941), image_path: 'rewards/2027-04/dinner.jpg', created_by: p1, updated_at: ts(89) }]
  data.reward_redemptions = [{ id: uuid(951), reward_id: uuid(950), redeemed_by: p1, redeemed_on: '2027-04-06', transaction_id: uuid(913), updated_at: ts(90) }]
  data.future_letters = [
    { id: uuid(960), kind: 'personal', author_id: p1, recipient_id: null, status: 'sealed', unlock_date: '2027-04-01', unlock_tz: 'UTC', unlock_at: '2027-04-01T00:00:00Z', updated_at: ts(91) },
    { id: uuid(961), kind: 'to_partner', author_id: p2, recipient_id: p1, status: 'sealed', unlock_date: '2027-12-31', unlock_tz: 'UTC', unlock_at: '2027-12-31T00:00:00Z', updated_at: ts(91) },
  ]
  data.future_letter_details = [{ id: uuid(962), letter_id: uuid(960), title: 'To me', cover_path: `letters/${uuid(960)}/cover.jpg`, updated_at: ts(92) }]
  data.future_letter_parts = [{ id: uuid(963), letter_id: uuid(960), writer_id: p1, body: 'Hello', updated_at: ts(92) }]
  data.future_letter_files = [{ id: uuid(964), letter_id: uuid(960), path: `letters/${uuid(960)}/photo.jpg`, added_by: p1, updated_at: ts(92) }]
  mk('experiences/2027-04/japan.jpg', 1500)
  mk('rewards/2027-04/dinner.jpg', 1600)
  mk(`letters/${uuid(960)}/cover.jpg`, 1700)
  mk(`letters/${uuid(960)}/photo.jpg`, 1800)
  mk(`finance/personal/${p1}/2027-04/dinner.jpg`, 2222)
  mk('finance/shared/2027-04/rent.jpg', 3333)
  mk('recipes/2027-04/step.jpg', 1111)
  return { data, files }
}

class MockSource implements BackupSource {
  kind = 'mock' as const
  bucket = 'vision'
  calls: string[] = []
  cap = 1000 // Supabase "Max rows"
  pageFailures: Record<string, number> = {}
  pageAlwaysFail = new Set<string>()
  dropRows: Record<string, number> = {}
  countError: Record<string, SourceError> = {}
  duplicateInPage = new Set<string>()
  noIdTables = new Set<string>()
  /** called before each page of a table is served (to simulate edits while exporting) */
  onPage: (t: string, n: number) => void = () => {}
  pageCalls: Record<string, number> = {}
  downloadFail: Record<string, number> = {}
  corrupt = new Set<string>()
  listFail = new Set<string>()
  authExpireOnce = false
  refreshOk = true
  listPage = 0
  constructor(public data: Record<string, any[]>, public files: Record<string, Uint8Array>, public discovered: string[] = []) {}
  private guard(t: string) {
    if (t === 'spotify_connections') throw new Error('spotify_connections must never be touched')
    if (t === 'push_subscriptions') throw new Error('push_subscriptions must never be touched')
    if (this.countError[t]) throw this.countError[t]
    if (!(t in this.data)) throw new SourceError('missing', `relation "public.${t}" does not exist`, 404)
  }
  async who() { return { id: 'u', email: 'cristian@x.test' } }
  async discoverTables() { return { tables: this.discovered, method: 'mock' } }
  async count(t: string) {
    this.calls.push('count:' + t)
    this.guard(t)
    return this.data[t].length
  }
  async latest(t: string, col: string) {
    this.calls.push('latest:' + t)
    this.guard(t)
    const rows = this.data[t]
    if (rows.length && !rows.some((r) => col in r)) throw new SourceError('missing', `column ${t}.${col} does not exist`)
    const v = rows.map((r) => r[col]).filter((x) => x != null).map(String).sort()
    return v.length ? v[v.length - 1] : null
  }
  async page(t: string, req: PageRequest) {
    this.calls.push('page:' + t)
    this.guard(t)
    this.pageCalls[t] = (this.pageCalls[t] ?? 0) + 1
    this.onPage(t, this.pageCalls[t])
    if (this.authExpireOnce) {
      this.authExpireOnce = false
      throw new SourceError('auth', 'JWT expired', 401)
    }
    if (this.pageAlwaysFail.has(t)) throw new SourceError('transient', 'HTTP 503')
    if (this.pageFailures[t] > 0) {
      this.pageFailures[t]--
      throw new SourceError('transient', 'Failed to fetch')
    }
    const lim = Math.min(req.limit, this.cap)
    let rows = [...this.data[t]]
    if (this.dropRows[t]) rows = rows.slice(0, rows.length - this.dropRows[t])
    if (req.offset !== undefined) {
      if (req.orderBy?.length) rows.sort((a, b) => req.orderBy!.map((c) => String(a[c]).localeCompare(String(b[c]))).find((x) => x !== 0) ?? 0)
      return rows.slice(req.offset, req.offset + lim)
    }
    if (this.noIdTables.has(t)) throw new SourceError('missing', `column ${t}.id does not exist`)
    rows.sort((a, b) => String(a.id).localeCompare(String(b.id)))
    const out = rows.filter((r) => !req.afterId || String(r.id) > req.afterId).slice(0, lim)
    if (this.duplicateInPage.has(t) && out.length > 1) out.splice(1, 0, { ...out[0] })
    return out
  }
  async list(prefix: string, offset: number, limit: number) {
    if (this.listFail.has(prefix)) throw new SourceError('other', 'listing refused')
    const base = prefix ? prefix + '/' : ''
    const names = new Map<string, StorageItem>()
    for (const k of Object.keys(this.files).sort()) {
      if (!k.startsWith(base)) continue
      const rest = k.slice(base.length)
      const i = rest.indexOf('/')
      const name = i < 0 ? rest : rest.slice(0, i)
      if (!names.has(name)) names.set(name, i < 0 ? { name, isFolder: false, size: this.files[k].length } : { name, isFolder: true })
    }
    const lim = this.listPage || limit
    return [...names.values()].slice(offset, offset + lim)
  }
  async download(path: string) {
    this.calls.push('download:' + path)
    if (this.downloadFail[path] > 0) {
      this.downloadFail[path]--
      throw new SourceError('transient', 'network error')
    }
    const d = this.files[path]
    if (!d) throw new SourceError('missing', 'Object not found')
    return new Blob([this.corrupt.has(path) ? d.slice(0, d.length - 1) : d])
  }
  async refreshAuth() { return this.refreshOk }
}

async function run(src: BackupSource, extra: RunOptions = {}) {
  const res = await runBackup(src, memorySink(), { sleep: noSleep, app: { version: 'test', commit: 'abc' }, ...extra })
  const report = res.zip ? await validateBackup(res.zip) : null
  const final = finalStatus(res.status, report && { status: report.status, result: report.result, zipFailed: report.checks.zip.state === 'fail' })
  return { ...res, report, final }
}
const tableOf = (r: any, n: string) => r.manifest.tables.find((t: any) => t.name === n)
async function entries(zip: Blob) {
  return unzipSync(new Uint8Array(await zip.arrayBuffer()))
}
async function rezip(zip: Blob, change: (e: Record<string, Uint8Array>) => void) {
  const e = await entries(zip)
  change(e)
  return new Blob([zipSync(e)])
}

// ------------------------------------------------------------------ basics
describe('basics', () => {
  it('SHA-256 matches WebCrypto for many sizes and chunkings', async () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 100_003]) {
      const d = Uint8Array.from({ length: n }, (_, i) => (i * 7 + n) & 255)
      const h = new Sha256()
      for (let i = 0; i < n; i += 37) h.update(d.subarray(i, Math.min(n, i + 37)))
      expect(h.hex()).toBe(await hex(d))
    }
  })
  it('the migrations define 73 tables (008 added 2, 009 added 7, 010 added 9, 011 added 13, 012 added 8, 014 added 3); all but the two by-design ones have an id uuid primary key', () => {
    expect(MIGRATION_TABLES.length).toBe(73)
    for (const [, sql] of migrationFiles) {
      for (const m of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z0-9_]+)\s*\(([\s\S]*?)\n\);/gi)) {
        const hasId = /^\s*id\s+uuid\s+primary key/im.test(m[2])
        if (m[1] === 'allowed_members' || m[1] === 'spotify_connections') expect(hasId).toBe(false)
        else expect(hasId, m[1]).toBe(true)
      }
    }
  })
  it('every table the backup reads has updated_at kept current by a trigger (needed for change detection)', () => {
    const sql = migrationFiles.map(([, s]) => s).join('\n')
    const triggered = new Set<string>()
    for (const m of sql.matchAll(/foreach\s+t\s+in\s+array\s+array\s*\[([\s\S]*?)\]\s*loop([\s\S]*?)end loop/gi))
      if (/touch_updated_at/.test(m[2])) for (const t of m[1].matchAll(/'([a-z_]+)'/g)) triggered.add(t[1])
    for (const m of sql.matchAll(/create trigger \S+ before update on public\.([a-z_]+)[^;]*touch_updated_at/gi)) triggered.add(m[1])
    for (const [, s2] of migrationFiles)
      for (const m of s2.matchAll(/create\s+table\s+if\s+not\s+exists\s+public\.([a-z0-9_]+)\s*\(([\s\S]*?)\n\);/gi)) {
        if (m[1] === 'allowed_members') {
          expect(/^\s*(updated_at|created_at)\s/m.test(m[2])).toBe(false) // never readable; documented as such
          continue
        }
        expect(/^\s*updated_at\s+timestamptz\s+not null default now\(\)/m.test(m[2]), m[1]).toBe(true)
        expect(triggered.has(m[1]), `${m[1]} has a touch_updated_at trigger`).toBe(true)
      }
  })
  it('the allow-list is described as a PARTIAL rebuild everywhere, never as exact', async () => {
    const { RESTRICTED } = await import('../src/lib/backup/schema')
    const { NOT_INCLUDED } = await import('../src/lib/backup/exporter')
    const { allowListSql } = await import('../src/lib/backup/readme')
    expect(RESTRICTED.allowed_members).toMatch(/PARTLY/)
    expect(RESTRICTED.allowed_members).toMatch(/never signed up cannot be recovered/)
    expect(NOT_INCLUDED.join(' ')).toMatch(/PARTIAL rebuild/)
    expect(allowListSql([{ email: 'a@b.c', display_name: 'A', theme: 'blue' }])).toMatch(/NOT an exact copy/)
  })
  it('profiles holds every column needed to rebuild allowed_members', () => {
    const sql = migrationFiles.map(([, s]) => s).join('\n')
    const cols = (t: string) => [...(sql.match(new RegExp(`create table if not exists public\\.${t} \\(([\\s\\S]*?)\\n\\);`))![1].matchAll(/^\s*([a-z_]+)\s/gm))].map((m) => m[1])
    for (const c of cols('allowed_members')) expect(cols('profiles')).toContain(c)
  })
})

// ------------------------------------------------------------------ the 14 required scenarios
describe('required scenarios', () => {
  it('1. all tables export successfully → COMPLETE WITH EXCLUSIONS (the best possible for this project), confirmed by the re-check', async () => {
    const { data, files } = fixture()
    const src = new MockSource(data, files)
    const r = await run(src)
    expect(r.status).toBe('COMPLETE_WITH_EXCLUSIONS')
    expect(r.report!.status).toBe('COMPLETE_WITH_EXCLUSIONS')
    expect(r.report!.result).not.toBe('INVALID')
    expect(r.final).toBe('COMPLETE_WITH_EXCLUSIONS')
    // every migration table has an explicit final status
    for (const t of MIGRATION_TABLES) expect(tableOf(r, t)?.status, t).toBeTruthy()
    expect(r.manifest.tables.filter((t: any) => t.status === 'exported').length).toBe(70) // 73 − spotify_connections − push_subscriptions − allowed_members
    expect(r.report!.recordsChecked).toBe(r.manifest.totals.records)
    expect(r.report!.filesOk).toBe(Object.keys(files).length)
    // activity_log exported in full, not just 300
    expect(tableOf(r, 'activity_log').records).toBe(1205)
    // 009: the new tables are exported, and private calendar events are documented as per-person
    for (const t of ['calendar_events', 'calendar_categories', 'map_places', 'map_place_visits', 'calendar_event_places']) expect(tableOf(r, t)?.status, t).toBe('exported')
    expect(r.report!.exclusions.find((x: any) => x.table === 'calendar_events')?.kind).toBe('per_person')
    expect(r.report!.exclusions.find((x: any) => x.table === 'map_places')).toBeUndefined()
    expect(r.manifest.files.some((f: any) => f.path === 'places/2027-03/bondi.jpg' && f.status === 'exported')).toBe(true)
    expect(tableOf(r, 'map_places').records).toBe(1)
    // 010: every kitchen table exported in full (all shared, nothing hidden by RLS), recipe photos included
    for (const t of ['kitchen_categories', 'ingredients', 'recipes', 'recipe_ingredients', 'planned_meals', 'shopping_lists', 'shopping_items', 'pantry_items', 'pantry_movements']) {
      expect(tableOf(r, t)?.status, t).toBe('exported')
      expect(tableOf(r, t)?.records, t).toBe(data[t].length)
      expect(r.report!.exclusions.find((x: any) => x.table === t), t).toBeUndefined()
    }
    for (const f of ['recipes/2027-04/omelette.jpg', 'recipes/2027-04/step.jpg']) expect(r.manifest.files.some((x: any) => x.path === f && x.status === 'exported'), f).toBe(true)
    // 011: finance tables exported; the personal ones are flagged as per person (the other person's are invisible by design)
    for (const t of ['fin_accounts', 'fin_transactions', 'fin_goals', 'fin_goal_entries', 'fin_splits', 'fin_settlements', 'fin_categories']) {
      expect(tableOf(r, t)?.status, t).toBe('exported')
      expect(tableOf(r, t)?.records, t).toBe(data[t].length)
    }
    for (const t of ['fin_accounts', 'fin_transactions', 'fin_goals', 'fin_budgets', 'fin_recurring', 'fin_scenarios']) expect(r.report!.exclusions.some((x: any) => x.table === t && x.kind === 'per_person'), t).toBe(true)
    for (const t of ['fin_splits', 'fin_settlements', 'fin_fx_rates']) expect(r.report!.exclusions.find((x: any) => x.table === t), t).toBeUndefined()
    // receipts from the finance bucket, yours and shared
    for (const f of [`finance/personal/${uuid(900001)}/2027-04/dinner.jpg`, 'finance/shared/2027-04/rent.jpg']) expect(r.manifest.files.some((x: any) => x.path === f && x.status === 'exported' && x.zip_path === `files/${f}`), f).toBe(true)
    // 012: Our Future exported; letters flagged per person; the sealed letter is counted as "content not included"
    for (const t of ['experience_categories', 'bucket_list_items', 'rewards', 'reward_redemptions', 'future_letters', 'future_letter_details', 'future_letter_parts', 'future_letter_files']) {
      expect(tableOf(r, t)?.status, t).toBe('exported')
      expect(tableOf(r, t)?.records, t).toBe(data[t].length)
    }
    for (const t of ['future_letters', 'future_letter_details', 'future_letter_parts', 'future_letter_files', 'future_letter_marks']) expect(r.report!.exclusions.some((x: any) => x.table === t && x.kind === 'per_person'), t).toBe(true)
    for (const t of ['rewards', 'bucket_list_items', 'experience_categories']) expect(r.report!.exclusions.find((x: any) => x.table === t), t).toBeUndefined()
    expect(r.manifest.future_letters).toEqual(expect.objectContaining({ envelopes: 2, content_not_included: 1 }))
    expect(r.issues.some((i: any) => i.target === 'future_letters' && /1 sealed letter/.test(i.message))).toBe(true)
    for (const f of ['experiences/2027-04/japan.jpg', 'rewards/2027-04/dinner.jpg', `letters/${uuid(960)}/cover.jpg`, `letters/${uuid(960)}/photo.jpg`])
      expect(r.manifest.files.some((x: any) => x.path === f && x.status === 'exported' && x.zip_path === `files/${f}`), f).toBe(true)
    expect(r.manifest.integrity_summary?.file_references?.missing ?? 0).toBe(0)
  })

  it('2. a missing table → INCOMPLETE, named with its migration', async () => {
    const { data, files } = fixture({ memories: 20 })
    delete data.music_tracks
    const r = await run(new MockSource(data, files))
    expect(tableOf(r, 'music_tracks').status).toBe('missing')
    expect(r.status).toBe('INCOMPLETE')
    expect(r.final).toBe('INCOMPLETE')
    expect(r.reasons.join(' ')).toMatch(/music_tracks.*006_soundtrack_prefs\.sql/)
    expect(r.report!.status).toBe('INCOMPLETE')
  })

  it('3. an inaccessible table → INCOMPLETE (never an empty success)', async () => {
    const { data, files } = fixture({ memories: 20 })
    const src = new MockSource(data, files)
    src.countError.boards = new SourceError('permission', 'permission denied for table boards', 403)
    const r = await run(src)
    expect(tableOf(r, 'boards').status).toBe('inaccessible')
    expect(r.status).toBe('INCOMPLETE')
    expect(r.final).toBe('INCOMPLETE')
  })

  it('4. an excluded table is reported, documented and never queried', async () => {
    const { data, files } = fixture({ memories: 20 })
    const src = new MockSource(data, files)
    const r = await run(src)
    expect(src.calls.some((c) => c.includes('spotify_connections'))).toBe(false)
    expect(tableOf(r, 'spotify_connections').status).toBe('excluded')
    expect(r.exclusions.map((x) => x.table)).toEqual(expect.arrayContaining(['spotify_connections', 'allowed_members']))
    const readme = await readZipText(r.zip!, (await readZipIndex(r.zip!)).find((e) => e.name === 'README.txt')!)
    expect(readme).toMatch(/spotify_connections\s+EXCLUDED/)
    expect(readme).toMatch(/Settings → Spotify → Connect/)
    expect(r.report!.checks.exclusions.messages.join(' ')).toMatch(/spotify_connections/)
  })

  it('4b. push_subscriptions (014, device secrets) is excluded and never queried; notifications and prefs are per person', async () => {
    const { data, files } = fixture({ memories: 5 })
    const src = new MockSource(data, files)
    const r = await run(src)
    expect(src.calls.some((c) => c.includes('push_subscriptions'))).toBe(false)
    expect(tableOf(r, 'push_subscriptions').status).toBe('excluded')
    expect(tableOf(r, 'notifications').status).toBe('exported')
    expect(tableOf(r, 'notification_prefs').status).toBe('exported')
    expect(r.exclusions).toEqual(expect.arrayContaining([
      expect.objectContaining({ table: 'push_subscriptions', kind: 'excluded' }),
    ]))
    expect(r.status).toBe('COMPLETE_WITH_EXCLUSIONS')
    const readme = await readZipText(r.zip!, (await readZipIndex(r.zip!)).find((e) => e.name === 'README.txt')!)
    expect(readme).toMatch(/push_subscriptions\s+EXCLUDED/)
  })

  it('5. tables with more than 1,000 rows export fully, even when the server returns only 300 per page', async () => {
    const { data, files } = fixture()
    const src = new MockSource(data, files)
    src.cap = 300
    const r = await run(src)
    expect(tableOf(r, 'memories').records).toBe(2537)
    expect(tableOf(r, 'memories').pages).toBe(10) // 9 pages of rows + the empty page that ends it
    expect(r.final).toBe('COMPLETE_WITH_EXCLUSIONS')
  })

  it('6a. a table that changes while being read is read again and verified', async () => {
    const { data, files } = fixture({ memories: 1500 })
    const src = new MockSource(data, files)
    let edited = false
    src.onPage = (t, n) => {
      if (t === 'memories' && n === 2 && !edited) {
        edited = true
        data.memories.push({ id: uuid(5), path: 'demo:x', caption: 'added during export', updated_at: ts(99999) })
      }
    }
    const r = await run(src)
    const t = tableOf(r, 'memories')
    expect(t.read_attempts).toBe(2)
    expect(t.records).toBe(1501)
    expect(r.issues.some((i) => /Changed while being read/.test(i.message))).toBe(true)
    expect(r.final).toBe('COMPLETE_WITH_EXCLUSIONS')
  })

  it('6b. a table that keeps changing is marked failed → INCOMPLETE', async () => {
    const { data, files } = fixture({ memories: 1500 })
    const src = new MockSource(data, files)
    let k = 0
    src.onPage = (t, n) => {
      if (t === 'memories' && n % 2 === 0) data.memories[0] = { ...data.memories[0], caption: 'edit ' + k, updated_at: ts(200000 + ++k) }
    }
    const r = await run(src)
    expect(tableOf(r, 'memories').status).toBe('failed')
    expect(tableOf(r, 'memories').read_attempts).toBe(3)
    expect(r.final).toBe('INCOMPLETE')
  })

  it('6c. an edit that keeps the row count the same is still detected (updated_at)', async () => {
    const { data, files } = fixture({ memories: 1500 })
    const src = new MockSource(data, files)
    let done = false
    src.onPage = (t, n) => {
      if (t === 'memories' && n === 2 && !done) {
        done = true
        data.memories[0] = { ...data.memories[0], caption: 'edited', updated_at: ts(300000) }
      }
    }
    const r = await run(src)
    expect(tableOf(r, 'memories').read_attempts).toBe(2)
    const rows = JSON.parse(await readZipText(r.zip!, (await readZipIndex(r.zip!)).find((e) => e.name === 'data/memories.json')!))
    expect(rows.find((x: any) => x.id === data.memories[0].id).caption).toBe('edited')
  })

  it('7. duplicate rows inside a page are skipped, counted and reported', async () => {
    const { data, files } = fixture({ memories: 20 })
    const src = new MockSource(data, files)
    src.duplicateInPage.add('memories')
    const r = await run(src)
    expect(tableOf(r, 'memories').records).toBe(20)
    expect(tableOf(r, 'memories').duplicates_skipped).toBeGreaterThan(0)
    expect(r.report!.checks.counts.state).not.toBe('fail')
    expect(r.final).toBe('COMPLETE_WITH_EXCLUSIONS')
  })

  it('8. a Storage folder that cannot be listed → INCOMPLETE', async () => {
    const { data, files } = fixture({ memories: 20 })
    const src = new MockSource(data, files)
    src.listFail.add('memories/2027-02')
    const r = await run(src)
    expect(r.manifest.listing_errors.length).toBe(1)
    expect(r.status).toBe('INCOMPLETE')
    expect(r.report!.status).toBe('INCOMPLETE')
    expect(r.final).toBe('INCOMPLETE')
  })

  it('9. a file that fails to download → INCOMPLETE; retrying can recover it', async () => {
    const { data, files } = fixture({ memories: 20 })
    const src = new MockSource(data, files)
    src.downloadFail['home/2027-01/us.jpg'] = Infinity
    const r = await run(src, { onFailedFiles: async () => 'continue' })
    expect(r.final).toBe('INCOMPLETE')
    expect(r.report!.result).not.toBe('INVALID') // the ZIP is sound, honestly incomplete
    const again = new MockSource(fixture({ memories: 20 }).data, files)
    again.downloadFail['home/2027-01/us.jpg'] = 4
    const r2 = await run(again, { onFailedFiles: async () => 'retry' })
    expect(r2.final).toBe('COMPLETE_WITH_EXCLUSIONS')
  })

  it('10. a downloaded file with the wrong size is rejected → INCOMPLETE', async () => {
    const { data, files } = fixture({ memories: 20 })
    const src = new MockSource(data, files)
    src.corrupt.add('memories/2027-02/m0.jpg')
    const r = await run(src)
    expect(r.manifest.files.find((f: any) => f.path === 'memories/2027-02/m0.jpg').error).toMatch(/bytes but Storage lists/)
    expect(r.final).toBe('INCOMPLETE')
  })

  describe('11–13. damage and false claims', () => {
    let good: Blob
    let incomplete: Blob
    beforeAll(async () => {
      const { data, files } = fixture({ memories: 50 })
      good = (await run(new MockSource(data, files))).zip!
      const src = new MockSource(fixture({ memories: 50 }).data, files)
      src.downloadFail['home/2027-01/us.jpg'] = Infinity
      incomplete = (await run(src)).zip!
    })

    it('a sound ZIP passes every check', async () => {
      const v = await validateBackup(good)
      expect(v.errors).toEqual([])
      expect(v.status).toBe('COMPLETE_WITH_EXCLUSIONS')
    })

    it('11a. a changed byte inside a photo is caught (ZIP checksum) → FAILED', async () => {
      const idx = await readZipIndex(good)
      const e = idx.find((x) => x.name === 'files/memories/2027-02/m0.jpg')!
      const buf = new Uint8Array(await good.arrayBuffer())
      const dv = new DataView(buf.buffer)
      buf[e.localOffset + 30 + dv.getUint16(e.localOffset + 26, true) + dv.getUint16(e.localOffset + 28, true) + 10] ^= 0xff
      const v = await validateBackup(new Blob([buf]))
      expect(v.checks.zip.state).toBe('fail')
      expect(finalStatus('COMPLETE_WITH_EXCLUSIONS', { status: v.status, result: v.result, zipFailed: true })).toBe('FAILED')
    })

    it('11b. a truncated ZIP cannot be opened → FAILED', async () => {
      const v = await validateBackup(good.slice(0, Math.floor(good.size / 2)))
      expect(v.result).toBe('INVALID')
      expect(v.status).toBe('FAILED')
    })

    it('12. a corrupted JSON table (valid ZIP, broken content) → INVALID and INCOMPLETE', async () => {
      const bad = await rezip(good, (e) => {
        const txt = strFromU8(e['data/memories.json'])
        e['data/memories.json'] = strToU8(txt.replace('"caption":"m3"', '"caption":"m3'))
      })
      const v = await validateBackup(bad)
      expect(v.checks.zip.state).toBe('pass') // the ZIP itself is fine
      expect(v.checks.json.state).toBe('fail')
      expect(v.status).toBe('INCOMPLETE')
      expect(finalStatus('COMPLETE_WITH_EXCLUSIONS', { status: v.status, result: v.result, zipFailed: false })).toBe('INCOMPLETE')
    })

    it('12b. rows silently removed from a table file are caught by the hash and the count', async () => {
      const bad = await rezip(good, (e) => {
        const lines = strFromU8(e['data/memories.json']).split('\n')
        lines.splice(2, 1)
        e['data/memories.json'] = strToU8(lines.join('\n'))
      })
      const v = await validateBackup(bad)
      expect(v.errors.join(' ')).toMatch(/SHA-256/)
      expect(v.status).toBe('INCOMPLETE')
    })

    it('13a. a manifest that claims COMPLETE despite a missing file is flagged and downgraded', async () => {
      const lie = await rezip(incomplete, (e) => {
        const m = JSON.parse(strFromU8(e['manifest.json']))
        m.status = 'COMPLETE'
        m.status_reasons = []
        e['manifest.json'] = strToU8(JSON.stringify(m))
      })
      const v = await validateBackup(lie)
      expect(v.result).toBe('INVALID')
      expect(v.checks.completeness.messages.join(' ')).toMatch(/claims COMPLETE/)
      expect(v.status).toBe('INCOMPLETE')
    })

    it('13b. a manifest that quietly drops a table from its list is caught', async () => {
      const lie = await rezip(good, (e) => {
        const m = JSON.parse(strFromU8(e['manifest.json']))
        m.tables = m.tables.filter((t: any) => t.name !== 'objectives')
        m.totals.tables_included -= 1
        m.totals.tables_seen -= 1
        m.totals.records -= 5
        e['manifest.json'] = strToU8(JSON.stringify(m))
      })
      const v = await validateBackup(lie)
      expect(v.status).toBe('INCOMPLETE')
      expect(v.reasons.join(' ')).toMatch(/objectives.*not accounted for/)
      expect(v.result).toBe('INVALID') // the data file is in the ZIP but not listed, and the claim is too strong
    })

    it('13c. a manifest that turns a missing table into "excluded" is not accepted', async () => {
      const lie = await rezip(good, (e) => {
        const m = JSON.parse(strFromU8(e['manifest.json']))
        const t = m.tables.find((x: any) => x.name === 'objectives')
        t.status = 'excluded'
        e['manifest.json'] = strToU8(JSON.stringify(m))
      })
      const v = await validateBackup(lie)
      expect(v.status).toBe('INCOMPLETE')
      expect(v.reasons.join(' ')).toMatch(/objectives was left out without a documented reason/)
    })
  })

  it('14. documented exclusions: allow-list rebuilt from profiles, with SQL in the right order', async () => {
    const { data, files } = fixture({ memories: 20 })
    const r = await run(new MockSource(data, files))
    expect(tableOf(r, 'allowed_members').status).toBe('restricted')
    const idx = await readZipIndex(r.zip!)
    const sql = await readZipText(r.zip!, idx.find((e) => e.name === 'reconstruction/allowed_members.sql')!)
    expect(sql).toContain("('cristian@x.test', 'Cristian', 'blue')")
    expect(sql).toContain("('paige@x.test', 'Paige', 'green')")
    expect(sql).toMatch(/on conflict \(email\) do nothing/)
    const readme = await readZipText(r.zip!, idx.find((e) => e.name === 'README.txt')!)
    expect(readme.indexOf('allowed_members.sql')).toBeLessThan(readme.indexOf('Authentication → Users'))
    expect(r.final).toBe('COMPLETE_WITH_EXCLUSIONS')
  })

  it('14b. if profiles cannot rebuild the allow-list, the exclusion is NOT accepted → INCOMPLETE', async () => {
    const { data, files } = fixture({ memories: 20 })
    data.profiles[1].theme = null
    const r = await run(new MockSource(data, files))
    expect(r.status).toBe('INCOMPLETE')
    expect(r.reasons.join(' ')).toMatch(/allowed_members.*could NOT be rebuilt/)
  })
})

// ------------------------------------------------------------------ more edge cases
describe('more edge cases', () => {
  it('a table without an id column is paged by position in a stable order and verified', async () => {
    const { data, files } = fixture({ memories: 10 })
    data.mystery = Array.from({ length: 2300 }, (_, i) => ({ code: 'k' + String(i).padStart(5, '0'), note: 'n' + i, created_at: ts(i) }))
    const src = new MockSource(data, files, ['mystery'])
    src.noIdTables.add('mystery')
    src.cap = 1000
    const r = await run(src)
    const t = tableOf(r, 'mystery')
    expect(t.pagination).toBe('offset:all-columns')
    expect(t.records).toBe(2300)
    expect(t.status).toBe('exported')
  })

  it('rows hidden by a lower count than reality are never accepted', async () => {
    const { data, files } = fixture({ memories: 30 })
    const src = new MockSource(data, files)
    src.dropRows.memories = 5
    const r = await run(src)
    expect(tableOf(r, 'memories').status).toBe('failed')
    expect(r.final).toBe('INCOMPLETE')
  })

  it('retries transient page failures and still completes', async () => {
    const { data, files } = fixture({ memories: 30 })
    const src = new MockSource(data, files)
    src.pageFailures.memories = 2
    const r = await run(src)
    expect(r.final).toBe('COMPLETE_WITH_EXCLUSIONS')
  })

  it('a table that keeps failing → INCOMPLETE', async () => {
    const { data, files } = fixture({ memories: 30 })
    const src = new MockSource(data, files)
    src.pageAlwaysFail.add('objectives')
    const r = await run(src)
    expect(tableOf(r, 'objectives').status).toBe('failed')
    expect(r.final).toBe('INCOMPLETE')
  })

  it('renews an expired session once; FAILS clearly when it cannot', async () => {
    const a = new MockSource(fixture({ memories: 10 }).data, fixture().files)
    a.authExpireOnce = true
    expect((await run(a)).final).toBe('COMPLETE_WITH_EXCLUSIONS')
    const b = new MockSource(fixture({ memories: 10 }).data, fixture().files)
    b.authExpireOnce = true
    b.refreshOk = false
    const r = await run(b)
    expect(r.final).toBe('FAILED')
    expect(r.zip).toBeNull()
  })

  it('lists Storage across tiny pages without double counting', async () => {
    const { data, files } = fixture({ memories: 10 })
    for (let i = 0; i < 250; i++) files[`memories/2027-03/x${String(i).padStart(3, '0')}.jpg`] = new Uint8Array([i & 255])
    const src = new MockSource(data, files)
    src.listPage = 7
    expect((await planBackup(src, { sleep: noSleep })).files.length).toBe(Object.keys(files).length)
    expect((await run(src)).manifest.totals.storage_files_exported).toBe(Object.keys(files).length)
  })

  it('empty profiles is an error, never a quiet success', async () => {
    const { data, files } = fixture({ memories: 5 })
    data.profiles = []
    expect((await run(new MockSource(data, files))).final).toBe('INCOMPLETE')
  })

  it('missing-file and orphan reports are produced, and nothing is changed', async () => {
    const { data, files } = fixture({ memories: 10 })
    const before = JSON.stringify(data)
    const r = await run(new MockSource(data, files))
    const idx = await readZipIndex(r.zip!)
    const get = async (n: string) => JSON.parse(await readZipText(r.zip!, idx.find((e) => e.name === n)!))
    expect((await get('report/missing_files.json')).items.map((x: any) => x.path)).toEqual(['memories/2027-02/m2.jpg'])
    expect((await get('report/orphan_files.json')).items.map((x: any) => x.path)).toEqual(['home/2027-01/orphan.jpg'])
    expect(JSON.stringify(data)).toBe(before)
  })

  it('table data is kept compressed while exporting (≈10× smaller than the JSON)', async () => {
    const { TableBuffer } = await import('../src/lib/backup/zip')
    const b = new TableBuffer()
    for (let i = 0; i < 20000; i++) b.push(JSON.stringify({ id: uuid(i), caption: 'A memory caption number ' + i, created_by: uuid(900001), updated_at: ts(i) }) + ',\n')
    const t = b.finish()
    expect(t.compressed).toBeLessThan(t.size / 5)
  })

  it('the in-memory download stops with a clear error instead of growing past its limit → FAILED, no ZIP', async () => {
    const res = await runBackup(new MockSource(fixture({ memories: 30 }).data, fixture().files), memorySink(20_000), { sleep: noSleep })
    expect(res.status).toBe('FAILED')
    expect(res.zip).toBeNull()
    expect(res.reasons[0]).toMatch(/safely hold in memory/)
  })

  it('a ZIP that would pass the 4 GB format limit is stopped, not written damaged', async () => {
    const { ZipWriter, ZIP_MAX_BYTES } = await import('../src/lib/backup/zip')
    const w = new ZipWriter(memorySink())
    ;(w as any).bytesWritten = ZIP_MAX_BYTES - 10
    await expect(w.add('files/big.jpg', new Uint8Array(100), false)).rejects.toThrow(/4 GB/)
  })

  it('the README and manifest state plainly that it is not a point-in-time snapshot, and how each table was checked', async () => {
    const r = await run(new MockSource(fixture({ memories: 10 }).data, fixture().files))
    expect(r.manifest.consistency.point_in_time).toBe(false)
    expect(r.manifest.consistency.tables_by_check.count_and_updated_at.length).toBe(70)
    expect(r.manifest.consistency.tables_by_check.count_only).toEqual([])
    const readme = await readZipText(r.zip!, (await readZipIndex(r.zip!)).find((e) => e.name === 'README.txt')!)
    expect(readme).toMatch(/NOT a point-in-time snapshot/)
    expect(readme).toMatch(/PARTIAL rebuild/)
  })

  it('a table found on the server without updated_at/created_at is checked by count only, and that is documented', async () => {
    const { data, files } = fixture({ memories: 5 })
    data.plain = [{ id: uuid(77), note: 'x' }, { id: uuid(78), note: 'y' }]
    const r = await run(new MockSource(data, files, ['plain']))
    expect(r.manifest.consistency.tables_by_check.count_only).toEqual(['plain'])
    expect(tableOf(r, 'plain').status).toBe('exported')
  })

  it('saves straight to disk piece by piece, and cancelling discards the file', async () => {
    const { diskSink } = await import('../src/lib/backup/zip')
    const chunks: Uint8Array[] = []
    let closed = false
    const handle: any = { createWritable: async () => ({ write: async (c: Uint8Array) => { chunks.push(c.slice()) }, close: async () => { closed = true }, abort: async () => {} }), getFile: async () => new Blob(chunks) }
    const res = await runBackup(new MockSource(fixture({ memories: 30 }).data, fixture().files), await diskSink(handle), { sleep: noSleep })
    expect(closed).toBe(true)
    expect(chunks.length).toBeGreaterThan(5)
    expect((await validateBackup(res.zip!)).status).toBe('COMPLETE_WITH_EXCLUSIONS')
    let aborted = false
    const sink: any = { kind: 'disk', write: async () => {}, close: async () => new Blob([]), abort: async () => { aborted = true } }
    const ctl = new AbortController()
    const src = new MockSource(fixture().data, fixture().files)
    src.onPage = (t) => t === 'memories' && ctl.abort()
    const c = await runBackup(src, sink, { sleep: noSleep, signal: ctl.signal })
    expect(c.status).toBe('FAILED')
    expect(aborted).toBe(true)
  })
})

// ------------------------------------------------------------------ status rules and UI history
describe('status rules', () => {
  const base = { migrationTables: ['a', 'b'], files: [], filesFound: 0, listingErrors: [], unexpectedEmpty: [], allowListRebuildable: true }
  it('COMPLETE only when nothing at all is left out', () => {
    expect(classify({ ...base, tables: [{ name: 'a', status: 'exported', count_verified: true }, { name: 'b', status: 'exported', count_verified: true }] }).status).toBe('COMPLETE')
  })
  it('an unverified export is never complete', () => {
    expect(classify({ ...base, tables: [{ name: 'a', status: 'exported', count_verified: false }, { name: 'b', status: 'exported', count_verified: true }] }).status).toBe('INCOMPLETE')
  })
  it('an unchecked ZIP is never shown as complete', () => {
    expect(finalStatus('COMPLETE', null)).toBe('INCOMPLETE')
    expect(finalStatus('COMPLETE_WITH_EXCLUSIONS', { status: 'COMPLETE_WITH_EXCLUSIONS', result: 'VALID_WITH_WARNINGS', zipFailed: false })).toBe('COMPLETE_WITH_EXCLUSIONS')
    expect(finalStatus('COMPLETE', { status: 'COMPLETE', result: 'INVALID', zipFailed: false })).toBe('INCOMPLETE')
  })
  it('history: only usable backups of this version count as “last usable backup”', () => {
    const h = [
      { v: 2, status: 'INCOMPLETE', validation: 'VALID', at: '4' },
      { v: 2, status: 'COMPLETE_WITH_EXCLUSIONS', validation: 'INVALID', at: '3' },
      { status: 'COMPLETE', validation: 'VALID', at: '2' }, // made by phase 0.1
      { v: 2, status: 'COMPLETE_WITH_EXCLUSIONS', validation: 'VALID_WITH_WARNINGS', at: '1' },
    ]
    expect(pickLastGood(h)?.at).toBe('1')
  })
})

// ------------------------------------------------------------------ read-only proof
describe('SupabaseSource is read-only', () => {
  it('runs a full backup through a client that throws on any write', async () => {
    const { data, files } = fixture({ memories: 2100 })
    const forbidden = new Set(['insert', 'update', 'upsert', 'delete', 'rpc'])
    const storageForbidden = new Set(['upload', 'update', 'remove', 'move', 'copy', 'uploadToSignedUrl', 'createSignedUploadUrl', 'emptyBucket', 'deleteBucket', 'createBucket', 'updateBucket'])
    const writes: string[] = []
    const builder = (table: string) => {
      const st: any = { head: false, orders: [] as [string, boolean][], gt: null as string | null, limit: 1000, range: null as [number, number] | null, cols: '*' }
      const exec = () => {
        if (table === 'spotify_connections') return { data: null, error: { code: '42501', message: 'permission denied for table spotify_connections' }, status: 403, count: null }
        if (!(table in data)) return { data: null, error: { code: 'PGRST205', message: 'not found' }, status: 404, count: null }
        let rows = [...data[table]]
        if (st.head) return { data: null, error: null, status: 200, count: rows.length }
        if (st.cols !== '*' && rows.length && !(st.cols in rows[0])) return { data: null, error: { code: '42703', message: `column ${table}.${st.cols} does not exist` }, status: 400, count: null }
        for (const [c, asc] of [...st.orders].reverse()) rows.sort((a, b) => (asc ? 1 : -1) * String(a[c] ?? '').localeCompare(String(b[c] ?? '')))
        if (st.gt) rows = rows.filter((r) => String(r.id) > st.gt)
        if (st.range) rows = rows.slice(st.range[0], st.range[1] + 1)
        return { data: rows.slice(0, Math.min(st.limit, 1000)), error: null, status: 200, count: null }
      }
      const b: any = {
        select(c: string, o?: any) { st.cols = c; st.head = !!o?.head; return p },
        order(c: string, o?: any) { st.orders.push([c, o?.ascending !== false]); return p },
        gt(_c: string, v: string) { st.gt = v; return p },
        limit(n: number) { st.limit = n; return p },
        range(a: number, z: number) { st.range = [a, z]; return p },
        then(res: any, rej: any) { return Promise.resolve(exec()).then(res, rej) },
      }
      const p: any = new Proxy(b, { get(t, k: string) { if (forbidden.has(k)) { writes.push(`${table}.${k}`); throw new Error('WRITE ATTEMPTED: ' + k) } return t[k] } })
      return p
    }
    const lister = new MockSource(data, files)
    const client: any = {
      from: (t: string) => builder(t),
      rpc: () => { writes.push('rpc'); throw new Error('rpc') },
      auth: {
        getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'cristian@x.test' }, access_token: 't' } } }),
        refreshSession: async () => ({ data: { session: {} }, error: null }),
      },
      storage: {
        from: () => new Proxy({
          list: async (prefix: string, o: any) => ({ data: (await lister.list(prefix, o.offset, o.limit)).map((x) => (x.isFolder ? { name: x.name, id: null } : { name: x.name, id: 'f', metadata: { size: x.size, mimetype: 'image/jpeg' } })), error: null }),
          download: async (path: string) => ({ data: new Blob([files[path]]), error: null }),
        } as any, { get(t, k: string) { if (storageForbidden.has(k)) { writes.push('storage.' + k); throw new Error('WRITE ATTEMPTED: storage.' + k) } return t[k] } }),
      },
    }
    const realFetch = globalThis.fetch
    globalThis.fetch = (async () => new Response('no', { status: 401 })) as any
    try {
      const r = await run(new SupabaseSource(client, 'https://example.supabase.co', 'anon'))
      expect(writes).toEqual([])
      expect(r.final).toBe('COMPLETE_WITH_EXCLUSIONS')
      expect(tableOf(r, 'memories').records).toBe(2100)
      expect(r.manifest.schema.discovery.method).toBe('migrations')
    } finally {
      globalThis.fetch = realFetch
    }
  })
})
