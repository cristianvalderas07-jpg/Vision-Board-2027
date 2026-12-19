import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useData } from './data'
import { installUiSounds, setSoundEnabled, setSoundVolume, play } from '../lib/sound'

export type Appearance = 'light' | 'dark'
interface Prefs {
  appearance: Appearance
  soundOn: boolean
  volume: number
  setAppearance: (a: Appearance) => void
  setSoundOn: (on: boolean) => void
  setVolume: (v: number) => void
}
const Ctx = createContext<Prefs>(null as unknown as Prefs)
export const usePrefs = () => useContext(Ctx)

const LAST_KEY = 'vb27-appearance' // read by the inline script in index.html (no flash on load)
const userKey = (id: string) => `vb27-prefs-${id}`
const DEFAULT_VOLUME = 0.22

function readLocal(id?: string | null) {
  try {
    if (id) return JSON.parse(localStorage.getItem(userKey(id)) ?? 'null') as Partial<{ appearance: Appearance; soundOn: boolean; volume: number }> | null
  } catch {}
  return null
}
function writeLocal(id: string | null | undefined, p: { appearance: Appearance; soundOn: boolean; volume: number }) {
  try {
    localStorage.setItem(LAST_KEY, p.appearance)
    if (id) localStorage.setItem(userKey(id), JSON.stringify(p))
  } catch {}
}

export function applyAppearance(a: Appearance, animate = false) {
  const root = document.documentElement
  if (animate) {
    root.classList.add('theme-anim')
    setTimeout(() => root.classList.remove('theme-anim'), 450)
  }
  root.classList.toggle('dark', a === 'dark')
  root.style.background = ''
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', a === 'dark' ? '#171513' : '#F6F0E4')
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const { me, update } = useData()
  const [appearance, setA] = useState<Appearance>(() => (document.documentElement.classList.contains('dark') ? 'dark' : 'light'))
  const [soundOn, setS] = useState(true)
  const [volume, setV] = useState(DEFAULT_VOLUME)
  const loadedFor = useRef<string | null>(null)

  useEffect(() => installUiSounds(), [])
  useEffect(() => setSoundEnabled(soundOn), [soundOn])
  useEffect(() => setSoundVolume(volume), [volume])

  // When a person signs in: their profile wins, then this device's memory of them,
  // then the system preference (already applied before load by index.html).
  const meAny = me as any
  useEffect(() => {
    if (!me) return
    const local = readLocal(me.id)
    const fromProfile = {
      appearance: meAny.appearance as Appearance | null | undefined,
      soundOn: meAny.sound_enabled as boolean | null | undefined,
      volume: meAny.sound_volume as number | null | undefined,
    }
    const system: Appearance = window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    const a = fromProfile.appearance ?? local?.appearance ?? system
    const s = fromProfile.soundOn ?? local?.soundOn ?? true
    const v = fromProfile.volume ?? local?.volume ?? DEFAULT_VOLUME
    if (a !== appearance) applyAppearance(a, loadedFor.current === me.id)
    setA(a)
    setS(s)
    setV(v)
    writeLocal(me.id, { appearance: a, soundOn: s, volume: v })
    loadedFor.current = me.id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.id, meAny?.appearance, meAny?.sound_enabled, meAny?.sound_volume])

  // Profile columns exist only once migration 006 has run; otherwise keep it local.
  const persist = useCallback(
    (patch: Record<string, any>, next: { appearance: Appearance; soundOn: boolean; volume: number }) => {
      writeLocal(me?.id, next)
      if (me && 'appearance' in (me as any)) update('profiles', me.id, patch as any)
    },
    [me, update],
  )

  const setAppearance = useCallback(
    (a: Appearance) => {
      applyAppearance(a, true)
      setA(a)
      persist({ appearance: a }, { appearance: a, soundOn, volume })
    },
    [persist, soundOn, volume],
  )
  const setSoundOn = useCallback(
    (on: boolean) => {
      setS(on)
      setSoundEnabled(on)
      if (on) play('toggle')
      persist({ sound_enabled: on }, { appearance, soundOn: on, volume })
    },
    [persist, appearance, volume],
  )
  const volTimer = useRef<ReturnType<typeof setTimeout>>()
  const setVolume = useCallback(
    (v: number) => {
      setV(v)
      setSoundVolume(v)
      clearTimeout(volTimer.current)
      volTimer.current = setTimeout(() => persist({ sound_volume: v }, { appearance, soundOn, volume: v }), 500)
    },
    [persist, appearance, soundOn],
  )

  return <Ctx.Provider value={{ appearance, soundOn, volume, setAppearance, setSoundOn, setVolume }}>{children}</Ctx.Provider>
}
