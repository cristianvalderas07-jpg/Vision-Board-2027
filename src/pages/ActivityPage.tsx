import { useState } from 'react'
import { useData } from '../store/data'
import { PageHeader } from '../components/PageHeader'
import { ActivityList } from '../components/HomeBits'
import { cx } from '../lib/utils'

export default function ActivityPage() {
  const { db, user } = useData()
  const [who, setWho] = useState<'all' | 'me' | 'them'>('all')
  const items = db.activity_log
    .filter((a) => who === 'all' || (who === 'me' ? a.actor_id === user?.id : a.actor_id !== user?.id))
    .slice(0, 200)
  const other = db.profiles.find((p) => p.id !== user?.id)
  return (
    <div data-theme="home" className="relative min-h-[100dvh]">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <PageHeader eyebrow="Recently" title="Activity" sub="Who did what, and when" />
      <div className="relative mx-auto max-w-3xl px-5 md:px-8">
        <div className="mb-4 flex gap-1.5">
          {(['all', 'me', 'them'] as const).map((w) => (
            <button key={w} className={cx('chip', who === w && 'chip-on')} onClick={() => setWho(w)}>
              {w === 'all' ? 'Everyone' : w === 'me' ? 'Me' : other?.display_name ?? 'Them'}
            </button>
          ))}
        </div>
        <div className="card-paper rounded-sm px-5 py-2">
          <ActivityList items={items} />
        </div>
      </div>
    </div>
  )
}
