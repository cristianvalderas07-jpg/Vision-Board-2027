import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from './data'
import { useToast } from './toast'
import type { PersonTheme } from '../lib/types'

const SEEN_KEY = 'ours-reminders-shown'
const CATCH_UP_MS = 2 * 3600e3 // a reminder missed while OURS was closed is still shown for 2 hours

/**
 * Event reminders while OURS is open (or was opened recently): a toast inside the app and, if
 * allowed, a browser notification. They do NOT fire while OURS is closed — that needs push
 * notifications (planned as a separate step) or the phone's own calendar (.ics).
 * Only shared events and your own events remind you, never the other person's.
 */
export function useReminders() {
  const { db, loading, missing, me: profile } = useData()
  const me = (profile?.theme as PersonTheme | undefined) ?? null
  const toast = useToast()
  const navigate = useNavigate()
  const dbRef = useRef(db)
  dbRef.current = db

  useEffect(() => {
    if (loading || missing.has('calendar_events') || !me) return
    const tick = async () => {
      const d = dbRef.current
      const now = Date.now()
      const withReminder = d.calendar_events.filter((e) => e.reminder_minutes !== null && e.reminder_minutes !== undefined && (e.owner === 'shared' || e.owner === me))
      if (!withReminder.length) return
      // the recurrence code loads only when someone actually uses reminders
      const { canSeeEvent, expandEvents } = await import('../lib/calendar')
      const mine = withReminder.filter((e) => canSeeEvent(e, me))
      let seen: Record<string, number> = {}
      try {
        seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}')
      } catch {}
      const occ = expandEvents(mine, d.calendar_event_exceptions, new Date(now - CATCH_UP_MS), new Date(now + 8 * 86400e3))
      let changed = false
      for (const o of occ) {
        const at = o.start.getTime() - (o.event.reminder_minutes ?? 0) * 60_000
        if (at > now || now - at > CATCH_UP_MS || o.end.getTime() < now - 60_000 || seen[o.id]) continue
        seen[o.id] = now
        changed = true
        const mins = Math.round((o.start.getTime() - now) / 60_000)
        const when = o.allDay ? 'today' : mins > 60 * 24 ? `in ${Math.round(mins / 1440)} days` : mins > 90 ? `in ${Math.round(mins / 60)} hours` : mins > 0 ? `in ${mins} min` : 'now'
        const msg = `${o.title} — ${when}`
        toast.show(`⏰ ${msg}`, { action: { label: 'Open', run: () => navigate(`/calendar?event=${o.event.id}&key=${encodeURIComponent(o.key)}`) }, ms: 15000 })
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification('OURS', { body: msg, tag: o.id, icon: '/icons/icon-192.png?v=2' })
        } catch {}
      }
      if (changed) {
        // forget old entries
        for (const [k, t] of Object.entries(seen)) if (now - t > 10 * 86400e3) delete seen[k]
        try {
          localStorage.setItem(SEEN_KEY, JSON.stringify(seen))
        } catch {}
      }
    }
    tick()
    const id = setInterval(tick, 30_000)
    const onVis = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [loading, missing, me, toast, navigate])
}
