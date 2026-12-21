import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, FileDown, ImageDown, Images, Loader2, Check } from 'lucide-react'
import { useData } from '../store/data'
import { useToast } from '../store/toast'
import { StoredImage, AutoText, Sheet } from '../components/ui'
import { Football, Dragonfly, Sunflower, TwoHearts, Ticket, Sprig } from '../components/Illustrations'
import { computeWrapped, sampleWrapped, WRAPPED_FINAL_KEY, yearIsOver, type WrappedData, type WrappedItem, type WrappedSong, type WrappedSnapshot } from '../lib/wrapped'
import { useConfirm } from '../components/ui'
import { fmtNum } from '../lib/goals'
import { Artwork } from '../components/music/Music'
import { fmtDate, monthName, MONTHS_2027, cx } from '../lib/utils'

export default function Wrapped() {
  const { db, setting, saveSetting, user, ownerOf, missing, nameOf } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const real = useMemo(() => computeWrapped(db, setting), [db, setting])
  const isEmpty = real.totalDone === 0 && real.memories === 0
  // The final Wrapped is a frozen copy made when the year is over (or when we ask for it).
  // Until then the real view is a clearly labelled live preview of the year so far.
  const final = setting<WrappedSnapshot | null>(WRAPPED_FINAL_KEY, null)
  const [mode, setMode] = useState<'final' | 'live' | 'sample'>(() => (final ? 'final' : 'live'))
  useEffect(() => {
    if (final && mode === 'live' && !sessionStorage.getItem('wrapped-live')) setMode('final')
  }, [final]) // eslint-disable-line react-hooks/exhaustive-deps
  const sample = mode === 'sample'
  const [choosing, setChoosing] = useState(false)
  const [exporting, setExporting] = useState(false)
  // letters stay live even in the final copy, so you can keep writing them
  const data = sample ? sampleWrapped() : mode === 'final' && final ? { ...sampleSafe(final.data), messages: real.messages } : real
  const over = yearIsOver()
  const canSave = !missing.has('app_settings')
  const createFinal = async () => {
    const ok = await confirm({
      title: final ? 'Update the final Wrapped?' : 'Create the final Wrapped?',
      body: over ? 'This freezes everything as it is now, so the story of 2027 stays exactly like this.' : '2027 isn’t over yet. This freezes the numbers as they are today — you can update it again later.',
      confirm: final ? 'Update' : 'Create',
    })
    if (!ok) return
    await saveSetting(WRAPPED_FINAL_KEY, { generated_at: new Date().toISOString(), generated_by: user?.id ?? null, data: { ...real, messages: { blue: '', green: '' } } } satisfies WrappedSnapshot)
    sessionStorage.removeItem('wrapped-live')
    setMode('final')
    toast.show('Final Wrapped saved')
  }
  const root = useRef<HTMLDivElement>(null)

  // gentle reveal as each slide scrolls into view
  useEffect(() => {
    const els = root.current?.querySelectorAll('[data-reveal]') ?? []
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('is-in')), { threshold: 0.25 })
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [data])

  const saveImages = async () => {
    setExporting(true)
    try {
      const { toPng } = await import('html-to-image')
      const slides = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-slide]') ?? [])
      for (let i = 0; i < slides.length; i++) {
        slides[i].querySelectorAll('[data-reveal]').forEach((x) => x.classList.add('is-in'))
        const url = await toPng(slides[i], { pixelRatio: 2, cacheBust: true, backgroundColor: getComputedStyle(slides[i]).backgroundColor })
        const a = document.createElement('a')
        a.href = url
        a.download = `our-2027-${String(i + 1).padStart(2, '0')}.png`
        a.click()
        await new Promise((r) => setTimeout(r, 350))
      }
      toast.show(`${slides.length} images saved`)
    } catch (e: any) {
      toast.show('Couldn’t create the images in this browser — try “Save as PDF” instead.', { tone: 'error' })
      console.error(e)
    } finally {
      setExporting(false)
    }
  }

  const myTheme = ownerOf('blue')?.id === user?.id ? 'blue' : 'green'

  return (
    <div ref={root} className="wrapped bg-[#16130F] text-cream">
      {/* controls */}
      <div className="no-print sticky top-0 z-30 flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#16130F]/90 px-4 py-2.5 backdrop-blur md:top-16">
        <Link to="/" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10" aria-label="Back home">
          <ArrowLeft size={18} />
        </Link>
        <div className="flex rounded-full border border-white/15 p-0.5 text-xs" role="group" aria-label="Which Wrapped">
          {final && (
            <button aria-pressed={mode === 'final'} className={cx('min-h-[36px] rounded-full px-3', mode === 'final' && 'bg-cream text-[#1d1a16]')} onClick={() => (sessionStorage.removeItem('wrapped-live'), setMode('final'))}>
              Final
            </button>
          )}
          <button aria-pressed={mode === 'live'} className={cx('min-h-[36px] rounded-full px-3', mode === 'live' && 'bg-cream text-[#1d1a16]')} onClick={() => (sessionStorage.setItem('wrapped-live', '1'), setMode('live'))}>
            {over ? 'Live data' : 'Year so far'}
          </button>
          <button aria-pressed={sample} className={cx('min-h-[36px] rounded-full px-3', sample && 'bg-sunflower text-[#1d1a16]')} onClick={() => setMode('sample')}>
            Sample
          </button>
        </div>
        {mode === 'live' && canSave && (
          <button className={cx('flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-xs', over && !final ? 'bg-sunflower font-semibold text-[#1d1a16]' : 'border border-white/20 hover:bg-white/10')} onClick={createFinal}>
            <Check size={15} /> {final ? 'Update final' : 'Create final Wrapped'}
          </button>
        )}
        <div className="ml-auto flex gap-1">
          {!sample && !missing.has('app_settings') && (
            <button className="flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-xs hover:bg-white/10" onClick={() => setChoosing(true)}>
              <Images size={15} /> <span className="max-sm:hidden">Choose photos</span>
            </button>
          )}
          <button className="flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-xs hover:bg-white/10" onClick={() => window.print()}>
            <FileDown size={15} /> <span className="max-sm:hidden">Save as PDF</span>
          </button>
          <button className="flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-xs hover:bg-white/10" onClick={saveImages} disabled={exporting}>
            {exporting ? <Loader2 size={15} className="animate-spin" /> : <ImageDown size={15} />} <span className="max-sm:hidden">Save as images</span>
          </button>
        </div>
      </div>
      {sample && (
        <div className="no-print bg-sunflower px-4 py-2 text-center text-xs font-medium text-[#2a2006]">
          SAMPLE PREVIEW — made-up numbers and illustrations to show the design. Switch to “Our real year” for your actual data.
        </div>
      )}
      {mode === 'live' && (
        <div className="no-print bg-[#2b3a52] px-4 py-2 text-center text-xs text-cream">
          <b className="font-semibold tracking-wide">{over ? 'LIVE DATA' : 'LIVE PREVIEW · YEAR SO FAR'}</b> — counted from what’s in OURS up to {fmtDate(new Date().toISOString().slice(0, 10), { day: 'numeric', month: 'long', year: 'numeric' })}.{' '}
          {over ? (final ? 'Your final Wrapped is saved; this view keeps updating.' : '2027 is over — create the final Wrapped to keep it as it is.') : 'It keeps changing until the year ends; the final Wrapped is made when 2027 is over, or whenever you choose.'}
          {isEmpty && ' Nothing here is invented — it fills in as you go.'}
        </div>
      )}
      {mode === 'final' && final && (
        <div className="no-print bg-white/5 px-4 py-2 text-center text-xs text-cream/75">
          FINAL WRAPPED · saved {fmtDate(final.generated_at.slice(0, 10), { day: 'numeric', month: 'long', year: 'numeric' })} by {nameOf(final.generated_by)}
          {final.generated_at < '2028-01-01' && ' (before the year ended)'}
        </div>
      )}

      <Slides d={data} live={mode === 'live' && !over} editable={!sample && canSave} myTheme={myTheme} saveMessage={(t, v) => saveSetting(`wrapped.message.${t}`, v)} />

      <PhotoPicker open={choosing} onClose={() => setChoosing(false)} />
    </div>
  )
}

// ------------------------------------------------------------------ slides
function Slide({ children, className = '', bg, paper }: { children: ReactNode; className?: string; bg?: string; paper?: 'home' | 'shared' }) {
  // "paper" slides follow the light/dark theme; the others are fixed colour fields
  return (
    <section data-slide data-theme={paper} className={cx('slide relative flex min-h-[100svh] flex-col justify-center overflow-hidden px-6 py-16 md:px-16', paper && 'bg-paper text-ink', className)} style={bg ? { background: bg } : undefined}>
      {children}
    </section>
  )
}
const Kicker = ({ children }: { children: ReactNode }) => (
  <div data-reveal className="reveal text-[11px] font-semibold uppercase tracking-[0.3em] opacity-70">
    {children}
  </div>
)
const Big = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div data-reveal className={cx('reveal h-display text-[96px] leading-[.85] tracking-tight tabular-nums md:text-[180px]', className)}>
    {children}
  </div>
)

/** Snapshots saved by an older version may lack newer fields. */
function sampleSafe(d: Partial<WrappedData>): WrappedData {
  const defaults = { goalsCreated: 0, stepsDone: 0, progress: [], dreamsLived: [], monthNotes: [] }
  return { ...defaults, ...d, sample: false } as WrappedData
}

function Slides({ d, live, editable, myTheme, saveMessage }: { d: WrappedData; live: boolean; editable: boolean; myTheme: 'blue' | 'green'; saveMessage: (t: 'blue' | 'green', v: string) => void }) {
  const cover = d.favourites.slice(0, 3)
  const maxMonth = Math.max(1, ...d.months)
  return (
    <>
      {/* 1 — cover */}
      <Slide bg="#16130F">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-10 md:grid-cols-2">
          <div>
            <Kicker>{d.names.blue} & {d.names.green}</Kicker>
            <h1 data-reveal className="reveal h-display mt-4 text-[64px] leading-[.88] md:text-[112px]">
              OUR <span className="italic text-sunflower">2027</span>
            </h1>
            <p data-reveal className="reveal hand mt-4 text-3xl text-cream/80 md:text-4xl">
              {live ? 'The year so far' : 'The year we built together'}
            </p>
          </div>
          <div className="relative h-[340px] md:h-[460px]">
            {cover.length ? (
              cover.map((f, i) => (
                <div key={f.path + i} data-reveal className="reveal polaroid absolute w-[58%] max-w-[260px]" style={{ left: `${[2, 38, 18][i]}%`, top: `${[4, 18, 44][i]}%`, transform: `rotate(${[-8, 6, -2][i]}deg)`, transitionDelay: `${i * 120}ms` }}>
                  <StoredImage path={f.path} ratio={1} className="film" />
                </div>
              ))
            ) : (
              <div className="flex h-full items-center justify-center gap-6 text-cream/70">
                <Football size={56} />
                <TwoHearts size={84} />
                <Dragonfly size={64} />
              </div>
            )}
          </div>
        </div>
      </Slide>

      {/* 2 — the year in numbers */}
      <Slide paper="home">
        <div className="mx-auto w-full max-w-5xl">
          <Kicker>Together we completed</Kicker>
          <Big className="text-stamp">{d.totalDone}</Big>
          <p data-reveal className="reveal h-display mt-2 text-3xl md:text-4xl">
            goal{d.totalDone === 1 ? '' : 's'} on our vision boards
          </p>
          <div data-reveal className="reveal mt-12">
            <div className="flex h-40 items-end gap-1.5 md:gap-3">
              {d.months.map((n, i) => (
                <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
                  <span className="text-[10px] tabular-nums text-ink-soft">{n || ''}</span>
                  <div className={cx('w-full rounded-t-sm transition-all duration-1000', d.topMonth && MONTHS_2027[i] === d.topMonth.month ? 'bg-stamp' : 'bg-[#4F6D8A]/60')} style={{ height: `${(n / maxMonth) * 100}%`, minHeight: n ? 6 : 2 }} />
                  <span className="text-[10px] uppercase text-ink-soft">{monthName(MONTHS_2027[i], 'short').slice(0, 1)}</span>
                </div>
              ))}
            </div>
            <p className="hand mt-4 text-3xl text-stamp">
              {d.topMonth ? `${monthName(d.topMonth.month)} was our busiest month — ${d.topMonth.count} thing${d.topMonth.count > 1 ? 's' : ''} done.` : 'Our busiest month will show up here once 2027 gets going.'}
            </p>
          </div>
        </div>
      </Slide>

      {/* 3, 4 — each of us */}
      <PersonSlide name={d.names.blue} items={d.blueDone} bg="#14254A" accent="#D6E2F0" art={<Ticket size={150} className="rotate-[8deg] text-cream" label="MY 2027" sub="FULL SEASON" />} />
      <PersonSlide name={d.names.green} items={d.greenDone} bg="#24412E" accent="#E3B23C" art={<Sunflower size={130} />} />

      {/* 5 — together */}
      <Slide paper="shared">
        <div className="mx-auto w-full max-w-6xl">
          <Kicker>Our Vision</Kicker>
          <Big className="text-dusk">{d.sharedDone.length}</Big>
          <p data-reveal className="reveal h-display mt-2 text-3xl md:text-4xl">
            shared dream{d.sharedDone.length === 1 ? '' : 's'}, done side by side
          </p>
          <ItemGrid items={d.sharedDone} dark={false} empty="The things we do together will gather here." />
        </div>
      </Slide>

      {/* goals in motion: measurable progress (only when there is some) */}
      {(d.progress.length > 0 || d.stepsDone > 0) && (
        <Slide bg="#1F2A3A">
          <div className="mx-auto w-full max-w-5xl">
            <Kicker>Goals in motion</Kicker>
            <h2 data-reveal className="reveal h-display mt-3 text-5xl md:text-6xl">
              Step by step
            </h2>
            <p data-reveal className="reveal mt-3 text-lg text-cream/75">
              {d.goalsCreated} goal{d.goalsCreated === 1 ? '' : 's'} set{d.stepsDone ? ` · ${d.stepsDone} step${d.stepsDone === 1 ? '' : 's'} ticked off` : ''}
            </p>
            <ul className="mt-10 space-y-6">
              {d.progress.map((p, i) => (
                <li key={p.title + i} data-reveal className="reveal" style={{ transitionDelay: `${i * 80}ms` }}>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="h-display text-2xl md:text-3xl">{p.title}</span>
                    <span className="shrink-0 text-lg tabular-nums text-sunflower">
                      +{fmtNum(p.delta)}
                      {p.unit ? ` ${p.unit}` : ''}
                    </span>
                  </div>
                  {p.pct !== null && (
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
                      <div className="h-full rounded-full bg-sunflower" style={{ width: `${p.pct}%` }} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </Slide>
      )}

      {/* dreams lived */}
      {d.dreamsLived.length > 0 && (
        <Slide paper="home">
          <div className="mx-auto w-full max-w-6xl">
            <Kicker>From the Dream Jar</Kicker>
            <Big className="text-forest">{d.dreamsLived.length}</Big>
            <p data-reveal className="reveal h-display mt-2 text-3xl md:text-4xl">
              dream{d.dreamsLived.length === 1 ? '' : 's'} we actually lived
            </p>
            <ItemGrid items={d.dreamsLived} dark={false} empty="" />
          </div>
        </Slide>
      )}

      {/* month by month, in our own words */}
      {d.monthNotes.length > 0 && (
        <Slide bg="#16130F">
          <div className="mx-auto w-full max-w-4xl">
            <Kicker>Month by month</Kicker>
            <h2 data-reveal className="reveal h-display mt-3 text-5xl md:text-6xl">
              In our own words
            </h2>
            <ol className="mt-10 space-y-5">
              {d.monthNotes.map((n, i) => (
                <li key={n.month} data-reveal className="reveal grid grid-cols-[72px_1fr] items-baseline gap-4 md:grid-cols-[110px_1fr]" style={{ transitionDelay: `${i * 60}ms` }}>
                  <span className="text-xs uppercase tracking-[0.2em] text-cream/55">{monthName(n.month)}</span>
                  <span className="hand text-[26px] leading-tight text-cream/90 md:text-3xl">{n.text}</span>
                </li>
              ))}
            </ol>
          </div>
        </Slide>
      )}

      {/* 6 — stats */}
      <Slide bg="#5E1428">
        <div className="mx-auto grid w-full max-w-5xl gap-x-10 gap-y-12 sm:grid-cols-2">
          {[
            { n: d.memories, l: 'memories on the wall' },
            { n: d.photos, l: 'photographs uploaded', sub: d.photoParts.map((p) => `${p.n} ${p.label}`).join(' · ') },
            { n: `${d.bucketDone}${d.bucketTotal ? `/${d.bucketTotal}` : ''}`, l: 'bucket-list experiences lived' },
            { n: d.bingoFull, l: `bingo card${d.bingoFull === 1 ? '' : 's'} completed`, sub: `${d.bingoLines} line${d.bingoLines === 1 ? '' : 's'} across ${d.bingoCards} card${d.bingoCards === 1 ? '' : 's'}` },
          ].map((s, i) => (
            <div key={i} data-reveal className="reveal" style={{ transitionDelay: `${i * 90}ms` }}>
              <div className="h-display text-7xl tabular-nums md:text-8xl">{s.n}</div>
              <div className="mt-1 text-lg text-cream/80">{s.l}</div>
              {s.sub && <div className="mt-1 text-xs text-cream/55">{s.sub}</div>}
            </div>
          ))}
        </div>
      </Slide>

      {/* 7 — favourite memories */}
      <Slide paper="home">
        <div className="mx-auto w-full max-w-6xl">
          <Kicker>Favourite memories</Kicker>
          <h2 data-reveal className="reveal h-display mt-3 text-5xl md:text-6xl">
            The bits we’ll keep
          </h2>
          {d.favourites.length ? (
            <div className="mt-10 grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
              {d.favourites.slice(0, 12).map((f, i) => (
                <figure key={f.path + i} data-reveal className="reveal polaroid" style={{ transform: `rotate(${[-2.5, 1.8, -1, 2.4][i % 4]}deg)`, transitionDelay: `${(i % 4) * 80}ms` }}>
                  <StoredImage path={f.path} ratio={1} className="film" />
                  <figcaption className="hand absolute inset-x-2 bottom-1.5 truncate text-[19px] text-[#3a332c]">{f.caption || fmtDate(f.date, { day: 'numeric', month: 'short' })}</figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <p className="hand mt-8 text-3xl text-ink-soft">No photos chosen yet — use “Choose photos” at the top, or tick “Include in Our 2027” on any memory.</p>
          )}
        </div>
      </Slide>

      <MusicSlides d={d} />

      {/* 8 — milestones */}
      <Slide bg="#1F2A3A">
        <div className="mx-auto w-full max-w-4xl">
          <Kicker>Timeline highlights</Kicker>
          <h2 data-reveal className="reveal h-display mt-3 text-5xl md:text-6xl">
            Milestones
          </h2>
          {d.milestones.length ? (
            <ol className="mt-10 space-y-6 border-l border-cream/25 pl-6">
              {d.milestones.map((m, i) => (
                <li key={i} data-reveal className="reveal relative flex items-center gap-4" style={{ transitionDelay: `${i * 80}ms` }}>
                  <span className="absolute -left-[31px] h-3 w-3 rounded-full bg-sunflower" />
                  {m.path && <StoredImage path={m.path} className="h-16 w-16 shrink-0 rounded-sm" />}
                  <div>
                    <div className="text-xs uppercase tracking-[0.2em] text-cream/60">{fmtDate(m.date, { day: 'numeric', month: 'long' })}</div>
                    <div className="h-display text-2xl">{m.title}</div>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="hand mt-8 text-3xl text-cream/70">Completed timeline dates will line up here.</p>
          )}
        </div>
      </Slide>

      {/* 9 — messages */}
      <Slide paper="home">
        <div className="mx-auto w-full max-w-5xl">
          <Kicker>Letters</Kicker>
          <h2 data-reveal className="reveal h-display mt-3 text-5xl md:text-6xl">
            To you, from me
          </h2>
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {(['blue', 'green'] as const).map((t) => {
              const from = d.names[t]
              const to = d.names[t === 'blue' ? 'green' : 'blue']
              const mine = editable && myTheme === t
              return (
                <div key={t} data-reveal className={cx('reveal relative bg-[rgb(var(--polaroid))] p-6 shadow-polaroid', t === 'blue' ? 'rotate-[-1deg]' : 'rotate-[1deg]')}>
                  <div className="text-xs uppercase tracking-[0.2em] text-[#6E665C]">
                    From {from}, to {to}
                  </div>
                  {mine ? (
                    <AutoText value={d.messages[t]} onSave={(v) => saveMessage(t, v)} multiline rows={6} placeholder={`Write something to ${to}…`} className="hand mt-3 w-full resize-none bg-transparent text-[26px] leading-[1.15] text-[#2a2620] outline-none placeholder:text-[#6E665C]/50" ariaLabel={`Message to ${to}`} />
                  ) : (
                    <p className="hand mt-3 min-h-[120px] whitespace-pre-line text-[26px] leading-[1.15] text-[#2a2620]">{d.messages[t] || (editable ? `${from} hasn’t written yet.` : '')}</p>
                  )}
                  <div className="absolute bottom-3 right-4 text-accent">{t === 'blue' ? <Football size={22} className="text-navy/50" /> : <Dragonfly size={26} className="text-forest/60" />}</div>
                </div>
              )
            })}
          </div>
        </div>
      </Slide>

      {/* 10 — closing */}
      <Slide bg="#16130F">
        <Sprig className="absolute -left-6 bottom-0 h-[70%] text-[#9BB08F]/25" />
        <div className="relative mx-auto max-w-3xl text-center">
          <TwoHearts size={70} className="mx-auto" />
          <h2 data-reveal className="reveal h-display mt-6 text-5xl leading-tight md:text-7xl">
            Same time next year?
          </h2>
          <p data-reveal className="reveal hand mt-4 text-3xl text-cream/75">
            Here’s to 2028 — and to building the rest of it together.
          </p>
        </div>
      </Slide>
    </>
  )
}

function PersonSlide({ name, items, bg, accent, art }: { name: string; items: WrappedItem[]; bg: string; accent: string; art: ReactNode }) {
  return (
    <Slide bg={bg}>
      <div className="pointer-events-none absolute right-6 top-10 opacity-80 md:right-16">{art}</div>
      <div className="mx-auto w-full max-w-6xl">
        <Kicker>{name}’s vision</Kicker>
        <Big>
          <span style={{ color: accent }}>{items.length}</span>
        </Big>
        <p data-reveal className="reveal h-display mt-2 text-3xl md:text-4xl">
          personal goal{items.length === 1 ? '' : 's'} completed
        </p>
        <ItemGrid items={items} dark empty={`${name}’s completed goals will appear here.`} />
      </div>
    </Slide>
  )
}

function ItemGrid({ items, dark, empty }: { items: WrappedItem[]; dark: boolean; empty: string }) {
  if (!items.length) return <p className={cx('hand mt-8 text-3xl', dark ? 'text-cream/65' : 'text-ink-soft')}>{empty}</p>
  return (
    <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.slice(0, 9).map((it, i) => (
        <li key={i} data-reveal className={cx('reveal flex items-center gap-3 p-2.5', dark ? 'bg-white/[.07]' : 'bg-white/70 shadow-paper')} style={{ transitionDelay: `${(i % 3) * 80}ms` }}>
          {it.path ? (
            <StoredImage path={it.path} className="h-16 w-16 shrink-0 rounded-sm" />
          ) : (
            <span className={cx('flex h-16 w-16 shrink-0 items-center justify-center rounded-sm', dark ? 'bg-white/10' : 'bg-soft')}>
              <Check size={22} />
            </span>
          )}
          <div className="min-w-0">
            <div className="font-serif text-lg leading-snug">{it.title}</div>
            {it.date && <div className={cx('text-xs', dark ? 'text-cream/55' : 'text-ink-soft')}>{fmtDate(it.date, { day: 'numeric', month: 'long' })}</div>}
          </div>
        </li>
      ))}
      {items.length > 9 && <li className={cx('hand self-center text-2xl', dark ? 'text-cream/70' : 'text-ink-soft')}>…and {items.length - 9} more</li>}
    </ul>
  )
}

function PhotoPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db, update } = useData()
  const list = [...db.memories].sort((a, b) => a.memory_date.localeCompare(b.memory_date))
  const chosen = list.filter((m) => m.in_wrapped).length
  return (
    <Sheet open={open} onClose={onClose} theme="shared" eyebrow={`${chosen} chosen`} title="Photos for Our 2027">
      {list.length ? (
        <div className="grid grid-cols-3 gap-2 pt-1 sm:grid-cols-4">
          {list.map((m) => (
            <button key={m.id} aria-pressed={m.in_wrapped} onClick={() => update('memories', m.id, { in_wrapped: !m.in_wrapped })} className={cx('relative aspect-square overflow-hidden transition', m.in_wrapped ? 'ring-[3px] ring-stamp ring-offset-2' : 'opacity-75 hover:opacity-100')}>
              <StoredImage path={m.path} className="h-full w-full" />
              {m.in_wrapped && <Check size={20} className="absolute right-1.5 top-1.5 rounded-full bg-stamp p-0.5 text-white" />}
            </button>
          ))}
        </div>
      ) : (
        <p className="py-8 text-center text-sm text-ink-soft">Add photos to the Memory Wall first — then pick your favourites here.</p>
      )}
    </Sheet>
  )
}

// ------------------------------------------------------------------ music recap
const Cover = ({ s, className = '' }: { s: WrappedSong | null; className?: string }) =>
  s ? <Artwork track={{ ...s, title: s.title }} className={cx('w-full', className)} /> : <div className={cx('aspect-square w-full border border-dashed border-white/15', className)} />

function MusicSlides({ d }: { d: WrappedData }) {
  const m = d.music
  const any = m.totalSaved > 0 || m.sotm.shared.some(Boolean)
  return (
    <>
      <Slide bg="#1d1b1a">
        <div className="mx-auto w-full max-w-6xl">
          <Kicker>Our soundtrack</Kicker>
          <h2 data-reveal className="reveal h-display mt-3 text-4xl leading-tight md:text-7xl">
            12 songs. 12 months. <span className="italic text-[#e8684f]">One year.</span>
          </h2>
          <div data-reveal className="reveal mt-8 grid grid-cols-4 gap-1.5 sm:grid-cols-6 md:grid-cols-12 md:gap-2">
            {m.sotm.shared.map((s, i) => (
              <div key={i}>
                <Cover s={s} />
                <div className="mt-1 text-center text-[10px] uppercase tracking-wider text-white/45">{monthName(MONTHS_2027[i], 'short')}</div>
              </div>
            ))}
          </div>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {(['blue', 'green'] as const).map((t) => (
              <div key={t} data-reveal className="reveal">
                <div className="mb-2 text-xs uppercase tracking-[0.22em] text-white/60">{d.names[t]}’s songs of the month</div>
                <div className="grid grid-cols-12 gap-1">
                  {m.sotm[t].map((s, i) => (
                    <Cover key={i} s={s} />
                  ))}
                </div>
              </div>
            ))}
          </div>
          {!any && <p className="hand mt-8 text-2xl text-white/60">Choose a song each month in Our Soundtrack and it will appear here.</p>}
        </div>
      </Slide>

      <Slide paper="home">
        <div className="mx-auto grid w-full max-w-6xl gap-10 md:grid-cols-[1.3fr_1fr]">
          <div>
            <Kicker>Albums of the month</Kicker>
            <h2 data-reveal className="reveal h-display mt-3 text-5xl">On repeat</h2>
            {m.albums.length ? (
              <div className="mt-8 grid grid-cols-3 gap-3 sm:grid-cols-4">
                {m.albums.slice(0, 12).map((a, i) => (
                  <figure key={i} data-reveal className="reveal" style={{ transitionDelay: `${(i % 4) * 60}ms` }}>
                    <div className="relative">
                      <Artwork track={a} className="w-full shadow-paper" />
                      {a.rating && <span className="absolute -right-1 -top-1 flex h-7 w-7 items-center justify-center rounded-full bg-[#c2412d] font-serif text-xs text-white">{a.rating}</span>}
                    </div>
                    <figcaption className="mt-1 truncate text-[11px] text-ink-soft">
                      {a.who} · {monthName(a.month, 'short')}
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : (
              <p className="hand mt-6 text-2xl text-ink-soft">Your albums of the month will gather here.</p>
            )}
          </div>
          <div>
            <Kicker>In numbers</Kicker>
            <div data-reveal className="reveal h-display mt-3 text-7xl tabular-nums text-[#c2412d] dark:text-[#e8684f]">{m.totalSaved}</div>
            <p className="text-lg">songs & albums we saved</p>
            {m.topArtists.length > 0 && (
              <>
                <h3 className="h-display mt-8 text-2xl">Artists we kept coming back to</h3>
                <ol className="mt-3 space-y-2">
                  {m.topArtists.map((a, i) => (
                    <li key={a.name} data-reveal className="reveal flex items-baseline gap-3" style={{ transitionDelay: `${i * 70}ms` }}>
                      <span className="font-serif text-sm text-ink-soft">{i + 1}</span>
                      <span className="flex-1 font-serif text-xl">{a.name}</span>
                      <span className="text-xs text-ink-soft">saved {a.n}×</span>
                    </li>
                  ))}
                </ol>
              </>
            )}
            <p className="mt-6 text-[11px] leading-relaxed text-ink-soft">Everything here was picked by us in OURS. It isn’t Spotify listening data.</p>
          </div>
        </div>
      </Slide>

      {m.moments.length > 0 && (
        <Slide bg="#2a1611">
          <div className="mx-auto w-full max-w-5xl">
            <Kicker>Musical moments</Kicker>
            <h2 data-reveal className="reveal h-display mt-3 text-5xl">Songs that remind us</h2>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2">
              {m.moments.slice(0, 8).map((x, i) => (
                <li key={i} data-reveal className="reveal flex items-center gap-4 bg-white/[.06] p-3">
                  <Artwork track={x} className="w-20 shrink-0" />
                  <div className="min-w-0">
                    <div className="hand text-2xl leading-tight">{x.memory}</div>
                    <div className="truncate text-sm text-white/65">
                      {x.title}
                      {x.artist ? ` · ${x.artist}` : ''}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </Slide>
      )}
    </>
  )
}
