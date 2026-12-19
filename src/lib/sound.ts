/**
 * Tiny interface-sound library, synthesised with the Web Audio API.
 * No files, no external libraries, nothing copyrighted.
 *
 * - Nothing plays until the person interacts (browsers require it anyway).
 * - One AudioContext is created lazily and reused; it is suspended again when
 *   idle so it never holds the phone's audio session.
 * - On iPhone (Safari 16.4+), the audio session is set to "ambient", so these
 *   sounds mix with Spotify or other music instead of pausing it.
 */

export type SoundName = 'click' | 'tap' | 'toggle' | 'add' | 'complete' | 'bingo' | 'remove' | 'chime'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let enabled = true
let volume = 0.22
let idleTimer: ReturnType<typeof setTimeout> | null = null
let lastSpecific = 0
let lastPlayed: Record<string, number> = {}

export function setSoundEnabled(on: boolean) {
  enabled = on
}
export function setSoundVolume(v: number) {
  volume = Math.max(0, Math.min(1, v))
  if (master && ctx) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.02)
}
export const soundState = () => ({ enabled, volume })

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const AC = window.AudioContext || (window as any).webkitAudioContext
  if (!AC) return null
  if (!ctx) {
    try {
      const nav = navigator as any
      if (nav.audioSession) nav.audioSession.type = 'ambient'
    } catch {}
    ctx = new AC({ latencyHint: 'interactive' })
    master = ctx.createGain()
    master.gain.value = volume
    master.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  if (idleTimer) clearTimeout(idleTimer)
  idleTimer = setTimeout(() => ctx?.state === 'running' && ctx.suspend().catch(() => {}), 8000)
  return ctx
}

// ----------------------------------------------------------------- building blocks
function tone(c: AudioContext, o: { f: number; to?: number; type?: OscillatorType; t: number; dur: number; gain: number; attack?: number; dest?: AudioNode }) {
  const osc = c.createOscillator()
  const g = c.createGain()
  osc.type = o.type ?? 'sine'
  osc.frequency.setValueAtTime(o.f, o.t)
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, o.t + o.dur * 0.6)
  const a = o.attack ?? 0.004
  g.gain.setValueAtTime(0.0001, o.t)
  g.gain.exponentialRampToValueAtTime(o.gain, o.t + a)
  g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur)
  osc.connect(g).connect(o.dest ?? master!)
  osc.start(o.t)
  osc.stop(o.t + o.dur + 0.02)
  osc.onended = () => {
    osc.disconnect()
    g.disconnect()
  }
}

let noiseBuf: AudioBuffer | null = null
function noise(c: AudioContext, o: { t: number; dur: number; gain: number; freq: number; q?: number }) {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, Math.floor(c.sampleRate * 0.12), c.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length)
  }
  const src = c.createBufferSource()
  src.buffer = noiseBuf
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = o.freq
  bp.Q.value = o.q ?? 1.2
  const g = c.createGain()
  g.gain.setValueAtTime(o.gain, o.t)
  g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur)
  src.connect(bp).connect(g).connect(master!)
  src.start(o.t)
  src.stop(o.t + o.dur + 0.02)
  src.onended = () => {
    src.disconnect()
    bp.disconnect()
    g.disconnect()
  }
}

/** Soft bell: a sine with a quiet octave partial, like a glass tap */
function bell(c: AudioContext, f: number, t: number, dur: number, gain: number) {
  tone(c, { f, t, dur, gain, attack: 0.006 })
  tone(c, { f: f * 2.01, t, dur: dur * 0.55, gain: gain * 0.28, attack: 0.004 })
}

// ----------------------------------------------------------------- the library
const SOUNDS: Record<SoundName, (c: AudioContext, t: number) => void> = {
  // soft mechanical key click
  click: (c, t) => {
    noise(c, { t, dur: 0.028, gain: 0.35, freq: 3200, q: 2.5 })
    tone(c, { f: 1800, to: 1200, t, dur: 0.03, gain: 0.08, type: 'triangle' })
  },
  // wooden tap for navigation / switching views
  tap: (c, t) => {
    tone(c, { f: 520, to: 360, t, dur: 0.07, gain: 0.22, type: 'sine' })
    noise(c, { t, dur: 0.02, gain: 0.12, freq: 1400, q: 1.5 })
  },
  // two-step tick for toggles
  toggle: (c, t) => {
    tone(c, { f: 880, t, dur: 0.045, gain: 0.12, type: 'triangle' })
    tone(c, { f: 1320, t: t + 0.05, dur: 0.05, gain: 0.1, type: 'triangle' })
  },
  // warm "placed" sound when something new is added
  add: (c, t) => {
    bell(c, 784, t, 0.18, 0.16) // G5
    bell(c, 1175, t + 0.07, 0.26, 0.13) // D6
  },
  // satisfying confirmation: rising major arpeggio
  complete: (c, t) => {
    bell(c, 659, t, 0.3, 0.16) // E5
    bell(c, 831, t + 0.07, 0.3, 0.15) // G#5
    bell(c, 988, t + 0.14, 0.5, 0.15) // B5
  },
  // special but subtle: four notes and a soft shimmer
  bingo: (c, t) => {
    ;[523, 659, 784, 1047].forEach((f, i) => bell(c, f, t + i * 0.085, 0.55, 0.15))
    for (let i = 0; i < 5; i++) tone(c, { f: 2093 + i * 220, t: t + 0.36 + i * 0.045, dur: 0.35, gain: 0.03 })
  },
  // gentle low "paper" thud for deletions
  remove: (c, t) => {
    tone(c, { f: 220, to: 140, t, dur: 0.12, gain: 0.2 })
    noise(c, { t, dur: 0.05, gain: 0.08, freq: 600, q: 0.8 })
  },
  // song chosen: a little music-box figure
  chime: (c, t) => {
    ;[1047, 1319, 1568, 2093].forEach((f, i) => bell(c, f, t + i * 0.11, 0.45, 0.11))
  },
}

const SPECIFIC = new Set<SoundName>(['add', 'complete', 'bingo', 'remove', 'chime'])

export function play(name: SoundName) {
  if (!enabled || volume <= 0) return
  const now = performance.now()
  // a specific sound "wins" over the generic click of the same button press
  if ((name === 'click' || name === 'tap' || name === 'toggle') && now - lastSpecific < 160) return
  if (now - (lastPlayed[name] ?? 0) < 70) return // no machine-gun repeats
  lastPlayed[name] = now
  if (SPECIFIC.has(name)) lastSpecific = now
  const c = audio()
  if (!c || !master) return
  try {
    SOUNDS[name](c, c.currentTime + 0.005)
  } catch {}
}

/**
 * One delegated listener gives buttons, chips, tabs and links a subtle sound,
 * so individual components don't need to know about audio. Elements can opt
 * out with data-sound="none" or choose a sound with data-sound="toggle" etc.
 */
export function installUiSounds() {
  const onClick = (e: MouseEvent) => {
    const el = (e.target as HTMLElement | null)?.closest?.('button, a[href], [role="tab"], input[type="checkbox"], label') as HTMLElement | null
    if (!el || (el as HTMLButtonElement).disabled) return
    const ds = el.dataset.sound as SoundName | 'none' | undefined
    if (ds === 'none') return
    if (ds) return play(ds)
    if (el.matches('input[type="checkbox"], [aria-pressed], [role="tab"], [role="switch"]')) return play('toggle')
    if (el.matches('a[href]')) return play('tap')
    if (el.matches('.btn-accent, .btn-primary, .btn-ghost, .btn')) return play('click')
    if (el.matches('.chip, .btn-icon')) return play('tap')
  }
  document.addEventListener('click', onClick)
  return () => document.removeEventListener('click', onClick)
}
