import { useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, Trash2, Quote as QuoteIcon } from 'lucide-react'
import { useData } from '../store/data'
import { Sheet, AutoText, useConfirm, StoredImage, Avatar } from './ui'
import { PitchLines, Sprig, Football, Sunflower, Dragonfly, TwoHearts, Ticket, Frog, Leaf } from './Illustrations'
import type { Activity, Theme } from '../lib/types'
import { timeAgo, cx } from '../lib/utils'
import { boardObjectives } from '../lib/bingo'

// ------------------------------------------------------------------ Countdown
export function Countdown() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const end = new Date(2028, 0, 1).getTime()
  const start = new Date(2027, 0, 1).getTime()
  const diff = Math.max(0, end - now)
  const d = Math.floor(diff / 86400000)
  const h = Math.floor((diff / 3600000) % 24)
  const m = Math.floor((diff / 60000) % 60)
  const s = Math.floor((diff / 1000) % 60)
  const untilStart = Math.ceil((start - now) / 86400000)
  const cells = [
    [d, 'days'],
    [h, 'hours'],
    [m, 'min'],
    [s, 'sec'],
  ] as const
  return (
    <div>
      <div className="eyebrow mb-2">Until the end of 2027</div>
      <div className="flex items-end gap-3 md:gap-4">
        {cells.map(([v, l]) => (
          <div key={l} className="text-center">
            <div className="h-display min-w-[2ch] text-3xl tabular-nums md:text-4xl">{String(v).padStart(l === 'days' ? 1 : 2, '0')}</div>
            <div className="mt-0.5 text-[10px] uppercase tracking-[0.2em] text-ink-soft">{l}</div>
          </div>
        ))}
      </div>
      {now < start ? (
        <p className="hand mt-2 text-xl text-stamp">2027 begins in {untilStart} day{untilStart === 1 ? '' : 's'}…</p>
      ) : diff === 0 ? (
        <p className="hand mt-2 text-xl text-stamp">What a year it was.</p>
      ) : null}
    </div>
  )
}

// ------------------------------------------------------------------ Quote rotator + editor
export function QuoteRotator() {
  const { db, insert, update, removeWithUndo } = useData()
  const confirm = useConfirm()
  const quotes = db.quotes
  const [i, setI] = useState(0)
  const [edit, setEdit] = useState(false)
  const [draft, setDraft] = useState('')
  useEffect(() => {
    if (quotes.length < 2) return
    const t = setInterval(() => setI((x) => x + 1), 9000)
    return () => clearInterval(t)
  }, [quotes.length])
  const q = quotes.length ? quotes[i % quotes.length] : null
  return (
    <div className="relative">
      <QuoteIcon size={22} className="mb-2 text-accent2" />
      <blockquote key={q?.id} className="h-display min-h-[3.5em] animate-fade text-xl italic leading-snug md:text-2xl">
        {q ? q.text : 'Add a line that makes you both smile.'}
      </blockquote>
      {q?.author && <div className="mt-2 text-sm text-ink-soft">— {q.author}</div>}
      <div className="mt-3 flex items-center gap-2">
        {quotes.length > 1 &&
          quotes.slice(0, 10).map((x, k) => (
            <button key={x.id} aria-label={`Quote ${k + 1}`} onClick={() => setI(k)} className={cx('h-1.5 rounded-full transition-all', k === i % quotes.length ? 'w-5 bg-ink' : 'w-1.5 bg-ink/20')} />
          ))}
        <button className="ml-auto flex items-center gap-1 text-xs text-ink-soft hover:text-ink" onClick={() => setEdit(true)}>
          <Pencil size={13} /> Edit quotes
        </button>
      </div>
      <Sheet open={edit} onClose={() => setEdit(false)} title="Our words for 2027" eyebrow="Quotes & messages" variant="dialog">
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!draft.trim()) return
            await insert('quotes', { text: draft.trim() })
            setDraft('')
          }}
        >
          <input className="field" placeholder="A quote or a note to each other…" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <button className="btn-primary shrink-0" aria-label="Add quote">
            <Plus size={16} />
          </button>
        </form>
        <ul className="mt-4 space-y-2">
          {quotes.map((x) => (
            <li key={x.id} className="flex items-start gap-2">
              <div className="flex-1 space-y-1">
                <AutoText value={x.text} onSave={(v) => v.trim() && update('quotes', x.id, { text: v })} multiline rows={2} ariaLabel="Quote text" />
                <AutoText value={x.author} onSave={(v) => update('quotes', x.id, { author: v || null })} placeholder="Author (optional)" className="field py-1.5 text-sm" />
              </div>
              <button
                className="btn-icon"
                aria-label="Delete quote"
                onClick={async () => (await confirm({ title: 'Delete this quote?', danger: true, confirm: 'Delete' })) && removeWithUndo('quotes', x, { label: 'Quote' })}
              >
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  )
}

// ------------------------------------------------------------------ Board cover art
export function BoardCover({ theme, className = '' }: { theme: Theme; className?: string }) {
  const { db, board } = useData()
  const b = board(theme)
  const imgs = useMemo(() => {
    if (!b) return []
    const ids = new Set(boardObjectives(db, b.id).map((o) => o.id))
    return db.objective_images.filter((im) => ids.has(im.objective_id)).slice(0, 3)
  }, [db, b])

  if (b?.cover_path) return <StoredImage path={b.cover_path} className={cx('h-full w-full', className)} />

  return (
    <div className={cx('relative h-full w-full overflow-hidden', theme === 'blue' ? 'bg-[#DCE6F2] dark:bg-[#16223B]' : theme === 'green' ? 'bg-[#E3EAD5] dark:bg-[#18291D]' : 'bg-[#EEE6D6] dark:bg-[#1C2A2E]', className)}>
      {theme === 'blue' && (
        <>
          <PitchLines className="absolute inset-0 h-full w-full text-navy/15" />
          <div className="absolute inset-x-0 top-0 flex h-3">
            {Array.from({ length: 16 }, (_, i) => (
              <div key={i} className={cx('flex-1', i % 2 ? 'bg-[#8A1F3B]/80' : 'bg-[#2648A0]/80')} />
            ))}
          </div>
          <Ticket size={110} className="absolute bottom-4 right-4 rotate-[-6deg] text-navy" />
          <Football size={38} className="absolute left-5 top-8 text-navy/70" />
        </>
      )}
      {theme === 'green' && (
        <>
          <Sprig className="absolute -left-2 bottom-0 h-[115%] text-forest/30" />
          <Sprig className="absolute -right-4 -top-6 h-[90%] rotate-180 text-forest/20" />
          <Sunflower size={72} className="absolute bottom-3 right-6" />
          <Dragonfly size={44} className="absolute left-[40%] top-6 rotate-12 text-forest/80" />
          <Frog size={36} className="absolute bottom-4 left-8 text-forest/70" />
        </>
      )}
      {theme === 'shared' && (
        <>
          <div className="absolute inset-0 opacity-60" style={{ backgroundImage: 'radial-gradient(circle at 20% 30%, rgba(38,72,160,.12), transparent 45%), radial-gradient(circle at 80% 70%, rgba(47,90,60,.14), transparent 45%)' }} />
          <Leaf size={34} className="absolute bottom-6 left-6 -rotate-12 text-forest/60" />
          <Football size={26} className="absolute right-8 top-7 text-navy/50" />
          <TwoHearts size={64} className="absolute bottom-4 right-6" />
        </>
      )}
      {imgs.length > 0 && (
        <div className="absolute inset-0 flex items-center justify-center">
          {imgs.map((im, k) => (
            <div key={im.id} className="polaroid absolute w-[38%] max-w-[150px]" style={{ transform: `translateX(${(k - (imgs.length - 1) / 2) * 62}%) rotate(${[-7, 4, -2][k]}deg)`, zIndex: k }}>
              <StoredImage path={im.path} ratio={1} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Activity list
export function ActivityList({ items }: { items: Activity[] }) {
  const { nameOf, db } = useData()
  if (!items.length) return <p className="hand text-xl text-ink-soft">Nothing yet — your story starts with the first goal.</p>
  return (
    <ul className="divide-y divide-line/70">
      {items.map((a) => {
        const p = db.profiles.find((x) => x.id === a.actor_id)
        const who = nameOf(a.actor_id)
        return (
          <li key={a.id} className="flex items-start gap-3 py-2.5">
            <Avatar name={p?.display_name ?? '?'} theme={p?.theme} size={26} />
            <div className="min-w-0 flex-1 text-sm leading-snug">
              <span className="font-medium">{who}</span> <span className="text-ink-soft">{a.summary}</span>
            </div>
            <time className="shrink-0 pt-0.5 text-[11px] text-ink-soft">{timeAgo(a.created_at)}</time>
          </li>
        )
      })}
    </ul>
  )
}
