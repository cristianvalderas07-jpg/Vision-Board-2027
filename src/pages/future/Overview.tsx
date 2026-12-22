import { Link, useNavigate } from 'react-router-dom'
import { CalendarDays, MapPin, Gift, Compass, Mail, Flag, Heart, ArrowRight } from 'lucide-react'
import { useData } from '../../store/data'
import { useFuture, useServerClock, occasionText } from '../../store/future'
import { FutureShell, Section, StatusPill } from '../../components/future/FutureShell'
import { Big } from '../../components/finance/FinanceShell'
import { Envelope } from '../../components/future/Envelope'
import { EmptyState } from '../../components/ui'
import { countdown, expStatus, isActiveExp, letterState, letterVisible, rewardStatus, timeline, completedOn } from '../../lib/future'
import { cx, fmtDate, todayISO } from '../../lib/utils'

export default function FutureOverview() {
  const { db } = useData()
  const { myId, marks } = useFuture()
  const now = useServerClock()
  const navigate = useNavigate()
  const today = todayISO()

  const exps = db.bucket_list_items.filter((e) => !e.archived_at)
  const upcoming = exps.filter((e) => isActiveExp(e)).sort((a, b) => (a.target_date ?? '9999').localeCompare(b.target_date ?? '9999')).slice(0, 4)
  const ideas = exps.filter((e) => expStatus(e) === 'idea').length
  const lived = exps.filter((e) => expStatus(e) === 'completed')
  const livedThisYear = lived.filter((e) => completedOn(e)?.startsWith(today.slice(0, 4))).length
  const withGoals = exps.filter((e) => e.objective_id).length

  const letters = myId ? db.future_letters.filter((l) => letterVisible(l, myId)) : []
  const sealed = letters.filter((l) => letterState(l, now) === 'sealed').sort((a, b) => (a.unlock_at ?? '').localeCompare(b.unlock_at ?? ''))
  const toOpen = letters.filter((l) => letterState(l, now) === 'open' && !marks.get(l.id)?.opened_at)
  const drafts = letters.filter((l) => l.status === 'draft').length

  const rs = (r: (typeof db.rewards)[number]) => rewardStatus(r, db, db.reward_redemptions)
  const available = db.rewards.filter((r) => rs(r) === 'available')
  const recent = [...db.reward_redemptions].sort((a, b) => b.redeemed_on.localeCompare(a.redeemed_on)).slice(0, 3)

  const moments = timeline(db, myId, now, today)
  const ahead = moments.filter((m) => m.date >= today).slice(0, 8)
  const behind = moments.filter((m) => m.date < today).slice(-4)
  const empty = !exps.length && !letters.length && !db.rewards.length

  return (
    <FutureShell title="Our Future" sub="What we’re looking forward to, what we’ve planned, and what we’ve already lived.">
      {empty ? (
        <EmptyState title="Where do we start?" body="Write a letter to open on 31 December 2027, turn a dream into a plan, or set a reward for something you’re working on." action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link className="btn-accent rounded-full" to="/future/letters"><Mail size={15} /> Write a letter</Link>
            <Link className="btn-ghost rounded-full" to="/future/experiences"><Compass size={15} /> Add an experience</Link>
          </div>
        } />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Big label="Planned" value={exps.filter(isActiveExp).length} sub={`${ideas} idea${ideas === 1 ? '' : 's'} waiting`} />
            <Big label="Lived" value={lived.length} sub={`${livedThisYear} this year`} />
            <Big label="Letters waiting" value={sealed.length} sub={sealed[0] ? `next ${fmtDate(sealed[0].unlock_date)}` : drafts ? `${drafts} draft${drafts === 1 ? '' : 's'}` : 'none sealed yet'} />
            <Big label="Rewards ready" value={available.length} sub={`${db.rewards.filter((r) => rs(r) === 'locked').length} still locked`} />
          </div>

          {toOpen.length > 0 && (
            <button onClick={() => navigate(`/future/letters/${toOpen[0].id}`)} className="mt-5 flex w-full items-center gap-4 rounded-md border border-accent/50 bg-card p-4 text-left shadow-paper">
              <Envelope size="sm" />
              <div className="flex-1">
                <div className="font-serif text-xl">{toOpen.length === 1 ? 'A letter is ready to open' : `${toOpen.length} letters are ready to open`}</div>
                <div className="text-sm text-ink-soft">{occasionText(toOpen[0])} · {fmtDate(toOpen[0].unlock_date)}</div>
              </div>
              <ArrowRight size={18} />
            </button>
          )}

          <div className="mt-2 grid gap-x-6 lg:grid-cols-2">
            <Section title="Coming up" className="mt-6" action={<Link className="text-xs underline" to="/future/experiences">All experiences</Link>}>
              {!upcoming.length ? <p className="text-sm text-ink-soft">Nothing planned yet — give an idea a date.</p> : (
                <ul className="space-y-2">
                  {upcoming.map((e) => {
                    const place = e.place_id ? db.map_places.find((p) => p.id === e.place_id)?.name : e.location
                    return (
                      <li key={e.id}>
                        <Link to={`/future/experiences/${e.id}`} className="flex items-center gap-3 rounded-md border border-line bg-card/80 px-3 py-2.5 shadow-paper hover:border-ink/30">
                          <div className="w-12 shrink-0 text-center">
                            {e.target_date ? <><div className="text-[10px] uppercase tracking-wide text-ink-soft">{fmtDate(e.target_date, { month: 'short' })}</div><div className="font-serif text-xl leading-none">{e.target_date.slice(8)}</div></> : <CalendarDays size={18} className="mx-auto text-ink-soft" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium">{e.title}</div>
                            <div className="flex items-center gap-2 text-xs text-ink-soft">
                              <StatusPill status={expStatus(e)} />
                              {db.experience_categories.find((c) => c.id === e.category_id)?.name}
                              {place && <span className="inline-flex items-center gap-0.5 truncate"><MapPin size={11} /> {place}</span>}
                            </div>
                          </div>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Section>

            <Section title="Letters waiting" className="mt-6" action={<Link className="text-xs underline" to="/future/letters">All letters</Link>}>
              {!sealed.length ? <p className="text-sm text-ink-soft">No sealed letters. {drafts ? `${drafts} draft${drafts === 1 ? '' : 's'} in progress.` : 'Write one for 31 December 2027?'}</p> : (
                <ul className="space-y-2">
                  {sealed.slice(0, 4).map((l) => (
                    <li key={l.id}>
                      <Link to={`/future/letters/${l.id}`} className="flex items-center gap-3 rounded-md border border-line bg-card/80 px-3 py-2.5 shadow-paper hover:border-ink/30">
                        <Envelope size="sm" className="!w-12" />
                        <div className="min-w-0 flex-1">
                          <div className="font-medium">{occasionText(l)} · {fmtDate(l.unlock_date)}</div>
                          <div className="text-xs text-ink-soft">{l.kind === 'personal' ? 'To my future self' : l.kind === 'shared' ? 'From both of us' : l.author_id === myId ? 'To the other person' : 'For you'} · {countdown(l.unlock_at, now).label}</div>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Rewards" className="mt-6" action={<Link className="text-xs underline" to="/future/rewards">All rewards</Link>}>
              {!available.length && !recent.length ? <p className="text-sm text-ink-soft">No rewards ready. Add one to work towards.</p> : (
                <ul className="space-y-1.5 text-sm">
                  {available.slice(0, 4).map((r) => <li key={r.id} className="flex items-center gap-2"><Gift size={14} className="text-accent" /> <span className="flex-1">{r.name}</span><span className="text-xs text-accent">ready</span></li>)}
                  {recent.map((x) => <li key={x.id} className="flex items-center gap-2 text-ink-soft"><Heart size={14} /> <span className="flex-1">{db.rewards.find((r) => r.id === x.reward_id)?.name}</span><span className="text-xs">{fmtDate(x.redeemed_on)}</span></li>)}
                </ul>
              )}
            </Section>

            <Section title="Progress" className="mt-6">
              <ul className="space-y-1.5 text-sm">
                <li><b>{lived.length}</b> experience{lived.length === 1 ? '' : 's'} lived{lived[0] ? <> — most recently <Link className="underline" to={`/future/experiences/${[...lived].sort((a, b) => (completedOn(b) ?? '').localeCompare(completedOn(a) ?? ''))[0].id}`}>{[...lived].sort((a, b) => (completedOn(b) ?? '').localeCompare(completedOn(a) ?? ''))[0].title}</Link></> : null}</li>
                <li><b>{exps.filter(isActiveExp).length}</b> on the way, <b>{ideas}</b> still ideas</li>
                {withGoals > 0 && <li><b>{withGoals}</b> linked to Vision Board goals</li>}
              </ul>
            </Section>
          </div>

          <Section title="Timeline" className="mt-8">
            {!ahead.length && !behind.length ? <p className="text-sm text-ink-soft">Dates you add to experiences and letters appear here.</p> : (
              <ol className="relative border-l border-line pl-5">
                {[...behind, ...ahead].map((m, i) => {
                  const Icon = m.kind === 'letter' ? Mail : m.kind === 'reward' ? Gift : m.kind === 'milestone' ? Flag : Compass
                  const isToday = m.date === today
                  return (
                    <li key={`${m.to}-${m.date}-${i}`} className="relative mb-3">
                      <span className={cx('absolute -left-[27px] top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-paper', m.done ? 'bg-ink/40' : 'bg-accent', isToday && 'ring-2 ring-accent/40')} />
                      <Link to={m.to} className={cx('flex items-center gap-2 text-sm', m.done && 'text-ink-soft')}>
                        <span className="w-24 shrink-0 tabular-nums text-xs">{fmtDate(m.date)}</span>
                        <Icon size={13} className="shrink-0" />
                        <span className="truncate">{m.title}</span>
                      </Link>
                    </li>
                  )
                })}
              </ol>
            )}
          </Section>
        </>
      )}
    </FutureShell>
  )
}
