import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { ImageUp, RefreshCw } from 'lucide-react'
import { dragHasFiles, filesFromDataTransfer } from '../lib/files'
import { useToast } from '../store/toast'
import { cx } from '../lib/utils'

/**
 * Makes any area accept images dragged from Finder / File Explorer / the desktop.
 * It only reacts to real files (not dragged text, links or the app's own
 * drag-to-reorder), highlights itself in the current section's colours, and
 * passes the files on — the upload itself goes through useUploads().run().
 *
 * Touch devices never fire these events, so phones keep using the photo picker.
 */
export function useFileDrop({ onFiles, multiple = true, disabled = false }: { onFiles: (files: File[]) => void; multiple?: boolean; disabled?: boolean }) {
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  const toast = useToast()
  useEffect(() => {
    const reset = () => {
      depth.current = 0
      setOver(false)
    }
    window.addEventListener('vb-drag-reset', reset)
    return () => window.removeEventListener('vb-drag-reset', reset)
  }, [])
  const mark = (e: DragEvent) => {
    ;(e.nativeEvent as any).__vbDropZone = true
  }
  const handlers = disabled
    ? {}
    : {
        onDragEnter: (e: DragEvent) => {
          if (!dragHasFiles(e.dataTransfer)) return
          e.preventDefault()
          e.stopPropagation()
          mark(e)
          depth.current++
          setOver(true)
        },
        onDragOver: (e: DragEvent) => {
          if (!dragHasFiles(e.dataTransfer)) return
          e.preventDefault()
          e.stopPropagation()
          mark(e)
          e.dataTransfer.dropEffect = 'copy'
          if (!over) setOver(true)
        },
        onDragLeave: (e: DragEvent) => {
          if (!dragHasFiles(e.dataTransfer)) return
          e.stopPropagation()
          depth.current = Math.max(0, depth.current - 1)
          if (depth.current === 0) setOver(false)
        },
        onDrop: (e: DragEvent) => {
          if (!dragHasFiles(e.dataTransfer)) return
          e.preventDefault()
          e.stopPropagation()
          mark(e)
          depth.current = 0
          setOver(false)
          window.dispatchEvent(new Event('vb-drag-reset'))
          let files = filesFromDataTransfer(e.dataTransfer)
          if (!files.length) return
          if (!multiple && files.length > 1) {
            toast.show('This spot holds one image — using the first one you dropped.')
            files = files.slice(0, 1)
          }
          onFiles(files)
        },
      }
  return { over, handlers }
}

export function DropZone({
  onFiles,
  multiple = true,
  replace = false,
  disabled = false,
  label,
  className = '',
  children,
  compact = false,
}: {
  onFiles: (files: File[]) => void
  multiple?: boolean
  /** dropping here swaps the existing image */
  replace?: boolean
  disabled?: boolean
  label?: string
  className?: string
  children: ReactNode
  /** smaller text, for thumbnails and bingo squares */
  compact?: boolean
}) {
  const { over, handlers } = useFileDrop({ onFiles, multiple, disabled })
  return (
    <div {...handlers} className={cx('relative', className)} data-dropzone={replace ? 'replace' : 'add'}>
      {children}
      {over && <DropOverlay replace={replace} multiple={multiple} label={label} compact={compact} />}
    </div>
  )
}

export function DropOverlay({ replace, multiple, label, compact }: { replace?: boolean; multiple?: boolean; label?: string; compact?: boolean }) {
  const Icon = replace ? RefreshCw : ImageUp
  const text = label ?? (replace ? 'Drop to replace' : multiple ? 'Drop your images here' : 'Drop your image here')
  return (
    <div className="drop-hl pointer-events-none absolute inset-0 z-30 flex animate-fade flex-col items-center justify-center gap-1.5 rounded-[inherit] p-2 text-center" aria-hidden>
      <span className={cx('flex items-center justify-center rounded-full bg-card/90 text-accent shadow-paper', compact ? 'h-8 w-8' : 'h-11 w-11')}>
        <Icon size={compact ? 16 : 20} className="animate-[drop-bob_1.2s_ease-in-out_infinite]" />
      </span>
      <span className={cx('rounded-full bg-card/90 px-2.5 py-1 font-semibold uppercase tracking-[0.16em] text-accent shadow-paper', compact ? 'text-[8.5px]' : 'text-[10.5px]')}>{text}</span>
    </div>
  )
}
