import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Link, useLocation } from 'react-router-dom'
import { Home, Compass, ChevronDown, Settings, Database } from 'lucide-react'
import { useData } from '../store/data'
import { isDemo } from '../lib/backend'
import { Football, Dragonfly, TwoHearts } from './Illustrations'
import { ThemeToggle, SoundToggle } from './Toggles'
import { Sheet } from './ui'
import { Logo, Monogram } from './brand/Logo'
import { BRAND } from './brand/marks'
import { AREAS, ACCOUNT, areaFor, isActive, type NavArea, type NavItem } from '../lib/nav'
import { cx } from '../lib/utils'
import { useReminders } from '../store/reminders'
import type { Theme } from '../lib/types'

const boardArt = (t: Theme, size = 20) =>
  t === 'blue' ? <Football size={size} /> : t === 'green' ? <Dragonfly size={size} /> : <TwoHearts size={size} />
const boardTone = (t?: Theme) => (t === 'blue' ? 'text-royal' : t === 'green' ? 'text-forest' : t === 'shared' ? 'text-dusk' : 'text-accent')

export function Layout({ children }: { children: ReactNode }) {
  const { boardLabel, live, missing } = useData()
  useReminders()
  const { pathname } = useLocation()
  const [explore, setExplore] = useState(false)
  const [menu, setMenu] = useState<string | null>(null)
  const area = areaFor(pathname)
  const label = (i: NavItem) => (i.board ? boardLabel(i.board) : i.label)

  // close any open menu when the route changes
  useEffect(() => {
    setMenu(null)
    setExplore(false)
  }, [pathname])

  const onBoardOrHome = pathname === '/' || pathname.startsWith('/vision/')

  return (
    <div className="min-h-[100dvh]">
      {isDemo && (
        <div className="no-print bg-[#14233D] px-4 py-1.5 text-center text-[11px] tracking-wide text-[#F5F3ED]/85">
          <b className="font-semibold text-sunflower">DEMO</b> · saved only in this browser on this device — it does <u>not</u> sync to other phones or computers.
        </div>
      )}
      {!isDemo && missing.size > 0 && (
        <div className="no-print flex items-center justify-center gap-2 bg-sunflower px-4 py-1.5 text-center text-[12px] text-[#2a2006]">
          <Database size={14} /> New features are waiting for a database update: run{' '}
          <b>{migrationFor([...missing])}</b> in Supabase (see README). Your existing data is safe.
        </div>
      )}

      {/* ---------- desktop / tablet top bar ---------- */}
      <header className="no-print sticky top-0 z-40 hidden border-b border-line/70 bg-paper/90 backdrop-blur-md md:block">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-5 lg:gap-4 lg:px-6">
          <Link to="/" className="flex shrink-0 items-center rounded-md py-1 pr-2 text-ink" aria-label={`${BRAND.name} — home`}>
            <span className="lg:hidden">
              <Monogram size={30} />
            </span>
            <span className="hidden lg:inline-flex">
              <Logo markSize={30} />
            </span>
          </Link>
          <nav aria-label="Main" className="flex min-w-0 flex-1 items-center gap-0.5 text-[13.5px]">
            <TopLink to="/" end>
              Home
            </TopLink>
            {AREAS.map((a) => (
              <AreaMenu key={a.id} area={a} open={menu === a.id} onOpen={(o) => setMenu(o ? a.id : null)} current={area?.id === a.id} label={label} pathname={pathname} />
            ))}
          </nav>
          <span className={cx('h-2 w-2 shrink-0 rounded-full', live ? 'bg-[#6FA36B]' : 'bg-ink/25')} role="status" aria-label={live ? 'Live — syncing' : 'Reconnecting'} title={live ? 'Live — syncing' : 'Reconnecting…'} />
          <SoundToggle />
          <ThemeToggle />
          <AccountMenu open={menu === 'account'} onOpen={(o) => setMenu(o ? 'account' : null)} pathname={pathname} />
        </div>

        {/* contextual sub-navigation: siblings of the current area, one click away */}
        {area && (
          <div className="border-t border-line/60">
            <nav aria-label={area.label} className="no-scrollbar mx-auto flex h-11 max-w-7xl items-center gap-1 overflow-x-auto px-5 text-[13px] lg:px-6">
              <span className="mr-2 shrink-0 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-soft">{area.label}</span>
              {area.items.map((i) => (
                <Link
                  key={i.to}
                  to={i.to}
                  aria-current={isActive(pathname, i.to) ? 'page' : undefined}
                  className={cx(
                    'flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 transition',
                    isActive(pathname, i.to) ? 'bg-ink text-paper' : 'text-ink-soft hover:bg-ink/5 hover:text-ink',
                  )}
                >
                  {i.board ? <span className={isActive(pathname, i.to) ? '' : boardTone(i.board)}>{boardArt(i.board, 14)}</span> : i.icon && <i.icon size={14} strokeWidth={1.8} aria-hidden />}
                  {label(i)}
                </Link>
              ))}
            </nav>
          </div>
        )}
      </header>

      <main className="pb-nav overflow-x-clip">{children}</main>

      {/* ---------- mobile bottom bar: Home · Cristian · Paige · Ours · Explore ---------- */}
      <nav aria-label="Main" className="no-print safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line/80 bg-card/95 backdrop-blur-md md:hidden">
        <div className="mx-auto grid max-w-md grid-cols-5">
          <BottomLink to="/" end label="Home" icon={<Home size={21} strokeWidth={1.6} />} />
          {(['blue', 'green', 'shared'] as Theme[]).map((t) => (
            <BottomLink key={t} to={`/vision/${t}`} label={boardLabel(t, true)} icon={boardArt(t, 22)} tone={t} />
          ))}
          <button
            type="button"
            onClick={() => setExplore(true)}
            aria-haspopup="dialog"
            aria-expanded={explore}
            className={cx('relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium', !onBoardOrHome ? 'text-ink' : 'text-ink-soft')}
          >
            {!onBoardOrHome && <span className="absolute top-0 h-[2px] w-8 rounded-full bg-current" />}
            <Compass size={21} strokeWidth={1.6} />
            Explore
          </button>
        </div>
      </nav>

      <Sheet open={explore} onClose={() => setExplore(false)} title="Explore" eyebrow={BRAND.name} variant="dialog" theme="home">
        <div className="mb-4 flex items-center justify-between rounded-md border border-line bg-card/60 px-3 py-2">
          <span className="text-sm text-ink-soft">Appearance & sounds</span>
          <span className="flex items-center gap-1">
            <SoundToggle />
            <ThemeToggle />
          </span>
        </div>
        {AREAS.map((a) => (
          <section key={a.id} className="mb-5" aria-labelledby={`ex-${a.id}`}>
            <h3 id={`ex-${a.id}`} className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-soft">
              {a.label}
            </h3>
            <ul className="grid gap-1.5">
              {a.items
                .filter((i) => !i.board) // the three boards are already one tap away in the bottom bar
                .map((i) => (
                  <li key={i.to}>
                    <ExploreLink item={i} active={isActive(pathname, i.to)} onClick={() => setExplore(false)} />
                  </li>
                ))}
            </ul>
          </section>
        ))}
        <section className="mb-2" aria-labelledby="ex-account">
          <h3 id="ex-account" className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-soft">
            Account
          </h3>
          <ul className="grid gap-1.5">
            {ACCOUNT.map((i) => (
              <li key={i.to}>
                <ExploreLink item={i} active={isActive(pathname, i.to)} onClick={() => setExplore(false)} />
              </li>
            ))}
          </ul>
        </section>
        <p className="mt-4 flex items-center gap-2 text-xs text-ink-soft">
          <span className={cx('h-2 w-2 rounded-full', live ? 'bg-[#6FA36B]' : 'bg-ink/25')} />
          {live ? 'Live — changes sync automatically' : 'Reconnecting…'}
        </p>
      </Sheet>
    </div>
  )
}

/* ------------------------------------------------------------------ pieces */

/** Closes on Escape (focus back to the trigger) and on a click outside. */
function useDismiss(open: boolean, close: () => void) {
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close()
        trigger.current?.focus()
      }
    }
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) close()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open, close])
  return { root, trigger }
}

function AreaMenu({
  area, open, onOpen, current, label, pathname,
}: {
  area: NavArea
  open: boolean
  onOpen: (o: boolean) => void
  current: boolean
  label: (i: NavItem) => string
  pathname: string
}) {
  const { root, trigger } = useDismiss(open, () => onOpen(false))
  const panelId = `menu-${area.id}`
  const boards = area.items.filter((i) => i.board)
  const rest = area.items.filter((i) => !i.board)
  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => onOpen(!open)}
        className={cx(
          'flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 transition',
          current ? 'bg-ink/[.07] font-semibold text-ink' : open ? 'bg-ink/5 text-ink' : 'text-ink-soft hover:bg-ink/5 hover:text-ink',
        )}
      >
        {area.label}
        <ChevronDown size={14} aria-hidden className={cx('transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={panelId} className="absolute left-0 top-[calc(100%+10px)] z-50 w-[min(92vw,380px)] animate-rise rounded-lg border border-line bg-card p-2 text-ink shadow-lift" data-theme="home">
          <p className="px-3 pb-2 pt-1.5 text-xs text-ink-soft">{area.blurb}</p>
          {boards.length > 0 && (
            <div className="mb-1 grid grid-cols-3 gap-1.5 px-1 pb-1">
              {boards.map((i) => (
                <Link
                  key={i.to}
                  to={i.to}
                  aria-current={isActive(pathname, i.to) ? 'page' : undefined}
                  className={cx(
                    'flex flex-col items-center gap-1.5 rounded-md border px-2 py-3 text-center text-[12.5px] font-medium transition',
                    isActive(pathname, i.to) ? 'border-ink/40 bg-soft/60' : 'border-line hover:bg-soft/50',
                  )}
                >
                  <span className={boardTone(i.board)}>{boardArt(i.board!, 22)}</span>
                  <span className="w-full truncate">{label(i)}</span>
                </Link>
              ))}
            </div>
          )}
          <ul>
            {rest.map((i) => (
              <li key={i.to}>
                <MenuLink item={i} active={isActive(pathname, i.to)} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function AccountMenu({ open, onOpen, pathname }: { open: boolean; onOpen: (o: boolean) => void; pathname: string }) {
  const { root, trigger } = useDismiss(open, () => onOpen(false))
  const current = ACCOUNT.some((i) => isActive(pathname, i.to))
  return (
    <div ref={root} className="relative shrink-0">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls="menu-account"
        aria-label="Settings and activity"
        title="Settings and activity"
        onClick={() => onOpen(!open)}
        className={cx('btn-icon', current && 'bg-ink/[.07] text-ink')}
      >
        <Settings size={19} strokeWidth={1.7} />
      </button>
      {open && (
        <div id="menu-account" className="absolute right-0 top-[calc(100%+10px)] z-50 w-72 animate-rise rounded-lg border border-line bg-card p-2 text-ink shadow-lift" data-theme="home">
          <ul>
            {ACCOUNT.map((i) => (
              <li key={i.to}>
                <MenuLink item={i} active={isActive(pathname, i.to)} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function MenuLink({ item: i, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      to={i.to}
      aria-current={active ? 'page' : undefined}
      className={cx('flex items-center gap-3 rounded-md px-3 py-2.5 transition', active ? 'bg-soft/70' : 'hover:bg-soft/50')}
    >
      {i.icon && (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-paper text-accent">
          <i.icon size={17} strokeWidth={1.7} aria-hidden />
        </span>
      )}
      <span className="min-w-0">
        <span className="block text-[13.5px] font-medium leading-tight">{i.label}</span>
        <span className="block truncate text-xs text-ink-soft">{i.desc}</span>
      </span>
    </Link>
  )
}

function ExploreLink({ item: i, active, onClick }: { item: NavItem; active: boolean; onClick: () => void }) {
  return (
    <Link
      to={i.to}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cx('flex min-h-[52px] items-center gap-3 rounded-md border px-3 py-2 transition', active ? 'border-ink/30 bg-soft/70' : 'border-line bg-card/70 hover:bg-soft/50')}
    >
      {i.icon && <i.icon size={19} strokeWidth={1.6} aria-hidden className="shrink-0 text-accent" />}
      <span className="min-w-0">
        <span className="block text-sm font-medium leading-tight">{i.label}</span>
        <span className="block truncate text-xs text-ink-soft">{i.desc}</span>
      </span>
    </Link>
  )
}

function TopLink({ to, children, end }: { to: string; children: ReactNode; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive: a }) =>
        cx('flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 transition', a ? 'bg-ink/[.07] font-semibold text-ink' : 'text-ink-soft hover:bg-ink/5 hover:text-ink')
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
      className={({ isActive: a }) =>
        cx('relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition', a ? (tone ? boardTone(tone) : 'text-ink') : 'text-ink-soft')
      }
    >
      {({ isActive: a }) => (
        <>
          {a && <span className="absolute top-0 h-[2px] w-8 rounded-full bg-current" />}
          {icon}
          <span className="max-w-[64px] truncate">{label}</span>
        </>
      )}
    </NavLink>
  )
}

/** The oldest migration that isn't run yet, judged by which tables are missing. */
function migrationFor(missing: string[]) {
  const FUTURE = /^(future_|experience_categories|rewards|reward_redemptions)/
  const rest = missing.filter((t) => !FUTURE.test(t))
  if (!rest.length) return '012_future.sql'
  if (rest.some((t) => !/^(goal_|calendar_|map_|kitchen_|ingredients|recipe|planned_meals|shopping_|pantry_|fin_)/.test(t))) return '004_phase2.sql'
  if (rest.some((t) => t.startsWith('goal_'))) return '008_vision_board.sql'
  if (rest.some((t) => /^(calendar_|map_)/.test(t))) return '009_calendar_map.sql'
  if (rest.some((t) => !t.startsWith('fin_'))) return '010_kitchen.sql'
  return '011_finances.sql'
}
