import { useState } from 'react'
import { useEffect, useState as useStateR, lazy, Suspense } from 'react'
import { Plus, Trash2, LogOut, Share, SquarePlus, RotateCcw, Sun, Moon, Volume2, VolumeX, Loader2, ExternalLink } from 'lucide-react'
import { usePrefs } from '../store/prefs'
import { play, type SoundName } from '../lib/sound'
import { SpotifyGlyph } from '../components/music/Music'
import { spotifyConfigured, startSpotifyConnect, spotifyFn, SPOTIFY_CLIENT_ID } from '../lib/spotify'
import { useLocation } from 'react-router-dom'
import { useData } from '../store/data'
import { useToast } from '../store/toast'
import { PageHeader } from '../components/PageHeader'
import { AutoText, useConfirm } from '../components/ui'
import { backend, isDemo, resetDemo } from '../lib/backend'
import type { Theme } from '../lib/types'
import { cx } from '../lib/utils'

// Loaded only when Settings opens, so the backup code (and its ZIP library)
// never slows down the rest of the app.
const BackupSettings = lazy(() => import('../components/settings/BackupSettings'))

export default function SettingsPage() {
  const { me, update, live, boardLabel } = useData()
  const toast = useToast()
  const [pw, setPw] = useState('')
  const [tab, setTab] = useState<Theme>('shared')
  return (
    <div data-theme="home" className="relative min-h-[100dvh]">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <PageHeader eyebrow="Make it yours" title="Settings" />
      <div className="relative mx-auto max-w-3xl space-y-6 px-5 md:px-8">
        <Appearance />
        <Sounds />
        <SpotifySection />
        <Suspense fallback={null}>
          <BackupSettings />
        </Suspense>

        <Section title="Account">
          <label className="label">Your name</label>
          {me && <AutoText value={me.display_name} onSave={(v) => v.trim() && update('profiles', me.id, { display_name: v.trim() })} />}
          <p className="mt-2 text-xs text-ink-soft">
            Signed in as {me?.email} · <span className={live ? 'text-[#4E8A4A]' : ''}>{live ? 'live sync on' : 'reconnecting…'}</span>
          </p>
          {!isDemo && (
            <form
              className="mt-4 flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault()
                if (pw.length < 8) return toast.show('Use at least 8 characters', { tone: 'error' })
                try {
                  await backend.updatePassword(pw)
                  setPw('')
                  toast.show('Password updated')
                } catch (err: any) {
                  toast.show(err?.message ?? 'Could not update password', { tone: 'error' })
                }
              }}
            >
              <input type="password" autoComplete="new-password" className="field" placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} />
              <button className="btn-ghost shrink-0">Change</button>
            </form>
          )}
        </Section>

        <Section title="Categories">
          <div className="mb-4 flex flex-wrap gap-1.5">
            {(['blue', 'green', 'shared'] as Theme[]).map((t) => (
              <button key={t} className={cx('chip', tab === t && 'chip-on')} onClick={() => setTab(t)}>
                {boardLabel(t)}
              </button>
            ))}
          </div>
          <Categories theme={tab} />
        </Section>

        <Section title="Add to your iPhone home screen">
          <ol className="space-y-2 text-sm text-ink-soft">
            <li className="flex items-center gap-2">
              <b className="text-ink">1.</b> Open this site in Safari
            </li>
            <li className="flex items-center gap-2">
              <b className="text-ink">2.</b> Tap <Share size={16} className="text-ink" /> Share
            </li>
            <li className="flex items-center gap-2">
              <b className="text-ink">3.</b> Choose <SquarePlus size={16} className="text-ink" /> Add to Home Screen
            </li>
          </ol>
          <p className="mt-2 text-xs text-ink-soft">It opens full-screen like an app, with its own icon.</p>
        </Section>

        <Section title="Session">
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost" onClick={() => backend.signOut()}>
              <LogOut size={16} /> Sign out
            </button>
            {isDemo && (
              <button
                className="btn-ghost"
                onClick={() => {
                  resetDemo()
                  location.reload()
                }}
              >
                <RotateCcw size={16} /> Reset demo data
              </button>
            )}
          </div>
        </Section>
      </div>
    </div>
  )
}

function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="card-paper scroll-mt-24 rounded-sm p-5 md:p-7">
      <h2 className="h-display mb-4 text-2xl">{title}</h2>
      {children}
    </section>
  )
}

function Categories({ theme }: { theme: Theme }) {
  const { db, board, insert, update, removeWithUndo } = useData()
  const confirm = useConfirm()
  const [name, setName] = useState('')
  const b = board(theme)
  if (!b) return null
  const cats = db.categories.filter((c) => c.board_id === b.id).sort((a, c) => a.position - c.position)
  return (
    <div>
      <ul className="space-y-1.5">
        {cats.map((c) => {
          const used = db.objectives.filter((o) => o.category_id === c.id).length
          return (
            <li key={c.id} className="flex items-center gap-2">
              <AutoText value={c.name} onSave={(v) => v.trim() && update('categories', c.id, { name: v.trim() })} className="field py-2" ariaLabel="Category name" />
              <span className="w-14 shrink-0 text-right text-xs text-ink-soft">{used} goal{used === 1 ? '' : 's'}</span>
              <button
                className="btn-icon shrink-0 hover:text-burgundy"
                aria-label={`Delete ${c.name}`}
                onClick={async () =>
                  (await confirm({ title: `Delete “${c.name}”?`, body: used ? `${used} goal${used === 1 ? '' : 's'} will keep existing without a category.` : undefined, confirm: 'Delete', danger: true })) &&
                  removeWithUndo('categories', c, { label: 'Category' })
                }
              >
                <Trash2 size={16} />
              </button>
            </li>
          )
        })}
      </ul>
      <form
        className="mt-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault()
          const n = name.trim()
          if (!n || cats.some((c) => c.name.toLowerCase() === n.toLowerCase())) return
          await insert('categories', { board_id: b.id, name: n, position: (cats.at(-1)?.position ?? 0) + 1 })
          setName('')
        }}
      >
        <input className="field" placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn-primary shrink-0" aria-label="Add category">
          <Plus size={16} />
        </button>
      </form>
    </div>
  )
}

// ------------------------------------------------------------------ appearance
function Appearance() {
  const { appearance, setAppearance } = usePrefs()
  const opts = [
    { v: 'light' as const, l: 'Light', d: 'Cream paper, daylight', icon: Sun, swatch: ['#F6F0E4', '#FFFCF5', '#26231F'] },
    { v: 'dark' as const, l: 'Dark', d: 'A night-time scrapbook', icon: Moon, swatch: ['#171513', '#211E1B', '#ECE4D5'] },
  ]
  return (
    <Section title="Appearance">
      <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Appearance">
        {opts.map((o) => (
          <button key={o.v} role="radio" aria-checked={appearance === o.v} onClick={() => setAppearance(o.v)} className={cx('rounded-sm border p-3 text-left transition', appearance === o.v ? 'border-accent ring-2 ring-accent/30' : 'border-line hover:border-ink/30')}>
            <div className="mb-3 flex h-16 overflow-hidden rounded-sm border border-line/60">
              {o.swatch.map((c, i) => (
                <span key={i} className="flex-1" style={{ background: c }} />
              ))}
            </div>
            <div className="flex items-center gap-2 font-medium">
              <o.icon size={16} /> {o.l}
            </div>
            <div className="text-xs text-ink-soft">{o.d}</div>
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-ink-soft">Saved to your profile, so it follows you to every device — and Paige and Cristian can each choose their own.</p>
    </Section>
  )
}

// ------------------------------------------------------------------ sounds
function Sounds() {
  const { soundOn, setSoundOn, volume, setVolume } = usePrefs()
  const samples: { n: SoundName; l: string }[] = [
    { n: 'click', l: 'Button' },
    { n: 'tap', l: 'Navigate' },
    { n: 'add', l: 'Added' },
    { n: 'complete', l: 'Goal done' },
    { n: 'bingo', l: 'Bingo' },
    { n: 'chime', l: 'Song chosen' },
  ]
  return (
    <Section title="Interface sounds">
      <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm">
          {soundOn ? <Volume2 size={17} /> : <VolumeX size={17} />} Soft sounds when you tap, add and complete things
        </span>
        <button type="button" role="switch" aria-checked={soundOn} data-sound="none" onClick={() => setSoundOn(!soundOn)} className={cx('relative h-7 w-12 shrink-0 rounded-full transition', soundOn ? 'bg-accent' : 'bg-ink/20')}>
          <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all', soundOn ? 'left-6' : 'left-1')} />
        </button>
      </label>
      <div className={cx('mt-3 transition', !soundOn && 'pointer-events-none opacity-40')}>
        <label className="label" htmlFor="vol">
          Volume · {Math.round(volume * 100)}%
        </label>
        <input id="vol" type="range" min={0} max={1} step={0.01} value={volume} onChange={(e) => setVolume(Number(e.target.value))} onPointerUp={() => play('add')} onKeyUp={() => play('click')} className="w-full accent-[rgb(var(--accent))]" />
        <div className="mt-3 flex flex-wrap gap-1.5">
          {samples.map((s) => (
            <button key={s.n} type="button" data-sound="none" className="chip" onClick={() => play(s.n)}>
              ▶ {s.l}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-3 text-xs text-ink-soft">Made in the browser (no audio files). They never play on their own, and on iPhone they mix with Spotify instead of pausing it.</p>
    </Section>
  )
}

// ------------------------------------------------------------------ spotify
function SpotifySection() {
  const { me, reload } = useData()
  const toast = useToast()
  const loc = useLocation()
  const [busy, setBusy] = useStateR(false)
  useEffect(() => {
    if (loc.hash === '#spotify') document.getElementById('spotify')?.scrollIntoView({ behavior: 'smooth' })
  }, [loc.hash])
  const hasColumns = !!me && 'spotify_name' in (me as any)
  return (
    <Section title="Spotify" id="spotify">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 text-[#1ed760]">
          <SpotifyGlyph size={26} />
        </span>
        <div className="flex-1 text-sm">
          {isDemo ? (
            <p className="text-ink-soft">Not available in demo mode. Pasting Spotify links still works.</p>
          ) : !spotifyConfigured ? (
            <p className="text-ink-soft">
              Spotify search isn’t set up yet (it needs a free Spotify developer app — see the README). Everything in Our Soundtrack still works by pasting Spotify links or typing songs in.
            </p>
          ) : !hasColumns ? (
            <p className="text-ink-soft">Run migration 006 in Supabase first, then reload.</p>
          ) : me?.spotify_name ? (
            <>
              <p>
                Connected as <b>{me.spotify_name}</b>
              </p>
              <p className="mt-1 text-xs text-ink-soft">You can search Spotify and save collections as private playlists in this account. Spotify asks you to reconnect every 6 months.</p>
            </>
          ) : (
            <p className="text-ink-soft">Connect your own account to search Spotify and save our collections as real playlists. Each of you connects separately.</p>
          )}
        </div>
      </div>
      {spotifyConfigured && hasColumns && (
        <div className="mt-4 flex flex-wrap gap-2">
          {me?.spotify_name ? (
            <button
              className="btn-ghost"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await spotifyFn('disconnect')
                  await reload()
                  toast.show('Spotify disconnected')
                } catch (e: any) {
                  toast.show(e.message, { tone: 'error' })
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy && <Loader2 size={15} className="animate-spin" />} Disconnect
            </button>
          ) : (
            <button className="btn bg-[#1ed760] font-semibold text-[#0b2614] hover:brightness-105" onClick={startSpotifyConnect}>
              <SpotifyGlyph /> Connect Spotify
            </button>
          )}
          <a className="btn-ghost" href="https://www.spotify.com/account/apps/" target="_blank" rel="noopener noreferrer">
            Manage app access <ExternalLink size={13} />
          </a>
        </div>
      )}
      {spotifyConfigured && <p className="mt-3 text-[11px] text-ink-soft">Permission asked: create & edit private playlists. Your Spotify password and tokens never reach this page — they stay on the server. App ID {SPOTIFY_CLIENT_ID?.slice(0, 6)}…</p>}
    </Section>
  )
}
