import { useData } from '../store/data'
import { PageHeader } from '../components/PageHeader'
import { BadgeArt } from '../components/BadgeArt'
import { BADGES } from '../lib/achievements'
import { fmtDate } from '../lib/utils'

export default function Badges() {
  const { db, nameOf } = useData()
  const got = new Map(db.achievements.map((a) => [a.key, a]))
  return (
    <div data-theme="home" className="relative min-h-[100dvh]">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <PageHeader eyebrow="Collected along the way" title="Badges" sub={`${got.size} of ${BADGES.length} unlocked`} />
      <div className="relative mx-auto grid max-w-5xl grid-cols-2 gap-4 px-5 sm:grid-cols-3 md:px-8 lg:grid-cols-4">
        {BADGES.map((b, i) => {
          const a = got.get(b.key)
          return (
            <div key={b.key} className="card-paper flex animate-rise flex-col items-center rounded-sm px-3 py-6 text-center" style={{ animationDelay: `${i * 40}ms` }}>
              <BadgeArt art={b.art} unlocked={!!a} size={92} className={a ? 'transition duration-500 hover:rotate-[8deg] hover:scale-105' : ''} />
              <h3 className="h-display mt-3 text-[17px] leading-tight">{b.title}</h3>
              <p className="mt-1 text-xs text-ink-soft">{a ? b.description : b.hint}</p>
              {a && (
                <p className="hand mt-2 text-lg text-stamp">
                  {fmtDate(a.unlocked_at, { day: 'numeric', month: 'short', year: 'numeric' })} · {nameOf(a.unlocked_by)}
                </p>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
