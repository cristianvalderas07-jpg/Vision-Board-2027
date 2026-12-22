// Our Future — actions. Every link points at the original record; nothing is copied, and nothing
// in another module (calendar, map, memories, finances, dreams) is created without the person asking.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useData } from './data'
import { useToast } from './toast'
import type { BucketItem, ExperienceStatus, FutureLetter, LetterKind, LetterOccasion, Reward, RewardRedemption } from '../lib/types'
import { deviceTimeZone, letterOpened, letterReadable, OCCASION_LABEL, zonedMidnight } from '../lib/future'
import { localZone } from '../lib/calendar'
import { backend } from '../lib/backend'
import { fmtDate, todayISO } from '../lib/utils'

/** Server time for countdowns (display only — the lock itself is decided by the database). */
let skew = 0
let skewAsked = false
export function useServerClock(tickMs = 30000) {
  const { rpc } = useData()
  const [now, setNow] = useState(() => Date.now() + skew)
  useEffect(() => {
    if (!skewAsked) {
      skewAsked = true
      const t0 = Date.now()
      rpc<string>('server_now')
        .then((s) => {
          const t1 = Date.now()
          skew = Date.parse(s) - (t0 + t1) / 2
          setNow(Date.now() + skew)
        })
        .catch(() => (skewAsked = false))
    }
    const id = setInterval(() => setNow(Date.now() + skew), tickMs)
    return () => clearInterval(id)
  }, [rpc, tickMs])
  return now
}

export function useFuture() {
  const data = useData()
  const { db, me, user, setting, missing } = data
  const ready = !missing.has('future_letters') && !missing.has('experience_categories')
  const tz: string = setting<string>('future_tz', '') || deviceTimeZone()
  const partner = db.profiles.find((p) => p.id !== user?.id) ?? null
  const names = useMemo(() => ({
    blue: db.profiles.find((p) => p.theme === 'blue')?.display_name ?? 'Cristian',
    green: db.profiles.find((p) => p.theme === 'green')?.display_name ?? 'Paige',
  }), [db.profiles])
  const marks = useMemo(() => new Map(db.future_letter_marks.filter((m) => m.user_id === user?.id).map((m) => [m.letter_id, m])), [db.future_letter_marks, user])
  return { ready, tz, tzChosen: !!setting<string>('future_tz', ''), me, myId: user?.id ?? null, partner, names, marks }
}

export function useFutureActions() {
  const { db, insert, update, removeSilently, upload, log, rpc, refresh, putLocal, dropLocal, user, me, saveSetting } = useData()
  const toast = useToast()
  const myId = user?.id ?? null

  // ================================================================ experiences
  const createExperience = useCallback(
    async (f: Partial<BucketItem> & { title: string }) => {
      const max = Math.max(0, ...db.bucket_list_items.map((i) => i.position))
      const r = await insert('bucket_list_items', { status: 'idea', owner: 'shared', done: false, position: max + 1, ...f, title: f.title.trim() })
      if (r) log('added', 'experience', `added the experience “${r.title}”`, r.id, r.owner ?? 'shared')
      return r
    },
    [db.bucket_list_items, insert, log],
  )
  const saveExperience = useCallback((e: BucketItem, patch: Partial<BucketItem>) => update('bucket_list_items', e.id, patch), [update])
  const setStatus = useCallback(
    async (e: BucketItem, status: ExperienceStatus) => {
      const patch: Partial<BucketItem> = { status }
      // the database keeps done/done_at in step; mirror it here so the screen is right immediately
      if (status === 'completed') Object.assign(patch, { done: true, done_at: e.done_at ?? new Date().toISOString(), completed_on: e.completed_on ?? todayISO() })
      else Object.assign(patch, { done: false, done_at: null, completed_on: null })
      await update('bucket_list_items', e.id, patch)
      if (status === 'completed') log('completed', 'experience', `lived “${e.title}”`, e.id, e.owner ?? 'shared')
    },
    [update, log],
  )
  const archiveExperience = useCallback((e: BucketItem, archived: boolean) => update('bucket_list_items', e.id, { archived_at: archived ? new Date().toISOString() : null }), [update])

  /** Dream Jar → experience: linked, never copied. The dream is marked "planned". */
  const dreamToExperience = useCallback(
    async (dreamId: string) => {
      const d = db.dream_jar_items.find((x) => x.id === dreamId)
      if (!d) return null
      const existing = db.bucket_list_items.find((e) => e.dream_id === d.id)
      if (existing) return existing
      const r = await createExperience({ title: d.title, notes: d.description, dream_id: d.id, owner: d.scope ?? 'shared', target_date: d.target_date ?? null, cover_path: d.image_path })
      if (r && (d.status ?? 'saved') === 'saved') await update('dream_jar_items', d.id, { status: 'planned' })
      return r
    },
    [db.dream_jar_items, db.bucket_list_items, createExperience, update],
  )

  /** One real calendar event for the experience (never a second one). */
  const addToCalendar = useCallback(
    async (e: BucketItem) => {
      if (e.event_id && db.calendar_events.some((x) => x.id === e.event_id)) return toast.show('Already in Our Calendar')
      if (!e.target_date) return toast.show('Choose a date first', { tone: 'error' })
      const place = e.place_id ? db.map_places.find((p) => p.id === e.place_id) : null
      const cat = db.calendar_categories.find((c) => /trip|travel|date|plan|event|leisure/i.test(c.name))
      const ev = await insert('calendar_events', {
        title: e.title, all_day: true, starts_at: null, ends_at: null, start_date: e.target_date, end_date: e.target_date, timezone: localZone(),
        owner: e.owner ?? 'shared', is_private: false, category_id: cat?.id ?? null, rrule: null, reminder_minutes: null,
        description: 'From Our Future → Experiences', location_text: place?.name ?? e.location ?? null, notes: null, url: null, color: null, split_from_id: null,
      } as any)
      if (ev) {
        await update('bucket_list_items', e.id, { event_id: ev.id })
        if (place) await insert('calendar_event_places', { event_id: ev.id, place_id: place.id, position: 0 } as any)
        toast.show('Added to Our Calendar')
      }
      return ev
    },
    [db.calendar_events, db.map_places, db.calendar_categories, insert, update, toast],
  )
  /** Move the linked event to the experience's new date (only when asked). */
  const moveEvent = useCallback(
    async (e: BucketItem, date: string) => {
      const ev = db.calendar_events.find((x) => x.id === e.event_id)
      if (!ev) return
      if (ev.all_day) await update('calendar_events', ev.id, { start_date: date, end_date: date })
      else {
        const shift = Date.parse(`${date}T00:00:00Z`) - Date.parse(`${(ev.starts_at ?? '').slice(0, 10)}T00:00:00Z`)
        await update('calendar_events', ev.id, {
          starts_at: ev.starts_at ? new Date(Date.parse(ev.starts_at) + shift).toISOString() : null,
          ends_at: ev.ends_at ? new Date(Date.parse(ev.ends_at) + shift).toISOString() : null,
        })
      }
      toast.show('Calendar event moved')
    },
    [db.calendar_events, update, toast],
  )

  /** A new place on Our Map — after checking there isn't one with that name already. */
  const createPlace = useCallback(
    async (e: BucketItem, p: { name: string; lat: number; lng: number; city?: string | null; country?: string | null }) => {
      const same = db.map_places.find((x) => x.name.trim().toLowerCase() === p.name.trim().toLowerCase())
      if (same) {
        await update('bucket_list_items', e.id, { place_id: same.id })
        toast.show(`Linked to “${same.name}”, already on Our Map`)
        return same
      }
      const r = await insert('map_places', {
        name: p.name.trim(), lat: p.lat, lng: p.lng, original_lat: null, original_lng: null, source: 'manual', source_ref: null, address: null,
        city: p.city ?? null, country: p.country ?? null, country_code: null, category_id: null, status: 'want_to_go', description: null, notes: null,
        photo_path: null, website: null, price_level: null, duration_minutes: null, rating: null,
      } as any)
      if (r) await update('bucket_list_items', e.id, { place_id: r.id })
      return r
    },
    [db.map_places, insert, update, toast],
  )

  /** Photos of a lived experience go to the Memory Wall, linked — only when the person adds them. */
  const addMemories = useCallback(
    async (e: BucketItem, files: File[], caption: string | null) => {
      let n = 0
      for (const f of files) {
        const up = await upload(f, `memories/${e.owner ?? 'shared'}`)
        const r = await insert('memories', {
          path: up.path, width: up.width, height: up.height, caption: caption || e.title, title: null, memory_date: e.completed_on ?? todayISO(),
          tags: [], scope: e.owner ?? 'shared', in_wrapped: false, experience_id: e.id,
        } as any)
        if (r) n++
      }
      if (n) toast.show(`${n} photo${n > 1 ? 's' : ''} added to the Memory Wall`)
    },
    [upload, insert, toast],
  )
  const linkMemory = useCallback((memoryId: string, expId: string | null) => update('memories', memoryId, { experience_id: expId } as any), [update])

  // ================================================================ letters
  const createLetter = useCallback(
    async (f: { kind: LetterKind; unlock_date: string; unlock_tz: string; occasion: LetterOccasion; occasion_label?: string | null; title?: string }) => {
      const other = db.profiles.find((p) => p.id !== myId)
      const l = await insert('future_letters', {
        kind: f.kind, recipient_id: f.kind === 'to_partner' ? other?.id ?? null : null, unlock_date: f.unlock_date, unlock_tz: f.unlock_tz,
        occasion: f.occasion, occasion_label: f.occasion_label ?? null, status: 'draft', ready_by: [], author_id: myId,
        // shown straight away; the database works it out again itself (and ignores what is sent)
        unlock_at: zonedMidnight(f.unlock_date, f.unlock_tz),
      } as any)
      if (!l) return null
      await insert('future_letter_details', { letter_id: l.id, title: (f.title ?? '').trim(), tags: [] } as any)
      return l
    },
    [db.profiles, myId, insert],
  )
  const saveDetails = useCallback(
    async (letterId: string, patch: Record<string, any>) => {
      const d = db.future_letter_details.find((x) => x.letter_id === letterId)
      if (d) await update('future_letter_details', d.id, patch)
      else await insert('future_letter_details', { letter_id: letterId, title: '', tags: [], ...patch } as any)
    },
    [db.future_letter_details, insert, update],
  )
  const savePart = useCallback(
    async (letterId: string, body: string) => {
      const p = db.future_letter_parts.find((x) => x.letter_id === letterId && x.writer_id === myId)
      if (p) {
        if (p.body !== body) await update('future_letter_parts', p.id, { body })
      } else await insert('future_letter_parts', { letter_id: letterId, body } as any)
    },
    [db.future_letter_parts, myId, insert, update],
  )
  const saveEnvelope = useCallback(
    async (l: FutureLetter, patch: Pick<Partial<FutureLetter>, 'unlock_date' | 'unlock_tz' | 'occasion' | 'occasion_label'>) => {
      await update('future_letters', l.id, patch as any)
      // only the editable columns are sent; show the new opening time locally (the database recomputes it)
      const d = patch.unlock_date ?? l.unlock_date
      const z = patch.unlock_tz ?? l.unlock_tz
      if (patch.unlock_date || patch.unlock_tz) putLocal('future_letters', { ...l, ...patch, unlock_at: zonedMidnight(d, z), ready_by: [] })
    },
    [update, putLocal],
  )
  const addFile = useCallback(
    async (letterId: string, file: File) => {
      const up = await upload(file, `letters/${letterId}`)
      return insert('future_letter_files', { letter_id: letterId, path: up.path, name: file.name, mime: file.type || 'image/jpeg', size: file.size } as any)
    },
    [upload, insert],
  )
  const removeFile = useCallback(async (fileId: string) => removeSilently('future_letter_files', [fileId]), [removeSilently])

  /** Activity entries never carry a title or text; personal letters aren't logged at all. */
  const logLetter = useCallback(
    (l: FutureLetter, verb: string, what: string) => {
      if (l.kind === 'personal') return
      log(verb, 'letter', `${what} that opens on ${fmtDate(l.unlock_date)}`, l.id, 'shared')
    },
    [log],
  )
  const callLetter = useCallback(
    async (fn: string, l: FutureLetter, args: Record<string, any> = {}) => {
      try {
        const row = await rpc<FutureLetter>(fn, { p_letter: l.id, ...args })
        if (row) putLocal('future_letters', row)
        return row
      } catch (e: any) {
        toast.show(e?.message ?? 'Couldn’t do that', { tone: 'error' })
        return null
      }
    },
    [rpc, putLocal, toast],
  )
  const seal = useCallback(
    async (l: FutureLetter) => {
      const row = await callLetter('letter_seal', l)
      if (row) {
        // the database no longer returns a sealed personal letter's content: drop our local copy too
        if (!letterReadable(row, myId, Date.now())) dropContent(l.id)
        logLetter(row, 'sealed', l.kind === 'to_partner' ? 'sealed a letter for you' : 'sealed a letter')
      }
      return row
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [callLetter, myId, logLetter],
  )
  const setReady = useCallback(
    async (l: FutureLetter, ready: boolean) => {
      const row = await callLetter('letter_set_ready', l, { p_ready: ready })
      if (row?.status === 'sealed') {
        dropContent(l.id)
        logLetter(row, 'sealed', 'sealed our shared letter')
      }
      return row
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [callLetter, logLetter],
  )
  const unseal = useCallback(
    async (l: FutureLetter) => {
      const row = await callLetter('letter_unseal', l)
      if (row) await reloadContent(l.id)
      return row
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [callLetter],
  )
  /** Ask the server for this letter's content again (after opening time, or to see the other person's part). */
  const reloadContent = useCallback(
    async (letterId: string) => {
      await Promise.all(['future_letter_details', 'future_letter_parts', 'future_letter_files'].map((t) => refresh(t as any, 'letter_id', [letterId])))
    },
    [refresh],
  )
  function dropContent(letterId: string, marks = false) {
    for (const t of ['future_letter_details', 'future_letter_parts', 'future_letter_files', ...(marks ? ['future_letter_marks' as const] : [])] as const)
      dropLocal(t, (db[t] as { id: string; letter_id: string }[]).filter((x) => x.letter_id === letterId).map((x) => x.id))
  }
  const markOpened = useCallback(
    async (l: FutureLetter) => {
      const m = db.future_letter_marks.find((x) => x.letter_id === l.id && x.user_id === myId)
      if (m?.opened_at) return
      if (m) await update('future_letter_marks', m.id, { opened_at: new Date().toISOString() })
      else await insert('future_letter_marks', { letter_id: l.id, opened_at: new Date().toISOString(), archived_at: null } as any)
    },
    [db.future_letter_marks, myId, insert, update],
  )
  const archiveLetter = useCallback(
    async (l: FutureLetter, archived: boolean) => {
      const m = db.future_letter_marks.find((x) => x.letter_id === l.id && x.user_id === myId)
      const at = archived ? new Date().toISOString() : null
      if (m) await update('future_letter_marks', m.id, { archived_at: at })
      else await insert('future_letter_marks', { letter_id: l.id, opened_at: null, archived_at: at } as any)
    },
    [db.future_letter_marks, myId, insert, update],
  )
  const deleteLetter = useCallback(
    async (l: FutureLetter) => {
      const files = db.future_letter_files.filter((f) => f.letter_id === l.id).map((f) => f.path)
      const cover = db.future_letter_details.find((d) => d.letter_id === l.id)?.cover_path
      // files first: Storage allows it only while the letter exists (a draft, or once it has opened)
      try {
        await backend.removeImages([...files, ...(cover ? [cover] : [])])
      } catch {}
      await removeSilently('future_letters', [l.id])
      dropContent(l.id, true)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db, removeSilently],
  )
  const setZone = useCallback((zone: string) => saveSetting('future_tz', zone), [saveSetting])

  // ================================================================ rewards
  const saveReward = useCallback(
    async (r: Reward | null, f: Partial<Reward>) => {
      if (r) return update('rewards', r.id, f)
      const max = Math.max(0, ...db.rewards.map((x) => x.position))
      const row = await insert('rewards', { owner: 'shared', condition_kind: 'manual', repeatable: false, position: max + 1, ...f } as any)
      if (row) log('added', 'reward', `added the reward “${row.name}”`, row.id, row.owner)
    },
    [db.rewards, insert, update, log],
  )
  const unlockReward = useCallback(
    (r: Reward, unlocked: boolean) => update('rewards', r.id, { unlocked_at: unlocked ? new Date().toISOString() : null, unlocked_by: unlocked ? myId : null }),
    [update, myId],
  )
  const archiveReward = useCallback((r: Reward, archived: boolean) => update('rewards', r.id, { archived_at: archived ? new Date().toISOString() : null }), [update])
  const redeem = useCallback(
    async (r: Reward, f: { date: string; notes: string | null; key: string }) => {
      const row = await insert('reward_redemptions', { reward_id: r.id, redeemed_on: f.date, notes: f.notes, client_key: f.key, transaction_id: null } as any)
      if (row) {
        log('redeemed', 'reward', `enjoyed the reward “${r.name}”`, r.id, r.owner)
        toast.show('Enjoy it!')
      }
      return row
    },
    [insert, log, toast],
  )
  const linkRedemptionTx = useCallback((x: RewardRedemption, txId: string) => update('reward_redemptions', x.id, { transaction_id: txId }), [update])

  return {
    createExperience, saveExperience, setStatus, archiveExperience, dreamToExperience, addToCalendar, moveEvent, createPlace, addMemories, linkMemory,
    createLetter, saveDetails, savePart, saveEnvelope, addFile, removeFile, seal, setReady, unseal, reloadContent, markOpened, archiveLetter, deleteLetter, setZone,
    saveReward, unlockReward, archiveReward, redeem, linkRedemptionTx, me,
  }
}

export const occasionText = (l: FutureLetter) => l.occasion_label || OCCASION_LABEL[l.occasion]
export { letterOpened }
