import { useState } from 'react'
import { X } from 'lucide-react'
import { StoredImage, UploadButton } from './ui'
import { DropZone } from './DropZone'
import { useCollectImages } from '../store/imageActions'
import { cx } from '../lib/utils'

/**
 * Form fields for photos that belong to something being edited (a timeline date,
 * a milestone, a dream, a home item, a song cover…). Both the button and drag &
 * drop go through the shared upload queue; the form only receives storage paths
 * once each upload has finished.
 */
export function SingleImageField({ value, onChange, folder, label, className = '', size = 'h-16 w-16', onBusy }: { value: string | null; onChange: (path: string | null) => void; folder: string; label?: string; className?: string; size?: string; onBusy?: (busy: boolean) => void }) {
  const collect = useCollectImages()
  const [busy, setBusyState] = useState(false)
  const setBusy = (b: boolean) => (setBusyState(b), onBusy?.(b))
  const take = async ([file]: File[]) => {
    setBusy(true)
    await collect([file], folder, (p) => onChange(p), label)
    setBusy(false)
  }
  return (
    <DropZone onFiles={take} multiple={false} replace={!!value} compact className={cx('rounded-sm', className)}>
      <div className="flex min-h-[72px] items-center gap-2 rounded-sm border border-dashed border-line p-2">
        {value && (
          <div className={cx('relative shrink-0', size)}>
            <StoredImage path={value} className="h-full w-full rounded-sm" />
            <button type="button" aria-label="Remove image" className="absolute right-0.5 top-0.5 rounded-full bg-black/55 p-0.5 text-white" onClick={() => onChange(null)}>
              <X size={12} />
            </button>
          </div>
        )}
        <UploadButton busy={busy} onFiles={take}>
          {value ? 'Replace' : 'Add image'}
        </UploadButton>
        <span className="hidden text-[11px] text-ink-soft md:inline">{value ? 'or drop a new one here' : 'or drag one here'}</span>
      </div>
    </DropZone>
  )
}

export function MultiImageField({ value, onChange, folder, label, onBusy }: { value: string[]; onChange: (update: (paths: string[]) => string[]) => void; folder: string; label?: string; onBusy?: (busy: boolean) => void }) {
  const collect = useCollectImages()
  const [busy, setBusyState] = useState(false)
  const setBusy = (b: boolean) => (setBusyState(b), onBusy?.(b))
  const take = async (files: File[]) => {
    setBusy(true)
    // each finished upload is appended in order; failed ones simply don't appear
    await collect(files, folder, (p) => onChange((xs) => [...xs, p]), label)
    setBusy(false)
  }
  return (
    <DropZone onFiles={take} multiple compact className="rounded-sm">
      <div className="flex min-h-[84px] flex-wrap items-center gap-2 rounded-sm border border-dashed border-line p-2">
        {value.map((p) => (
          <div key={p} className="relative h-16 w-16">
            <StoredImage path={p} className="h-full w-full rounded-sm" />
            <button type="button" aria-label="Remove photo" className="absolute right-0.5 top-0.5 rounded-full bg-black/55 p-0.5 text-white" onClick={() => onChange((xs) => xs.filter((x) => x !== p))}>
              <X size={12} />
            </button>
          </div>
        ))}
        <UploadButton multiple busy={busy} onFiles={take} />
        <span className="hidden text-[11px] text-ink-soft md:inline">or drag photos here</span>
      </div>
    </DropZone>
  )
}
