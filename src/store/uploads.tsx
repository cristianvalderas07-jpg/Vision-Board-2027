import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, X, RotateCw, Loader2, AlertCircle, ImageUp } from 'lucide-react'
import { useData } from './data'
import { useToast } from './toast'
import { backend } from '../lib/backend'
import { checkImages, rejectionMessage, canPreview, dragHasFiles } from '../lib/files'
import { cx } from '../lib/utils'

/**
 * One upload system for the whole app — used by the "Add photo" buttons and by
 * drag & drop alike.
 *
 *   run(files, { folder, commit })
 *     1. checks the files (images only, size, no duplicates)
 *     2. for each file in order: optimise + upload to Supabase Storage (existing upload())
 *     3. then `commit` saves the database reference (insert row / set path / replace)
 *
 * A file is only referenced in the database after it has uploaded successfully,
 * so failed uploads never leave broken images. If saving the reference fails —
 * or the upload is cancelled — the stored file is removed again.
 */

export interface Uploaded {
  path: string
  width: number
  height: number
}
export interface RunOptions {
  folder: string
  commit: (up: Uploaded, file: File, index: number) => Promise<unknown> | unknown
  /** short label shown in the progress tray, e.g. "Memory Wall" */
  label?: string
}
type Status = 'queued' | 'uploading' | 'done' | 'failed' | 'cancelled'
interface Item {
  id: string
  name: string
  label?: string
  preview: string | null
  status: Status
  error?: string
  file: File
  opts: RunOptions
  index: number
}

interface UploadsApi {
  run: (files: File[], opts: RunOptions) => Promise<{ ok: number; failed: number }>
  /** validate files and toast about rejected ones; returns the usable images */
  accept: (files: File[]) => File[]
}
const Ctx = createContext<UploadsApi>(null as unknown as UploadsApi)
export const useUploads = () => useContext(Ctx)

const recentlyStarted = new Map<string, number>() // de-duplicate repeated drop events

export function UploadProvider({ children }: { children: ReactNode }) {
  const { upload } = useData()
  const toast = useToast()
  const [items, setItems] = useState<Item[]>([])
  const cancelled = useRef(new Set<string>())
  const set = (id: string, patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)))

  const accept = useCallback(
    (files: File[]) => {
      const { ok, rejected } = checkImages(files)
      if (rejected.length) toast.show(rejectionMessage(rejected), { tone: 'error', ms: 6000 })
      return ok
    },
    [toast],
  )

  const process = useCallback(
    async (it: Item): Promise<boolean> => {
      if (cancelled.current.has(it.id)) return false
      set(it.id, { status: 'uploading', error: undefined })
      let up: Uploaded | null = null
      try {
        up = await upload(it.file, it.opts.folder)
        if (cancelled.current.has(it.id)) {
          backend.removeImages([up.path]).catch(() => {})
          return false
        }
        await it.opts.commit(up, it.file, it.index)
        set(it.id, { status: 'done' })
        setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== it.id)), 2600)
        return true
      } catch (e: any) {
        if (up) backend.removeImages([up.path]).catch(() => {}) // nothing in the database points at it
        set(it.id, { status: 'failed', error: e?.message ?? 'Upload failed' })
        return false
      }
    },
    [upload],
  )

  const run = useCallback<UploadsApi['run']>(
    async (files, opts) => {
      const now = Date.now()
      const fresh = accept(files).filter((f) => {
        const key = `${opts.folder}|${f.name}|${f.size}|${f.lastModified}`
        const last = recentlyStarted.get(key)
        recentlyStarted.set(key, now)
        return !last || now - last > 2000
      })
      if (!fresh.length) return { ok: 0, failed: 0 }
      const batch: Item[] = fresh.map((file, index) => ({
        id: crypto.randomUUID(),
        name: file.name,
        label: opts.label,
        preview: canPreview(file) ? URL.createObjectURL(file) : null,
        status: 'queued',
        file,
        opts,
        index,
      }))
      setItems((xs) => [...xs, ...batch])
      let ok = 0
      let failed = 0
      for (const it of batch) {
        // sequential → keeps the order the photos were chosen/dropped in
        const r = await process(it)
        if (r) ok++
        else if (!cancelled.current.has(it.id)) failed++
      }
      if (failed) toast.show(`${failed} image${failed > 1 ? 's' : ''} couldn’t be uploaded — tap Retry in the upload list.`, { tone: 'error' })
      return { ok, failed }
    },
    [accept, process, toast],
  )

  const cancel = (it: Item) => {
    cancelled.current.add(it.id)
    set(it.id, { status: 'cancelled' })
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== it.id)), 1500)
  }
  const retry = (it: Item) => {
    cancelled.current.delete(it.id)
    process(it)
  }
  const dismiss = (it: Item) => setItems((xs) => xs.filter((x) => x.id !== it.id))

  // free preview URLs when items leave the tray
  const previews = useRef(new Map<string, string>())
  useEffect(() => {
    const live = new Set(items.map((i) => i.id))
    for (const it of items) if (it.preview) previews.current.set(it.id, it.preview)
    for (const [id, url] of previews.current)
      if (!live.has(id)) {
        URL.revokeObjectURL(url)
        previews.current.delete(id)
      }
  }, [items])

  // ---- Safety net: a file dropped anywhere that isn't an upload area must not
  // make the browser navigate away to the image.
  useEffect(() => {
    let lastWarn = 0
    const isZone = (e: DragEvent) => (e as any).__vbDropZone === true
    const onOver = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer) || isZone(e)) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
    }
    const onDrop = (e: DragEvent) => {
      window.dispatchEvent(new Event('vb-drag-reset'))
      if (!dragHasFiles(e.dataTransfer) || isZone(e)) return
      e.preventDefault()
      if (Date.now() - lastWarn > 3000) {
        lastWarn = Date.now()
        toast.show('Drop images onto a photo area — it lights up with a dashed border when you’re over one.')
      }
    }
    const onLeave = (e: DragEvent) => {
      if (!e.relatedTarget) window.dispatchEvent(new Event('vb-drag-reset'))
    }
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragend', onLeave)
    return () => {
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragend', onLeave)
    }
  }, [toast])

  return (
    <Ctx.Provider value={{ run, accept }}>
      {children}
      {items.length > 0 &&
        createPortal(
          <div className="fixed bottom-[calc(80px+env(safe-area-inset-bottom))] left-3 right-3 z-[75] mx-auto max-w-sm md:bottom-5 md:left-5 md:right-auto md:mx-0 md:w-80" role="status" aria-live="polite" aria-label="Uploads">
            <div className="max-h-[50vh] overflow-y-auto rounded-md border border-line bg-card/95 p-2 text-ink shadow-lift backdrop-blur-md" data-theme="home">
              <div className="flex items-center gap-1.5 px-1.5 pb-1.5 pt-0.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-soft">
                <ImageUp size={13} /> Uploading {items.filter((i) => i.status === 'queued' || i.status === 'uploading').length || ''}
              </div>
              <ul className="space-y-1">
                {items.map((it) => (
                  <li key={it.id} className="flex animate-rise items-center gap-2.5 rounded-sm px-1.5 py-1">
                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-[3px] bg-soft">
                      {it.preview ? <img src={it.preview} alt="" className="h-full w-full object-cover" /> : <ImageUp size={16} className="absolute inset-0 m-auto text-ink-soft" />}
                      {it.status === 'done' && (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/35 text-white">
                          <Check size={18} strokeWidth={3} />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium">{it.name}</div>
                      {it.status === 'uploading' || it.status === 'queued' ? (
                        <div className="mt-1 h-1 overflow-hidden rounded-full bg-ink/10">
                          <div className={cx('h-full rounded-full bg-accent', it.status === 'uploading' ? 'w-1/2 animate-[upload_1.1s_ease-in-out_infinite]' : 'w-0')} />
                        </div>
                      ) : (
                        <div className={cx('truncate text-[11px]', it.status === 'failed' ? 'text-burgundy' : 'text-ink-soft')}>
                          {it.status === 'done' ? `Added${it.label ? ` · ${it.label}` : ''}` : it.status === 'cancelled' ? 'Cancelled' : it.error}
                        </div>
                      )}
                    </div>
                    {(it.status === 'queued' || it.status === 'uploading') && (
                      <button className="btn-icon h-8 w-8 shrink-0" data-sound="none" aria-label={`Cancel ${it.name}`} onClick={() => cancel(it)}>
                        {it.status === 'uploading' ? <Loader2 size={15} className="animate-spin" /> : <X size={15} />}
                      </button>
                    )}
                    {it.status === 'failed' && (
                      <>
                        <button className="btn-icon h-8 w-8 shrink-0 text-accent" aria-label={`Retry ${it.name}`} onClick={() => retry(it)}>
                          <RotateCw size={15} />
                        </button>
                        <button className="btn-icon h-8 w-8 shrink-0" aria-label="Dismiss" onClick={() => dismiss(it)}>
                          <AlertCircle size={15} className="text-burgundy" />
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>,
          document.body,
        )}
    </Ctx.Provider>
  )
}
