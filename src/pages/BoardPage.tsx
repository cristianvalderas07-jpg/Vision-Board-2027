import { useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { Plus, Grid2x2, LayoutDashboard, Settings2, Trash2, Images, ArrowRight } from 'lucide-react'
import { useData } from '../store/data'
import { BingoView } from '../views/BingoView'
import { PinView, MoodboardView } from '../views/PinView'
import { ObjectivePanel } from '../components/ObjectivePanel'
import { NewObjective } from '../components/NewObjective'
import { ProgressRing, Segmented, Sheet, AutoText, UploadButton, StoredImage } from '../components/ui'
import { PitchLines, Sprig, Ticket, Sunflower, Dragonfly, Frog, Football, TwoHearts, Leaf, HomeArch } from '../components/Illustrations'
import { boardObjectives } from '../lib/bingo'
import { DropZone } from '../components/DropZone'
import { useBoardCover } from '../store/imageActions'
import { pct, cx } from '../lib/utils'
import type { Board, Theme } from '../lib/types'

export default function BoardPage() {
  const { theme } = useParams<{ theme: Theme }>()
  const { db, board, boardLabel, ownerOf, me } = useData()
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(false)
  const [settings, setSettings] = useState(false)
  const b = theme ? board(theme) : undefined
  if (!theme || !['blue', 'green', 'shared'].includes(theme)) return <Navigate to="/" replace />
  if (!b) return <div className="p-10 text-center text-ink-soft">This board hasn’t been set up yet — run the seed SQL (see README).</div>

  const view = (params.get('view') as 'bingo' | 'board' | 'mood') ?? 'board'
  const openId = params.get('o')
  const setParam = (k: string, v: string | null) => {
    const p = new URLSearchParams(params)
    v ? p.set(k, v) : p.delete(k)
    setParams(p, { replace: k === 'view' })
  }
  const objs = boardObjectives(db, b.id)
  const done = objs.filter((o) => o.status === 'completed').length
  const owner = ownerOf(theme)
  const isMine = owner?.id === me?.id

  return (
    <div data-theme={theme} className="relative min-h-[100dvh] bg-paper text-ink">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <Header board={b} />

      <section className="relative mx-auto max-w-7xl px-4 pt-6 sm:px-5 md:px-8 md:pt-10">
        <div className={cx('flex flex-wrap items-end gap-4 transition-all', view === 'mood' && 'max-md:hidden')}>
          <div className="min-w-0 flex-1">
            <div className="eyebrow text-accent">{theme === 'shared' ? 'Together · 2027' : isMine ? 'Your space · 2027' : `${owner?.display_name ?? ''}’s space · 2027`}</div>
            <h1 className="h-display mt-1 text-[44px] leading-[.95] md:text-[68px]">{boardLabel(theme)}</h1>
            {b.tagline && <p className="hand mt-2 text-2xl text-ink-soft md:text-[28px]">{b.tagline}</p>}
          </div>
          <div className="flex items-center gap-3">
            <ProgressRing value={pct(done, objs.length)} size={66}>
              <span className="font-serif text-[15px] tabular-nums">{pct(done, objs.length)}%</span>
            </ProgressRing>
            <div className="text-xs leading-relaxed text-ink-soft">
              <b className="block font-serif text-xl font-medium text-ink">
                {done}/{objs.length}
              </b>
              completed
            </div>
          </div>
        </div>

        <div className="sticky top-0 z-30 -mx-4 mt-6 flex items-center gap-2 bg-paper/90 px-4 py-3 backdrop-blur-md sm:-mx-5 sm:px-5 md:top-16 md:-mx-8 md:px-8">
          <Segmented
            value={view}
            onChange={(v) => setParam('view', v)}
            options={[
              { value: 'board', label: <><LayoutDashboard size={15} /> Board</> },
              { value: 'bingo', label: <><Grid2x2 size={15} /> Bingo</> },
              { value: 'mood', label: <><Images size={15} /> <span className="max-[380px]:hidden">Mood</span></> },
            ]}
          />
          <button className="btn-icon ml-auto shrink-0" aria-label="Board settings" onClick={() => setSettings(true)}>
            <Settings2 size={19} />
          </button>
          <button className="btn-accent shrink-0 rounded-full px-4" aria-label="Add goal" onClick={() => setAdding(true)}>
            <Plus size={17} /> <span className="hidden sm:inline">Add goal</span>
          </button>
        </div>

        {theme === 'shared' && view !== 'mood' && <TogetherLinks />}

        <div className="mt-3 pb-10">
          {view === 'mood' && (
            <p className="mb-4 text-center">
              <span className="h-display text-2xl tracking-[0.25em] md:text-3xl">MOODBOARD</span>
              <span className="hand ml-2 text-2xl text-stamp">mode</span>
            </p>
          )}
          {view === 'bingo' ? (
            <BingoView board={b} objectives={objs} onOpen={(id) => setParam('o', id)} />
          ) : view === 'mood' ? (
            <MoodboardView objectives={objs} onOpen={(id) => setParam('o', id)} />
          ) : (
            <PinView board={b} objectives={objs} onOpen={(id) => setParam('o', id)} onAdd={() => setAdding(true)} />
          )}
        </div>
      </section>

      <ObjectivePanel id={openId} onClose={() => setParam('o', null)} />
      <NewObjective board={b} open={adding} onClose={() => setAdding(false)} onCreated={(id) => setParam('o', id)} />
      <BoardSettings board={b} open={settings} onClose={() => setSettings(false)} />
    </div>
  )
}

function TogetherLinks() {
  const links = [
    { to: '/our-home', t: 'Our First Home', s: 'Inspiration, wishlist, budget & dream home', art: <HomeArch size={40} /> },
    { to: '/experiences', t: 'Shared Experiences', s: 'Little adventures & monthly challenges', art: <Leaf size={30} className="text-forest" /> },
    { to: '/milestones', t: 'Our Milestones', s: 'The dates that made us', art: <TwoHearts size={34} /> },
  ]
  return (
    <div className="-mx-4 mt-5 flex snap-x gap-3 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
      {links.map((l) => (
        <Link key={l.to} to={l.to} className="group flex w-[78%] shrink-0 snap-start items-center gap-3 bg-card/80 p-4 shadow-paper transition hover:-translate-y-0.5 hover:shadow-lift sm:w-auto">
          <span className="shrink-0 text-accent">{l.art}</span>
          <span className="min-w-0 flex-1">
            <span className="h-display block text-lg leading-tight">{l.t}</span>
            <span className="block truncate text-xs text-ink-soft">{l.s}</span>
          </span>
          <ArrowRight size={16} className="shrink-0 text-accent transition group-hover:translate-x-1" />
        </Link>
      ))}
    </div>
  )
}

function Header({ board }: { board: Board }) {
  const t = board.theme
  return (
    <div className="pointer-events-none relative h-0">
      {t === 'blue' && (
        <>
          <div className="absolute inset-x-0 top-0 flex h-1.5">
            {Array.from({ length: 24 }, (_, i) => (
              <div key={i} className={i % 2 ? 'flex-1 bg-[#8A1F3B]' : 'flex-1 bg-[#2648A0]'} />
            ))}
          </div>
          <PitchLines className="absolute right-0 top-0 hidden h-[300px] w-[520px] text-navy/[.07] md:block" />
          <div className="absolute right-4 top-6 rotate-[7deg] text-navy md:right-16 md:top-10">
            <Ticket size={112} label="MY 2027" sub="ALL SEASON PASS" />
          </div>
        </>
      )}
      {t === 'green' && (
        <>
          <Sprig className="absolute right-0 top-0 h-60 rotate-[200deg] text-forest/25 md:right-10 md:h-80" />
          <div className="absolute right-4 top-6 md:right-40 md:top-12">
            <Sunflower size={64} />
          </div>
          <Dragonfly size={46} className="absolute right-24 top-24 hidden rotate-[20deg] text-forest/70 md:block" />
          <Frog size={38} className="absolute right-[260px] top-[140px] hidden text-forest/50 lg:block" />
        </>
      )}
      {t === 'shared' && (
        <>
          <div className="absolute right-4 top-6 md:right-20 md:top-10">
            <TwoHearts size={64} />
          </div>
          <Leaf size={30} className="absolute right-28 top-24 hidden -rotate-12 text-forest/50 md:block" />
          <Football size={22} className="absolute right-48 top-10 hidden text-navy/40 md:block" />
        </>
      )}
    </div>
  )
}

function BoardSettings({ board, open, onClose }: { board: Board; open: boolean; onClose: () => void }) {
  const { update } = useData()
  const [busy, setBusy] = useState(false)
  const boardCover = useBoardCover()
  const setCover = async (f: File) => {
    setBusy(true)
    await boardCover(board, f)
    setBusy(false)
  }
  return (
    <Sheet open={open} onClose={onClose} theme={board.theme} title="Board settings" eyebrow="Customise" variant="dialog">
      <div className="space-y-5 pt-1">
        <div>
          <span className="label">Tagline</span>
          <AutoText value={board.tagline} onSave={(v) => update('boards', board.id, { tagline: v || null })} placeholder="A short line under the title" />
        </div>
        <div>
          <span className="label">Cover photo (home page)</span>
          <DropZone onFiles={([f]) => setCover(f)} multiple={false} replace={!!board.cover_path} className="mb-2 rounded-sm">
            {board.cover_path ? (
              <StoredImage path={board.cover_path} className="h-32 w-full rounded-sm" />
            ) : (
              <div className="flex h-24 items-center justify-center rounded-sm border border-dashed border-line text-xs text-ink-soft">
                <span className="hidden md:inline">Drag a photo here, or use the button</span>
                <span className="md:hidden">No cover yet</span>
              </div>
            )}
          </DropZone>
          <div className="flex gap-2">
            <UploadButton busy={busy} onFiles={([f]) => setCover(f)}>
              {board.cover_path ? 'Replace cover' : 'Upload cover'}
            </UploadButton>
            {board.cover_path && (
              <button className="btn-ghost" onClick={() => update('boards', board.id, { cover_path: null })}>
                <Trash2 size={15} /> Use illustration
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-ink-soft">Without a cover, the home page shows a collage of this board’s inspiration photos.</p>
        </div>
        <p className="text-xs text-ink-soft">Categories for every board can be managed in Settings.</p>
      </div>
    </Sheet>
  )
}
