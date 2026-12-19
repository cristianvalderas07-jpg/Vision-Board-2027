import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X, ArrowUpRight } from 'lucide-react'
import { useImageUrl } from '../store/imageUrls'
import { cx } from '../lib/utils'

export interface LightboxImage {
  path: string
  caption?: string | null
  note?: string | null
  title?: string | null
  goalId?: string
}

/** Fullscreen photo viewer: swipe / arrow keys / buttons. Opens on top of the current page. */
export function Lightbox({ images, index, onClose, onOpenGoal }: { images: LightboxImage[]; index: number | null; onClose: () => void; onOpenGoal?: (goalId: string) => void }) {
  const [i, setI] = useState(index ?? 0)
  const touch = useRef<{ x: number; y: number; t: number } | null>(null)
  useEffect(() => {
    if (index !== null) setI(index)
  }, [index])
  const open = index !== null && images.length > 0
  const n = images.length
  const go = (d: number) => setI((x) => (x + d + n) % n)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  })

  if (!open) return null
  const cur = images[Math.min(i, n - 1)]
  return createPortal(
    <div
      className="fixed inset-0 z-[85] flex animate-fade flex-col bg-[#15130f]/95 text-cream"
      role="dialog"
      aria-modal="true"
      aria-label="Photo viewer"
      onTouchStart={(e) => {
        if (e.touches.length === 1) touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() }
      }}
      onTouchEnd={(e) => {
        const s = touch.current
        touch.current = null
        if (!s || n < 2) return
        const dx = e.changedTouches[0].clientX - s.x
        const dy = e.changedTouches[0].clientY - s.y
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4 && Date.now() - s.t < 700) go(dx < 0 ? 1 : -1)
        else if (dy > 110 && Math.abs(dy) > Math.abs(dx) * 1.5) onClose()
      }}
    >
      <div className="flex items-center gap-2 px-3 pt-[max(10px,env(safe-area-inset-top))]">
        <span className="pl-2 text-xs tabular-nums text-cream/60">{n > 1 ? `${i + 1} / ${n}` : ''}</span>
        <div className="flex-1" />
        {cur.goalId && onOpenGoal && (
          <button
            className="flex min-h-[44px] items-center gap-1.5 rounded-full border border-cream/25 px-4 text-sm hover:bg-cream/10"
            onClick={() => {
              onClose()
              onOpenGoal(cur.goalId!)
            }}
          >
            Open goal <ArrowUpRight size={15} />
          </button>
        )}
        <button className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-cream/10" onClick={onClose} aria-label="Close viewer">
          <X size={22} />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 py-3 sm:px-16" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <Photo key={cur.path} path={cur.path} alt={cur.caption ?? cur.title ?? ''} />
        {n > 1 && (
          <>
            <button className="absolute left-2 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-cream/10 hover:bg-cream/20 sm:flex" onClick={() => go(-1)} aria-label="Previous photo">
              <ChevronLeft size={24} />
            </button>
            <button className="absolute right-2 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-cream/10 hover:bg-cream/20 sm:flex" onClick={() => go(1)} aria-label="Next photo">
              <ChevronRight size={24} />
            </button>
          </>
        )}
      </div>
      <div className="mx-auto w-full max-w-2xl px-5 pb-[max(18px,env(safe-area-inset-bottom))] text-center">
        {cur.title && <div className="text-[11px] uppercase tracking-[0.22em] text-cream/55">{cur.title}</div>}
        {cur.caption && <div className="hand mt-1 text-[28px] leading-tight">{cur.caption}</div>}
        {cur.note && <p className="mt-1 text-sm text-cream/70">{cur.note}</p>}
        {n > 1 && (
          <div className="mt-3 flex justify-center gap-1.5 sm:hidden">
            {images.slice(0, 12).map((_, k) => (
              <span key={k} className={cx('h-1.5 rounded-full transition-all', k === i ? 'w-4 bg-cream' : 'w-1.5 bg-cream/30')} />
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

function Photo({ path, alt }: { path: string; alt: string }) {
  const url = useImageUrl(path)
  return url ? (
    <img src={url} alt={alt} className="max-h-full max-w-full animate-fade select-none object-contain shadow-2xl" style={{ touchAction: 'pinch-zoom' }} draggable={false} />
  ) : (
    <div className="h-10 w-10 animate-pulse rounded-full bg-cream/20" />
  )
}
