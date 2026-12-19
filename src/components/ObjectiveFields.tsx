import { useState } from 'react'
import { Plus, Check } from 'lucide-react'
import { useData } from '../store/data'
import { STICKERS, Sticker } from './Illustrations'
import { STATUSES, STATUS_LABEL, type Status } from '../lib/types'
import { cx } from '../lib/utils'

export function StatusPicker({ value, onChange }: { value: Status; onChange: (s: Status) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {STATUSES.map((s) => (
        <button key={s} type="button" onClick={() => onChange(s)} className={cx('chip', value === s && 'chip-on')}>
          <StatusDot status={s} />
          {STATUS_LABEL[s]}
        </button>
      ))}
    </div>
  )
}

export function StatusDot({ status }: { status: Status }) {
  const c = { dreaming: 'bg-[#C9B8E0]', planned: 'bg-[#9CC3D5]', in_progress: 'bg-sunflower', completed: 'bg-[#6FA36B]', on_hold: 'bg-ink/30' }[status]
  return <span className={cx('h-2 w-2 shrink-0 rounded-full', c)} />
}

export function StatusPill({ status, className = '' }: { status: Status; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full bg-ink/[.05] px-2 py-0.5 text-[11px] font-medium text-ink-soft', className)}>
      <StatusDot status={status} />
      {STATUS_LABEL[status]}
    </span>
  )
}

export function CategorySelect({ boardId, value, onChange }: { boardId: string; value: string | null; onChange: (id: string | null) => void }) {
  const { db, insert } = useData()
  const cats = db.categories.filter((c) => c.board_id === boardId).sort((a, b) => a.position - b.position)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const add = async () => {
    const n = name.trim()
    if (!n) return setAdding(false)
    const existing = cats.find((c) => c.name.toLowerCase() === n.toLowerCase())
    if (existing) onChange(existing.id)
    else {
      const row = await insert('categories', { board_id: boardId, name: n, position: (cats.at(-1)?.position ?? 0) + 1 })
      if (row) onChange(row.id)
    }
    setName('')
    setAdding(false)
  }
  if (adding)
    return (
      <div className="flex gap-2">
        <input
          autoFocus
          className="field"
          placeholder="New category name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
            if (e.key === 'Escape') setAdding(false)
          }}
        />
        <button type="button" className="btn-primary shrink-0" onClick={add} aria-label="Save category">
          <Check size={16} />
        </button>
      </div>
    )
  return (
    <div className="flex gap-2">
      <select className="field" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} aria-label="Category">
        <option value="">No category</option>
        {cats.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <button type="button" className="btn-ghost shrink-0 px-3" onClick={() => setAdding(true)} aria-label="New category">
        <Plus size={16} />
      </button>
    </div>
  )
}

export function StickerPicker({ value, onChange }: { value: string | null; onChange: (s: string | null) => void }) {
  return (
    <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-11">
      {Object.entries(STICKERS).map(([k, s]) => (
        <button
          key={k}
          type="button"
          title={s.label}
          aria-label={s.label}
          aria-pressed={value === k}
          onClick={() => onChange(value === k ? null : k)}
          className={cx('flex aspect-square items-center justify-center overflow-hidden rounded-sm border transition', value === k ? 'border-accent bg-accent/10 text-accent' : 'border-transparent text-ink-soft hover:bg-ink/5')}
        >
          <Sticker name={k} size={20} />
        </button>
      ))}
    </div>
  )
}
