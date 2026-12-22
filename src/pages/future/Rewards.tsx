import { useRef, useState } from 'react'
import { Plus, Gift, Lock, Unlock, Archive, ArchiveRestore, Trash2, PartyPopper, Receipt } from 'lucide-react'
import { useData } from '../../store/data'
import { useFuture, useFutureActions } from '../../store/future'
import { useToast } from '../../store/toast'
import { FutureShell, Section } from '../../components/future/FutureShell'
import { TxEditor } from '../../components/finance/TxEditor'
import { EmptyState, Segmented, Sheet, StoredImage, useConfirm } from '../../components/ui'
import { SingleImageField } from '../../components/ImageFields'
import { BADGES } from '../../lib/achievements'
import { conditionLabel, conditionMet, expStatus, rewardStatus, type RewardStatus } from '../../lib/future'
import { fmtMoney } from '../../lib/finance'
import { cx, fmtDate, todayISO } from '../../lib/utils'
import type { Reward, RewardCondition, RewardRedemption, Theme } from '../../lib/types'

type View = 'catalogue' | 'history'
const STATUS_TEXT: Record<RewardStatus, string> = { available: 'Ready to enjoy', locked: 'Locked', redeemed: 'Enjoyed', archived: 'Archived' }

export default function Rewards() {
  const { db } = useData()
  const { names } = useFuture()
  const [view, setView] = useState<View>('catalogue')
  const [owner, setOwner] = useState<'all' | Theme>('all')
  const [editing, setEditing] = useState<Reward | 'new' | null>(null)
  const [redeeming, setRedeeming] = useState<Reward | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const st = (r: Reward) => rewardStatus(r, db, db.reward_redemptions)
  const rewards = db.rewards.filter((r) => owner === 'all' || r.owner === owner)
  const groups: { s: RewardStatus; title: string }[] = [
    { s: 'available', title: 'Ready to enjoy' }, { s: 'locked', title: 'Something to work towards' }, { s: 'redeemed', title: 'Already enjoyed' },
    ...(showArchived ? [{ s: 'archived' as RewardStatus, title: 'Archived' }] : []),
  ]
  const history = [...db.reward_redemptions].sort((a, b) => b.redeemed_on.localeCompare(a.redeemed_on))

  return (
    <FutureShell
      title="Rewards"
      sub="Little and big things to look forward to when we get something done. Unlock them by hand, or link them to a goal, a milestone, an experience or a badge."
      actions={<button className="btn-accent rounded-full" onClick={() => setEditing('new')}><Plus size={16} /> New reward</button>}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Segmented value={view} onChange={setView} options={[{ value: 'catalogue', label: 'Catalogue' }, { value: 'history', label: `History${history.length ? ` · ${history.length}` : ''}` }]} />
        <select className="field w-auto rounded-full py-2 text-[13px]" aria-label="Whose rewards" value={owner} onChange={(e) => setOwner(e.target.value as any)}>
          <option value="all">Everyone’s</option><option value="shared">Shared</option><option value="blue">{names.blue}’s</option><option value="green">{names.green}’s</option>
        </select>
        {view === 'catalogue' && <label className="flex items-center gap-1.5 text-sm text-ink-soft"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived</label>}
      </div>

      {view === 'history' ? (
        !history.length ? <div className="mt-8"><EmptyState title="Nothing redeemed yet" body="When you enjoy a reward, it’s kept here." /></div> : (
          <ul className="mt-6 divide-y divide-dashed divide-line rounded-md border border-line bg-card/80 shadow-paper">
            {history.map((x) => <HistoryRow key={x.id} x={x} />)}
          </ul>
        )
      ) : !db.rewards.length ? (
        <div className="mt-8"><EmptyState title="What would feel like a treat?" body="A weekend away when we finish the bathroom. A new game when the course is done. A special dinner for the first year in the flat." action={<button className="btn-accent rounded-full" onClick={() => setEditing('new')}><Plus size={16} /> Add a reward</button>} /></div>
      ) : (
        groups.map((g) => {
          const list = rewards.filter((r) => st(r) === g.s).sort((a, b) => a.position - b.position)
          if (!list.length) return null
          return (
            <Section key={g.s} title={g.title} className="mt-6">
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((r) => <RewardCard key={r.id} r={r} status={g.s} onEdit={() => setEditing(r)} onRedeem={() => setRedeeming(r)} />)}
              </ul>
            </Section>
          )
        })
      )}
      {editing && <RewardSheet r={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {redeeming && <RedeemSheet r={redeeming} onClose={() => setRedeeming(null)} />}
    </FutureShell>
  )
}

function RewardCard({ r, status, onEdit, onRedeem }: { r: Reward; status: RewardStatus; onEdit: () => void; onRedeem: () => void }) {
  const { db } = useData()
  const { names } = useFuture()
  const act = useFutureActions()
  const times = db.reward_redemptions.filter((x) => x.reward_id === r.id).length
  const met = conditionMet(r, db)
  return (
    <li className={cx('flex flex-col overflow-hidden rounded-md border bg-card/80 shadow-paper', status === 'available' ? 'border-accent/50' : 'border-line', status !== 'available' && 'opacity-[.92]')}>
      {r.image_path ? <StoredImage path={r.image_path} className={cx('h-32 w-full', status === 'locked' && 'grayscale')} /> : <div className="flex h-16 items-center justify-center bg-soft text-ink-soft"><Gift size={22} /></div>}
      <div className="flex flex-1 flex-col gap-1 p-4">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
          {status === 'locked' ? <Lock size={11} className="text-ink-soft" /> : status === 'available' ? <Unlock size={11} className="text-accent" /> : <PartyPopper size={11} className="text-ink-soft" />}
          <span className={status === 'available' ? 'text-accent' : 'text-ink-soft'}>{STATUS_TEXT[status]}</span>
          <span className="text-ink-soft">· {r.owner === 'shared' ? 'Shared' : names[r.owner]}</span>
        </div>
        <button className="text-left font-serif text-[20px] leading-snug hover:underline" onClick={onEdit}>{r.name}</button>
        {r.description && <p className="line-clamp-2 text-sm text-ink-soft">{r.description}</p>}
        <div className="text-xs text-ink-soft">
          {r.condition_kind === 'manual' ? (r.unlocked_at ? `Unlocked ${fmtDate(r.unlocked_at)}` : 'Unlocked by hand') : `${conditionLabel(r, db)}${met ? ' — done ✓' : ''}`}
        </div>
        <div className="flex flex-wrap gap-x-3 text-xs text-ink-soft">
          {r.estimated_cost != null && <span>~{fmtMoney(Number(r.estimated_cost), r.currency ?? 'AUD')}</span>}
          {r.effort && <span>{r.effort === 'small' ? 'Small effort' : r.effort === 'medium' ? 'Some effort' : 'Big effort'}</span>}
          {r.repeatable && <span>Repeatable{times ? ` · enjoyed ${times}×` : ''}</span>}
        </div>
        <div className="mt-auto flex flex-wrap gap-2 pt-2">
          {status === 'available' && <button className="btn-accent text-sm" onClick={onRedeem}><PartyPopper size={15} /> Enjoy it</button>}
          {status === 'locked' && r.condition_kind === 'manual' && <button className="btn-ghost text-sm" onClick={() => act.unlockReward(r, true)}><Unlock size={15} /> Unlock</button>}
          {status === 'available' && r.condition_kind === 'manual' && r.unlocked_at && !times && <button className="btn-ghost text-sm" onClick={() => act.unlockReward(r, false)}><Lock size={15} /> Lock again</button>}
          {status === 'archived' && <button className="btn-ghost text-sm" onClick={() => act.archiveReward(r, false)}><ArchiveRestore size={15} /> Unarchive</button>}
        </div>
      </div>
    </li>
  )
}

function HistoryRow({ x }: { x: RewardRedemption }) {
  const { db, nameOf } = useData()
  const r = db.rewards.find((y) => y.id === x.reward_id)
  const tx = x.transaction_id ? db.fin_transactions.find((t) => t.id === x.transaction_id) : null
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <PartyPopper size={16} className="mt-1 text-accent" />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{r?.name ?? 'A reward'}</div>
        <div className="text-xs text-ink-soft">{fmtDate(x.redeemed_on)} · {nameOf(x.redeemed_by)}{tx ? ` · spent ${fmtMoney(Number(tx.amount), tx.currency)}` : x.transaction_id ? ' · spending recorded (private)' : ''}</div>
        {x.notes && <p className="mt-1 text-sm">{x.notes}</p>}
        {r?.estimated_cost != null && tx && <p className="text-[11px] text-ink-soft">Estimated {fmtMoney(Number(r.estimated_cost), r.currency ?? tx.currency)} · actual {fmtMoney(Number(tx.amount), tx.currency)}</p>}
      </div>
    </li>
  )
}

function RewardSheet({ r, onClose }: { r: Reward | null; onClose: () => void }) {
  const { db, setting, removeSilently } = useData()
  const { names, me } = useFuture()
  const act = useFutureActions()
  const confirm = useConfirm()
  const [f, setF] = useState<Partial<Reward>>(() => r ?? { name: '', owner: 'shared', condition_kind: 'manual', currency: setting<string>('fin_base_shared', 'AUD'), repeatable: false })
  const set = (p: Partial<Reward>) => setF((x) => ({ ...x, ...p }))
  const used = r ? db.reward_redemptions.some((x) => x.reward_id === r.id) : false
  const save = async () => {
    if (!f.name?.trim()) return
    const clean: Partial<Reward> = {
      ...f, name: f.name.trim(),
      objective_id: f.condition_kind === 'objective' ? f.objective_id ?? null : null,
      milestone_id: f.condition_kind === 'milestone' ? f.milestone_id ?? null : null,
      experience_id: f.condition_kind === 'experience' ? f.experience_id ?? null : f.experience_id ?? null,
      badge_key: f.condition_kind === 'badge' ? f.badge_key ?? null : null,
    }
    for (const k of ['id', 'created_at', 'updated_at', 'created_by'] as const) delete (clean as any)[k]
    await act.saveReward(r, clean)
    onClose()
  }
  const del = async () => {
    if (!r) return
    if (!(await confirm({ title: `Delete “${r.name}”?`, confirm: 'Delete', danger: true }))) return
    await removeSilently('rewards', [r.id])
    onClose()
  }
  const conds: { v: RewardCondition; l: string }[] = [
    { v: 'manual', l: 'By hand' }, { v: 'objective', l: 'A goal' }, { v: 'milestone', l: 'A milestone' }, { v: 'experience', l: 'An experience' }, { v: 'badge', l: 'A badge' },
  ]
  return (
    <Sheet open onClose={onClose} theme="home" eyebrow="Rewards" title={r ? 'Edit reward' : 'New reward'} footer={
      <div className="flex flex-wrap items-center gap-2">
        {r && !used && <button className="btn-ghost text-sm text-[#b8452f]" onClick={del}><Trash2 size={15} /> Delete</button>}
        {r && <button className="btn-ghost text-sm" onClick={async () => (await act.archiveReward(r, !r.archived_at), onClose())}>{r.archived_at ? <><ArchiveRestore size={15} /> Unarchive</> : <><Archive size={15} /> Archive</>}</button>}
        <span className="flex-1" />
        <button className="btn-accent" disabled={!f.name?.trim()} onClick={save}>Save</button>
      </div>
    }>
      <div className="space-y-4">
        <label className="block text-xs text-ink-soft">Name<input autoFocus className="field mt-1" value={f.name ?? ''} onChange={(e) => set({ name: e.target.value })} placeholder="A weekend in the Blue Mountains" /></label>
        <label className="block text-xs text-ink-soft">Description<textarea className="field mt-1 min-h-[70px]" value={f.description ?? ''} onChange={(e) => set({ description: e.target.value || null })} /></label>
        <div className="flex items-center gap-3"><SingleImageField value={f.image_path ?? null} onChange={(p) => set({ image_path: p })} folder="rewards" label="Image" /><span className="text-xs text-ink-soft">Image (optional)</span></div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-ink-soft">For
            <select className="field mt-1" value={f.owner ?? 'shared'} onChange={(e) => set({ owner: e.target.value as Theme })}>
              <option value="shared">Both of us</option><option value="blue">{names.blue}</option><option value="green">{names.green}</option>
            </select>
          </label>
          <label className="text-xs text-ink-soft">Category<input className="field mt-1" value={f.category ?? ''} onChange={(e) => set({ category: e.target.value || null })} placeholder="Food, trip, treat…" /></label>
          <label className="text-xs text-ink-soft">Estimated cost<input type="number" min="0" step="1" inputMode="decimal" className="field mt-1" value={f.estimated_cost ?? ''} onChange={(e) => set({ estimated_cost: e.target.value === '' ? null : Number(e.target.value) })} /></label>
          <label className="text-xs text-ink-soft">Currency<input className="field mt-1 uppercase" maxLength={3} value={f.currency ?? ''} onChange={(e) => set({ currency: e.target.value.toUpperCase() || null })} /></label>
          <label className="text-xs text-ink-soft">Effort
            <select className="field mt-1" value={f.effort ?? ''} onChange={(e) => set({ effort: (e.target.value || null) as any })}>
              <option value="">—</option><option value="small">Small</option><option value="medium">Some</option><option value="big">Big</option>
            </select>
          </label>
          <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={!!f.repeatable} onChange={(e) => set({ repeatable: e.target.checked })} /> Can be enjoyed more than once</label>
        </div>
        <div>
          <div className="mb-1.5 text-xs text-ink-soft">Unlocked when…</div>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Unlocked when">
            {conds.map((c) => <button key={c.v} role="radio" aria-checked={f.condition_kind === c.v} className={cx('chip text-xs', f.condition_kind === c.v && 'border-ink bg-ink text-card')} onClick={() => set({ condition_kind: c.v })}>{c.l}</button>)}
          </div>
          {f.condition_kind === 'objective' && (
            <select className="field mt-2" aria-label="Goal" value={f.objective_id ?? ''} onChange={(e) => set({ objective_id: e.target.value || null })}>
              <option value="">Choose a goal…</option>
              {db.objectives.map((o) => <option key={o.id} value={o.id}>{o.title}{o.status === 'completed' ? ' ✓' : ''}</option>)}
            </select>
          )}
          {f.condition_kind === 'milestone' && (
            <select className="field mt-2" aria-label="Milestone" value={f.milestone_id ?? ''} onChange={(e) => set({ milestone_id: e.target.value || null })}>
              <option value="">Choose a milestone…</option>
              {db.goal_milestones.map((m) => <option key={m.id} value={m.id}>{db.objectives.find((o) => o.id === m.objective_id)?.title ?? 'Goal'} → {m.title}{m.done ? ' ✓' : ''}</option>)}
            </select>
          )}
          {f.condition_kind === 'experience' && (
            <select className="field mt-2" aria-label="Experience" value={f.experience_id ?? ''} onChange={(e) => set({ experience_id: e.target.value || null })}>
              <option value="">Choose an experience…</option>
              {db.bucket_list_items.map((x) => <option key={x.id} value={x.id}>{x.title}{expStatus(x) === 'completed' ? ' ✓' : ''}</option>)}
            </select>
          )}
          {f.condition_kind === 'badge' && (
            <select className="field mt-2" aria-label="Badge" value={f.badge_key ?? ''} onChange={(e) => set({ badge_key: e.target.value || null })}>
              <option value="">Choose a badge…</option>
              {BADGES.map((b) => <option key={b.key} value={b.key}>{b.title}</option>)}
            </select>
          )}
          <p className="mt-2 text-[11px] text-ink-soft">{f.condition_kind === 'manual' ? 'You unlock it yourselves when it’s earned.' : 'It unlocks only when that record is really completed — nothing is assumed.'}</p>
        </div>
        <label className="block text-xs text-ink-soft">Notes<textarea className="field mt-1 min-h-[60px]" value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value || null })} /></label>
        {me && <p className="text-[11px] text-ink-soft">Rewards are visible to both of you.</p>}
      </div>
    </Sheet>
  )
}

function RedeemSheet({ r, onClose }: { r: Reward; onClose: () => void }) {
  const act = useFutureActions()
  const toast = useToast()
  const [date, setDate] = useState(todayISO())
  const [notes, setNotes] = useState('')
  const [key] = useState(() => crypto.randomUUID())
  const [done, setDone] = useState<RewardRedemption | null>(null)
  const [paying, setPaying] = useState(false)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const go = async () => {
    if (sending.current || done) return // a double tap sends once (the database would refuse the second anyway)
    sending.current = true
    setBusy(true)
    const x = await act.redeem(r, { date, notes: notes.trim() || null, key })
    if (x) {
      setDone(x)
      // the next step's buttons sit where this one was: ignore the rest of a double tap
      setTimeout(() => setBusy(false), 600)
    } else ((sending.current = false), setBusy(false))
  }
  if (paying && done)
    return (
      <TxEditor
        tx={null}
        defaultSpace={r.owner === 'shared' ? 'shared' : 'personal'}
        preset={{ kind: 'expense', title: r.name, amount: r.estimated_cost ?? undefined, date: done.redeemed_on } as any}
        onSaved={async (t) => (await act.linkRedemptionTx(done, t.id), toast.show('Spending recorded and linked'))}
        onClose={onClose}
      />
    )
  return (
    <Sheet open onClose={() => !busy && onClose()} theme="home" variant="dialog" eyebrow="Rewards" title={done ? 'Enjoy it!' : `Enjoy “${r.name}”`} footer={
      done ? (
        <div className="flex flex-wrap justify-end gap-2">
          <button className="btn border border-line" disabled={busy} onClick={onClose}>No spending to record</button>
          <button className="btn-accent" disabled={busy} onClick={() => setPaying(true)}><Receipt size={15} /> Record what it cost</button>
        </div>
      ) : (
        <div className="flex justify-end gap-2"><button className="btn border border-line" onClick={onClose}>Cancel</button><button className="btn-accent" disabled={busy} onClick={go}><PartyPopper size={15} /> Mark as enjoyed</button></div>
      )
    }>
      {done ? (
        <p className="text-sm text-ink-soft">Saved in the history. If it cost money, you can record the actual amount in Our Finances — it opens the usual editor{r.estimated_cost != null ? ` with the estimate (${fmtMoney(Number(r.estimated_cost), r.currency ?? 'AUD')}) to correct` : ''}. Nothing is recorded unless you save it there.</p>
      ) : (
        <div className="space-y-3">
          <label className="block text-xs text-ink-soft">When<input type="date" className="field mt-1" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="block text-xs text-ink-soft">A note (optional)<textarea className="field mt-1 min-h-[60px]" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How it was…" /></label>
          {!r.repeatable && <p className="text-[11px] text-ink-soft">This reward can be enjoyed once.</p>}
        </div>
      )}
    </Sheet>
  )
}
