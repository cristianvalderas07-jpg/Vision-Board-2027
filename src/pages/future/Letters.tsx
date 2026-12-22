import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PenLine, Globe2, Star, User, Heart, Users2 } from 'lucide-react'
import { useData } from '../../store/data'
import { useFuture, useFutureActions, useServerClock, occasionText } from '../../store/future'
import { FutureShell } from '../../components/future/FutureShell'
import { Envelope } from '../../components/future/Envelope'
import { EmptyState, Segmented, Sheet } from '../../components/ui'
import { COMMON_ZONES, SPECIAL_DATE, countdown, isTimeZone, letterReadable, letterState, letterVisible, nextAnniversary, shelvesOf, type LetterShelf } from '../../lib/future'
import { cx, fmtDate, todayISO } from '../../lib/utils'
import type { FutureLetter, LetterKind, LetterOccasion } from '../../lib/types'

const SHELVES: { v: LetterShelf; l: string }[] = [
  { v: 'sealed', l: 'Sealed' }, { v: 'opened', l: 'Opened' }, { v: 'drafts', l: 'Drafts' },
  { v: 'received', l: 'Received' }, { v: 'shared', l: 'Shared' }, { v: 'archived', l: 'Archived' },
]

export default function Letters() {
  const { db } = useData()
  const { myId, marks, tz, tzChosen, partner } = useFuture()
  const now = useServerClock()
  const navigate = useNavigate()
  const [shelf, setShelf] = useState<LetterShelf>(() => (localStorage.getItem('ours-letter-shelf') as LetterShelf) || 'sealed')
  const [writing, setWriting] = useState(false)
  const [zone, setZone] = useState(false)
  const pick = (s: LetterShelf) => (setShelf(s), localStorage.setItem('ours-letter-shelf', s))

  const mine = useMemo(() => (myId ? db.future_letters.filter((l) => letterVisible(l, myId)) : []), [db.future_letters, myId])
  const on = (s: LetterShelf) => mine.filter((l) => shelvesOf(l, myId!, now, !!marks.get(l.id)?.archived_at).includes(s))
  const list = on(shelf).sort((a, b) => (a.unlock_at ?? '').localeCompare(b.unlock_at ?? ''))
  const next = mine.filter((l) => letterState(l, now) === 'sealed').sort((a, b) => (a.unlock_at ?? '').localeCompare(b.unlock_at ?? ''))[0]

  return (
    <FutureShell
      title="Future Letters"
      sub="Write something today, read it at a moment that matters. Sealed letters are kept closed by the database itself — not even the app can open them early."
      actions={
        <>
          <button className="btn-icon" aria-label="Time zone for opening dates" onClick={() => setZone(true)}><Globe2 size={18} /></button>
          <button className="btn-accent rounded-full" onClick={() => setWriting(true)}><PenLine size={16} /> Write a letter</button>
        </>
      }
    >
      {next && (
        <div className="mb-6 flex items-center gap-4 rounded-md border border-line bg-card/80 p-4 shadow-paper">
          <Envelope size="sm" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">Next to open</div>
            <div className="font-serif text-xl">{fmtDate(next.unlock_date)} · {occasionText(next)}</div>
            <div className="text-sm text-ink-soft">{countdown(next.unlock_at, now).label} · {on('sealed').length} sealed letter{on('sealed').length === 1 ? '' : 's'} waiting</div>
          </div>
        </div>
      )}
      <div className="-mx-1 overflow-x-auto px-1 no-scrollbar">
        <Segmented value={shelf} onChange={pick} options={SHELVES.map((s) => ({ value: s.v, label: <>{s.l}{on(s.v).length ? <span className="text-[11px] opacity-70">{on(s.v).length}</span> : null}</> }))} />
      </div>
      {!tzChosen && <p className="mt-3 text-xs text-ink-soft">Opening dates use <b>{tz}</b> (this device). <button className="underline" onClick={() => setZone(true)}>Choose our time zone</button> so both phones agree.</p>}

      {!list.length ? (
        <div className="mt-8">
          <EmptyState
            title={shelf === 'drafts' ? 'No drafts' : shelf === 'archived' ? 'Nothing archived' : shelf === 'received' ? `Nothing from ${partner?.display_name ?? 'the other person'} yet` : !mine.length ? 'Write to your future selves' : 'Nothing here yet'}
            body={!mine.length ? 'A letter to yourself, to each other, or one you write together — sealed until 31 December 2027, a birthday, or any day you choose.' : undefined}
            action={!mine.length ? <button className="btn-accent rounded-full" onClick={() => setWriting(true)}><PenLine size={16} /> Write the first one</button> : undefined}
          />
        </div>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((l) => <LetterCard key={l.id} l={l} now={now} onOpen={() => navigate(`/future/letters/${l.id}`)} />)}
        </ul>
      )}
      {writing && <NewLetter onClose={() => setWriting(false)} onCreated={(id) => navigate(`/future/letters/${id}`)} />}
      {zone && <ZoneSheet onClose={() => setZone(false)} />}
    </FutureShell>
  )
}

function LetterCard({ l, now, onOpen }: { l: FutureLetter; now: number; onOpen: () => void }) {
  const { db, nameOf } = useData()
  const { myId, marks } = useFuture()
  const st = letterState(l, now)
  const details = letterReadable(l, myId, now) ? db.future_letter_details.find((d) => d.letter_id === l.id) : null
  const cd = countdown(l.unlock_at, now)
  const who = l.kind === 'personal' ? 'To my future self' : l.kind === 'shared' ? 'From both of us' : l.author_id === myId ? `To ${nameOf(l.recipient_id)}` : `From ${nameOf(l.author_id)}`
  const unread = st === 'open' && !marks.get(l.id)?.opened_at
  return (
    <li>
      <button onClick={onOpen} className="flex h-full w-full items-center gap-4 rounded-md border border-line bg-card/80 p-4 text-left shadow-paper transition hover:-translate-y-0.5 hover:border-ink/30">
        <Envelope size="sm" tone={st === 'draft' ? 'draft' : st === 'open' ? 'open' : 'sealed'} />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-soft">{who}</div>
          <div className="truncate font-serif text-lg leading-snug">{details?.title || (st === 'sealed' ? 'A sealed letter' : 'Untitled letter')}</div>
          <div className="text-xs text-ink-soft">
            {st === 'draft' ? `Draft · opens ${fmtDate(l.unlock_date)}` : st === 'sealed' ? `${occasionText(l)} · ${fmtDate(l.unlock_date)} · ${cd.label}` : `Opened ${fmtDate(l.unlock_date)} · ${occasionText(l)}`}
          </div>
          {l.kind === 'shared' && st === 'draft' && <div className="mt-0.5 text-[11px] text-ink-soft">{l.ready_by.length ? `${l.ready_by.includes(myId!) ? 'You are' : `${nameOf(l.ready_by[0])} is`} ready to seal` : 'Both of you can write'}</div>}
          {unread && <div className="mt-1 inline-block rounded-full bg-accent px-2 py-0.5 text-[10.5px] font-semibold text-white">Ready to open</div>}
          {st === 'sealed' && cd.done && <div className="mt-1 inline-block rounded-full bg-accent px-2 py-0.5 text-[10.5px] font-semibold text-white">Ready to open</div>}
        </div>
      </button>
    </li>
  )
}

const KINDS: { v: LetterKind; l: string; body: (partner: string) => string; icon: typeof User }[] = [
  { v: 'personal', l: 'To my future self', body: () => 'Only you can ever read it — and once sealed, not even you until the day.', icon: User },
  { v: 'to_partner', l: 'To', body: (p) => `${p} will see a sealed envelope, but can’t read it until the day. You can reread it.`, icon: Heart },
  { v: 'shared', l: 'From both of us', body: (p) => `You and ${p} each write a part. It’s sealed when you’re both ready, and nobody can read it until the day.`, icon: Users2 },
]

function NewLetter({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { db } = useData()
  const { tz, partner } = useFuture()
  const act = useFutureActions()
  const [kind, setKind] = useState<LetterKind>('personal')
  const [occasion, setOccasion] = useState<LetterOccasion>('end_2027')
  const [date, setDate] = useState(SPECIAL_DATE)
  const [label, setLabel] = useState('')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const today = todayISO()
  const anniversaries = db.relationship_milestones.filter((m) => m.milestone_date).map((m) => ({ title: m.title, date: nextAnniversary(m.milestone_date, today) }))
  const pName = partner?.display_name ?? 'the other person'
  const valid = date > today
  const create = async () => {
    setBusy(true)
    const l = await act.createLetter({ kind, unlock_date: date, unlock_tz: tz, occasion, occasion_label: label.trim() || null, title })
    setBusy(false)
    if (l) (onClose(), onCreated(l.id))
  }
  return (
    <Sheet open onClose={onClose} theme="home" eyebrow="Future Letters" title="A new letter" footer={
      <div className="flex items-center gap-3">
        <span className="flex-1 text-xs text-ink-soft">Opens at 00:00 on {fmtDate(date)} ({tz}). You can write and change it until you seal it.</span>
        <button className="btn-accent" disabled={!valid || busy} onClick={create}><PenLine size={16} /> Start writing</button>
      </div>
    }>
      <div className="space-y-5">
        <div role="radiogroup" aria-label="Who is it for" className="grid gap-2">
          {KINDS.map((k) => (
            <button key={k.v} role="radio" aria-checked={kind === k.v} onClick={() => setKind(k.v)} className={cx('flex items-start gap-3 rounded-md border p-3 text-left transition', kind === k.v ? 'border-ink bg-card shadow-paper' : 'border-line hover:border-ink/40')} disabled={k.v !== 'personal' && !partner}>
              <k.icon size={18} className="mt-0.5 shrink-0 text-accent" />
              <span>
                <span className="block font-medium">{k.v === 'to_partner' ? `To ${pName}` : k.l}</span>
                <span className="block text-xs text-ink-soft">{k.body(pName)}</span>
              </span>
            </button>
          ))}
        </div>
        <div>
          <div className="mb-2 text-xs font-semibold uppercase tracking-[0.1em] text-ink-soft">When should it open?</div>
          <div className="flex flex-wrap gap-1.5">
            <button aria-pressed={occasion === 'end_2027'} className={cx('chip', occasion === 'end_2027' && 'border-ink bg-ink text-card')} onClick={() => (setOccasion('end_2027'), setDate(SPECIAL_DATE), setLabel(''))}><Star size={13} /> 31 Dec 2027</button>
            {anniversaries.slice(0, 4).map((a) => (
              <button key={a.title} aria-pressed={occasion === 'anniversary' && date === a.date} className={cx('chip', occasion === 'anniversary' && date === a.date && 'border-ink bg-ink text-card')} onClick={() => (setOccasion('anniversary'), setDate(a.date), setLabel(a.title))}>{a.title} · {fmtDate(a.date)}</button>
            ))}
            {(['birthday', 'anniversary', 'milestone', 'date'] as LetterOccasion[]).map((o) => (
              <button key={o} aria-pressed={occasion === o && !anniversaries.some((a) => a.date === date && o === 'anniversary')} className={cx('chip', occasion === o && !(o === 'anniversary' && anniversaries.some((a) => a.date === date)) && 'border-ink bg-ink text-card')} onClick={() => (setOccasion(o), setLabel(''), date === SPECIAL_DATE && o !== 'date' && setDate(''))}>
                {o === 'birthday' ? 'A birthday' : o === 'anniversary' ? 'An anniversary' : o === 'milestone' ? 'A milestone' : 'Another date'}
              </button>
            ))}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-ink-soft">Opening date
              <input type="date" className="field mt-1" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            {occasion !== 'end_2027' && occasion !== 'date' && (
              <label className="text-xs text-ink-soft">{occasion === 'birthday' ? 'Whose birthday' : occasion === 'milestone' ? 'Name the moment' : 'Which anniversary'}
                <input className="field mt-1" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={occasion === 'birthday' ? `${pName}’s 30th` : occasion === 'milestone' ? 'Moving into our first home' : 'Five years together'} />
              </label>
            )}
          </div>
          {date && !valid && <p className="mt-2 text-xs text-burgundy">Choose a day after today.</p>}
        </div>
        <label className="block text-xs text-ink-soft">Title (optional — the other person never sees it before the letter opens)
          <input className="field mt-1" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For the end of our year" />
        </label>
      </div>
    </Sheet>
  )
}

function ZoneSheet({ onClose }: { onClose: () => void }) {
  const { tz, tzChosen } = useFuture()
  const act = useFutureActions()
  const [v, setV] = useState(tz)
  const options = [...new Set([tz, ...COMMON_ZONES])]
  return (
    <Sheet open onClose={onClose} theme="home" variant="dialog" eyebrow="Future Letters" title="Our time zone" footer={
      <div className="flex justify-end gap-2"><button className="btn border border-line" onClick={onClose}>Cancel</button><button className="btn-accent" disabled={!isTimeZone(v)} onClick={async () => (await act.setZone(v), onClose())}>Save</button></div>
    }>
      <p className="text-sm text-ink-soft">“31 December 2027” means 00:00 on that day in this time zone, for both of you. It is used for new letters; letters already written keep theirs. {tzChosen ? '' : 'Right now this phone’s own zone is used.'}</p>
      <select className="field mt-4" aria-label="Time zone" value={v} onChange={(e) => setV(e.target.value)}>
        {options.map((z) => <option key={z}>{z}</option>)}
      </select>
    </Sheet>
  )
}
