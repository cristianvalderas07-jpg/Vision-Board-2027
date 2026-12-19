import { useEffect, useMemo, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { useObjectiveActions } from '../store/objectives'
import { useToast } from '../store/toast'
import { Sheet, UploadButton } from './ui'
import { DropZone } from './DropZone'
import { useUploads } from '../store/uploads'
import { useGoalImages } from '../store/imageActions'
import { StatusPicker, CategorySelect, StickerPicker } from './ObjectiveFields'
import type { Board, Status } from '../lib/types'

export function NewObjective({ board, open, onClose, onCreated }: { board: Board; open: boolean; onClose: () => void; onCreated?: (id: string) => void }) {
  const { createObjective } = useObjectiveActions()
  const { accept } = useUploads()
  const goalImages = useGoalImages()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>('dreaming')
  const [sticker, setSticker] = useState<string | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  // previews for the chosen photos — created once per file and released afterwards
  const previews = useMemo(() => files.map((f) => (/image\/(jpeg|png|webp|gif|avif)/.test(f.type) ? URL.createObjectURL(f) : null)), [files])
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews])

  const reset = () => {
    setTitle('')
    setDescription('')
    setStatus('dreaming')
    setSticker(null)
    setFiles([])
  }

  const submit = async (again: boolean) => {
    if (!title.trim()) return
    setBusy(true)
    try {
      const row = await createObjective(board.id, {
        title: title.trim(),
        description: description.trim() || null,
        category_id: category,
        status,
        sticker,
        ...(status === 'completed' ? { completed_at: new Date().toISOString() } : {}),
      })
      // photos upload in the background (with progress), the sheet can close straight away
      if (row && files.length) goalImages.add(row, files)
      reset()
      if (!again) {
        onClose()
        if (row) onCreated?.(row.id)
      } else toast.show('Goal added — add another')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      theme={board.theme}
      title="A new goal for 2027"
      eyebrow="Add objective"
      footer={
        <div className="flex gap-2">
          <button className="btn-ghost flex-1" disabled={busy || !title.trim()} onClick={() => submit(true)}>
            Save & add another
          </button>
          <button className="btn-accent flex-1" disabled={busy || !title.trim()} onClick={() => submit(false)}>
            {busy && <Loader2 size={16} className="animate-spin" />} Add to board
          </button>
        </div>
      }
    >
      <form className="space-y-5 pt-2" onSubmit={(e) => { e.preventDefault(); submit(false) }}>
        <div>
          <label className="label" htmlFor="nt">
            Objective
          </label>
          <input id="nt" autoFocus className="field font-serif text-lg md:text-lg" placeholder="e.g. Watch the sunrise at Bondi" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        </div>
        <div>
          <label className="label" htmlFor="nd">
            Description
          </label>
          <textarea id="nd" className="field" rows={3} placeholder="Why it matters, what it looks like…" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div>
          <span className="label">Category</span>
          <CategorySelect boardId={board.id} value={category} onChange={setCategory} />
        </div>
        <div>
          <span className="label">Status</span>
          <StatusPicker value={status} onChange={setStatus} />
        </div>
        <div>
          <span className="label">Inspiration images</span>
          <DropZone onFiles={(f) => setFiles((x) => [...x, ...accept(f)])} multiple className="rounded-sm">
          <div className="flex min-h-[84px] flex-wrap items-center gap-2 rounded-sm border border-dashed border-line p-2">
            {files.map((f, i) => (
              <div key={`${f.name}-${i}`} className="relative h-16 w-16 overflow-hidden rounded-sm bg-soft" title={f.name}>
                {previews[i] && <img src={previews[i]!} alt="" className="h-full w-full object-cover" />}
                <button type="button" aria-label="Remove" className="absolute right-0.5 top-0.5 rounded-full bg-black/55 p-0.5 text-white" onClick={() => setFiles((x) => x.filter((_, k) => k !== i))}>
                  <X size={12} />
                </button>
              </div>
            ))}
            <UploadButton multiple onFiles={(f) => setFiles((x) => [...x, ...accept(f)])}>
              {files.length ? 'More' : 'Add photos'}
            </UploadButton>
            <span className="hidden text-[11px] text-ink-soft md:inline">or drag photos here</span>
          </div>
          </DropZone>
        </div>
        <div>
          <span className="label">Sticker</span>
          <StickerPicker value={sticker} onChange={setSticker} />
        </div>
        <button hidden />
      </form>
    </Sheet>
  )
}
