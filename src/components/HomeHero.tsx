import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Camera, Plus, Heart, ImagePlus, ListPlus, CalendarHeart, ArrowRight, Loader2, Target } from 'lucide-react'
import { useData } from '../store/data'
import { useToast } from '../store/toast'
import { AutoText, StoredImage, UploadButton, Sheet } from './ui'
import { NewObjective } from './NewObjective'
import { Countdown } from './HomeBits'
import { Ticket, Sunflower, Dragonfly, Football } from './Illustrations'
import { fmtDate, greeting, todayISO, cx } from '../lib/utils'
import type { Theme } from '../lib/types'

export const DEFAULT_HOME_MESSAGE = 'A year to grow, explore, achieve our dreams and build a life together.'

export function HomeHero() {
  const { me, setting, saveSetting, missing } = useData()
  const canSave = !missing.has('app_settings')
  return (
    <section className="relative mx-auto grid max-w-7xl gap-8 px-5 pb-8 pt-7 md:grid-cols-12 md:gap-10 md:px-8 md:pb-14 md:pt-12">
      <div className="relative md:col-span-7">
        <p className="hand text-2xl text-ink-soft md:text-3xl">
          {greeting()}, {me?.display_name ?? 'you'}.
        </p>
        <h1 className="h-display mt-2 text-[54px] leading-[.86] tracking-[-0.03em] sm:text-[84px] lg:text-[112px]">
          VISION
          <br />
          BOARD <span className="italic text-stamp">2027</span>
        </h1>
        <p className="mt-5 font-serif text-xl italic md:text-2xl">Dream it. Plan it. Live it.</p>
        <div className="relative mt-2 max-w-lg border-l-2 border-accent2/60 pl-4">
          {canSave ? (
            <AutoText
              value={setting<string>('home_message', DEFAULT_HOME_MESSAGE)}
              onSave={(v) => saveSetting('home_message', v.trim() || DEFAULT_HOME_MESSAGE)}
              multiline
              rows={2}
              className="w-full resize-none bg-transparent text-[16px] leading-relaxed text-ink-soft outline-none focus:text-ink"
              ariaLabel="Our message for 2027"
            />
          ) : (
            <p className="text-[16px] leading-relaxed text-ink-soft">{DEFAULT_HOME_MESSAGE}</p>
          )}
          <span className="hand pointer-events-none absolute -bottom-5 right-0 text-base text-ink-soft/60">tap to edit</span>
        </div>
        <div className="mt-9">
          <Countdown />
        </div>
      </div>
      <div className="relative md:col-span-5">
        <OurPhoto />
      </div>
    </section>
  )
}

function OurPhoto() {
  const { setting, saveSetting, upload, missing, ownerOf, log } = useData()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const path = setting<string | null>('home_photo', null)
  const names = [ownerOf('blue')?.display_name ?? 'Cristian', ownerOf('green')?.display_name ?? 'Paige'].join(' & ')
  const onFiles = async ([f]: File[]) => {
    setBusy(true)
    try {
      const up = await upload(f, 'home')
      await saveSetting('home_photo', up.path)
      log('photo', 'home', 'changed our photo on the cover')
    } catch (e: any) {
      toast.show(e?.message ?? 'Upload failed', { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="relative mx-auto max-w-[420px] md:mt-4">
      <Ticket size={118} className="absolute -left-6 -top-5 z-10 rotate-[-11deg] text-navy max-sm:-left-2 max-sm:w-[92px]" />
      <Sunflower size={58} className="absolute -bottom-6 -right-3 z-10 rotate-12" />
      <Dragonfly size={40} className="absolute -right-4 top-10 z-10 rotate-[30deg] text-forest/70" />
      <div className="polaroid relative rotate-[2.2deg] p-3 pb-14 transition duration-500 hover:rotate-[1deg]">
        <span className="tape -top-3 left-1/2 -translate-x-1/2 rotate-[-4deg]" />
        {path ? (
          <StoredImage path={path} ratio={1.18} alt="Us" className="film" />
        ) : (
          <div className="flex aspect-[1/1.18] flex-col items-center justify-center gap-3 bg-[#EEE7DA] px-6 text-center text-[#5c544b]">
            <Camera size={34} strokeWidth={1.2} />
            <p className="hand text-2xl leading-tight">A photo of the two of us goes here</p>
          </div>
        )}
        <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
          <span className="hand truncate text-[26px] leading-none text-[#3a332c]">{names}, 2027</span>
          {!missing.has('app_settings') && (
            <UploadButton onFiles={onFiles} busy={busy} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#2A2622]/85 px-3 text-xs text-cream hover:bg-[#2A2622]">
              {path ? 'Replace' : 'Add photo'}
            </UploadButton>
          )}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ next milestone
export function NextMilestone() {
  const { db } = useData()
  const today = todayISO()
  const next = db.timeline_events.filter((e) => e.status === 'expected' && e.event_date >= today).sort((a, b) => a.event_date.localeCompare(b.event_date))[0]
  if (!next)
    return (
      <Link to="/timeline" className="group flex items-center gap-4 border border-dashed border-line bg-card/40 px-5 py-5 transition hover:bg-card">
        <CalendarHeart size={30} strokeWidth={1.3} className="shrink-0 text-accent" />
        <div className="flex-1">
          <div className="eyebrow">Next big milestone</div>
          <p className="mt-1 font-serif text-lg">Nothing on the horizon yet — add the next date you’re looking forward to.</p>
        </div>
        <ArrowRight size={18} className="text-accent transition group-hover:translate-x-1" />
      </Link>
    )
  const days = Math.round((new Date(next.event_date + 'T12:00:00').getTime() - new Date(today + 'T12:00:00').getTime()) / 86400000)
  return (
    <Link to="/timeline" className="group grid grid-cols-[auto_1fr] items-center gap-4 bg-card p-3 pr-5 shadow-paper transition hover:shadow-lift sm:grid-cols-[auto_1fr_auto]">
      <div className="h-24 w-24 shrink-0 overflow-hidden sm:h-28 sm:w-36">
        {next.image_paths[0] ? (
          <StoredImage path={next.image_paths[0]} className="h-full w-full" />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-soft text-center">
            <div className="h-display text-3xl leading-none">{fmtDate(next.event_date, { day: 'numeric' })}</div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-ink-soft">{fmtDate(next.event_date, { month: 'short' })}</div>
          </div>
        )}
      </div>
      <div className="min-w-0">
        <div className="eyebrow">Next big milestone</div>
        <h3 className="h-display mt-1 text-2xl leading-tight">{next.title}</h3>
        <p className="mt-0.5 text-sm text-ink-soft">{fmtDate(next.event_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
      </div>
      <div className="col-span-2 flex items-baseline gap-2 border-t border-dashed border-line pt-2 sm:col-span-1 sm:block sm:border-0 sm:pt-0 sm:text-right">
        <div className="h-display text-4xl tabular-nums text-stamp">{days === 0 ? 'Today' : days}</div>
        {days > 0 && <div className="text-xs text-ink-soft">day{days === 1 ? '' : 's'} to go</div>}
      </div>
    </Link>
  )
}

// ------------------------------------------------------------------ quick actions
export function QuickActions() {
  const { me, board, insert, upload, log, db } = useData()
  const toast = useToast()
  const [goalFor, setGoalFor] = useState<Theme | null>(null)
  const [bucket, setBucket] = useState(false)
  const [idea, setIdea] = useState('')
  const [busy, setBusy] = useState(false)
  const mine = me ? board(me.theme) : undefined
  const ours = board('shared')
  const target = goalFor ? board(goalFor) : undefined

  const uploadMemories = async (files: File[]) => {
    setBusy(true)
    try {
      for (const f of files) {
        const up = await upload(f, 'memories')
        await insert('memories', { path: up.path, width: up.width, height: up.height, memory_date: todayISO(), scope: 'shared', tags: [], in_wrapped: false })
      }
      log('added', 'memory', files.length > 1 ? `added ${files.length} memories` : 'added a memory', null, 'shared')
      toast.show(files.length > 1 ? `${files.length} memories added to the wall` : 'Memory added to the wall')
    } catch (e: any) {
      toast.show(e?.message ?? 'Upload failed', { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  const btn = 'flex min-h-[64px] items-center gap-3 bg-card px-4 py-3 text-left text-[14px] font-medium shadow-paper transition hover:-translate-y-0.5 hover:shadow-lift active:scale-[.98]'
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5">
        <button className={btn} onClick={() => setGoalFor(me?.theme ?? 'blue')} disabled={!mine}>
          <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white', me?.theme === 'green' ? 'bg-[#2F5A3C]' : 'bg-[#14254A]')}>
            {me?.theme === 'green' ? <Sunflower size={20} /> : <Football size={18} />}
          </span>
          Add a personal goal
        </button>
        <button className={btn} onClick={() => setGoalFor('shared')} disabled={!ours}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#4F6D8A] text-white">
            <Heart size={16} />
          </span>
          Add a shared goal
        </button>
        <UploadButton multiple onFiles={uploadMemories} busy={busy} className={btn} icon={false}>
          <span className="-ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#8A1F3B] text-white">
            <ImagePlus size={16} />
          </span>
          Upload a memory
        </UploadButton>
        <button className={btn} onClick={() => setBucket(true)}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sunflower text-[#3a2a07]">
            <ListPlus size={17} />
          </span>
          Bucket list idea
        </button>
      </div>
      {target && <NewObjective board={target} open={!!goalFor} onClose={() => setGoalFor(null)} onCreated={() => toast.show(`Added to ${goalFor === 'shared' ? 'Our Vision' : 'your board'}`)} />}
      <Sheet open={bucket} onClose={() => setBucket(false)} title="Something to experience" eyebrow="Bucket list" variant="dialog" theme="shared">
        <form
          className="flex gap-2 pt-1"
          onSubmit={async (e) => {
            e.preventDefault()
            const t = idea.trim()
            if (!t) return
            setIdea('')
            const max = Math.max(0, ...db.bucket_list_items.map((i) => i.position))
            const r = await insert('bucket_list_items', { title: t, position: max + 1, done: false })
            if (r) log('added', 'bucket', `added “${t}” to the bucket list`, r.id, 'shared')
            setBucket(false)
            toast.show('Added to the bucket list')
          }}
        >
          <input autoFocus className="field" placeholder="e.g. Swim at sunrise" value={idea} onChange={(e) => setIdea(e.target.value)} />
          <button className="btn-accent shrink-0" disabled={!idea.trim()} aria-label="Add">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
          </button>
        </form>
      </Sheet>
    </>
  )
}

export function WrappedTeaser() {
  return (
    <Link to="/wrapped" className="group relative block overflow-hidden bg-[#1F2A3A] p-6 text-cream shadow-lift md:p-8">
      <div className="absolute inset-0 opacity-40" style={{ backgroundImage: 'radial-gradient(circle at 15% 20%, rgba(155,176,143,.55), transparent 40%), radial-gradient(circle at 85% 80%, rgba(138,31,59,.6), transparent 45%)' }} />
      <div className="relative flex items-center gap-4">
        <Target size={30} strokeWidth={1.2} className="shrink-0 text-sunflower" />
        <div className="flex-1">
          <div className="text-[11px] uppercase tracking-[0.22em] text-cream/60">Our 2027</div>
          <div className="h-display text-2xl leading-tight md:text-3xl">The year we built together</div>
          <p className="mt-1 text-sm text-cream/70">Your year in photos, numbers and milestones — preview it any time.</p>
        </div>
        <ArrowRight className="shrink-0 transition group-hover:translate-x-1" />
      </div>
    </Link>
  )
}
