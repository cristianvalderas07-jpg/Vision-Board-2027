import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { backend, missingTables } from '../lib/backend'
import type { Board, DB, Profile, SessionUser, TableName, Tables, Theme } from '../lib/types'
import { TABLES } from '../lib/types'
import { BADGES, badgeByKey } from '../lib/achievements'
import { prepareImage, imagePath } from '../lib/images'
import { primeUrl } from './imageUrls'
import { useToast } from './toast'
import { play } from '../lib/sound'
import { forServer } from '../lib/serverStamped'

// ------------------------------------------------------------------ offline queue (shopping ticks)
const QKEY = 'ours-offline-queue'
type Queued = { table: TableName; id: string; patch: Record<string, any> }
const readQ = (): Queued[] => {
  try {
    return JSON.parse(localStorage.getItem(QKEY) || '[]')
  } catch {
    return []
  }
}
const writeQ = (q: Queued[]) => {
  try {
    if (q.length) localStorage.setItem(QKEY, JSON.stringify(q))
    else localStorage.removeItem(QKEY)
  } catch {}
}
const isNetworkError = (e: any) => (typeof navigator !== 'undefined' && navigator.onLine === false) || /failed to fetch|network|load failed|fetch failed|timeout|ERR_INTERNET/i.test(`${e?.name ?? ''} ${e?.message ?? ''}`)
/** keeps not-yet-sent changes visible after a reload */
const applyQueued = (db: DB): DB => {
  const q = readQ()
  if (!q.length) return db
  const out: any = { ...db }
  for (const c of q) out[c.table] = (out[c.table] as any[]).map((r: any) => (r.id === c.id ? { ...r, ...c.patch } : r))
  return out
}

const emptyDB = (): DB => Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as DB

type Row<T extends TableName> = Tables[T]

interface DataApi {
  user: SessionUser | null
  authReady: boolean
  me: Profile | null
  db: DB
  loading: boolean
  loadError: string | null
  live: boolean
  reload: () => Promise<void>
  insert: <T extends TableName>(table: T, row: Partial<Row<T>>) => Promise<Row<T> | null>
  update: <T extends TableName>(table: T, id: string, patch: Partial<Row<T>>) => Promise<void>
  removeWithUndo: <T extends TableName>(table: T, row: Row<T>, opts?: { label?: string; message?: string; children?: { table: TableName; rows: any[] }[]; files?: string[] }) => Promise<void>
  /** delete rows without an undo toast (for rows an edit replaces) */
  removeSilently: (table: TableName, ids: string[]) => Promise<void>
  /** Several rows in one statement (all or nothing): the two legs of a transfer */
  insertMany: <T extends TableName>(table: T, rows: Partial<Row<T>>[]) => Promise<Row<T>[] | null>
  /** Several rows deleted in one statement */
  removeMany: (table: TableName, ids: string[]) => Promise<boolean>
  /** Like update, but if there's no connection the change is kept on this phone and sent later. */
  updateQueued: <T extends TableName>(table: T, id: string, patch: Partial<Row<T>>) => Promise<void>
  /** changes waiting for a connection */
  pendingOffline: number
  log: (verb: string, entity_type: string, summary: string, entity_id?: string | null, scope?: string | null) => void
  upload: (file: File, folder: string) => Promise<{ path: string; width: number; height: number }>
  board: (theme: Theme) => Board | undefined
  ownerOf: (theme: Theme) => Profile | undefined
  boardLabel: (theme: Theme, short?: boolean) => string
  nameOf: (profileId: string | null | undefined) => string
  setting: <V = any>(key: string, fallback?: V) => V
  saveSetting: (key: string, value: any) => Promise<void>
  missing: Set<TableName>
  /** Call a database function (Our Future: letter_seal, letter_set_ready, letter_unseal, server_now) */
  rpc: <R = any>(fn: string, args?: Record<string, any>) => Promise<R>
  /** Ask the server again for the rows of `table` whose `column` is one of `values` and replace them
   *  locally — what the database lets this person read right now. */
  refresh: (table: TableName, column: string, values: string[]) => Promise<void>
  /** Put a row the server returned (e.g. from rpc) into local state */
  putLocal: <T extends TableName>(table: T, row: Row<T>) => void
  /** Forget rows locally (e.g. a letter's content once it's sealed and the server no longer returns it) */
  dropLocal: (table: TableName, ids: string[]) => void
}

const Ctx = createContext<DataApi>(null as unknown as DataApi)
export const useData = () => useContext(Ctx)

const STAMPED = new Set<TableName>(['rewards', 'fin_accounts', 'fin_categories', 'fin_budgets', 'fin_goals', 'fin_recurring', 'fin_imports', 'fin_transactions', 'fin_scenarios', 'fin_splits', 'fin_settlements', 'objectives', 'timeline_events', 'monthly_reflections', 'app_settings', 'home_items', 'relationship_milestones', 'calendar_events', 'calendar_event_exceptions', 'map_places', 'recipes', 'planned_meals', 'shopping_lists', 'pantry_items'])
const ADD_SOUND = new Set<string>(['objectives', 'memories', 'bucket_list_items', 'dream_jar_items', 'timeline_events', 'home_items', 'home_inspiration', 'relationship_milestones', 'shared_experiences', 'sticky_notes', 'quotes', 'bingo_cards', 'playlist_items', 'music_memories', 'music_diary_entries', 'music_collections'])
const CREATED_BY = new Set<TableName>(['rewards', 'experience_categories', 'fin_accounts', 'fin_categories', 'fin_budgets', 'fin_budget_amounts', 'fin_goals', 'fin_goal_entries', 'fin_recurring', 'fin_imports', 'fin_transactions', 'fin_splits', 'fin_settlements', 'fin_scenarios', 'fin_fx_rates', 'kitchen_categories', 'ingredients', 'recipes', 'planned_meals', 'shopping_lists', 'shopping_items', 'pantry_items', 'pantry_movements', 'calendar_categories', 'calendar_events', 'calendar_event_exceptions', 'map_place_categories', 'map_places', 'map_place_visits', 'categories', 'objectives', 'objective_images', 'timeline_events', 'memories', 'bucket_list_items', 'dream_jar_items', 'quotes', 'bingo_cards', 'sticky_notes', 'home_inspiration', 'home_items', 'shared_experiences', 'relationship_milestones'])

export function DataProvider({ children }: { children: ReactNode }) {
  const toast = useToast()
  const [user, setUser] = useState<SessionUser | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [db, setDb] = useState<DB>(emptyDB)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [live, setLive] = useState(false)
  const dbRef = useRef(db)
  dbRef.current = db

  // --- auth ---------------------------------------------------------------
  useEffect(() => {
    backend.getUser().then((u) => {
      setUser(u)
      setAuthReady(true)
    })
    return backend.onAuthChange((u) => setUser((prev) => (prev?.id === u?.id ? prev : u)))
  }, [])

  // --- load + realtime ----------------------------------------------------
  const reload = useCallback(async () => {
    try {
      const data = await backend.fetchAll()
      setDb(applyQueued(data))
      setLoadError(null)
    } catch (e: any) {
      setLoadError(e?.message ?? String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  // Re-created when iPhone Safari comes back from the background with a dead socket
  const [subKey, setSubKey] = useState(0)
  const liveRef = useRef(false)

  useEffect(() => {
    if (!user) {
      setDb(emptyDB())
      setLoading(true)
      return
    }
    reload()
  }, [user, reload])

  useEffect(() => {
    if (!user) return
    const unsub = backend.subscribe((table, event, row, old) => {
      if (!TABLES.includes(table)) return
      setDb((prev) => {
        const list = prev[table] as any[]
        let next: any[]
        if (event === 'DELETE') {
          next = list.filter((r) => r.id !== old?.id)
        } else {
          const i = list.findIndex((r) => r.id === row.id)
          if (i >= 0) {
            next = list.slice()
            next[i] = row
          } else next = table === 'activity_log' ? [row, ...list] : [...list, row]
        }
        const out = { ...prev, [table]: next }
        if (event === 'DELETE' && table === 'objectives') {
          out.objective_images = prev.objective_images.filter((im) => im.objective_id !== old?.id)
          out.bingo_card_items = prev.bingo_card_items.filter((im) => im.objective_id !== old?.id)
          out.goal_milestones = prev.goal_milestones.filter((m) => m.objective_id !== old?.id)
          out.goal_progress_entries = prev.goal_progress_entries.filter((e) => e.objective_id !== old?.id)
        }
        if (event === 'DELETE' && table === 'calendar_events') {
          out.calendar_event_exceptions = prev.calendar_event_exceptions.filter((x) => x.event_id !== old?.id)
          out.calendar_event_places = prev.calendar_event_places.filter((x) => x.event_id !== old?.id)
        }
        if (event === 'DELETE' && table === 'map_places') {
          out.map_place_visits = prev.map_place_visits.filter((x) => x.place_id !== old?.id)
          out.calendar_event_places = prev.calendar_event_places.map((x) => (x.place_id === old?.id ? { ...x, place_id: null } : x))
        }
        if (event === 'DELETE' && table === 'recipes') {
          out.recipe_ingredients = prev.recipe_ingredients.filter((x) => x.recipe_id !== old?.id)
          out.planned_meals = prev.planned_meals.map((m) => (m.recipe_id === old?.id ? { ...m, recipe_id: null } : m))
        }
        if (event === 'DELETE' && table === 'shopping_lists') out.shopping_items = prev.shopping_items.filter((x) => x.list_id !== old?.id)
        if (event === 'DELETE' && table === 'calendar_events') out.planned_meals = (out.planned_meals ?? prev.planned_meals).map((m: any) => (m.calendar_event_id === old?.id ? { ...m, calendar_event_id: null } : m))
        if (event === 'DELETE' && table === 'map_places') out.planned_meals = prev.planned_meals.map((m) => (m.place_id === old?.id ? { ...m, place_id: null } : m))
        if (event === 'DELETE' && table === 'bingo_cards') out.bingo_card_items = prev.bingo_card_items.filter((im) => im.card_id !== old?.id)
        return out
      })
    }, (ok) => {
      liveRef.current = ok
      setLive(ok)
    })
    // iPhone Safari suspends sockets in the background → on return, refetch
    // everything (realtime rows are merged by id, so nothing is duplicated)
    // and rebuild the realtime channel if it didn't survive.
    let hiddenAt = 0
    const onVisible = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now()
        return
      }
      reload()
      if (!liveRef.current || Date.now() - hiddenAt > 60_000) setSubKey((k) => k + 1)
    }
    const onOnline = async () => {
      await flushRef.current()
      reload()
      setSubKey((k) => k + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      unsub()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [user, reload, subKey])

  const me = useMemo(() => db.profiles.find((p) => p.id === user?.id) ?? null, [db.profiles, user])

  // --- local helpers ------------------------------------------------------
  const patchLocal = useCallback((table: TableName, fn: (list: any[]) => any[]) => {
    setDb((prev) => ({ ...prev, [table]: fn(prev[table] as any[]) }))
  }, [])

  const fail = useCallback(
    (e: any) => {
      console.error(e)
      toast.show(`Couldn’t save: ${e?.message ?? 'connection problem'}`, { tone: 'error' })
      reload()
    },
    [toast, reload],
  )

  const insert = useCallback<DataApi['insert']>(
    async (table, row) => {
      const now = new Date().toISOString()
      const full: any = { id: crypto.randomUUID(), created_at: now, updated_at: now, ...row }
      if (user) {
        if (CREATED_BY.has(table) && !full.created_by) full.created_by = user.id
        if (STAMPED.has(table)) full.updated_by = user.id
      }
      patchLocal(table, (l) => (table === 'activity_log' ? [full, ...l] : [...l, full]))
      if (ADD_SOUND.has(table)) play('add')
      try {
        const saved = await backend.insert(table, forServer(table, full)) // new row: server timestamps where required
        patchLocal(table, (l) => l.map((r) => (r.id === full.id ? saved : r)))
        return saved
      } catch (e) {
        patchLocal(table, (l) => l.filter((r) => r.id !== full.id))
        fail(e)
        return null
      }
    },
    [user, patchLocal, fail],
  )

  const insertMany = useCallback<DataApi['insertMany']>(
    async (table, rows) => {
      const now = new Date().toISOString()
      const full: any[] = rows.map((row) => {
        const f: any = { id: crypto.randomUUID(), created_at: now, updated_at: now, ...row }
        if (user) {
          if (CREATED_BY.has(table) && !f.created_by) f.created_by = user.id
          if (STAMPED.has(table)) f.updated_by = user.id
        }
        return f
      })
      const ids = new Set(full.map((f) => f.id))
      patchLocal(table, (l) => [...l, ...full])
      try {
        const saved = await backend.insertMany(table, full.map((r) => forServer(table, r)))
        const byId = new Map(saved.map((x: any) => [x.id, x]))
        patchLocal(table, (l) => l.map((r) => (ids.has(r.id) ? byId.get(r.id) ?? r : r)))
        return saved
      } catch (e) {
        patchLocal(table, (l) => l.filter((r) => !ids.has(r.id)))
        fail(e)
        return null
      }
    },
    [user, patchLocal, fail],
  )
  const removeMany = useCallback<DataApi['removeMany']>(
    async (table, ids) => {
      if (!ids.length) return true
      const before = (dbRef.current[table] as any[]).filter((r) => ids.includes(r.id))
      patchLocal(table, (l) => l.filter((r) => !ids.includes(r.id)))
      try {
        await backend.removeMany(table, ids)
        return true
      } catch (e) {
        patchLocal(table, (l) => [...l, ...before])
        fail(e)
        return false
      }
    },
    [patchLocal, fail],
  )

  const update = useCallback<DataApi['update']>(
    async (table, id, patch) => {
      const p: any = { ...patch }
      if (user && STAMPED.has(table)) p.updated_by = user.id
      const before = (dbRef.current[table] as any[]).find((r) => r.id === id)
      patchLocal(table, (l) => l.map((r) => (r.id === id ? { ...r, ...p, updated_at: new Date().toISOString() } : r)))
      try {
        await backend.update(table, id, p)
      } catch (e) {
        if (before) patchLocal(table, (l) => l.map((r) => (r.id === id ? before : r)))
        fail(e)
      }
    },
    [user, patchLocal, fail],
  )

  const removeSilently = useCallback<DataApi['removeSilently']>(
    async (table, ids) => {
      if (!ids.length) return
      patchLocal(table, (l) => l.filter((r) => !ids.includes(r.id)))
      try {
        for (const id of ids) await backend.remove(table, id)
      } catch (e) {
        fail(e)
      }
    },
    [patchLocal, fail],
  )

  const [pendingOffline, setPending] = useState(() => readQ().length)
  const flushing = useRef(false)
  const flush = useCallback(async () => {
    if (flushing.current) return
    flushing.current = true
    try {
      let q = readQ()
      while (q.length) {
        const c = q[0]
        try {
          await backend.update(c.table, c.id, c.patch as any)
        } catch (e) {
          if (isNetworkError(e)) break
          console.error(e) // the row may have been deleted meanwhile: drop this change
        }
        q = readQ().slice(1)
        writeQ(q)
        setPending(q.length)
      }
    } finally {
      flushing.current = false
    }
  }, [])
  const flushRef = useRef(flush)
  flushRef.current = flush
  useEffect(() => {
    if (user && readQ().length && navigator.onLine !== false) flush().then(() => reload())
  }, [user, flush, reload])

  const updateQueued = useCallback<DataApi['updateQueued']>(
    async (table, id, patch) => {
      const p: any = { ...patch }
      if (user && STAMPED.has(table)) p.updated_by = user.id
      patchLocal(table, (l) => l.map((r) => (r.id === id ? { ...r, ...p } : r)))
      const enqueue = () => {
        const q = readQ()
        const same = q.find((c) => c.table === table && c.id === id)
        if (same) Object.assign(same.patch, p)
        else q.push({ table, id, patch: p })
        writeQ(q)
        setPending(q.length)
      }
      if (readQ().length || navigator.onLine === false) return enqueue() // keep the order of changes
      try {
        await backend.update(table, id, p)
      } catch (e) {
        if (isNetworkError(e)) return enqueue()
        fail(e)
      }
    },
    [user, patchLocal, fail],
  )

  const log = useCallback<DataApi['log']>(
    (verb, entity_type, summary, entity_id = null, scope = null) => {
      if (!user) return
      backend.insert('activity_log', { actor_id: user.id, verb, entity_type, summary, entity_id, scope } as any).catch(() => {})
    },
    [user],
  )

  const removeWithUndo = useCallback<DataApi['removeWithUndo']>(
    async (table, row, opts = {}) => {
      const children = opts.children ?? []
      patchLocal(table, (l) => l.filter((r) => r.id !== (row as any).id))
      play('remove')
      children.forEach((c) => patchLocal(c.table, (l) => l.filter((r) => !c.rows.some((x) => x.id === r.id))))
      let undone = false
      try {
        await backend.remove(table, (row as any).id)
      } catch (e) {
        fail(e)
        return
      }
      const files = opts.files ?? []
      const purge = setTimeout(() => {
        if (!undone && files.length) backend.removeImages(files).catch(() => {})
      }, 9000)
      toast.show(opts.message ?? `${opts.label ?? 'Item'} deleted`, {
        undo: async () => {
          undone = true
          clearTimeout(purge)
          try {
            const restored = await backend.insert(table, row as any)
            patchLocal(table, (l) => (l.some((r) => r.id === restored.id) ? l : [...l, restored]))
            for (const c of children)
              for (const r of c.rows) {
                const rr = await backend.insert(c.table, r)
                patchLocal(c.table, (l) => (l.some((x) => x.id === rr.id) ? l : [...l, rr]))
              }
          } catch (e) {
            fail(e)
          }
        },
      })
    },
    [patchLocal, toast, fail],
  )

  const rpc = useCallback<DataApi['rpc']>(async (fn, args) => backend.rpc(fn, args), [])
  const refresh = useCallback<DataApi['refresh']>(
    async (table, column, values) => {
      if (!values.length) return
      const rows = await backend.selectIn(table, column, values)
      patchLocal(table, (l) => [...l.filter((r: any) => !values.includes(r[column])), ...rows])
    },
    [patchLocal],
  )
  const putLocal = useCallback<DataApi['putLocal']>(
    (table, row) => patchLocal(table, (l) => (l.some((r: any) => r.id === (row as any).id) ? l.map((r: any) => (r.id === (row as any).id ? row : r)) : [...l, row])),
    [patchLocal],
  )

  const dropLocal = useCallback<DataApi['dropLocal']>((table, ids) => patchLocal(table, (l) => l.filter((r: any) => !ids.includes(r.id))), [patchLocal])

  const upload = useCallback<DataApi['upload']>(async (file, folder) => {
    const prepared = await prepareImage(file)
    const path = imagePath(folder, prepared.blob)
    primeUrl(path, URL.createObjectURL(prepared.blob))
    await backend.uploadImage(path, prepared.blob)
    return { path, width: prepared.width, height: prepared.height }
  }, [])

  // --- lookups -----------------------------------------------------------
  const board = useCallback((theme: Theme) => db.boards.find((b) => b.theme === theme), [db.boards])
  const ownerOf = useCallback((theme: Theme) => db.profiles.find((p) => p.theme === theme), [db.profiles])
  const nameOf = useCallback(
    (id: string | null | undefined) => {
      if (!id) return 'Someone'
      if (id === user?.id) return 'You'
      return db.profiles.find((p) => p.id === id)?.display_name ?? 'Someone'
    },
    [db.profiles, user],
  )
  const boardLabel = useCallback(
    (theme: Theme, short = false) => {
      if (theme === 'shared') return short ? 'Ours' : 'Our Vision'
      const owner = ownerOf(theme)
      if (owner && owner.id === user?.id) return short ? 'Mine' : 'My Vision'
      const name = owner?.display_name ?? (theme === 'green' ? 'Paige' : 'Cristian')
      return short ? name : `${name}’s Vision`
    },
    [ownerOf, user],
  )

  // --- achievements: unlock automatically -------------------------------
  const unlocking = useRef(new Set<string>())
  useEffect(() => {
    if (loading || !user || !db.boards.length) return
    const have = new Set(db.achievements.map((a) => a.key))
    for (const b of BADGES) {
      if (have.has(b.key) || unlocking.current.has(b.key)) continue
      if (b.check(db)) {
        unlocking.current.add(b.key)
        backend.insertIgnore('achievements', { key: b.key, unlocked_by: user.id } as any, 'key').catch(() => unlocking.current.delete(b.key))
      }
    }
  }, [db, loading, user])

  // Gentle note when a badge appears (from either person) during this session
  const seenBadges = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (loading) return
    const keys = new Set(db.achievements.map((a) => a.key))
    if (seenBadges.current === null) {
      seenBadges.current = keys
      return
    }
    const fresh = [...keys].filter((k) => !seenBadges.current!.has(k)).map(badgeByKey).filter(Boolean)
    if (fresh.length === 1) toast.show(`Badge unlocked — ${fresh[0]!.title}`, { tone: 'badge', ms: 5000 })
    else if (fresh.length > 1) toast.show(`${fresh.length} badges unlocked — ${fresh.map((f) => f!.title).join(', ')}`, { tone: 'badge', ms: 6000 })
    seenBadges.current = keys
  }, [db.achievements, loading, toast])

  const creatingSetting = useRef(new Map<string, Promise<any>>())
  const setting = useCallback(
    (key: string, fallback?: any) => {
      const row = db.app_settings.find((r) => r.key === key)
      return row && row.value !== null && row.value !== undefined ? row.value : fallback
    },
    [db.app_settings],
  )
  const saveSetting = useCallback(
    async (key: string, value: any) => {
      const pending = creatingSetting.current.get(key)
      if (pending) await pending
      const row = dbRef.current.app_settings.find((r) => r.key === key)
      if (row) return update('app_settings', row.id, { value })
      const p = insert('app_settings', { key, value })
      creatingSetting.current.set(key, p)
      const r = await p
      creatingSetting.current.delete(key)
      if (!r) reload() // probably created at the same moment on the other phone
    },
    [insert, update, reload],
  )

  const api: DataApi = {
    user, authReady, me, db, loading, loadError, live, reload, insert, update, removeWithUndo, removeSilently, insertMany, removeMany, updateQueued, pendingOffline, log, upload,
    board, ownerOf, boardLabel, nameOf, setting, saveSetting, missing: missingTables, rpc, refresh, putLocal, dropLocal,
  }
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}
