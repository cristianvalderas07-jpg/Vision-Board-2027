import { useState, type ReactNode } from 'react'
import { NavLink, Link, useLocation } from 'react-router-dom'
import { Home, CalendarRange, Images, ListChecks, Sparkles, MoreHorizontal, NotebookPen, Award, Activity, Settings, DoorOpen, BookHeart, Repeat, Gift, Database, Disc3 } from 'lucide-react'
import { useData } from '../store/data'
import { isDemo } from '../lib/backend'
import { Football, Dragonfly, TwoHearts } from './Illustrations'
import { ThemeToggle, SoundToggle } from './Toggles'
import { Vinyl } from './music/Music'
import { Sheet } from './ui'
import { cx } from '../lib/utils'
import type { Theme } from '../lib/types'

const SECONDARY = [
  { to: '/timeline', label: 'Timeline', icon: CalendarRange },
  { to: '/memories', label: 'Memory Wall', icon: Images },
  { to: '/bucket-list', label: 'Bucket List', icon: ListChecks },
  { to: '/dream-jar', label: 'Dream Jar', icon: Sparkles },
]
const TOGETHER = [
  { to: '/our-home', label: 'Our First Home', icon: DoorOpen },
  { to: '/experiences', label: 'Shared Experiences', icon: Repeat },
  { to: '/milestones', label: 'Our Milestones', icon: BookHeart },
  { to: '/wrapped', label: 'Our 2027 · Wrapped', icon: Gift },
]
const EXTRA = [
  { to: '/monthly-reset', label: 'Monthly Reset', icon: NotebookPen },
  { to: '/badges', label: 'Badges', icon: Award },
  { to: '/activity', label: 'Activity', icon: Activity },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const visionIcon = (t: Theme, size = 20) =>
  t === 'blue' ? <Football size={size} /> : t === 'green' ? <Dragonfly size={size} /> : <TwoHearts size={size} />

export function Layout({ children }: { children: ReactNode }) {
  const { boardLabel, live, missing } = useData()
  const [more, setMore] = useState(false)
  const loc = useLocation()
  const visions: { t: Theme; to: string }[] = [
    { t: 'blue', to: '/vision/blue' },
    { t: 'green', to: '/vision/green' },
    { t: 'shared', to: '/vision/shared' },
  ]
  const moreActive = [...SECONDARY, ...TOGETHER, ...EXTRA, { to: '/soundtrack' }].some((x) => loc.pathname.startsWith(x.to))

  return (
    <div className="min-h-[100dvh]">
      {isDemo && (
        <div className="no-print bg-[#2A2622] px-4 py-1.5 text-center text-[11px] tracking-wide text-cream/85">
          <b className="font-semibold text-sunflower">DEMO</b> · saved only in this browser on this device — it does <u>not</u> sync to other phones or computers.
        </div>
      )}
      {!isDemo && missing.size > 0 && (
        <div className="no-print flex items-center justify-center gap-2 bg-sunflower px-4 py-1.5 text-center text-[12px] text-[#2a2006]">
          <Database size={14} /> New features are waiting for a database update: run <b>004_phase2.sql</b> in Supabase (see README). Your existing data is safe.
        </div>
      )}
      {/* ---------- desktop top bar ---------- */}
      <header className="no-print sticky top-0 z-40 hidden border-b border-line/70 bg-paper/85 backdrop-blur-md md:block">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-6">
          <Link to="/" className="flex shrink-0 items-baseline gap-2">
            <span className="h-display text-xl">Vision Board</span>
            <span className="hand text-2xl text-stamp">2027</span>
          </Link>
          <nav className="no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto text-[13px]">
            <TopLink to="/" end>
              Home
            </TopLink>
            {visions.map((v) => (
              <TopLink key={v.t} to={v.to}>
                <span className={v.t === 'blue' ? 'text-royal' : v.t === 'green' ? 'text-forest' : ''}>{visionIcon(v.t, 15)}</span>
                    <span className="whitespace-nowrap">{boardLabel(v.t)}</span>
              </TopLink>
            ))}
            <TopLink to="/soundtrack">
              <Disc3 size={15} className="text-[#c2412d] dark:text-[#e8684f]" />
              Soundtrack
            </TopLink>
            <span className="mx-1.5 hidden h-5 w-px bg-line 2xl:block" />
            {SECONDARY.map((s) => (
              <span key={s.to} className="hidden 2xl:contents">
                <TopLink to={s.to}>{s.label}</TopLink>
              </span>
            ))}
          </nav>
          <span className={cx('h-2 w-2 shrink-0 rounded-full', live ? 'bg-[#6FA36B]' : 'bg-ink/25')} title={live ? 'Live — syncing' : 'Reconnecting…'} />
          <SoundToggle />
          <ThemeToggle />
          <button className="btn-icon shrink-0" onClick={() => setMore(true)} aria-label="More">
            <MoreHorizontal size={20} />
          </button>
        </div>
      </header>

      <main className="pb-nav overflow-x-clip">{children}</main>

      {/* ---------- mobile bottom nav ---------- */}
      <nav className="no-print safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line/80 bg-card/95 backdrop-blur-md md:hidden">
        <div className="mx-auto grid max-w-md grid-cols-5">
          <BottomLink to="/" end label="Home" icon={<Home size={21} strokeWidth={1.6} />} />
          {visions.map((v) => (
            <BottomLink key={v.t} to={v.to} label={boardLabel(v.t, true)} icon={visionIcon(v.t, 22)} tone={v.t} />
          ))}
          <button onClick={() => setMore(true)} className={cx('flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium', moreActive ? 'text-ink' : 'text-ink-soft')}>
            <MoreHorizontal size={21} strokeWidth={1.6} />
            More
          </button>
        </div>
      </nav>

      <Sheet open={more} onClose={() => setMore(false)} title="Our 2027" eyebrow="Explore" variant="dialog">
        <div className="mb-3 flex items-center justify-between rounded-sm border border-line bg-card/60 px-3 py-2">
          <span className="text-sm text-ink-soft">Appearance & sounds</span>
          <span className="flex items-center gap-1">
            <SoundToggle />
            <ThemeToggle />
          </span>
        </div>
        <Link to="/soundtrack" onClick={() => setMore(false)} className="relative mb-3 flex items-center gap-3 overflow-hidden bg-[#1d1b1a] p-4 text-[#f1ebe1] shadow-paper">
          <Vinyl size={64} label="#c2412d" className="shrink-0" />
          <span>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.3em] text-[#e8684f]">New</span>
            <span className="h-display block text-xl leading-tight">Our Soundtrack 2027</span>
            <span className="block text-xs text-white/60">Songs of the month, playlists, music diary</span>
          </span>
        </Link>
        <div className="grid grid-cols-2 gap-3 pb-2">
          {[...SECONDARY, ...TOGETHER, ...EXTRA].map((s) => (
            <Link
              key={s.to}
              to={s.to}
              onClick={() => setMore(false)}
              className="card-paper flex min-h-[76px] flex-col justify-between rounded-sm p-3.5 transition hover:-translate-y-0.5 hover:shadow-lift"
            >
              <s.icon size={20} strokeWidth={1.5} className="text-accent" />
              <span className="text-sm font-medium">{s.label}</span>
            </Link>
          ))}
        </div>
        <p className="mt-3 flex items-center gap-2 text-xs text-ink-soft">
          <span className={cx('h-2 w-2 rounded-full', live ? 'bg-[#6FA36B]' : 'bg-ink/25')} />
          {live ? 'Live — changes sync automatically' : 'Reconnecting…'}
        </p>
      </Sheet>
    </div>
  )
}

function TopLink({ to, children, end }: { to: string; children: ReactNode; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cx('flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 transition', isActive ? 'bg-ink text-card' : 'text-ink-soft hover:bg-ink/5 hover:text-ink')
      }
    >
      {children}
    </NavLink>
  )
}

function BottomLink({ to, label, icon, end, tone }: { to: string; label: string; icon: ReactNode; end?: boolean; tone?: Theme }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cx(
          'relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition',
          isActive ? (tone === 'blue' ? 'text-royal' : tone === 'green' ? 'text-forest' : tone === 'shared' ? 'text-dusk' : 'text-ink') : 'text-ink-soft',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="absolute top-0 h-[2px] w-8 rounded-full bg-current" />}
          {icon}
          <span className="max-w-[64px] truncate">{label}</span>
        </>
      )}
    </NavLink>
  )
}
