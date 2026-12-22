import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, MapPin, CalendarDays, Search } from 'lucide-react'
import { useData } from '../../store/data'
import { useFuture, useFutureActions } from '../../store/future'
import { FutureShell, StatusPill } from '../../components/future/FutureShell'
import { EmptyState, Segmented, StoredImage } from '../../components/ui'
import { EXPERIENCE_STATUS, STATUS_ORDER, completedOn, expStatus } from '../../lib/future'
import { cx, fmtDate } from '../../lib/utils'
import type { BucketItem, ExperienceStatus, Theme } from '../../lib/types'
import BucketList from '../BucketList'

type Tab = 'planning' | 'lived' | 'archived'

export default function Experiences() {
  const { missing } = useData()
  // Before migration 012 the Bucket List keeps working exactly as before
  if (missing.has('experience_categories')) return <BucketList />
  return <ExperiencesInner />
}

function ExperiencesInner() {
  const { db } = useData()
  const { names } = useFuture()
  const act = useFutureActions()
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('ours-exp-tab') as Tab) || 'planning')
  const [draft, setDraft] = useState('')
  const [owner, setOwner] = useState<'all' | Theme>('all')
  const [cat, setCat] = useState('')
  const [statuses, setStatuses] = useState<ExperienceStatus[]>([])
  const [year, setYear] = useState('')
  const [where, setWhere] = useState('')
  const [q, setQ] = useState('')
  const setTabK = (t: Tab) => (setTab(t), localStorage.setItem('ours-exp-tab', t))

  const all = db.bucket_list_items
  const locationOf = (e: BucketItem) => (e.place_id ? db.map_places.find((p) => p.id === e.place_id)?.name : null) ?? e.location ?? null
  const years = useMemo(() => [...new Set(all.filter((e) => expStatus(e) === 'completed').map((e) => completedOn(e)?.slice(0, 4)).filter(Boolean) as string[])].sort().reverse(), [all])
  const locations = useMemo(() => [...new Set(all.map(locationOf).filter(Boolean) as string[])].sort(), [all, db.map_places]) // eslint-disable-line react-hooks/exhaustive-deps

  const list = all
    .filter((e) => (tab === 'archived' ? !!e.archived_at : !e.archived_at))
    .filter((e) => tab !== 'lived' || expStatus(e) === 'completed')
    .filter((e) => tab !== 'planning' || expStatus(e) !== 'completed')
    .filter((e) => owner === 'all' || (e.owner ?? 'shared') === owner)
    .filter((e) => !cat || e.category_id === cat)
    .filter((e) => tab !== 'planning' || !statuses.length || statuses.includes(expStatus(e)))
    .filter((e) => tab !== 'lived' || !year || completedOn(e)?.startsWith(year))
    .filter((e) => !where || locationOf(e) === where)
    .filter((e) => !q.trim() || `${e.title} ${e.notes ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) =>
      tab === 'lived'
        ? (completedOn(b) ?? '').localeCompare(completedOn(a) ?? '')
        : STATUS_ORDER.indexOf(expStatus(a)) - STATUS_ORDER.indexOf(expStatus(b)) || (a.target_date ?? '9999').localeCompare(b.target_date ?? '9999') || a.position - b.position,
    )
  const lived = all.filter((e) => !e.archived_at && expStatus(e) === 'completed').length

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const t = draft.trim()
    if (!t) return
    setDraft('')
    await act.createExperience({ title: t })
  }

  return (
    <FutureShell title="Experiences" sub={`Things we want to do together — from an idea to having lived it. ${lived} lived so far.`}>
      <form onSubmit={add} className="mb-5 flex gap-2">
        <input className="field rounded-full px-5" placeholder="Add an experience… (e.g. Watch the sunrise at Uluru)" aria-label="New experience" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button className="btn-accent shrink-0 rounded-full" aria-label="Add experience" disabled={!draft.trim()}><Plus size={18} /></button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <Segmented value={tab} onChange={setTabK} options={[{ value: 'planning', label: 'Planning' }, { value: 'lived', label: 'Lived' }, { value: 'archived', label: 'Archived' }]} />
        <select className="field w-auto rounded-full py-2 text-[13px]" aria-label="Whose" value={owner} onChange={(e) => setOwner(e.target.value as any)}>
          <option value="all">Everyone’s</option>
          <option value="shared">Both of us</option>
          <option value="blue">{names.blue}</option>
          <option value="green">{names.green}</option>
        </select>
        <select className="field w-auto rounded-full py-2 text-[13px]" aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>
          {[...db.experience_categories].sort((a, b) => a.position - b.position).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {tab === 'lived' && years.length > 0 && (
          <select className="field w-auto rounded-full py-2 text-[13px]" aria-label="Year" value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">Every year</option>
            {years.map((y) => <option key={y}>{y}</option>)}
          </select>
        )}
        {locations.length > 0 && (
          <select className="field w-auto max-w-[200px] rounded-full py-2 text-[13px]" aria-label="Location" value={where} onChange={(e) => setWhere(e.target.value)}>
            <option value="">Anywhere</option>
            {locations.map((l) => <option key={l}>{l}</option>)}
          </select>
        )}
        <label className="relative">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input className="field w-44 rounded-full py-2 pl-8 text-[13px]" placeholder="Search…" aria-label="Search experiences" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      {tab === 'planning' && (
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Status">
          {STATUS_ORDER.filter((s) => s !== 'completed').map((s) => {
            const on = statuses.includes(s)
            return (
              <button key={s} aria-pressed={on} className={cx('chip text-xs', on && 'border-ink bg-ink text-card')} onClick={() => setStatuses((x) => (on ? x.filter((y) => y !== s) : [...x, s]))}>
                {EXPERIENCE_STATUS[s].label}
              </button>
            )
          })}
        </div>
      )}

      {!list.length ? (
        <div className="mt-8">
          <EmptyState
            title={tab === 'lived' ? 'Nothing lived yet' : tab === 'archived' ? 'Nothing archived' : all.length ? 'Nothing matches' : 'What do we want to experience?'}
            body={tab === 'planning' && !all.length ? 'A country, a concert, a sunrise, a class together. Write the idea — dates, places and budgets can come later.' : undefined}
          />
        </div>
      ) : tab === 'lived' ? (
        <ol className="relative mt-6 border-l border-line pl-5" aria-label="Experiences we have lived">
          {list.map((e) => (
            <li key={e.id} className="relative mb-5">
              <span className="absolute -left-[26px] top-2 h-2.5 w-2.5 rounded-full border-2 border-paper bg-[#4f9a6a]" />
              <Link to={`/future/experiences/${e.id}`} className="flex gap-3 rounded-md border border-line bg-card/80 p-3 shadow-paper transition hover:border-ink/30">
                {e.cover_path && <StoredImage path={e.cover_path} className="h-16 w-20 shrink-0 rounded-sm" />}
                <div className="min-w-0">
                  <div className="text-xs text-ink-soft">{fmtDate(completedOn(e))}{locationOf(e) ? ` · ${locationOf(e)}` : ''}</div>
                  <div className="font-serif text-lg leading-snug">{e.title}</div>
                  {e.outcome_notes && <p className="mt-0.5 line-clamp-2 text-sm text-ink-soft">{e.outcome_notes}</p>}
                </div>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((e) => <ExperienceCard key={e.id} e={e} location={locationOf(e)} onOpen={() => navigate(`/future/experiences/${e.id}`)} />)}
        </ul>
      )}
    </FutureShell>
  )
}

export function ExperienceCard({ e, location, onOpen }: { e: BucketItem; location: string | null; onOpen: () => void }) {
  const { db } = useData()
  const { names } = useFuture()
  const c = db.experience_categories.find((x) => x.id === e.category_id)
  const st = expStatus(e)
  return (
    <li>
      <button onClick={onOpen} className="group flex h-full w-full flex-col overflow-hidden rounded-md border border-line bg-card/80 text-left shadow-paper transition hover:-translate-y-0.5 hover:border-ink/30">
        {e.cover_path ? (
          <StoredImage path={e.cover_path} className="h-32 w-full" />
        ) : (
          <div className="h-2 w-full" style={{ background: c?.color ?? '#7c8aa5' }} />
        )}
        <div className="flex flex-1 flex-col gap-1.5 p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill status={st} />
            {c && <span className="text-[11px] font-medium uppercase tracking-wide text-ink-soft">{c.name}</span>}
            {e.priority === 'high' && <span className="text-[11px] font-semibold text-[#b8452f]">High priority</span>}
          </div>
          <div className="font-serif text-[20px] leading-snug">{e.title}</div>
          <div className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-ink-soft">
            {e.target_date && <span className="inline-flex items-center gap-1"><CalendarDays size={12} /> {fmtDate(e.target_date)}</span>}
            {location && <span className="inline-flex items-center gap-1"><MapPin size={12} /> {location}</span>}
            <span>{(e.owner ?? 'shared') === 'shared' ? 'Both of us' : names[e.owner as 'blue' | 'green']}</span>
          </div>
        </div>
      </button>
    </li>
  )
}
