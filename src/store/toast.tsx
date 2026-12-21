import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { Undo2, X } from 'lucide-react'

interface Toast {
  id: number
  message: string
  undo?: () => void
  /** a single extra button, e.g. “Mark dream as lived” */
  action?: { label: string; run: () => void }
  tone?: 'default' | 'error' | 'badge'
}
interface ToastApi {
  show: (message: string, opts?: { undo?: () => void; action?: Toast['action']; tone?: Toast['tone']; ms?: number }) => void
}
const Ctx = createContext<ToastApi>({ show: () => {} })
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const seq = useRef(0)
  const dismiss = (id: number) => setToasts((t) => t.filter((x) => x.id !== id))
  const show = useCallback<ToastApi['show']>((message, opts = {}) => {
    const id = ++seq.current
    setToasts((t) => [...t.slice(-2), { id, message, undo: opts.undo, action: opts.action, tone: opts.tone }])
    setTimeout(() => dismiss(id), opts.ms ?? (opts.undo || opts.action ? 8000 : 3500))
  }, [])
  return (
    <Ctx.Provider value={{ show }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[80] flex flex-col items-center gap-2 px-4 md:bottom-6">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex max-w-md animate-rise items-center gap-3 rounded-md px-4 py-3 text-sm shadow-lift ${
              t.tone === 'error' ? 'bg-[#8A1F3B] text-cream' : t.tone === 'badge' ? 'bg-[#2A2622] text-cream' : 'bg-[#2A2622] text-cream'
            }`}
          >
            <span className="flex-1">{t.message}</span>
            {t.undo && (
              <button
                className="flex items-center gap-1 font-medium text-sunflower underline-offset-2 hover:underline"
                onClick={() => {
                  t.undo!()
                  dismiss(t.id)
                }}
              >
                <Undo2 size={15} /> Undo
              </button>
            )}
            {t.action && (
              <button
                className="font-medium text-sunflower underline-offset-2 hover:underline"
                onClick={() => {
                  t.action!.run()
                  dismiss(t.id)
                }}
              >
                {t.action.label}
              </button>
            )}
            <button aria-label="Dismiss" className="opacity-60 hover:opacity-100" onClick={() => dismiss(t.id)}>
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
