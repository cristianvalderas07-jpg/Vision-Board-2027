import { useMemo, useState } from 'react'
import { Music, Trash2, ArrowDownUp, X } from 'lucide-react'
import { useData } from '../../store/data'
import { AutoText, EmptyState, useConfirm, Avatar } from '../../components/ui'
import { TrackPicker, TrackLine, useTrackMap } from '../../components/music/Music'
import { ScopeChips } from '../../components/PageHeader'
import { useScopeName } from './Layout'
import type { MusicDiaryEntry, MusicTrack, Theme } from '../../lib/types'
import { fmtDate, todayISO, cx } from '../../lib/utils'

export const DIARY_PROMPTS = [
  'What have I been listening to this month?',
  'What song defined this month?',
  'What new artist did I discover?',
  'Which album surprised me?',
  'What music reminds me of this period of my life?',
  'What song should we listen to together?',
]

export default function DiaryPage() {
  const { db, insert, me, user, log } = useData()
  const scopeName = useScopeName()
  const [scope, setScope] = useState<Theme>(me?.theme ?? 'shared')
  const [prompt, setPrompt] = useState<string>('')
  const [body, setBody] = useState('')
  const [date, setDate] = useState(todayISO())
  const [track, setTrack] = useState<MusicTrack | null>(null)
  const [picking, setPicking] = useState(false)
  const [filter, setFilter] = useState<Theme | 'all'>('all')
  const [newest, setNewest] = useState(false)

  const entries = useMemo(
    () =>
      db.music_diary_entries
        .filter((e) => filter === 'all' || e.scope === filter)
        .sort((a, b) => (newest ? -1 : 1) * (a.entry_date.localeCompare(b.entry_date) || a.created_at.localeCompare(b.created_at))),
    [db.music_diary_entries, filter, newest],
  )
  const groups = useMemo(() => {
    const m = new Map<string, MusicDiaryEntry[]>()
    for (const e of entries) {
      const k = e.entry_date.slice(0, 7)
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(e)
    }
    return [...m.entries()]
  }, [entries])

  const add = async () => {
    if (!body.trim() && !track) return
    const r = await insert('music_diary_entries', { scope, prompt: prompt || null, body: body.trim(), entry_date: date, track_id: track?.id ?? null, created_by: user?.id ?? null, updated_by: user?.id ?? null })
    if (r) log('music', 'diary', `wrote in the music diary${scope === 'shared' ? ' for both of us' : ''}`, r.id, scope)
    setBody('')
    setPrompt('')
    setTrack(null)
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[380px_1fr]">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <form className="bg-card p-5 shadow-paper" onSubmit={(e) => (e.preventDefault(), add())}>
          <h2 className="h-display text-2xl">New entry</h2>
          <div className="mt-3">
            <ScopeChips value={scope} onChange={setScope} includeAll={false} />
          </div>
          <select className="field mt-3" value={prompt} onChange={(e) => setPrompt(e.target.value)} aria-label="Prompt">
            <option value="">Free writing (no prompt)</option>
            {DIARY_PROMPTS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <textarea className="ruled mt-3 w-full resize-y rounded-sm border border-line bg-card px-3 pt-[6px] font-hand text-[22px] leading-[32px] outline-none focus:border-accent" rows={5} value={body} onChange={(e) => setBody(e.target.value)} placeholder={prompt || 'This month I can’t stop listening to…'} aria-label="Entry" />
          <div className="mt-3 flex items-center gap-2">
            <input type="date" className="field w-auto" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
            {track ? (
              <span className="flex min-w-0 flex-1 items-center gap-1.5 rounded-full bg-soft px-3 py-2 text-xs">
                <Music size={13} className="shrink-0 text-accent" /> <span className="truncate">{track.title}</span>
                <button type="button" aria-label="Remove song" onClick={() => setTrack(null)}>
                  <X size={13} />
                </button>
              </span>
            ) : (
              <button type="button" className="btn-ghost flex-1 min-h-[44px]" onClick={() => setPicking(true)}>
                <Music size={15} /> Attach a song
              </button>
            )}
          </div>
          <button className="btn-accent mt-4 w-full" disabled={!body.trim() && !track}>
            Add to the diary
          </button>
        </form>
      </aside>

      <section>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <ScopeChips value={filter} onChange={setFilter} />
          <button className="chip ml-auto" onClick={() => setNewest((n) => !n)}>
            <ArrowDownUp size={13} /> {newest ? 'Newest first' : 'Oldest first'}
          </button>
        </div>
        {!groups.length ? (
          <EmptyState title="The diary is empty" body="A few lines a month is plenty — what you’re playing, what found you, what you want to share." />
        ) : (
          groups.map(([month, list]) => (
            <div key={month} className="mb-8">
              <h3 className="h-display mb-3 text-2xl">{fmtDate(month + '-15', { month: 'long', year: 'numeric' })}</h3>
              <ol className="space-y-4">
                {list.map((e) => (
                  <Entry key={e.id} e={e} scopeName={scopeName} />
                ))}
              </ol>
            </div>
          ))
        )}
      </section>
      <TrackPicker open={picking} onClose={() => setPicking(false)} onPicked={setTrack} />
    </div>
  )
}

function Entry({ e, scopeName }: { e: MusicDiaryEntry; scopeName: (t: Theme) => string }) {
  const { db, update, removeWithUndo, nameOf } = useData()
  const tracks = useTrackMap()
  const confirm = useConfirm()
  const t = e.track_id ? tracks.get(e.track_id) : undefined
  const p = db.profiles.find((x) => x.id === e.created_by)
  return (
    <li className="relative bg-card p-4 shadow-paper md:p-5">
      <div className="flex items-center gap-2 text-xs text-ink-soft">
        {p && <Avatar name={p.display_name} theme={p.theme} size={20} />}
        <span>
          {nameOf(e.created_by)} · {fmtDate(e.entry_date, { day: 'numeric', month: 'short' })}
        </span>
        <span className={cx('rounded-full px-2 py-0.5 text-[10.5px] font-medium', e.scope === 'shared' ? 'bg-accent/10 text-accent' : e.scope === 'blue' ? 'bg-royal/10 text-royal' : 'bg-forest/10 text-forest')}>{e.scope === 'shared' ? 'Together' : scopeName(e.scope)}</span>
        <button className="btn-icon ml-auto h-8 w-8 hover:text-burgundy" aria-label="Delete entry" onClick={async () => (await confirm({ title: 'Delete this entry?', confirm: 'Delete', danger: true })) && removeWithUndo('music_diary_entries', e, { label: 'Entry' })}>
          <Trash2 size={14} />
        </button>
      </div>
      {e.prompt && <div className="mt-2 font-serif text-[15px] italic text-ink-soft">{e.prompt}</div>}
      <AutoText value={e.body} onSave={(v) => update('music_diary_entries', e.id, { body: v })} multiline rows={Math.min(8, Math.max(2, Math.ceil(e.body.length / 60)))} className="hand mt-1 w-full resize-none bg-transparent text-[22px] leading-[1.25] outline-none" ariaLabel="Entry text" />
      {t && (
        <div className="mt-3 border-t border-dashed border-line pt-3">
          <TrackLine track={t} size={44} />
        </div>
      )}
    </li>
  )
}
