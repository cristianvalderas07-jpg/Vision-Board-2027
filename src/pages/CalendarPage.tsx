import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'
import type { DatesSetArg, EventClickArg, EventDropArg, EventInput } from '@fullcalendar/core'
import type { DateClickArg, EventResizeDoneArg } from '@fullcalendar/interaction'
import { ChevronLeft, ChevronRight, Plus, Search, SlidersHorizontal, Lock, MapPin, Repeat, Tags, BellRing, X, CalendarDays } from 'lucide-react'
import { useData } from '../store/data'
import { useCalendarActions, useMyTheme, type EventDraft, type Scope } from '../store/calendar'
import { PageHeader } from '../components/PageHeader'
import { Sheet, EmptyState } from '../components/ui'
import { EventEditor, localDate, localTime, type NewEventSeed } from '../components/calendar/EventEditor'
import { CategoryManager } from '../components/calendar/CategoryManager'
import { canEditEvent, canSeeEvent, expandEvents, addDays, type Occurrence } from '../lib/calendar'
import { cx } from '../lib/utils'
import { mealTitle, DEFAULT_MEAL_TIMES } from '../store/kitchen'
import { occurrences as finOccurrences, addDays as addDaysISO } from '../lib/finance'
import type { EventOwner } from '../lib/types'

type View = 'month' | 'week' | 'day' | 'agenda'
const FC_VIEW: Record<Exclude<View, 'agenda'>, string> = { month: 'dayGridMonth', week: 'timeGridWeek', day: 'timeGridDay' }
const VIEW_KEY = 'ours-calendar-view'

export default function CalendarPage() {
  const { db, ownerOf, missing, setting } = useData()
  const me = useMyTheme()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { save } = useCalendarActions()
  const fc = useRef<FullCalendar>(null)
  const narrow = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
  const [view, setViewState] = useState<View>(() => (localStorage.getItem(VIEW_KEY) as View) || (narrow ? 'agenda' : 'month'))
  const [range, setRange] = useState<{ start: Date; end: Date; title: string }>(() => monthRange(new Date()))
  const [q, setQ] = useState('')
  const [owners, setOwners] = useState<EventOwner[]>(['shared', 'blue', 'green'])
  const [cats, setCats] = useState<string[] | null>(null) // null = all
  const [showFilters, setShowFilters] = useState(false)
  const [layerTimeline, setLayerTimeline] = useState(() => localStorage.getItem('ours-calendar-timeline') === '1')
  // Our Kitchen: planned meals as a read-only layer (on unless turned off); meals with their own event aren't repeated
  const [layerMeals, setLayerMeals] = useState(() => localStorage.getItem('ours-calendar-meals') !== '0')
  const mealTimes = setting<Record<string, string>>('kitchen_meal_times', DEFAULT_MEAL_TIMES)
  // Our Finances: scheduled payments you can see (yours and shared) as a read-only layer — scheduled, not paid
  const [layerBills, setLayerBills] = useState(() => localStorage.getItem('ours-calendar-bills') !== '0')
  // Our Future: experiences with a date but no event of their own, read-only
  const [layerExp, setLayerExp] = useState(() => localStorage.getItem('ours-calendar-experiences') !== '0')
  const [agendaMode, setAgendaMode] = useState<'upcoming' | 'past' | 'all'>('upcoming')
  const [open, setOpen] = useState<Occurrence | null>(null)
  const [seed, setSeed] = useState<NewEventSeed | null>(null)
  const [managing, setManaging] = useState(false)
  const [scopeAsk, setScopeAsk] = useState<{ what: 'save' | 'delete' | 'move'; resolve: (s: Scope | null) => void } | null>(null)
  const names = { blue: ownerOf('blue')?.display_name ?? 'Cristian', green: ownerOf('green')?.display_name ?? 'Paige' }
  const notReady = missing.has('calendar_events')

  const setView = (v: View) => {
    setViewState(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {}
    if (v !== 'agenda') setTimeout(() => fc.current?.getApi().changeView(FC_VIEW[v]), 0)
  }
  const askScope = useCallback((what: 'save' | 'delete' | 'move') => new Promise<Scope | null>((resolve) => setScopeAsk({ what, resolve })), [])

  // ---- deep links: /calendar?new=1&date=2027-03-05&places=a,b   /calendar?event=<id>
  useEffect(() => {
    if (params.get('new')) {
      const d = params.get('date')
      const start = d ? new Date(`${d}T19:00:00`) : nextHour()
      setSeed({ start, end: new Date(start.getTime() + 2 * 3600e3), allDay: false, placeIds: (params.get('places') ?? '').split(',').filter(Boolean) })
      setParams({}, { replace: true })
    }
    const id = params.get('event')
    if (id) {
      const e = db.calendar_events.find((x) => x.id === id)
      if (e) {
        const from = e.all_day ? new Date(e.start_date + 'T00:00:00') : new Date(e.starts_at!)
        const key = params.get('key')
        const occ = expandEvents([e], db.calendar_event_exceptions, new Date(from.getTime() - 86400e3), new Date(Date.now() + 400 * 86400e3)).find((o) => !key || o.key === key)
        if (occ) setOpen(occ)
        setParams({}, { replace: true })
      }
    }
  }, [params, db.calendar_events, db.calendar_event_exceptions, setParams])

  // ---- what is visible
  const visibleEvents = useMemo(() => db.calendar_events.filter((e) => canSeeEvent(e, me) && owners.includes(e.owner) && (cats === null || cats.includes(e.category_id ?? '-'))), [db.calendar_events, me, owners, cats])
  const needle = q.trim().toLowerCase()
  const match = useCallback((o: Occurrence) => !needle || `${o.title} ${o.description ?? ''} ${o.notes ?? ''} ${o.location ?? ''}`.toLowerCase().includes(needle), [needle])

  const occurrences = useMemo(() => expandEvents(visibleEvents, db.calendar_event_exceptions, range.start, range.end).filter(match), [visibleEvents, db.calendar_event_exceptions, range, match])
  const catOf = (id: string | null) => db.calendar_categories.find((c) => c.id === id)
  const colorOf = (o: Occurrence) => o.event.color ?? catOf(o.event.category_id)?.color ?? '#7c8aa5'

  const fcEvents: EventInput[] = useMemo(() => {
    const list: EventInput[] = occurrences.map((o) => ({
      id: o.id,
      title: (o.event.is_private ? '🔒 ' : '') + o.title,
      start: o.allDay ? o.startDate! : o.start,
      end: o.allDay ? addDays(o.endDate!, 1) : o.end,
      allDay: o.allDay,
      backgroundColor: colorOf(o),
      borderColor: colorOf(o),
      editable: canEditEvent(o.event, me),
      classNames: [`owner-${o.event.owner}`],
      extendedProps: { occ: o },
    }))
    if (layerTimeline)
      for (const t of db.timeline_events)
        if (t.event_date >= localDate(range.start) && t.event_date < localDate(range.end) && (!needle || t.title.toLowerCase().includes(needle)))
          list.push({ id: `timeline-${t.id}`, title: `◇ ${t.title}`, start: t.event_date, allDay: true, editable: false, classNames: ['timeline-layer'], extendedProps: { timeline: true } })
    if (layerMeals && !missing.has('planned_meals')) {
      const recipes = new Map(db.recipes.map((r) => [r.id, r]))
      for (const m of db.planned_meals) {
        if (m.calendar_event_id && db.calendar_events.some((e) => e.id === m.calendar_event_id)) continue
        if (m.meal_date < localDate(range.start) || m.meal_date >= localDate(range.end) || m.status === 'skipped') continue
        const title = mealTitle(m, recipes)
        if (needle && !title.toLowerCase().includes(needle)) continue
        const t = mealTimes?.[m.slot] ?? DEFAULT_MEAL_TIMES[m.slot]
        const start = new Date(`${m.meal_date}T${t}:00`)
        list.push({ id: `meal-${m.id}`, title: `🍽 ${title}`, start, end: new Date(start.getTime() + 45 * 60e3), allDay: false, editable: false, classNames: ['meals-layer'], extendedProps: { meal: m.id } })
      }
    }
    if (layerBills && !missing.has('fin_recurring')) {
      const from = localDate(range.start)
      const to = addDaysISO(localDate(range.end), -1)
      for (const r of db.fin_recurring) {
        if (r.status !== 'active' || (r.calendar_event_id && db.calendar_events.some((e) => e.id === r.calendar_event_id))) continue
        if (needle && !r.name.toLowerCase().includes(needle)) continue
        const paid = new Set(db.fin_transactions.filter((t) => t.recurring_id === r.id).map((t) => t.occurrence_date))
        for (const d of finOccurrences(r, from, to)) {
          list.push({ id: `bill-${r.id}-${d}`, title: `${paid.has(d) ? '✓' : r.kind === 'income' ? '↓' : '↑'} ${r.name}`, start: d, allDay: true, editable: false, classNames: ['bills-layer'], extendedProps: { bill: r.id } })
        }
      }
    }
    if (layerExp && !missing.has('experience_categories')) {
      for (const x of db.bucket_list_items) {
        if (!x.target_date || x.archived_at || (x.event_id && db.calendar_events.some((e) => e.id === x.event_id))) continue
        if (x.status === 'cancelled' || x.status === 'completed' || (!x.status && x.done)) continue
        if (x.target_date < localDate(range.start) || x.target_date >= localDate(range.end)) continue
        if (needle && !x.title.toLowerCase().includes(needle)) continue
        list.push({ id: `exp-${x.id}`, title: `✦ ${x.title}`, start: x.target_date, allDay: true, editable: false, classNames: ['experiences-layer'], extendedProps: { experience: x.id } })
      }
    }
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [occurrences, layerTimeline, layerMeals, layerBills, layerExp, db.bucket_list_items, db.fin_recurring, db.fin_transactions, db.calendar_events, db.timeline_events, db.planned_meals, db.recipes, mealTimes, db.calendar_categories, range, needle, me])

  // ---- interactions
  const onDates = (a: DatesSetArg) => setRange({ start: a.start, end: a.end, title: a.view.title })
  const onEventClick = (a: EventClickArg) => {
    if (a.event.extendedProps.timeline) return navigate('/timeline')
    if (a.event.extendedProps.meal) return navigate(`/kitchen/plan?meal=${a.event.extendedProps.meal}`)
    if (a.event.extendedProps.bill) return navigate('/finances/recurring')
    if (a.event.extendedProps.experience) return navigate(`/future/experiences/${a.event.extendedProps.experience}`)
    setOpen(a.event.extendedProps.occ as Occurrence)
  }
  const onDateClick = (a: DateClickArg) => {
    const start = a.allDay && view === 'month' ? new Date(a.date.getTime() + 19 * 3600e3) : a.date
    setSeed({ start, end: new Date(start.getTime() + 3600e3), allDay: a.allDay && view !== 'month' })
  }
  const moveTo = async (occ: Occurrence, start: Date, end: Date, allDay: boolean, revert: () => void) => {
    let scope: Scope = 'all'
    if (occ.event.rrule) {
      const s = await askScope('move')
      if (!s) return revert()
      scope = s
    }
    const e = occ.event
    const draft: EventDraft = {
      title: occ.title, description: occ.description, notes: occ.notes, all_day: allDay,
      starts_at: allDay ? null : start.toISOString(), ends_at: allDay ? null : end.toISOString(),
      start_date: allDay ? localDate(start) : null, end_date: allDay ? localDate(new Date(end.getTime() - 1)) : null,
      timezone: e.timezone, owner: e.owner, is_private: e.is_private, category_id: e.category_id, location_text: occ.location,
      url: e.url, color: e.color, rrule: e.rrule, reminder_minutes: e.reminder_minutes,
      places: db.calendar_event_places.filter((l) => l.event_id === e.id).sort((a, b) => a.position - b.position).map((l) => ({ place_id: l.place_id, label: l.label, address: l.address })),
    }
    await save(occ, draft, scope)
  }
  const onDrop = (a: EventDropArg) => {
    const occ = a.event.extendedProps.occ as Occurrence
    const allDay = a.event.allDay
    const start = a.event.start!
    const end = a.event.end ?? new Date(start.getTime() + (allDay ? 86400e3 : occ.end.getTime() - occ.start.getTime() || 3600e3))
    moveTo(occ, start, end, allDay, a.revert)
  }
  const onResize = (a: EventResizeDoneArg) => moveTo(a.event.extendedProps.occ as Occurrence, a.event.start!, a.event.end!, a.event.allDay, a.revert)

  const nav = (dir: -1 | 0 | 1) => {
    if (view === 'agenda') return
    const api = fc.current?.getApi()
    if (!api) return
    if (dir === 0) api.today()
    else if (dir < 0) api.prev()
    else api.next()
  }

  // upcoming summary (next 14 days)
  const upcoming = useMemo(() => {
    const now = new Date()
    return expandEvents(visibleEvents, db.calendar_event_exceptions, now, new Date(now.getTime() + 14 * 86400e3)).filter((o) => o.end > now).slice(0, 6)
  }, [visibleEvents, db.calendar_event_exceptions])

  if (notReady)
    return (
      <div data-theme="home" className="relative min-h-[100dvh]">
        <PageHeader eyebrow="Our Life" title="Our Calendar" />
        <div className="mx-auto max-w-5xl px-5">
          <EmptyState title="One database step first" body="Our Calendar needs migration 009_calendar_map.sql. Make a backup, run it in Supabase → SQL Editor, then reload." />
        </div>
      </div>
    )

  return (
    <div data-theme="home" className="relative min-h-[100dvh]">
      <PageHeader eyebrow="Our Life · plans, dates, everything in between" title="Our Calendar" />
      <div className="relative mx-auto max-w-7xl px-3 pb-16 md:px-8">
        {/* toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-line bg-card p-1" role="tablist" aria-label="Calendar view">
            {(['month', 'week', 'day', 'agenda'] as View[]).map((v) => (
              <button key={v} role="tab" aria-selected={view === v} className={cx('min-h-[36px] rounded-full px-3 text-[13px] capitalize', view === v ? 'bg-ink text-paper' : 'text-ink-soft hover:text-ink')} onClick={() => setView(v)}>
                {v}
              </button>
            ))}
          </div>
          {view !== 'agenda' && (
            <div className="flex items-center gap-1">
              <button className="btn-icon" aria-label="Previous" onClick={() => nav(-1)}>
                <ChevronLeft size={18} />
              </button>
              <button className="chip min-h-[36px]" onClick={() => nav(0)}>
                Today
              </button>
              <button className="btn-icon" aria-label="Next" onClick={() => nav(1)}>
                <ChevronRight size={18} />
              </button>
              <h2 className="ml-1 font-serif text-xl" aria-live="polite">
                {range.title}
              </h2>
            </div>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button className="btn-accent min-h-[40px] rounded-full px-4" onClick={() => setSeed({ start: nextHour(), end: new Date(nextHour().getTime() + 3600e3), allDay: false })}>
              <Plus size={16} /> New
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input className="field rounded-full pl-9 pr-9" placeholder="Search events…" value={q} onChange={(x) => setQ(x.target.value)} aria-label="Search events" />
            {q && (
              <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-ink-soft" aria-label="Clear search" onClick={() => setQ('')}>
                <X size={14} />
              </button>
            )}
          </div>
          <button className={cx('chip min-h-[40px]', showFilters && 'chip-on')} aria-expanded={showFilters} onClick={() => setShowFilters((s) => !s)}>
            <SlidersHorizontal size={14} /> Filters{owners.length < 3 || cats ? ' •' : ''}
          </button>
          <button className="chip min-h-[40px]" onClick={() => setManaging(true)}>
            <Tags size={14} /> Categories
          </button>
          <NotifyButton />
        </div>
        {showFilters && (
          <div className="mt-3 space-y-2 rounded-md border border-line bg-card/60 p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs text-ink-soft">Whose</span>
              {(['shared', 'blue', 'green'] as EventOwner[]).map((o) => (
                <button key={o} aria-pressed={owners.includes(o)} className={cx('chip', owners.includes(o) && 'chip-on')} onClick={() => setOwners(owners.includes(o) ? owners.filter((x) => x !== o) : [...owners, o])}>
                  {o === 'shared' ? 'Together' : names[o]}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs text-ink-soft">Categories</span>
              <button className={cx('chip', cats === null && 'chip-on')} onClick={() => setCats(null)}>
                All
              </button>
              {db.calendar_categories.filter((c) => !c.hidden).sort((a, b) => a.position - b.position).map((c) => {
                const on = cats?.includes(c.id) ?? false
                return (
                  <button key={c.id} aria-pressed={on} className={cx('chip', on && 'chip-on')} onClick={() => setCats(on ? (cats!.filter((x) => x !== c.id).length ? cats!.filter((x) => x !== c.id) : null) : [...(cats ?? []), c.id])}>
                    <span className="h-2 w-2 rounded-full" style={{ background: c.color }} /> {c.name}
                  </button>
                )
              })}
            </div>
            <label className="flex min-h-[36px] items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={layerTimeline} onChange={(x) => (setLayerTimeline(x.target.checked), localStorage.setItem('ours-calendar-timeline', x.target.checked ? '1' : '0'))} />
              Show Timeline dates (read-only)
            </label>
            <label className="flex min-h-[36px] items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={layerMeals} onChange={(x) => (setLayerMeals(x.target.checked), localStorage.setItem('ours-calendar-meals', x.target.checked ? '1' : '0'))} />
              Show planned meals from Our Kitchen (read-only)
            </label>
            <label className="flex min-h-[36px] items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={layerBills} onChange={(x) => (setLayerBills(x.target.checked), localStorage.setItem('ours-calendar-bills', x.target.checked ? '1' : '0'))} />
              Show scheduled payments from Our Finances (read-only; yours and shared)
            </label>
            <label className="flex min-h-[36px] items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={layerExp} onChange={(x) => (setLayerExp(x.target.checked), localStorage.setItem('ours-calendar-experiences', x.target.checked ? '1' : '0'))} />
              Show planned experiences from Our Future (read-only; ones with their own event appear as events)
            </label>
          </div>
        )}

        <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_280px]">
          <div className={cx('ours-calendar min-w-0', view === 'agenda' && 'hidden')}>
            <FullCalendar
              ref={fc}
              plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
              initialView={view === 'agenda' ? 'dayGridMonth' : FC_VIEW[view]}
              headerToolbar={false}
              firstDay={1}
              locale="en-gb"
              height={view === 'month' ? 'auto' : 720}
              nowIndicator
              dayMaxEvents={3}
              eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
              slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
              scrollTime="07:00:00"
              events={fcEvents}
              datesSet={onDates}
              eventClick={onEventClick}
              dateClick={onDateClick}
              eventDrop={onDrop}
              eventResize={onResize}
              editable
              longPressDelay={400}
              eventContent={(arg) => {
                const occ = arg.event.extendedProps.occ as Occurrence | undefined
                return (
                  <span className="flex min-w-0 items-center gap-1 overflow-hidden">
                    {occ && occ.event.owner !== 'shared' && <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', occ.event.owner === 'blue' ? 'bg-[#2648A0]' : 'bg-[#2F5A3C]')} aria-label={names[occ.event.owner]} />}
                    {arg.timeText && <span className="shrink-0 tabular-nums opacity-80">{arg.timeText}</span>}
                    <span className="truncate">{arg.event.title}</span>
                  </span>
                )
              }}
            />
          </div>
          {view === 'agenda' && <Agenda events={visibleEvents} match={match} mode={agendaMode} setMode={setAgendaMode} onOpen={setOpen} names={names} colorOf={colorOf} onNew={() => setSeed({ start: nextHour(), end: new Date(nextHour().getTime() + 3600e3), allDay: false })} />}
          <aside className="space-y-3" aria-labelledby="coming-up">
            <h2 id="coming-up" className="eyebrow">
              Coming up · next 14 days
            </h2>
            {upcoming.length ? (
              <ul className="space-y-1.5">
                {upcoming.map((o) => (
                  <li key={o.id}>
                    <button className="flex w-full items-start gap-3 rounded-md px-2 py-2 text-left hover:bg-soft/50" onClick={() => setOpen(o)}>
                      <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorOf(o) }} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{o.title}</span>
                        <span className="block text-xs text-ink-soft">{whenLabel(o)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-soft">Nothing planned for the next two weeks.</p>
            )}
            <p className="flex items-center gap-1.5 pt-2 text-[11px] text-ink-soft">
              <Lock size={11} /> Private events are visible only to their owner.
            </p>
          </aside>
        </div>
      </div>

      <Sheet open={!!open || !!seed} onClose={() => (setOpen(null), setSeed(null))} theme="home" eyebrow={open ? (open.event.rrule ? 'Repeating event' : 'Event') : 'New event'} title={open ? undefined : 'Plan something'}>
        {open && (db.bucket_list_items ?? []).filter((x) => x.event_id === open.event.id).map((x) => (
          <Link key={x.id} to={`/future/experiences/${x.id}`} className="mb-3 flex items-center gap-2 rounded-md border border-line bg-card/70 px-3 py-2 text-sm hover:border-ink/30">
            <span className="flex-1">Part of the experience <b className="font-medium">{x.title}</b></span> →
          </Link>
        ))}
        {(open || seed) && <EventEditor key={open?.id ?? 'new'} occ={open} seed={seed} onDone={() => (setOpen(null), setSeed(null))} askScope={askScope} />}
      </Sheet>
      <Sheet open={managing} onClose={() => setManaging(false)} theme="home" title="Calendar categories" eyebrow="Our Calendar" variant="dialog">
        {managing && <CategoryManager />}
      </Sheet>
      <Sheet open={!!scopeAsk} onClose={() => (scopeAsk?.resolve(null), setScopeAsk(null))} theme="home" variant="dialog" title={scopeAsk?.what === 'delete' ? 'Delete a repeating event' : scopeAsk?.what === 'move' ? 'Move a repeating event' : 'Change a repeating event'}>
        {scopeAsk && (
          <div className="grid gap-2 pb-2">
            {(
              [
                ['one', 'Only this one'],
                ['future', 'This and the following ones'],
                ['all', 'The whole series'],
              ] as [Scope, string][]
            ).map(([s, l]) => (
              <button key={s} className={cx('min-h-[48px] rounded-md border px-4 text-left text-sm', scopeAsk.what === 'delete' && s === 'all' ? 'border-burgundy/40 text-burgundy' : 'border-line hover:bg-soft/50')} onClick={() => (scopeAsk.resolve(s), setScopeAsk(null))}>
                {l}
              </button>
            ))}
          </div>
        )}
      </Sheet>
    </div>
  )
}

function Agenda({ events, match, mode, setMode, onOpen, names, colorOf, onNew }: { events: Parameters<typeof expandEvents>[0]; match: (o: Occurrence) => boolean; mode: 'upcoming' | 'past' | 'all'; setMode: (m: 'upcoming' | 'past' | 'all') => void; onOpen: (o: Occurrence) => void; names: { blue: string; green: string }; colorOf: (o: Occurrence) => string; onNew: () => void }) {
  const { db } = useData()
  const now = useMemo(() => new Date(), [])
  const DAY = 86400e3
  const from = mode === 'upcoming' ? now : new Date(now.getTime() - 366 * DAY)
  const to = mode === 'past' ? now : new Date(now.getTime() + 366 * DAY)
  const list = useMemo(() => {
    let l = expandEvents(events, db.calendar_event_exceptions, from, to).filter(match)
    if (mode === 'upcoming') l = l.filter((o) => o.end > now)
    if (mode === 'past') l = l.filter((o) => o.start < now).reverse()
    return l.slice(0, 300)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, db.calendar_event_exceptions, mode, match])
  const groups = new Map<string, Occurrence[]>()
  for (const o of list) {
    const k = o.allDay ? o.startDate! : localDate(o.start)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(o)
  }
  const today = localDate(now)
  return (
    <div className="min-w-0">
      <div className="mb-3 flex gap-1.5" role="tablist" aria-label="Which events">
        {(['upcoming', 'past', 'all'] as const).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} className={cx('chip capitalize', mode === m && 'chip-on')} onClick={() => setMode(m)}>
            {m}
          </button>
        ))}
      </div>
      {!list.length ? (
        <EmptyState art={<CalendarDays size={40} strokeWidth={1.2} />} title={mode === 'past' ? 'Nothing in the past year' : 'Nothing planned yet'} body={mode === 'past' ? undefined : 'Dates, gym, trips, deadlines — add the first one.'} action={mode !== 'past' ? <button className="btn-accent" onClick={onNew}><Plus size={15} /> Add an event</button> : undefined} />
      ) : (
        <ol className="space-y-5" aria-label="Agenda">
          {[...groups].map(([day, items]) => (
            <li key={day}>
              <h3 className={cx('mb-1.5 flex items-baseline gap-2 border-b border-line pb-1 font-serif text-lg', day === today && 'text-accent')}>
                {new Date(day + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
                {day === today && <span className="text-xs font-sans font-semibold uppercase tracking-wider">Today</span>}
                {day.slice(0, 4) !== String(now.getFullYear()) && <span className="text-sm text-ink-soft">{day.slice(0, 4)}</span>}
              </h3>
              <ul>
                {items.map((o) => {
                  const places = db.calendar_event_places.filter((l) => l.event_id === o.event.id).sort((a, b) => a.position - b.position)
                  return (
                    <li key={o.id}>
                      <button className="flex w-full items-start gap-3 rounded-md px-2 py-2.5 text-left hover:bg-soft/50" onClick={() => onOpen(o)}>
                        <span className="w-14 shrink-0 pt-0.5 text-xs tabular-nums text-ink-soft">{o.allDay ? 'All day' : localTime(o.start)}</span>
                        <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorOf(o) }} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5 text-[15px] font-medium">
                            {o.event.is_private && <Lock size={12} aria-label="Private" />}
                            <span className="truncate">{o.title}</span>
                            {o.recurring && <Repeat size={12} className="shrink-0 text-ink-soft" aria-label="Repeats" />}
                          </span>
                          <span className="block truncate text-xs text-ink-soft">
                            {[o.event.owner === 'shared' ? 'Together' : names[o.event.owner], !o.allDay && `until ${localTime(o.end)}`, places.map((p) => p.label).join(' → ') || o.location].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                        {(places.length > 0 || o.location) && <MapPin size={14} className="mt-1 shrink-0 text-ink-soft" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function NotifyButton() {
  const [perm, setPerm] = useState(() => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission))
  if (perm === 'unsupported' || perm === 'granted') return null
  return (
    <button
      className="chip min-h-[40px]"
      title="Reminders appear as notifications while OURS is open"
      onClick={async () => {
        try {
          setPerm(await Notification.requestPermission())
        } catch {}
      }}
    >
      <BellRing size={14} /> {perm === 'denied' ? 'Notifications blocked' : 'Allow reminders'}
    </button>
  )
}

const nextHour = () => {
  const d = new Date()
  d.setHours(d.getHours() + 1, 0, 0, 0)
  return d
}
function monthRange(d: Date) {
  const s = new Date(d.getFullYear(), d.getMonth(), 1)
  return { start: new Date(s.getTime() - 7 * 86400e3), end: new Date(d.getFullYear(), d.getMonth() + 1, 8), title: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) }
}
export function whenLabel(o: Occurrence) {
  const today = localDate(new Date())
  const tomorrow = localDate(new Date(Date.now() + 86400e3))
  const day = o.allDay ? o.startDate! : localDate(o.start)
  const dl = day === today ? 'Today' : day === tomorrow ? 'Tomorrow' : new Date(day + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  return o.allDay ? `${dl} · all day` : `${dl} · ${localTime(o.start)}`
}
