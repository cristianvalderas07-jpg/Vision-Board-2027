import { useEffect, useMemo, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { useObjectiveActions } from '../store/objectives'
import { useToast } from '../store/toast'
import { Sheet, UploadButton } from './ui'
import { DropZone } from './DropZone'
import { useUploads } from '../store/uploads'
import { useGoalImages } from '../store/imageActions'
import { StatusPicker, CategorySelect, StickerPicker } from './ObjectiveFields'
import { useHas008 } from '../store/goals'
import { ProgressTypePicker } from './goals/GoalProgress'
import { PRIORITY_LABEL, type Board, type Priority, type ProgressType, type Status } from '../lib/types'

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
  const has008 = useHas008()
  const [more, setMore] = useState(false)
  const [ptype, setPtype] = useState<ProgressType>('simple')
  const [target, setTarget] = useState('')
  const [unit, setUnit] = useState('')
  const [priority, setPriority] = useState<Priority | ''>('')
  const [targetDate, setTargetDate] = useState('')
  // previews for the chosen photos — created once per file and released afterwards
  const previews = useMemo(() => files.map((f) => (/image\/(jpeg|png|webp|gif|avif)/.test(f.type) ? URL.createObjectURL(f) : null)), [files])
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews])

  const reset = () => {
    setTitle('')
    setDescription('')
    setStatus('dreaming')
    setSticker(null)
    setFiles([])
    setPtype('simple')
    setTarget('')
    setUnit('')
    setPriority('')
    setTargetDate('')
    setMore(false)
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
        priority: priority || null,
        target_date: targetDate || null,
        ...(has008 && ptype !== 'simple'
          ? {
              progress_type: ptype,
              ...(ptype === 'numeric'
                ? { target_value: Number.isFinite(Number(target.replace(',', '.'))) && target.trim() ? Number(target.replace(',', '.')) : null, current_value: 0, unit: unit.trim() || null }
                : {}),
            }
          : {}),
        ...(status === 'completed' ? { completed_at: new Date().toISOString() } : {}),
      })
      // photos upload in the background (with progress), the sheet can close straight away
      if (row && files.length) goalImages.add(row, files)
      reset()
      if (!again) {
        onClose()
        // measurable goals open straight away so the steps or first progress can be added
        if (row && has008 && ptype !== 'simple') onCreated?.(row.id)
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
          <button type="button" className="label flex items-center gap-1" aria-expanded={more} onClick={() => setMore((m) => !m)}>
            More details <span className="font-normal normal-case tracking-normal text-accent">{more ? 'hide' : 'progress, priority, date — optional'}</span>
          </button>
          {more && (
            <div className="space-y-4 rounded-md border border-line p-3">
              {has008 && (
                <div>
                  <span className="label">How will you measure it?</span>
                  <ProgressTypePicker value={ptype} onChange={setPtype} />
                  {ptype === 'numeric' && (
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="label">Target</span>
                        <input className="field" inputMode="decimal" placeholder="20" value={target} onChange={(e) => setTarget(e.target.value)} />
                      </label>
                      <label className="block">
                        <span className="label">Unit</span>
                        <input className="field" placeholder="books, €, km…" maxLength={20} value={unit} onChange={(e) => setUnit(e.target.value)} />
                      </label>
                    </div>
                  )}
                  {ptype === 'milestones' && <p className="mt-2 text-xs text-ink-soft">You’ll add the steps once the goal is on the board.</p>}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="label">Priority</span>
                  <select className="field" value={priority} onChange={(e) => setPriority(e.target.value as Priority | '')}>
                    <option value="">None</option>
                    {(Object.keys(PRIORITY_LABEL) as Priority[]).map((p) => (
                      <option key={p} value={p}>
                        {PRIORITY_LABEL[p]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="label">Target date</span>
                  <input type="date" className="field" min="2026-01-01" max="2028-12-31" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
                </label>
              </div>
            </div>
          )}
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
