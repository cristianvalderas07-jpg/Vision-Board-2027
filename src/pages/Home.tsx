import { Link } from 'react-router-dom'
import { ArrowRight, Check, Circle } from 'lucide-react'
import { useData } from '../store/data'
import { QuoteRotator, BoardCover, ActivityList } from '../components/HomeBits'
import { HomeHero, NextMilestone, QuickActions, WrappedTeaser } from '../components/HomeHero'
import { ProgressBar } from '../components/ui'
import { ThemeOrnament, Dragonfly } from '../components/Illustrations'
import { BadgeArt } from '../components/BadgeArt'
import { BADGES } from '../lib/achievements'
import { DropZone } from '../components/DropZone'
import { useBoardCover } from '../store/imageActions'
import { pct } from '../lib/utils'
import type { Theme } from '../lib/types'

export default function Home() {
  const { db, board, boardLabel } = useData()
  const boardCover = useBoardCover()
  const stats = (t: Theme) => {
    const b = board(t)
    const objs = b ? db.objectives.filter((o) => o.board_id === b.id) : []
    return { total: objs.length, done: objs.filter((o) => o.status === 'completed').length, objs: objs.sort((a, b) => b.created_at.localeCompare(a.created_at)) }
  }
  const s = { blue: stats('blue'), green: stats('green'), shared: stats('shared') }
  const total = s.blue.total + s.green.total + s.shared.total
  const done = s.blue.done + s.green.done + s.shared.done
  const unlocked = new Set(db.achievements.map((a) => a.key))

  return (
    <div data-theme="home" className="relative">
      <div className="paper-grain pointer-events-none absolute inset-0" />

      <HomeHero />

      {/* ---------------- next milestone + quick actions ---------------- */}
      <section className="relative mx-auto grid max-w-7xl gap-4 px-5 md:px-8 lg:grid-cols-2 lg:items-center">
        <NextMilestone />
        <QuickActions />
      </section>

      <SectionTitle kicker="three journals, one year">Our visions</SectionTitle>
      {/* ---------------- three entrances ---------------- */}
      <section className="relative mx-auto max-w-7xl px-5 md:px-8">
        <div className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-4 no-scrollbar md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0">
          {(['blue', 'green', 'shared'] as Theme[]).map((t, k) => {
            const st = s[t]
            const b = board(t)
            return (
              <Link
                key={t}
                to={`/vision/${t}`}
                data-theme={t}
                className="group relative w-[82%] shrink-0 snap-center animate-rise bg-card text-ink shadow-paper transition duration-300 hover:-translate-y-1 hover:shadow-lift sm:w-[60%] md:w-auto"
                style={{ animationDelay: `${k * 80}ms` }}
              >
                <DropZone onFiles={([f]) => b && boardCover(b, f)} multiple={false} replace={!!b?.cover_path} label="Drop to set this cover" className="h-44 md:h-52">
                  <BoardCover theme={t} />
                </DropZone>
                <div className="relative p-5">
                  <div className="absolute -top-6 right-4 flex h-12 w-12 items-center justify-center rounded-full border border-line bg-card text-accent shadow-paper">
                    <ThemeOrnament theme={t} size={26} />
                  </div>
                  <div className="eyebrow text-accent">{t === 'shared' ? 'Together' : 'Personal'}</div>
                  <h2 className="h-display mt-1 text-[28px] leading-none">{boardLabel(t)}</h2>
                  <p className="mt-1.5 text-[13px] text-ink-soft">{b?.tagline}</p>
                  <div className="mt-4 text-[10.5px] font-medium uppercase tracking-[0.18em] text-ink-soft">Latest goals</div>
                  <ul className="mt-1.5 space-y-1.5 text-[13.5px]">
                    {st.objs.slice(0, 3).map((o) => (
                      <li key={o.id} className="flex items-center gap-2">
                        {o.status === 'completed' ? <Check size={14} className="text-accent" /> : <Circle size={12} className="mx-[1px] text-ink/25" />}
                        <span className={o.status === 'completed' ? 'text-ink-soft line-through decoration-ink/30' : ''}>{o.title}</span>
                      </li>
                    ))}
                    {!st.objs.length && <li className="hand text-lg text-ink-soft">No goals yet — add the first one.</li>}
                  </ul>
                  <div className="mt-5 flex items-center gap-3">
                    <ProgressBar value={pct(st.done, st.total)} className="flex-1" />
                    <span className="text-xs tabular-nums text-ink-soft">
                      {st.done}/{st.total} done
                    </span>
                  </div>
                  <div className="mt-4 flex items-center gap-1.5 text-sm font-medium text-accent">
                    Enter <ArrowRight size={15} className="transition group-hover:translate-x-1" />
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      </section>

      <section className="relative mx-auto mt-10 max-w-7xl px-5 md:px-8">
        <WrappedTeaser />
      </section>

      {/* ---------------- progress + quote ---------------- */}
      <section className="relative mx-auto mt-8 grid max-w-7xl gap-6 px-5 md:mt-12 md:grid-cols-5 md:px-8">
        <div className="card-paper rounded-sm p-6 md:col-span-3 md:p-8">
          <div className="flex items-baseline justify-between">
            <div className="eyebrow">The whole of 2027</div>
            <span className="hand text-2xl text-stamp">{pct(done, total)}%</span>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
            {[
              { l: boardLabel('blue'), v: s.blue.done, c: 'text-royal' },
              { l: boardLabel('green'), v: s.green.done, c: 'text-forest' },
              { l: 'Our Vision', v: s.shared.done, c: 'text-dusk' },
              { l: 'Total completed', v: done, c: 'text-stamp' },
            ].map((x) => (
              <div key={x.l}>
                <div className={`h-display text-4xl tabular-nums ${x.c}`}>{x.v}</div>
                <div className="mt-1 text-xs text-ink-soft">{x.l}</div>
              </div>
            ))}
          </div>
          <ProgressBar value={pct(done, total)} className="mt-6 h-2" color="bg-gradient-to-r from-royal via-dusk to-forest" label="2027 progress" />
          <p className="mt-2 text-xs text-ink-soft">
            {done} of {total} objectives completed across all three boards
          </p>
        </div>
        <div className="card-paper relative overflow-hidden rounded-sm p-6 md:col-span-2 md:p-8">
          <Dragonfly size={40} className="absolute -right-1 -top-1 rotate-[24deg] text-forest/40" />
          <QuoteRotator />
        </div>
      </section>

      {/* ---------------- activity + badges ---------------- */}
      <section className="relative mx-auto mt-6 grid max-w-7xl gap-6 px-5 md:grid-cols-5 md:px-8">
        <div className="card-paper rounded-sm p-6 md:col-span-3">
          <div className="mb-2 flex items-baseline justify-between">
            <div className="eyebrow">Lately</div>
            <Link to="/activity" className="text-xs text-ink-soft hover:text-ink">
              See all
            </Link>
          </div>
          <ActivityList items={db.activity_log.slice(0, 6)} />
        </div>
        <Link to="/badges" className="card-paper group rounded-sm p-6 md:col-span-2">
          <div className="flex items-baseline justify-between">
            <div className="eyebrow">Badges</div>
            <span className="text-xs text-ink-soft">
              {unlocked.size}/{BADGES.length}
            </span>
          </div>
          <div className="mt-4 grid grid-cols-4 gap-3">
            {BADGES.slice(0, 8).map((b) => (
              <BadgeArt key={b.key} art={b.art} unlocked={unlocked.has(b.key)} size={56} />
            ))}
          </div>
          <div className="mt-4 flex items-center gap-1.5 text-sm font-medium text-accent">
            View collection <ArrowRight size={15} className="transition group-hover:translate-x-1" />
          </div>
        </Link>
      </section>
    </div>
  )
}

function SectionTitle({ kicker, children }: { kicker: string; children: React.ReactNode }) {
  return (
    <div className="relative mx-auto mt-12 flex max-w-7xl items-end gap-4 px-5 pb-4 md:mt-16 md:px-8">
      <h2 className="h-display text-4xl leading-none md:text-5xl">{children}</h2>
      <span className="hand pb-1 text-2xl text-stamp">{kicker}</span>
      <span className="mb-3 hidden h-px flex-1 bg-line md:block" />
    </div>
  )
}
