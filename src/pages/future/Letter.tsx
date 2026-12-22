import { Fragment, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Bold, Italic, Eye, PenLine, Lock, Unlock, Trash2, Archive, ArchiveRestore, Paperclip, X, Check, ImagePlus, MailOpen } from 'lucide-react'
import { useData } from '../../store/data'
import { useFuture, useFutureActions, useServerClock, occasionText } from '../../store/future'
import { useToast } from '../../store/toast'
import { FutureShell } from '../../components/future/FutureShell'
import { Envelope } from '../../components/future/Envelope'
import { AutoText, EmptyState, StoredImage, UploadButton, useConfirm } from '../../components/ui'
import { countdown, letterDeletable, letterReadable, letterState, parseInline, wordCount } from '../../lib/future'
import { cx, fmtDate, todayISO } from '../../lib/utils'
import type { FutureLetter } from '../../lib/types'

export default function LetterPage() {
  const { id } = useParams()
  const { db, loading } = useData()
  const { myId } = useFuture()
  const l = db.future_letters.find((x) => x.id === id)
  if (!l || !myId)
    return (
      <FutureShell title="Future Letters">
        <EmptyState title={loading ? 'Opening…' : 'Not here'} body={loading ? undefined : 'This letter doesn’t exist, or it isn’t yours to see.'} action={<Link className="btn-ghost" to="/future/letters">All letters</Link>} />
      </FutureShell>
    )
  return <LetterView l={l} />
}

function LetterView({ l }: { l: FutureLetter }) {
  const { myId } = useFuture()
  const now = useServerClock(1000)
  const st = letterState(l, now)
  const readable = letterReadable(l, myId, now)
  return (
    <FutureShell title={<span className="sr-only">Letter</span>}>
      <Link to="/future/letters" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink"><ArrowLeft size={15} /> All letters</Link>
      {st === 'draft' ? <Editor l={l} /> : readable ? <Reader l={l} now={now} /> : <Sealed l={l} now={now} />}
    </FutureShell>
  )
}

const whoLine = (l: FutureLetter, myId: string | null, nameOf: (id: string | null) => string) =>
  l.kind === 'personal' ? 'To my future self' : l.kind === 'shared' ? 'From both of us, to both of us' : l.author_id === myId ? `To ${nameOf(l.recipient_id)}, from you` : `To you, from ${nameOf(l.author_id)}`

// ================================================================ draft: writing
function Editor({ l }: { l: FutureLetter }) {
  const { db, nameOf, upload } = useData()
  const { myId, partner } = useFuture()
  const act = useFutureActions()
  const toast = useToast()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [more, setMore] = useState(false)
  const details = db.future_letter_details.find((d) => d.letter_id === l.id)
  const mine = db.future_letter_parts.find((p) => p.letter_id === l.id && p.writer_id === myId)
  const others = db.future_letter_parts.filter((p) => p.letter_id === l.id && p.writer_id !== myId)
  const files = db.future_letter_files.filter((f) => f.letter_id === l.id)
  const iAmReady = l.ready_by.includes(myId!)
  const pName = partner?.display_name ?? 'the other person'
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)

  // shared drafts: fetch the other person's latest part (letter content isn't sent live)
  useEffect(() => {
    if (l.kind === 'shared') act.reloadContent(l.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [l.id])

  const sealIt = async () => {
    const date = `${fmtDate(l.unlock_date)} (${l.unlock_tz})`
    if (l.kind === 'shared') {
      if (iAmReady) return act.setReady(l, false)
      const ok = await confirm({
        title: 'Ready to seal?',
        body: `When ${pName} is ready too, the letter is sealed: neither of you can read or change it until 00:00 on ${date}, and it can’t be taken back. Editing it now cancels both “ready” marks.`,
        confirm: 'I’m ready',
      })
      if (!ok) return
      setBusy(true)
      const r = await act.setReady(l, true)
      setBusy(false)
      if (r?.status === 'sealed') toast.show('Sealed. See you on the day.')
      else if (r) toast.show(`Waiting for ${pName}`)
      return
    }
    const ok = await confirm({
      title: l.kind === 'personal' ? 'Seal this letter?' : `Seal it for ${pName}?`,
      body: l.kind === 'personal'
        ? `Once sealed, nobody can read it — not even you — until 00:00 on ${date}. You can take it back before then, but you can’t edit it while it’s sealed.`
        : `${pName} will see a sealed envelope from you and a countdown, but can’t read it until 00:00 on ${date}. You can still reread it, and take it back before then.`,
      confirm: 'Seal it',
    })
    if (!ok) return
    setBusy(true)
    const r = await act.seal(l)
    setBusy(false)
    if (r) toast.show('Sealed.')
  }
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this draft?', body: 'The text and attachments are deleted. This can’t be undone.', confirm: 'Delete', danger: true }))) return
    await act.deleteLetter(l)
    navigate('/future/letters')
  }
  const setCover = async ([f]: File[]) => {
    const up = await upload(f, `letters/${l.id}`)
    await act.saveDetails(l.id, { cover_path: up.path })
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">{whoLine(l, myId, nameOf)} · draft</span>
        <span className="flex-1" />
        <button className="btn-ghost text-sm" aria-pressed={preview} onClick={() => setPreview((p) => !p)}>{preview ? <><PenLine size={15} /> Keep writing</> : <><Eye size={15} /> Preview</>}</button>
      </div>

      {preview ? (
        <Paper l={l} title={details?.title ?? ''} parts={[...(mine ? [mine] : []), ...others]} files={files} cover={details?.cover_path ?? null} />
      ) : (
        <div className="letter-paper rounded-md border border-line px-5 py-6 shadow-paper md:px-10 md:py-9">
          <AutoText value={details?.title ?? ''} onSave={(v) => act.saveDetails(l.id, { title: v })} placeholder="A title (optional)" ariaLabel="Letter title" className="w-full bg-transparent font-serif text-[26px] leading-tight outline-none placeholder:text-ink-soft/60 md:text-[32px]" />
          {others.map((p) => (
            <div key={p.id} className="mt-5 border-l-2 border-line pl-3">
              <div className="mb-1 text-xs font-semibold uppercase tracking-[0.1em] text-ink-soft">{nameOf(p.writer_id)}’s part</div>
              <Body text={p.body} />
            </div>
          ))}
          {l.kind === 'shared' && <div className="mt-5 text-xs font-semibold uppercase tracking-[0.1em] text-ink-soft">Your part</div>}
          <Writer key={l.id} value={mine?.body ?? ''} onSave={(v) => act.savePart(l.id, v)} />
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <UploadButton multiple className="btn-ghost text-sm" onFiles={async (fs) => { for (const f of fs) await act.addFile(l.id, f) }}><Paperclip size={15} /> Add photos</UploadButton>
        {!details?.cover_path && <UploadButton className="btn-ghost text-sm" icon={false} onFiles={setCover}><ImagePlus size={15} /> Cover</UploadButton>}
        <button className="btn-ghost text-sm" aria-expanded={more} onClick={() => setMore((m) => !m)}>Date, tags & links</button>
      </div>
      {(files.length > 0 || details?.cover_path) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {details?.cover_path && (
            <div className="relative">
              <StoredImage path={details.cover_path} className="h-20 w-28 rounded-sm" alt="Cover" />
              <span className="absolute left-1 top-1 rounded bg-ink/70 px-1 text-[10px] text-card">Cover</span>
              <button className="absolute -right-2 -top-2 rounded-full bg-card p-0.5 shadow" aria-label="Remove cover" onClick={() => act.saveDetails(l.id, { cover_path: null })}><X size={13} /></button>
            </div>
          )}
          {files.map((f) => (
            <div key={f.id} className="relative">
              {f.mime?.startsWith('image/') ? <StoredImage path={f.path} className="h-20 w-20 rounded-sm" alt={f.name ?? ''} /> : <div className="flex h-20 w-20 items-center justify-center rounded-sm bg-soft p-1 text-center text-[10px]">{f.name}</div>}
              <button className="absolute -right-2 -top-2 rounded-full bg-card p-0.5 shadow" aria-label={`Remove ${f.name ?? 'attachment'}`} onClick={() => act.removeFile(f.id)}><X size={13} /></button>
            </div>
          ))}
        </div>
      )}
      {more && <DraftSettings l={l} tomorrow={tomorrow} />}

      <div className="mt-6 flex flex-wrap items-center gap-3 rounded-md border border-line bg-card/80 p-4 shadow-paper">
        <Envelope size="sm" tone="draft" />
        <div className="min-w-0 flex-1 text-sm">
          <div>Opens <b>{fmtDate(l.unlock_date)}</b> at 00:00 ({l.unlock_tz}) · {occasionText(l)}</div>
          <div className="text-xs text-ink-soft">
            {l.kind === 'shared'
              ? l.ready_by.length === 0 ? 'Seal it together: each of you marks “ready”.' : iAmReady ? `You’re ready. Waiting for ${pName}.` : `${pName} is ready. Mark yourself ready to seal it.`
              : 'Until you seal it, you can change anything.'}
            {l.unlock_date <= todayISO() && <span className="text-burgundy"> Choose a future date before sealing.</span>}
          </div>
        </div>
        <button className="btn-ghost text-sm text-[#b8452f]" onClick={remove} aria-label="Delete draft"><Trash2 size={15} /></button>
        <button className={cx('btn-accent', iAmReady && 'bg-ink')} disabled={busy} onClick={sealIt}>
          {l.kind === 'shared' ? (iAmReady ? <><Check size={16} /> Ready — undo</> : <><Lock size={16} /> I’m ready to seal</>) : <><Lock size={16} /> Seal the letter</>}
        </button>
      </div>
    </div>
  )
}

/** A calm textarea that saves as you write; **bold** and *italic* are the only formatting. */
function Writer({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value)
  const [saved, setSaved] = useState(true)
  const ref = useRef<HTMLTextAreaElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const last = useRef(value)
  const commit = (v: string) => {
    clearTimeout(timer.current)
    if (v !== last.current) ((last.current = v), onSave(v))
    setSaved(true)
  }
  const change = (v: string) => {
    setText(v)
    setSaved(false)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => commit(v), 900)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    const t = ref.current
    if (t) ((t.style.height = 'auto'), (t.style.height = `${Math.max(320, t.scrollHeight)}px`))
  }, [text])
  const wrap = (mark: string) => {
    const t = ref.current
    if (!t) return
    const [a, b] = [t.selectionStart, t.selectionEnd]
    const v = text.slice(0, a) + mark + text.slice(a, b) + mark + text.slice(b)
    change(v)
    requestAnimationFrame(() => (t.focus(), t.setSelectionRange(a + mark.length, b + mark.length)))
  }
  return (
    <div className="mt-4">
      <div className="mb-1 flex items-center gap-1 text-ink-soft">
        <button type="button" className="btn-icon h-8 w-8" aria-label="Bold" onClick={() => wrap('**')}><Bold size={15} /></button>
        <button type="button" className="btn-icon h-8 w-8" aria-label="Italic" onClick={() => wrap('*')}><Italic size={15} /></button>
        <span className="flex-1" />
        <span className="text-[11px]" aria-live="polite">{wordCount(text)} words · {saved ? 'saved' : 'saving…'}</span>
      </div>
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => change(e.target.value)}
        onBlur={() => commit(text)}
        aria-label="Your letter"
        placeholder="Dear future us…"
        className="block w-full resize-none bg-transparent font-serif text-[18px] leading-[32px] outline-none placeholder:text-ink-soft/60"
      />
    </div>
  )
}

function DraftSettings({ l, tomorrow }: { l: FutureLetter; tomorrow: string }) {
  const { db } = useData()
  const act = useFutureActions()
  const details = db.future_letter_details.find((d) => d.letter_id === l.id)
  return (
    <div className="mt-3 grid gap-3 rounded-md border border-line bg-card/70 p-4 sm:grid-cols-2">
      <label className="text-xs text-ink-soft">Opening date
        <input type="date" className="field mt-1" min={tomorrow} value={l.unlock_date} onChange={(e) => e.target.value && act.saveEnvelope(l, { unlock_date: e.target.value, ...(e.target.value !== '2027-12-31' && l.occasion === 'end_2027' ? { occasion: 'date' } : {}) })} />
      </label>
      <label className="text-xs text-ink-soft">Name of the moment (optional)
        <AutoText value={l.occasion_label} onSave={(v) => act.saveEnvelope(l, { occasion_label: v.trim() || null })} className="field mt-1" placeholder="Our first home" ariaLabel="Name of the moment" />
      </label>
      <label className="text-xs text-ink-soft sm:col-span-2">Tags (comma separated)
        <AutoText value={(details?.tags ?? []).join(', ')} onSave={(v) => act.saveDetails(l.id, { tags: v.split(',').map((t) => t.trim()).filter(Boolean) })} className="field mt-1" ariaLabel="Tags" />
      </label>
      <label className="text-xs text-ink-soft">A Vision Board goal
        <select className="field mt-1" value={details?.objective_id ?? ''} onChange={(e) => act.saveDetails(l.id, { objective_id: e.target.value || null })}>
          <option value="">—</option>
          {db.objectives.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
        </select>
      </label>
      <label className="text-xs text-ink-soft">A dream or an experience
        <select className="field mt-1" value={details?.dream_id ? `d:${details.dream_id}` : details?.experience_id ? `e:${details.experience_id}` : ''} onChange={(e) => {
          const v = e.target.value
          act.saveDetails(l.id, { dream_id: v.startsWith('d:') ? v.slice(2) : null, experience_id: v.startsWith('e:') ? v.slice(2) : null })
        }}>
          <option value="">—</option>
          <optgroup label="Dream Jar">{db.dream_jar_items.map((d) => <option key={d.id} value={`d:${d.id}`}>{d.title}</option>)}</optgroup>
          <optgroup label="Experiences">{db.bucket_list_items.map((x) => <option key={x.id} value={`e:${x.id}`}>{x.title}</option>)}</optgroup>
        </select>
      </label>
      <p className="text-[11px] text-ink-soft sm:col-span-2">The title, tags and links are part of the letter: the other person can’t see them until it opens.</p>
    </div>
  )
}

// ================================================================ sealed, not readable yet
function Sealed({ l, now }: { l: FutureLetter; now: number }) {
  const { nameOf } = useData()
  const { myId } = useFuture()
  const act = useFutureActions()
  const toast = useToast()
  const confirm = useConfirm()
  const [opening, setOpening] = useState(false)
  const cd = countdown(l.unlock_at, now)
  const canTakeBack = l.author_id === myId && l.kind !== 'shared' && !cd.done
  const open = async () => {
    setOpening(true)
    await act.reloadContent(l.id)
    setOpening(false)
  }
  // the moment it opens, ask the server for the content
  useEffect(() => {
    if (cd.done) open()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cd.done])
  const takeBack = async () => {
    if (!(await confirm({ title: 'Take this letter back?', body: l.kind === 'to_partner' ? `It becomes a draft again and disappears from ${nameOf(l.recipient_id)}’s letters until you seal it again.` : 'It becomes a draft you can read and change, until you seal it again.', confirm: 'Take it back' }))) return
    if (await act.unseal(l)) toast.show('It’s a draft again')
  }
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center py-6 text-center">
      <Envelope size="lg" />
      <div className="mt-6 text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">{whoLine(l, myId, nameOf)}</div>
      <h2 className="h-display mt-2 text-[34px] leading-tight md:text-[42px]">{cd.done ? 'It’s time' : 'Sealed'}</h2>
      <p className="mt-2 text-ink-soft">Opens {fmtDate(l.unlock_date)} at 00:00 ({l.unlock_tz}) · {occasionText(l)}</p>
      <div className="mt-5 font-serif text-[28px] tabular-nums" aria-live="polite">{cd.done ? (opening ? 'Opening…' : 'Ready to open') : cd.label}</div>
      {cd.done && !opening && (
        <>
          <button className="btn-accent mt-5" onClick={open}><MailOpen size={16} /> Open the letter</button>
          <p className="mt-2 max-w-sm text-xs text-ink-soft">If it doesn’t open, the server’s clock hasn’t reached the time yet — the countdown uses it too, but a phone’s clock can be a little off.</p>
        </>
      )}
      <p className="mt-8 max-w-md text-xs text-ink-soft">
        <Lock size={11} className="mr-1 inline" />
        {l.kind === 'shared' ? 'Neither of you can read or change it until then.' : l.kind === 'personal' ? 'Not even you can read it until then.' : `Only ${nameOf(l.author_id)} can read it until then.`} The database keeps it closed — changing a phone’s date doesn’t open it.
      </p>
      {canTakeBack && <button className="btn-ghost mt-4 text-sm" onClick={takeBack}><Unlock size={15} /> Take it back</button>}
    </div>
  )
}

// ================================================================ reading
function Reader({ l, now }: { l: FutureLetter; now: number }) {
  const { db, nameOf } = useData()
  const { myId, marks } = useFuture()
  const act = useFutureActions()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const st = letterState(l, now)
  const mark = marks.get(l.id)
  const firstTime = st === 'open' && !mark?.opened_at
  const [revealed, setRevealed] = useState(!firstTime)
  const details = db.future_letter_details.find((d) => d.letter_id === l.id)
  const parts = db.future_letter_parts.filter((p) => p.letter_id === l.id).sort((a, b) => (a.writer_id === l.author_id ? -1 : b.writer_id === l.author_id ? 1 : 0))
  const files = db.future_letter_files.filter((f) => f.letter_id === l.id)
  useEffect(() => {
    // the content arrives from the server only once it allows it: ask now
    if (st === 'open') act.reloadContent(l.id)
    if (st === 'open' && !mark?.opened_at) act.markOpened(l)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st, l.id])
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this letter?', body: l.kind === 'personal' ? 'It’s gone for good.' : 'It’s gone for good — for both of you.', confirm: 'Delete', danger: true }))) return
    await act.deleteLetter(l)
    navigate('/future/letters')
  }
  if (!revealed)
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center py-10 text-center">
        <Envelope size="lg" />
        <h2 className="h-display mt-6 text-[34px]">{whoLine(l, myId, nameOf)}</h2>
        <p className="mt-1 text-ink-soft">Written {fmtDate(l.sealed_at ?? l.created_at)} · {occasionText(l)}</p>
        <button className="btn-accent mt-6" onClick={() => setRevealed(true)} autoFocus><MailOpen size={16} /> Open it</button>
      </div>
    )
  return (
    <div className="mx-auto max-w-3xl">
      {st === 'sealed' && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-line bg-card/80 px-4 py-3 text-sm shadow-paper">
          <Lock size={15} className="text-accent" />
          <span className="flex-1">Sealed for {nameOf(l.recipient_id)} until {fmtDate(l.unlock_date)} — you can reread it, not change it.</span>
          <button className="btn-ghost text-sm" onClick={async () => (await confirm({ title: 'Take this letter back?', body: `It becomes a draft again and disappears from ${nameOf(l.recipient_id)}’s letters until you seal it again.`, confirm: 'Take it back' })) && act.unseal(l)}><Unlock size={15} /> Take it back</button>
        </div>
      )}
      <div className={cx(firstTime && 'letter-rise')}>
        <Paper l={l} title={details?.title ?? ''} parts={parts} files={files} cover={details?.cover_path ?? null} meta={`${whoLine(l, myId, nameOf)} · written ${fmtDate(l.sealed_at ?? l.created_at)} · opened ${fmtDate(l.unlock_date)}`} />
      </div>
      {details && (details.tags.length > 0 || details.objective_id || details.dream_id || details.experience_id) && (
        <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
          {details.tags.map((t) => <span key={t} className="chip text-xs">#{t}</span>)}
          {details.objective_id && <span className="chip text-xs">Goal: {db.objectives.find((o) => o.id === details.objective_id)?.title ?? '—'}</span>}
          {details.dream_id && <span className="chip text-xs">Dream: {db.dream_jar_items.find((d) => d.id === details.dream_id)?.title ?? '—'}</span>}
          {details.experience_id && <Link className="chip text-xs" to={`/future/experiences/${details.experience_id}`}>Experience: {db.bucket_list_items.find((x) => x.id === details.experience_id)?.title ?? '—'}</Link>}
        </div>
      )}
      {st === 'open' && (
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button className="btn-ghost text-sm" onClick={() => act.archiveLetter(l, !mark?.archived_at)}>{mark?.archived_at ? <><ArchiveRestore size={15} /> Unarchive</> : <><Archive size={15} /> Archive</>}</button>
          {letterDeletable(l, myId, now) && <button className="btn-ghost text-sm text-[#b8452f]" onClick={remove}><Trash2 size={15} /> Delete</button>}
        </div>
      )}
    </div>
  )
}

function Paper({ l, title, parts, files, cover, meta }: { l: FutureLetter; title: string; parts: { id: string; writer_id: string; body: string }[]; files: { id: string; path: string; name: string | null; mime: string | null }[]; cover: string | null; meta?: string }) {
  const { nameOf } = useData()
  return (
    <article className="letter-paper overflow-hidden rounded-md border border-line shadow-paper">
      {cover && <StoredImage path={cover} className="h-52 w-full md:h-64" alt="" />}
      <div className="px-5 py-7 md:px-12 md:py-10">
        {meta && <div className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">{meta}</div>}
        {title && <h1 className="font-serif text-[30px] leading-tight md:text-[38px]">{title}</h1>}
        {parts.map((p, i) => (
          <div key={p.id} className={cx('mt-6', i > 0 && 'border-t border-dashed border-line pt-6')}>
            {l.kind === 'shared' && <div className="mb-2 text-xs font-semibold uppercase tracking-[0.1em] text-ink-soft">{nameOf(p.writer_id)}</div>}
            <Body text={p.body} />
          </div>
        ))}
        {!parts.some((p) => p.body.trim()) && <p className="mt-6 font-serif italic text-ink-soft">(No text — just what’s attached.)</p>}
        {files.length > 0 && (
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {files.map((f) => (f.mime?.startsWith('image/') ? <StoredImage key={f.id} path={f.path} className="aspect-square rounded-sm" alt={f.name ?? ''} /> : <div key={f.id} className="rounded-sm bg-soft p-3 text-xs">{f.name}</div>))}
          </div>
        )}
      </div>
    </article>
  )
}

/** Paragraphs with **bold** and *italic* — rendered as text, never as HTML. */
function Body({ text }: { text: string }) {
  return (
    <div className="font-serif text-[18px] leading-[32px]">
      {text.split(/\n{2,}/).map((para, i) => (
        <p key={i} className="mb-[32px] last:mb-0">
          {para.split('\n').map((line, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              {parseInline(line).map((t, k) => (t.bold ? <strong key={k}>{t.text}</strong> : t.italic ? <em key={k}>{t.text}</em> : <Fragment key={k}>{t.text}</Fragment>))}
            </Fragment>
          ))}
        </p>
      ))}
    </div>
  )
}
