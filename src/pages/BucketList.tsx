import { useState } from 'react'
import { Plus, Check, Trash2, ChevronDown } from 'lucide-react'
import { useData } from '../store/data'
import { play } from '../lib/sound'
import { PageHeader } from '../components/PageHeader'
import { AutoText, ProgressBar, EmptyState, useConfirm, fireConfetti } from '../components/ui'
import { Football, Sunflower } from '../components/Illustrations'
import type { BucketItem } from '../lib/types'
import { fmtDate, pct, cx } from '../lib/utils'

export default function BucketList() {
  const { db, insert, log } = useData()
  const [draft, setDraft] = useState('')
  const items = [...db.bucket_list_items].sort((a, b) => Number(a.done) - Number(b.done) || a.position - b.position)
  const done = items.filter((i) => i.done).length

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const t = draft.trim()
    if (!t) return
    setDraft('')
    const max = Math.max(0, ...db.bucket_list_items.map((i) => i.position))
    const r = await insert('bucket_list_items', { title: t, position: max + 1, done: false })
    if (r) log('added', 'bucket', `added “${t}” to the bucket list`, r.id, 'shared')
  }

  return (
    <div data-theme="shared" className="relative min-h-[100dvh]">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <PageHeader
        eyebrow="Things we want to feel"
        title="2027 Bucket List"
        sub={`${done} of ${items.length} lived`}
        art={
          <div className="flex items-end gap-1">
            <Football size={28} className="text-navy/60" />
            <Sunflower size={40} />
          </div>
        }
      />
      <div className="relative mx-auto max-w-3xl px-5 md:px-8">
        <ProgressBar value={pct(done, items.length)} className="mb-6 h-2" color="bg-gradient-to-r from-royal to-forest" />
        <form onSubmit={add} className="mb-6 flex gap-2">
          <input className="field rounded-full px-5" placeholder="Add an experience… (e.g. Watch the sunrise together)" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <button className="btn-accent shrink-0 rounded-full" aria-label="Add to bucket list" disabled={!draft.trim()}>
            <Plus size={18} />
          </button>
        </form>
        {!items.length ? (
          <EmptyState title="Dream a little" body="Visit a new country. Watch a football match together. Start a tradition. Write them here." />
        ) : (
          <ul className="card-paper divide-y divide-dashed divide-line rounded-sm">
            {items.map((it) => (
              <Row key={it.id} it={it} />
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function Row({ it }: { it: BucketItem }) {
  const { update, removeWithUndo, log, nameOf, user } = useData()
  const confirm = useConfirm()
  const [open, setOpen] = useState(false)
  const toggle = () => {
    const done = !it.done
    update('bucket_list_items', it.id, { done, done_at: done ? new Date().toISOString() : null, done_by: done ? user?.id ?? null : null })
    if (done) {
      play('complete')
      fireConfetti()
      log('completed', 'bucket', `ticked off “${it.title}”`, it.id, 'shared')
    }
  }
  return (
    <li className="group px-3 py-2 sm:px-4">
      <div className="flex items-center gap-3">
        <button
          onClick={toggle}
          aria-label={it.done ? 'Mark as not done' : 'Mark as done'}
          className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border-[1.5px] transition', it.done ? 'rotate-[-4deg] border-stamp bg-stamp text-white' : 'border-ink/30 hover:border-accent')}
        >
          {it.done && <Check size={17} strokeWidth={2.5} />}
        </button>
        <div className="min-w-0 flex-1">
          <AutoText
            value={it.title}
            onSave={(v) => v.trim() && update('bucket_list_items', it.id, { title: v.trim() })}
            className={cx('w-full bg-transparent py-2 font-serif text-[17px] outline-none', it.done && 'text-ink-soft line-through decoration-stamp/40')}
            ariaLabel="Bucket list item"
          />
          {it.done && it.done_at && (
            <div className="hand -mt-1 pb-1 text-lg text-stamp">
              done by {nameOf(it.done_by)} · {fmtDate(it.done_at, { day: 'numeric', month: 'short' })}
            </div>
          )}
        </div>
        <button className="btn-icon h-9 w-9" aria-label="Notes" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <ChevronDown size={16} className={cx('transition', open && 'rotate-180', it.notes && 'text-accent')} />
        </button>
        <button
          className="btn-icon h-9 w-9 hover:text-burgundy"
          aria-label="Delete"
          onClick={async () => (await confirm({ title: `Delete “${it.title}”?`, confirm: 'Delete', danger: true })) && removeWithUndo('bucket_list_items', it, { label: 'Item' })}
        >
          <Trash2 size={15} />
        </button>
      </div>
      {open && (
        <div className="pb-2 pl-11">
          <AutoText value={it.notes} onSave={(v) => update('bucket_list_items', it.id, { notes: v || null })} multiline rows={2} placeholder="Notes, ideas, where, when…" className="field text-sm" />
        </div>
      )}
    </li>
  )
}
