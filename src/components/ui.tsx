import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X, ImagePlus, Loader2 } from 'lucide-react'
import { useImageUrl } from '../store/imageUrls'
import { cx } from '../lib/utils'
import { ACCEPT } from '../lib/files'

// ------------------------------------------------------------------ Scroll lock
// Freezes the page behind sheets/viewers. Locks the root element (the page's
// real scroller) and counts nested locks so closing an inner overlay never
// unlocks the page while an outer one is still open.
let locks = 0
export function lockScroll() {
  if (locks++ === 0) document.documentElement.style.overflow = 'hidden'
  let released = false
  return () => {
    if (released) return
    released = true
    if (--locks === 0) document.documentElement.style.overflow = ''
  }
}

// ------------------------------------------------------------------ Sheet
// Bottom sheet on phones, side drawer / centred dialog on larger screens.
export function Sheet({
  open, onClose, title, children, theme, variant = 'drawer', footer, eyebrow,
}: {
  open: boolean
  onClose: () => void
  title?: ReactNode
  eyebrow?: ReactNode
  children: ReactNode
  theme?: string
  variant?: 'drawer' | 'dialog'
  footer?: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const unlock = lockScroll()
    return () => {
      document.removeEventListener('keydown', onKey)
      unlock()
    }
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div data-theme={theme} className="fixed inset-0 z-[60] text-ink">
      <div className="absolute inset-0 animate-fade bg-[#1d1a16]/45 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={cx(
          'absolute flex flex-col bg-paper shadow-lift',
          'inset-x-0 bottom-0 max-h-[92dvh] animate-sheet rounded-t-[14px]',
          variant === 'drawer'
            ? 'md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[540px] md:animate-drawer md:rounded-none'
            : 'md:inset-auto md:left-1/2 md:top-1/2 md:max-h-[86vh] md:w-[520px] md:-translate-x-1/2 md:-translate-y-1/2 md:animate-fade md:rounded-md',
        )}
      >
        <div className="paper-grain pointer-events-none absolute inset-0 rounded-[inherit]" />
        <div className="relative mx-auto mt-2 h-1 w-10 rounded-full bg-ink/15 md:hidden" />
        <header className="relative flex items-start gap-3 px-5 pb-2 pt-3 md:px-7 md:pt-6">
          <div className="min-w-0 flex-1">
            {eyebrow && <div className="eyebrow mb-1">{eyebrow}</div>}
            {title && <h2 className="h-display text-2xl leading-tight md:text-[28px]">{title}</h2>}
          </div>
          <button className="btn-icon -mr-2 -mt-1 shrink-0" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </header>
        <div className="relative flex-1 overflow-y-auto overscroll-contain px-5 pb-6 md:px-7">{children}</div>
        {footer && <div className="safe-bottom relative border-t border-line bg-paper/95 px-5 py-3 md:px-7">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

// ------------------------------------------------------------------ Confirm
type ConfirmOpts = { title: string; body?: string; confirm?: string; danger?: boolean }
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false)
export const useConfirm = () => useContext(ConfirmCtx)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const ask = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), [])
  const close = (v: boolean) => {
    state?.resolve(v)
    setState(null)
  }
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      {state &&
        createPortal(
          <div className="fixed inset-0 z-[90] flex items-end justify-center p-4 md:items-center">
            <div className="absolute inset-0 animate-fade bg-[#1d1a16]/50" onClick={() => close(false)} />
            <div role="alertdialog" data-theme="home" className="relative w-full max-w-sm animate-rise rounded-md bg-card p-6 text-ink shadow-lift">
              <h3 className="h-display text-xl">{state.title}</h3>
              {state.body && <p className="mt-2 text-sm text-ink-soft">{state.body}</p>}
              <div className="mt-6 flex justify-end gap-2">
                <button className="btn border border-line" onClick={() => close(false)}>
                  Cancel
                </button>
                <button autoFocus className={cx('btn', state.danger ? 'bg-[#8A1F3B] text-white' : 'bg-ink text-card')} onClick={() => close(true)}>
                  {state.confirm ?? 'Confirm'}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </ConfirmCtx.Provider>
  )
}

// ------------------------------------------------------------------ StoredImage
export function StoredImage({
  path, alt = '', className = '', ratio, fit = 'cover',
}: {
  path: string | null | undefined
  alt?: string
  className?: string
  ratio?: number // height / width
  fit?: 'cover' | 'contain'
}) {
  const url = useImageUrl(path)
  const [loaded, setLoaded] = useState(false)
  return (
    <div className={cx('relative overflow-hidden bg-soft', className)} style={ratio ? { aspectRatio: `1 / ${ratio}` } : undefined}>
      {url && (
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          className={cx('h-full w-full transition-opacity duration-500', fit === 'cover' ? 'object-cover' : 'object-contain', loaded ? 'opacity-100' : 'opacity-0')}
        />
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Upload button
export function UploadButton({
  onFiles, multiple = false, children, className = 'btn-ghost', busy, icon = true,
}: {
  onFiles: (files: File[]) => void | Promise<void>
  multiple?: boolean
  children?: ReactNode
  className?: string
  busy?: boolean
  icon?: boolean
}) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept={ACCEPT}
        multiple={multiple}
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (files.length) onFiles(files)
        }}
      />
      <button type="button" className={className} onClick={() => ref.current?.click()} disabled={busy}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : icon ? <ImagePlus size={16} /> : null}
        {children ?? 'Add photo'}
      </button>
    </>
  )
}

// ------------------------------------------------------------------ Autosaving fields
// Keeps a local draft while focused so realtime updates from the other person
// never overwrite text mid-typing. Saves after a short pause and on blur.
export function AutoText({
  value, onSave, multiline = false, placeholder, className = 'field', rows = 3, delay = 700, ariaLabel,
}: {
  value: string | null | undefined
  onSave: (v: string) => void
  multiline?: boolean
  placeholder?: string
  className?: string
  rows?: number
  delay?: number
  ariaLabel?: string
}) {
  const [draft, setDraft] = useState(value ?? '')
  const focused = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const last = useRef(value ?? '')
  useEffect(() => {
    if (!focused.current) {
      setDraft(value ?? '')
      last.current = value ?? ''
    }
  }, [value])
  const commit = (v: string) => {
    clearTimeout(timer.current)
    if (v !== last.current) {
      last.current = v
      onSave(v)
    }
  }
  const props = {
    value: draft,
    placeholder,
    'aria-label': ariaLabel ?? placeholder,
    className,
    onFocus: () => (focused.current = true),
    onBlur: () => {
      focused.current = false
      commit(draft)
    },
    onChange: (e: any) => {
      const v = e.target.value
      setDraft(v)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => commit(v), delay)
    },
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  return multiline ? <textarea rows={rows} {...props} /> : <input {...props} />
}

// ------------------------------------------------------------------ Progress
export function ProgressBar({ value, className = '', color = 'bg-accent', label }: { value: number; className?: string; color?: string; label?: string }) {
  return (
    <div className={cx('relative h-[6px] overflow-hidden rounded-full bg-ink/10', className)} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cx('absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out', color)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

export function ProgressRing({ value, size = 64, stroke = 5, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="currentColor" strokeOpacity=".12" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgb(var(--accent))" strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} className="transition-[stroke-dashoffset] duration-700" />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  )
}

// ------------------------------------------------------------------ Empty state
export function EmptyState({ art, title, body, action }: { art?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-14 text-center">
      {art && <div className="mb-5 text-accent">{art}</div>}
      <h3 className="h-display text-2xl">{title}</h3>
      {body && <p className="mt-2 text-sm leading-relaxed text-ink-soft">{body}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}

// ------------------------------------------------------------------ Confetti
export function fireConfetti(colors = ['#2648A0', '#8A1F3B', '#E3B23C', '#9BB08F', '#2F5A3C', '#F7F1E5']) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:100'
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = innerWidth * dpr
  canvas.height = innerHeight * dpr
  canvas.style.width = innerWidth + 'px'
  canvas.style.height = innerHeight + 'px'
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)
  const parts = Array.from({ length: 110 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 120,
    y: innerHeight * 0.45,
    vx: (Math.random() - 0.5) * 12,
    vy: -Math.random() * 13 - 4,
    w: 5 + Math.random() * 6,
    h: 8 + Math.random() * 8,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    c: colors[Math.floor(Math.random() * colors.length)],
  }))
  let frame = 0
  const tick = () => {
    frame++
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    for (const p of parts) {
      p.vy += 0.32
      p.vx *= 0.99
      p.x += p.vx
      p.y += p.vy
      p.r += p.vr
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.r)
      ctx.globalAlpha = Math.max(0, 1 - frame / 150)
      ctx.fillStyle = p.c
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)))
      ctx.restore()
    }
    if (frame < 150) requestAnimationFrame(tick)
    else canvas.remove()
  }
  requestAnimationFrame(tick)
}

// ------------------------------------------------------------------ Segmented toggle
export function Segmented<T extends string>({ value, onChange, options, className = '' }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div className={cx('inline-flex rounded-full border border-line bg-card p-1 shadow-paper', className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'flex min-h-[38px] items-center gap-1.5 rounded-full px-4 text-[13px] font-medium transition',
            value === o.value ? 'bg-ink text-card shadow-sm' : 'text-ink-soft hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ------------------------------------------------------------------ Page loader (subtle drawn 2027)
export function PageLoader({ label = 'Opening the journal…' }: { label?: string }) {
  return (
    <div className="flex min-h-[70dvh] flex-col items-center justify-center gap-4 text-ink">
      <svg viewBox="0 0 200 80" width="180" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <text x="100" y="62" textAnchor="middle" fontFamily="Fraunces, serif" fontSize="64" strokeDasharray="400" className="animate-draw" fill="none">
          2027
        </text>
      </svg>
      <p className="hand text-2xl text-ink-soft">{label}</p>
    </div>
  )
}

export function Avatar({ name, theme, size = 28 }: { name: string; theme?: string | null; size?: number }) {
  return (
    <span
      className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-serif text-white', theme === 'green' ? 'bg-[#2F5A3C]' : theme === 'blue' ? 'bg-[#14254A]' : 'bg-[#6E665C]')}
      style={{ width: size, height: size, fontSize: size * 0.45 }}
      aria-hidden
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}
