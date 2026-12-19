import { Volume2, VolumeX } from 'lucide-react'
import { usePrefs } from '../store/prefs'
import { cx } from '../lib/utils'

/** Sun ↔ moon switch: a little sky that turns to night. */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const { appearance, setAppearance } = usePrefs()
  const dark = appearance === 'dark'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
      onClick={() => setAppearance(dark ? 'light' : 'dark')}
      className={cx('relative h-8 w-[58px] shrink-0 overflow-hidden rounded-full border transition-colors duration-500', dark ? 'border-[#3a4568] bg-[#141c33]' : 'border-[#e5d9bf] bg-[#f6e9c8]', className)}
    >
      {/* stars */}
      <span className={cx('absolute left-2 top-1.5 h-[3px] w-[3px] rounded-full bg-white transition-opacity duration-500', dark ? 'opacity-90' : 'opacity-0')} />
      <span className={cx('absolute left-4 top-4 h-[2px] w-[2px] rounded-full bg-white transition-opacity delay-100 duration-500', dark ? 'opacity-70' : 'opacity-0')} />
      <span className={cx('absolute left-6 top-2 h-[2px] w-[2px] rounded-full bg-white transition-opacity delay-200 duration-500', dark ? 'opacity-60' : 'opacity-0')} />
      {/* sun / moon knob */}
      <span className={cx('absolute top-[3px] flex h-6 w-6 items-center justify-center rounded-full transition-all duration-500 ease-[cubic-bezier(.3,1.3,.5,1)]', dark ? 'left-[29px] bg-[#e9e4d6]' : 'left-[3px] bg-[#f2b63c] shadow-[0_0_10px_rgba(242,182,60,.7)]')}>
        <span className={cx('absolute right-[3px] top-[4px] h-[17px] w-[17px] rounded-full bg-[#141c33] transition-all duration-500', dark ? 'scale-100 opacity-100' : 'translate-x-3 scale-50 opacity-0')} />
      </span>
    </button>
  )
}

export function SoundToggle({ className = '' }: { className?: string }) {
  const { soundOn, setSoundOn } = usePrefs()
  return (
    <button
      type="button"
      data-sound="none"
      aria-pressed={!soundOn}
      aria-label={soundOn ? 'Mute interface sounds' : 'Turn interface sounds on'}
      title={soundOn ? 'Sounds on' : 'Sounds off'}
      onClick={() => setSoundOn(!soundOn)}
      className={cx('btn-icon h-9 w-9', !soundOn && 'text-ink-soft/60', className)}
    >
      {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
    </button>
  )
}
