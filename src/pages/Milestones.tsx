import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Plus, Trash2, X, Loader2, Pencil, Check } from 'lucide-react'
import { useData } from '../store/data'
import { useToast } from '../store/toast'
import { Sheet, StoredImage, UploadButton, EmptyState, useConfirm } from '../components/ui'
import { Lightbox, type LightboxImage } from '../components/Lightbox'
import { Wildflower, Football } from '../components/Illustrations'
import type { RelationshipMilestone } from '../lib/types'
import { fmtDate, todayISO, cx } from '../lib/utils'

export default function Milestones() {
  const { db, missing } = useData()
  const [edit, setEdit] = useState<RelationshipMilestone | 'new' | null>(null)
  const [view, setView] = useState<{ images: LightboxImage[]; i: number } | null>(null)
  const list = [...db.relationship_milestones].sort((a, b) => a.milestone_date.localeCompare(b.milestone_date))
  const memPath = (id: string) => db.memories.find((m) => m.id === id)

  return (
    <div data-theme="shared" className="relative min-h-[100dvh]">
      <div className="paper-grain pointer-events-none absolute inset-0" />
      <header className="relative mx-auto max-w-3xl px-5 pb-6 pt-6 md:px-8 md:pt-10">
        <Link to="/vision/shared" className="mb-4 inline-flex min-h-[40px] items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
          <ArrowLeft size={15} /> Our Vision
        </Link>
        <div className="eyebrow text-accent">Us</div>
        <h1 className="h-display text-[44px] leading-[.92] md:text-6xl">Our milestones</h1>
        <p className="hand mt-2 text-2xl text-ink-soft">The dates that quietly made us who we are.</p>
        <button className="btn-accent mt-5 rounded-full" onClick={() => setEdit('new')} disabled={missing.has('relationship_milestones')}>
          <Plus size={16} /> Add a milestone
        </button>
      </header>
      <div className="relative mx-auto max-w-3xl px-5 md:px-8">
        {missing.has('relationship_milestones') ? (
          <EmptyState title="One small database step" body="This section needs migration 004_phase2.sql. Run it in Supabase → SQL Editor, then reload." />
        ) : !list.length ? (
          <EmptyState art={<Wildflower size={48} />} title="Where it all began" body="The day you met, the first trip, the day you got the keys. Add the moments worth keeping — with a few words to each other." />
        ) : (
          <ol className="space-y-12">
            {list.map((m, idx) => {
              const photos: LightboxImage[] = [
                ...m.image_paths.map((p) => ({ path: p, title: m.title })),
                ...m.memory_ids.map(memPath).filter(Boolean).map((mm) => ({ path: mm!.path, caption: mm!.caption, title: m.title })),
              ]
              return (
                <li key={m.id} className="relative grid gap-4 md:grid-cols-[150px_1fr] md:gap-8">
                  <div className="md:pt-2 md:text-right">
                    <div className="h-display text-5xl leading-none">{fmtDate(m.milestone_date, { day: 'numeric' })}</div>
                    <div className="text-sm uppercase tracking-[0.2em] text-ink-soft">{fmtDate(m.milestone_date, { month: 'long', year: 'numeric' })}</div>
                    <div className="mt-2 hidden justify-end text-accent/60 md:flex">{idx % 2 ? <Football size={18} /> : <Wildflower size={20} />}</div>
                  </div>
                  <article className="relative bg-card p-5 shadow-paper md:p-7">
                    <button className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full text-ink-soft hover:bg-ink/5" aria-label="Edit milestone" onClick={() => setEdit(m)}>
                      <Pencil size={15} />
                    </button>
                    <h2 className="h-display pr-10 text-3xl leading-tight">{m.title}</h2>
                    {m.message && <blockquote className="mt-3 border-l-2 border-stamp/50 pl-4 font-serif text-lg italic leading-relaxed text-ink/85">{m.message}</blockquote>}
                    {m.notes && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-soft">{m.notes}</p>}
                    {photos.length > 0 && (
                      <div className="mt-5 flex flex-wrap gap-3">
                        {photos.slice(0, 6).map((p, i) => (
                          <button key={p.path + i} className="polaroid w-[30%] max-w-[140px] p-1.5 pb-5 transition hover:rotate-0" style={{ transform: `rotate(${[-3, 2, -1.5, 2.5, -2, 1][i]}deg)` }} onClick={() => setView({ images: photos, i })} aria-label="View photo">
                            <StoredImage path={p.path} ratio={1} />
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                </li>
              )
            })}
          </ol>
        )}
      </div>
      <Lightbox images={view?.images ?? []} index={view ? view.i : null} onClose={() => setView(null)} />
      <Sheet open={edit !== null} onClose={() => setEdit(null)} theme="shared" eyebrow="Relationship milestone" title={edit && edit !== 'new' ? 'Edit milestone' : 'A moment worth keeping'} variant="dialog">
        {edit !== null && <MilestoneForm key={edit === 'new' ? 'new' : edit.id} m={edit === 'new' ? null : edit} onDone={() => setEdit(null)} />}
      </Sheet>
    </div>
  )
}

function MilestoneForm({ m, onDone }: { m: RelationshipMilestone | null; onDone: () => void }) {
  const { db, insert, update, upload, removeWithUndo, log } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const [f, setF] = useState({ title: m?.title ?? '', milestone_date: m?.milestone_date ?? todayISO(), message: m?.message ?? '', notes: m?.notes ?? '', image_paths: m?.image_paths ?? [], memory_ids: m?.memory_ids ?? [] })
  const [busy, setBusy] = useState(false)
  const [pickMem, setPickMem] = useState(false)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const save = async () => {
    if (!f.title.trim()) return
    const row = { ...f, title: f.title.trim(), message: f.message.trim() || null, notes: f.notes.trim() || null }
    if (m) await update('relationship_milestones', m.id, row)
    else {
      const r = await insert('relationship_milestones', row)
      if (r) log('added', 'milestone', `added a milestone: “${r.title}”`, r.id, 'shared')
    }
    onDone()
  }
  const memories = [...db.memories].sort((a, b) => b.memory_date.localeCompare(a.memory_date))
  return (
    <form className="space-y-4 pt-1" onSubmit={(e) => { e.preventDefault(); save() }}>
      <div className="grid grid-cols-[1fr_auto] gap-3">
        <div>
          <label className="label">Milestone</label>
          <input className="field" autoFocus={!m} value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. The day we met" />
        </div>
        <div>
          <label className="label">Date</label>
          <input type="date" className="field" value={f.milestone_date} onChange={(e) => set({ milestone_date: e.target.value })} required />
        </div>
      </div>
      <div>
        <label className="label">A message to each other</label>
        <textarea className="field font-serif italic" rows={3} value={f.message} onChange={(e) => set({ message: e.target.value })} placeholder="What you’d want to read again in ten years" />
      </div>
      <div>
        <label className="label">Notes</label>
        <textarea className="field" rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Where, what happened, little details" />
      </div>
      <div>
        <label className="label">Photos</label>
        <div className="flex flex-wrap items-center gap-2">
          {f.image_paths.map((p) => (
            <div key={p} className="relative h-16 w-16">
              <StoredImage path={p} className="h-full w-full rounded-sm" />
              <button type="button" aria-label="Remove photo" className="absolute right-0.5 top-0.5 rounded-full bg-black/55 p-0.5 text-white" onClick={() => set({ image_paths: f.image_paths.filter((x) => x !== p) })}>
                <X size={12} />
              </button>
            </div>
          ))}
          <UploadButton
            multiple
            busy={busy}
            onFiles={async (files) => {
              setBusy(true)
              try {
                const paths: string[] = []
                for (const file of files) paths.push((await upload(file, 'milestones')).path)
                setF((x) => ({ ...x, image_paths: [...x.image_paths, ...paths] }))
              } catch (e: any) {
                toast.show(e?.message ?? 'Upload failed', { tone: 'error' })
              } finally {
                setBusy(false)
              }
            }}
          />
        </div>
      </div>
      <div>
        <button type="button" className="label flex items-center gap-1" onClick={() => setPickMem((p) => !p)}>
          Memories from the wall ({f.memory_ids.length}) <span className="font-normal normal-case tracking-normal text-accent">{pickMem ? 'close' : 'choose'}</span>
        </button>
        {pickMem &&
          (memories.length ? (
            <div className="grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto sm:grid-cols-6">
              {memories.map((mm) => {
                const on = f.memory_ids.includes(mm.id)
                return (
                  <button key={mm.id} type="button" aria-pressed={on} className={cx('relative aspect-square overflow-hidden', on && 'ring-2 ring-stamp ring-offset-1')} onClick={() => set({ memory_ids: on ? f.memory_ids.filter((x) => x !== mm.id) : [...f.memory_ids, mm.id] })}>
                    <StoredImage path={mm.path} className="h-full w-full" />
                    {on && <Check size={18} className="absolute right-1 top-1 rounded-full bg-stamp p-0.5 text-white" />}
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="text-xs text-ink-soft">No memories on the wall yet.</p>
          ))}
      </div>
      <div className="flex gap-2 pt-1">
        {m && (
          <button
            type="button"
            className="btn-icon hover:text-burgundy"
            aria-label="Delete milestone"
            onClick={async () => {
              if (!(await confirm({ title: `Delete “${m.title}”?`, confirm: 'Delete', danger: true }))) return
              removeWithUndo('relationship_milestones', m, { label: 'Milestone', files: m.image_paths })
              onDone()
            }}
          >
            <Trash2 size={18} />
          </button>
        )}
        <button className="btn-accent flex-1" disabled={busy || !f.title.trim()}>
          {busy && <Loader2 size={15} className="animate-spin" />} {m ? 'Save' : 'Add milestone'}
        </button>
      </div>
    </form>
  )
}
