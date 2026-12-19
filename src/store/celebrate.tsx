import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { BadgeArt } from '../components/BadgeArt'
import { fireConfetti } from '../components/ui'
import type { BadgeDef } from '../lib/achievements'
import { play } from '../lib/sound'

interface Celebration {
  eyebrow: string
  title: string
  message: string
  art?: BadgeDef['art']
  theme?: string
}
const Ctx = createContext<(c: Celebration) => void>(() => {})
export const useCelebrate = () => useContext(Ctx)

export function CelebrationProvider({ children }: { children: ReactNode }) {
  const [c, setC] = useState<Celebration | null>(null)
  const show = useCallback((x: Celebration) => {
    setC(x)
    play('bingo')
    fireConfetti()
  }, [])
  return (
    <Ctx.Provider value={show}>
      {children}
      {c &&
        createPortal(
          <div data-theme={c.theme ?? 'home'} className="fixed inset-0 z-[95] flex items-center justify-center p-6" onClick={() => setC(null)}>
            <div className="absolute inset-0 animate-fade bg-[#1d1a16]/40" />
            <div className="relative w-full max-w-xs animate-rise bg-card p-7 text-center text-ink shadow-lift" onClick={(e) => e.stopPropagation()}>
              <div className="paper-grain pointer-events-none absolute inset-0" />
              {c.art && (
                <div className="mx-auto -mt-16 mb-2 w-fit animate-stamp">
                  <BadgeArt art={c.art} unlocked size={104} />
                </div>
              )}
              <div className="eyebrow text-accent">{c.eyebrow}</div>
              <h3 className="h-display mt-2 text-3xl leading-tight">{c.title}</h3>
              <p className="mt-2 text-sm text-ink-soft">{c.message}</p>
              <button className="btn-primary mt-6 w-full" onClick={() => setC(null)}>
                Lovely
              </button>
            </div>
          </div>,
          document.body,
        )}
    </Ctx.Provider>
  )
}
