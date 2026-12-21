// Settings → Backup & Data Protection.
// Everything here only READS from Supabase (see src/lib/backup/source.ts).
import { useEffect, useRef, useState } from 'react'
import { ShieldCheck, Loader2, CheckCircle2, AlertTriangle, XCircle, Download, FileSearch, RotateCcw, HardDrive, Circle } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { backend, isDemo } from '../../lib/backend'
import { SupabaseSource, DemoSource, type BackupSource } from '../../lib/backup/source'
import { planBackup, runBackup, backupFileName, STAGES, type Plan, type Progress, type RunResult, type FileResult } from '../../lib/backup/exporter'
import { validateBackup, CHECK_LABELS, type ValidationReport, type CheckId } from '../../lib/backup/validate'
import { STATUS_TEXT, isUsable, finalStatus, pickLastGood, type BackupStatus } from '../../lib/backup/status'
import { memorySink, diskSink, type ZipSink } from '../../lib/backup/zip'
import { cx } from '../../lib/utils'

const HISTORY_KEY = 'vb27-backup-history'
const APP = { version: 'Vision Board 2027 · phase 0.1', commit: (import.meta.env.VITE_VERCEL_GIT_COMMIT_SHA as string | undefined) || null }
// Without direct disk writing the whole ZIP lives in the tab's memory until it is downloaded.
// Phones and tablets get far less memory per tab, so the limit is much lower there; above it the
// backup is refused with an explanation instead of risking a crash halfway.
const IS_MOBILE = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)))
// Building the final Blob can briefly need about twice the ZIP size, so the desktop limit is 1 GB
// (the Supabase free plan holds at most 1 GB of files).
const MEMORY_MAX = IS_MOBILE ? 300 * 1024 ** 2 : 1024 ** 3
const MEMORY_WARN = (IS_MOBILE ? 150 : 400) * 1024 ** 2

interface HistoryItem {
  v?: number
  at: string
  /** final status: the stricter of the export and the independent re-check of the ZIP */
  status: string
  /** ZIP integrity result of the re-check */
  validation: string
  exclusions?: string[]
  warnings?: number
  bytes: number
  records: number
  files: number
  saved: 'disk' | 'download'
}

const fmtBytes = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const fmtDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const canSaveToDisk = () => typeof (window as any).showSaveFilePicker === 'function'

function loadHistory(): HistoryItem[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
  } catch {
    return []
  }
}
function saveHistory(h: HistoryItem) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([h, ...loadHistory()].slice(0, 12)))
  } catch {}
}

function makeSource(): BackupSource {
  if (isDemo) return new DemoSource()
  const sb = (backend as unknown as { sb?: SupabaseClient }).sb
  if (!sb) throw new Error('No Supabase connection is available.')
  return new SupabaseSource(sb, import.meta.env.VITE_SUPABASE_URL as string, import.meta.env.VITE_SUPABASE_ANON_KEY as string)
}

type Phase =
  | { k: 'idle' }
  | { k: 'scanning'; step: string }
  | { k: 'plan'; plan: Plan }
  | { k: 'running'; progress: Progress; failed?: FileResult[] }
  | { k: 'done'; run: RunResult; report: ValidationReport | null; final: BackupStatus; url: string | null; savedAs: string | null }

export default function BackupSettings() {
  const [phase, setPhase] = useState<Phase>({ k: 'idle' })
  const [history, setHistory] = useState<HistoryItem[]>(loadHistory)
  const [toDisk, setToDisk] = useState(canSaveToDisk())
  const abort = useRef<AbortController | null>(null)
  const decide = useRef<((c: 'retry' | 'continue') => void) | null>(null)
  const urlRef = useRef<string | null>(null)

  useEffect(() => () => {
    abort.current?.abort()
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
  }, [])
  // don't let the tab be closed by accident in the middle of a backup
  useEffect(() => {
    if (phase.k !== 'running') return
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [phase.k])

  const scan = async () => {
    abort.current = new AbortController()
    setPhase({ k: 'scanning', step: 'Starting…' })
    try {
      const plan = await planBackup(makeSource(), { signal: abort.current.signal, onStep: (step) => setPhase({ k: 'scanning', step }) })
      setPhase({ k: 'plan', plan })
    } catch (e: any) {
      setPhase({ k: 'done', run: { status: 'FAILED', reasons: [e?.message ?? String(e)], exclusions: [], manifest: null, zip: null, issues: [] }, report: null, final: 'FAILED', url: null, savedAs: null })
    }
  }

  const start = async (plan: Plan) => {
    const name = backupFileName()
    let sink: ZipSink
    let savedAs: string | null = null
    if (toDisk && canSaveToDisk()) {
      try {
        const handle = await (window as any).showSaveFilePicker({ suggestedName: name, types: [{ description: 'ZIP archive', accept: { 'application/zip': ['.zip'] } }] })
        sink = await diskSink(handle)
        savedAs = handle.name
      } catch (e: any) {
        if (e?.name === 'AbortError') return // the person closed the save dialog
        // Saving to disk is not possible here: fall back to the normal download only if it is safe
        setToDisk(false)
        if (plan.estimatedBytes > MEMORY_MAX) {
          setPhase({ k: 'done', run: { status: 'FAILED', reasons: [`This browser could not open a file to save into (${e?.message ?? e}), and the backup (about ${fmtBytes(plan.estimatedBytes)}) is too large to build safely in memory. Nothing was produced. Use Chrome or Edge on a computer.`], exclusions: [], manifest: null, zip: null, issues: [] }, report: null, final: 'FAILED', url: null, savedAs: null })
          return
        }
        sink = memorySink(MEMORY_MAX)
      }
    } else {
      if (plan.estimatedBytes > MEMORY_MAX) return // the Start button is disabled in this case
      sink = memorySink(MEMORY_MAX)
    }
    abort.current = new AbortController()
    const first: Progress = { stage: 'prepare', overall: 0, operation: 'Preparing backup', records: 0, tablesDone: 0, tablesTotal: plan.tables.length, filesDone: 0, filesTotal: plan.files.length, bytes: 0, issues: [] }
    setPhase({ k: 'running', progress: first })
    let last = first
    const run = await runBackup(makeSource(), sink, {
      signal: abort.current.signal,
      app: APP,
      onProgress: (p) => {
        last = p
        setPhase((ph) => (ph.k === 'running' ? { k: 'running', progress: p, failed: ph.failed } : ph))
      },
      onFailedFiles: (failed) =>
        new Promise((resolve) => {
          decide.current = (c) => {
            decide.current = null
            setPhase((ph) => (ph.k === 'running' ? { k: 'running', progress: ph.progress } : ph))
            resolve(c)
          }
          setPhase((ph) => (ph.k === 'running' ? { ...ph, failed } : ph))
        }),
    })
    let report: ValidationReport | null = null
    let url: string | null = null
    let final: BackupStatus = run.status
    if (run.zip) {
      setPhase({ k: 'running', progress: { ...last, stage: 'validate', overall: 0.9, operation: 'Validating backup', current: 'Re-reading the finished ZIP' } })
      report = await validateBackup(run.zip, (f, current) =>
        setPhase({ k: 'running', progress: { ...last, stage: 'validate', overall: 0.9 + f * 0.1, operation: 'Validating backup', current } }),
      )
      final = finalStatus(run.status, { status: report.status, result: report.result, zipFailed: report.checks.zip.state === 'fail' })
      if (sink.kind === 'memory' && final !== 'FAILED') {
        url = URL.createObjectURL(run.zip)
        urlRef.current = url
      }
      saveHistory({
        v: 2,
        at: run.manifest?.created_at ?? new Date().toISOString(),
        status: final,
        validation: report.result,
        exclusions: report.exclusions.map((x) => x.table),
        warnings: report.warnings.length,
        bytes: run.zip.size,
        records: run.manifest?.totals?.records ?? 0,
        files: run.manifest?.totals?.storage_files_exported ?? 0,
        saved: sink.kind === 'disk' ? 'disk' : 'download',
      })
      setHistory(loadHistory())
    }
    setPhase({ k: 'done', run, report, final, url, savedAs: sink.kind === 'disk' ? savedAs : null })
  }

  // only backups made by this version, whose final status is usable and whose ZIP passed every integrity check
  const lastGood = pickLastGood(history)

  return (
    <section id="backup" className="card-paper scroll-mt-24 rounded-sm p-5 md:p-7">
      <h2 className="h-display mb-1 flex items-center gap-2 text-2xl">
        <ShieldCheck size={22} className="text-forest" /> Backup &amp; Data Protection
      </h2>
      <p className="mb-4 text-sm text-ink-soft">
        Download a complete copy of everything — every goal, memory, song and setting, and every photo — to keep safely on your own computer.
      </p>

      <BackupInfo last={lastGood} latest={history[0]} />

      {phase.k === 'idle' && (
        <div className="mt-5 space-y-3">
          <ReadOnlyNote />
          {isDemo && <p className="rounded-md bg-ink/5 px-3 py-2 text-xs text-ink-soft">Demo mode: this backs up the demo data kept in this browser, so you can try it safely.</p>}
          <button className="btn-accent min-h-[44px] rounded-full px-6" onClick={scan}>
            <ShieldCheck size={18} /> Create Complete Backup
          </button>
        </div>
      )}

      {phase.k === 'scanning' && (
        <div className="mt-5 flex items-center gap-3 text-sm text-ink-soft" role="status">
          <Loader2 size={18} className="animate-spin" /> Checking what there is to back up… <span className="truncate opacity-70">{phase.step}</span>
        </div>
      )}

      {phase.k === 'plan' && <PlanView plan={phase.plan} toDisk={toDisk} setToDisk={setToDisk} onStart={() => start(phase.plan)} onCancel={() => setPhase({ k: 'idle' })} />}

      {phase.k === 'running' && (
        <RunningView
          p={phase.progress}
          failed={phase.failed}
          onDecide={(c) => decide.current?.(c)}
          onCancel={() => {
            abort.current?.abort()
            decide.current?.('continue')
          }}
        />
      )}

      {phase.k === 'done' && (
        <ResultView
          run={phase.run}
          report={phase.report}
          final={phase.final}
          url={phase.url}
          savedAs={phase.savedAs}
          onAgain={() => {
            if (urlRef.current) URL.revokeObjectURL(urlRef.current)
            urlRef.current = null
            setPhase({ k: 'idle' })
          }}
        />
      )}

      <CheckFile disabled={phase.k === 'running' || phase.k === 'scanning'} />
    </section>
  )
}

function ReadOnlyNote() {
  return (
    <p className="flex gap-2 rounded-md border border-forest/25 bg-forest/5 px-3 py-2 text-xs leading-relaxed text-ink">
      <ShieldCheck size={16} className="mt-0.5 shrink-0 text-forest" />
      <span>
        <b>Read-only.</b> The backup only reads your data with your normal sign-in. It never creates, changes or deletes anything in the database or in Storage.
      </span>
    </p>
  )
}

function BackupInfo({ last, latest }: { last?: HistoryItem; latest?: HistoryItem }) {
  return (
    <div className="rounded-md bg-ink/[0.04] px-4 py-3 text-sm">
      {last ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
          <Info k="Last usable backup" v={fmtDate(last.at)} />
          <Info k="Result" v={STATUS_TEXT[last.status as BackupStatus]?.title ?? last.status} />
          <Info k="Integrity check" v={last.validation === 'VALID' ? 'Passed' : `Passed, ${last.warnings ?? 0} warning(s)`} />
          <Info k="Size" v={fmtBytes(last.bytes)} />
          <Info k="Records" v={last.records.toLocaleString()} />
          <Info k="Photos & files" v={last.files.toLocaleString()} />
          {last.exclusions?.length ? <Info k="Documented exclusions" v={last.exclusions.join(', ')} /> : null}
          <Info k="Kept" v={last.saved === 'disk' ? 'Saved to your computer' : 'Downloaded'} />
        </dl>
      ) : (
        <p className="text-ink-soft">No usable backup has been made from this browser yet.</p>
      )}
      {latest && latest !== last && (
        <p className="mt-2 text-xs text-burgundy">
          Most recent attempt ({fmtDate(latest.at)}): {latest.v === 2 ? STATUS_TEXT[latest.status as BackupStatus]?.title ?? latest.status : `${latest.status} (made by an older version; not counted)`}.
        </p>
      )}
      <p className="mt-2 text-[11px] text-ink-soft">This history is stored only in this browser on this device. It is not part of any backup.</p>
    </div>
  )
}
const Info = ({ k, v }: { k: string; v: string }) => (
  <div>
    <dt className="text-[11px] uppercase tracking-wide text-ink-soft">{k}</dt>
    <dd className="font-medium">{v}</dd>
  </div>
)

function PlanView({ plan, toDisk, setToDisk, onStart, onCancel }: { plan: Plan; toDisk: boolean; setToDisk: (v: boolean) => void; onStart: () => void; onCancel: () => void }) {
  const readable = plan.tables.filter((t) => t.status === 'ok')
  const other = plan.tables.filter((t) => t.status !== 'ok')
  const disk = toDisk && canSaveToDisk()
  const tooBigForMemory = !disk && plan.estimatedBytes > MEMORY_MAX
  return (
    <div className="mt-5 space-y-4">
      <h3 className="font-semibold">What will be exported</h3>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat k="Tables" v={`${readable.length}`} sub={`${plan.tables.length} detected`} />
        <Stat k="Records" v={plan.records.toLocaleString()} />
        <Stat k="Photos & files" v={plan.files.length.toLocaleString()} sub={fmtBytes(plan.fileBytes)} />
        <Stat k="Estimated size" v={`≈ ${fmtBytes(plan.estimatedBytes)}`} />
      </dl>
      <details className="text-sm">
        <summary className="cursor-pointer text-ink-soft">Every table ({plan.tables.length})</summary>
        <ul className="mt-2 grid gap-x-6 gap-y-0.5 text-xs sm:grid-cols-2">
          {plan.tables.map((t) => (
            <li key={t.name} className="flex justify-between gap-2">
              <span className="font-mono">{t.name}</span>
              <span className={cx(t.status === 'ok' ? 'text-ink-soft' : t.status === 'excluded' || t.status === 'restricted' ? 'text-[#8a6d1f]' : 'text-burgundy')}>
                {t.status === 'ok' ? t.count?.toLocaleString() : t.status === 'excluded' ? 'excluded: secrets (documented)' : t.status === 'restricted' ? 'private by design: partly rebuilt from profiles' : t.status === 'missing' ? 'NOT FOUND in database' : t.status === 'inaccessible' ? 'ACCESS REFUSED' : 'CANNOT BE READ'}
              </span>
            </li>
          ))}
        </ul>
      </details>
      {other.some((t) => t.status === 'excluded' || t.status === 'restricted') && (
        <p className="text-xs text-ink-soft">
          {other.filter((t) => t.status === 'excluded' || t.status === 'restricted').map((t) => t.name).join(' and ')} cannot be part of any backup made from the app (documented in the backup). The best possible result for your project is therefore “COMPLETE WITH EXCLUSIONS”.
        </p>
      )}
      {other.some((t) => t.status === 'missing' || t.status === 'inaccessible' || t.status === 'failed') && (
        <p className="text-sm text-burgundy">
          {other.filter((t) => t.status === 'missing' || t.status === 'inaccessible' || t.status === 'failed').map((t) => t.name).join(', ')} cannot be read right now. You can still run the backup, but it will be marked INCOMPLETE. Nothing will be changed to work around it.
        </p>
      )}
      {plan.discovery.note && <p className="text-xs text-ink-soft">{plan.discovery.note}</p>}
      {plan.listingErrors.length > 0 && <p className="text-sm text-burgundy">{plan.listingErrors.length} Storage folder(s) could not be listed.</p>}
      {plan.tooLarge && <p className="text-sm text-burgundy">This is larger than a single ZIP can hold (4 GB). Please ask for a split backup.</p>}
      <ReadOnlyNote />

      <fieldset className="space-y-2 text-sm">
        <legend className="mb-1 font-semibold">Where to save it</legend>
        {canSaveToDisk() && (
          <label className="flex items-start gap-2">
            <input type="radio" name="dest" checked={disk} onChange={() => setToDisk(true)} className="mt-1" />
            <span>
              <b>Save straight to a file on this computer</b> <span className="text-ink-soft">(recommended — written piece by piece, so even a large backup needs little memory)</span>
            </span>
          </label>
        )}
        <label className="flex items-start gap-2">
          <input type="radio" name="dest" checked={!disk} onChange={() => setToDisk(false)} className="mt-1" />
          <span>
            <b>Normal download when it is ready</b> <span className="text-ink-soft">(the whole ZIP is held in this tab’s memory until you download it)</span>
          </span>
        </label>
        {!canSaveToDisk() && <p className="text-xs text-ink-soft">This browser can’t write straight to disk. For large backups use Chrome or Edge on a computer.</p>}
        {!disk && plan.estimatedBytes > MEMORY_WARN && !tooBigForMemory && (
          <p className="text-xs text-[#8a6d1f]">About {fmtBytes(plan.estimatedBytes)} will be held in memory. That is fine on a computer; on a phone it may fail.</p>
        )}
        {tooBigForMemory && <p className="text-sm text-burgundy">Too large to build safely in memory ({fmtBytes(plan.estimatedBytes)}). Open Vision Board in Chrome or Edge on a computer and choose “Save straight to a file”.</p>}
      </fieldset>

      <div className="flex flex-wrap gap-2">
        <button className="btn-accent min-h-[44px] rounded-full px-6" disabled={plan.tooLarge || tooBigForMemory} onClick={onStart}>
          {disk ? <HardDrive size={18} /> : <Download size={18} />} Start backup
        </button>
        <button className="btn-ghost min-h-[44px]" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}
const Stat = ({ k, v, sub }: { k: string; v: string; sub?: string }) => (
  <div className="rounded-md border border-ink/10 px-3 py-2">
    <dt className="text-[11px] uppercase tracking-wide text-ink-soft">{k}</dt>
    <dd className="text-lg font-semibold">{v}</dd>
    {sub && <dd className="text-[11px] text-ink-soft">{sub}</dd>}
  </div>
)

function RunningView({ p, failed, onDecide, onCancel }: { p: Progress; failed?: FileResult[]; onDecide: (c: 'retry' | 'continue') => void; onCancel: () => void }) {
  const idx = STAGES.findIndex((s) => s.id === p.stage)
  const errors = p.issues.filter((i) => i.level === 'error')
  const warnings = p.issues.filter((i) => i.level === 'warning')
  return (
    <div className="mt-5 space-y-4" aria-live="polite">
      <div>
        <div className="mb-1 flex justify-between text-sm">
          <span className="font-semibold">{p.operation}</span>
          <span className="tabular-nums text-ink-soft">{Math.round(p.overall * 100)}%</span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.overall * 100)}>
          <div className="h-full rounded-full bg-forest transition-[width] duration-300" style={{ width: `${p.overall * 100}%` }} />
        </div>
        {p.current && <p className="mt-1 truncate font-mono text-xs text-ink-soft">{p.current}</p>}
      </div>
      <ol className="grid gap-1 text-sm sm:grid-cols-2">
        {STAGES.map((s, i) => (
          <li key={s.id} className={cx('flex items-center gap-2', i > idx && 'text-ink-soft/60')}>
            {i < idx ? <CheckCircle2 size={16} className="text-forest" /> : i === idx ? <Loader2 size={16} className="animate-spin" /> : <Circle size={16} />}
            {i + 1}. {s.label}
          </li>
        ))}
      </ol>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Stat k="Tables" v={`${p.tablesDone} / ${p.tablesTotal}`} />
        <Stat k="Records" v={p.records.toLocaleString()} />
        <Stat k="Files" v={`${p.filesDone} / ${p.filesTotal}`} sub={fmtBytes(p.bytes)} />
        <Stat k="Problems" v={`${errors.length} · ${warnings.length}`} sub="errors · warnings" />
      </dl>
      {failed && failed.length > 0 && (
        <div className="rounded-md border border-burgundy/30 bg-burgundy/5 p-3 text-sm">
          <p className="font-semibold text-burgundy">{failed.length} file(s) could not be downloaded after several tries.</p>
          <ul className="mt-1 max-h-28 overflow-auto font-mono text-xs">
            {failed.slice(0, 50).map((f) => (
              <li key={f.path}>
                {f.path} — {f.error}
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn-accent rounded-full" onClick={() => onDecide('retry')}>
              <RotateCcw size={16} /> Retry these files
            </button>
            <button className="btn-ghost" onClick={() => onDecide('continue')}>
              Finish without them (backup will be INCOMPLETE)
            </button>
          </div>
        </div>
      )}
      <Issues errors={errors} warnings={warnings} />
      <button className="btn-ghost text-burgundy" onClick={onCancel}>
        Cancel backup
      </button>
    </div>
  )
}

function Issues({ errors, warnings }: { errors: { target: string; message: string }[]; warnings: { target: string; message: string }[] }) {
  if (!errors.length && !warnings.length) return null
  return (
    <div className="space-y-2 text-sm">
      {errors.length > 0 && (
        <details open className="rounded-md border border-burgundy/30 px-3 py-2">
          <summary className="cursor-pointer font-semibold text-burgundy">Errors ({errors.length})</summary>
          <ul className="mt-1 max-h-48 space-y-1 overflow-auto text-xs">
            {errors.map((e, i) => (
              <li key={i}>
                <b className="font-mono">{e.target}</b>: {e.message}
              </li>
            ))}
          </ul>
        </details>
      )}
      {warnings.length > 0 && (
        <details className="rounded-md border border-ink/15 px-3 py-2">
          <summary className="cursor-pointer font-semibold text-[#8a6d1f]">Warnings ({warnings.length})</summary>
          <ul className="mt-1 max-h-48 space-y-1 overflow-auto text-xs">
            {warnings.map((e, i) => (
              <li key={i}>
                <b className="font-mono">{e.target}</b>: {e.message}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function StatusBanner({ status, reasons, note }: { status: BackupStatus; reasons: string[]; note?: string }) {
  const tone = status === 'COMPLETE' ? 'forest' : status === 'COMPLETE_WITH_EXCLUSIONS' ? 'forestSoft' : status === 'INCOMPLETE' ? 'gold' : 'burgundy'
  const Icon = status === 'COMPLETE' || status === 'COMPLETE_WITH_EXCLUSIONS' ? CheckCircle2 : status === 'INCOMPLETE' ? AlertTriangle : XCircle
  return (
    <div
      className={cx(
        'flex items-start gap-3 rounded-md border p-4',
        tone === 'forest' && 'border-forest/40 bg-forest/5',
        tone === 'forestSoft' && 'border-forest/30 bg-forest/[0.03]',
        tone === 'gold' && 'border-[#c9a227]/50 bg-[#c9a227]/10',
        tone === 'burgundy' && 'border-burgundy/40 bg-burgundy/5',
      )}
      data-status={status}
    >
      <Icon size={28} className={cx('shrink-0', tone === 'gold' ? 'text-[#8a6d1f]' : tone === 'burgundy' ? 'text-burgundy' : 'text-forest')} />
      <div>
        <p className="text-xl font-semibold tracking-wide" data-testid="backup-status">{STATUS_TEXT[status].title}</p>
        <p className="text-sm">{STATUS_TEXT[status].short}</p>
        {note && <p className="mt-1 text-sm">{note}</p>}
        {reasons.length > 0 && (
          <ul className="mt-1 list-disc pl-5 text-sm">
            {reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function Checks({ report }: { report: ValidationReport }) {
  return (
    <div className="rounded-md border border-ink/15 text-sm">
      <p className="border-b border-ink/10 px-3 py-2 text-xs text-ink-soft">
        Independent re-check of the ZIP: {report.tablesChecked} tables · {report.recordsChecked.toLocaleString()} records · {report.filesOk} of {report.filesExpected} files verified by SHA-256 · every entry’s ZIP checksum
      </p>
      <ul>
        {(Object.keys(CHECK_LABELS) as CheckId[]).map((id) => {
          const c = report.checks[id]
          const info = id === 'exclusions' || id === 'limitations'
          return (
            <li key={id} className="border-b border-ink/5 last:border-0">
              <details>
                <summary className="flex cursor-pointer items-center gap-2 px-3 py-1.5">
                  {c.state === 'fail' ? <XCircle size={15} className="text-burgundy" /> : c.state === 'warn' ? <AlertTriangle size={15} className="text-[#8a6d1f]" /> : <CheckCircle2 size={15} className="text-forest" />}
                  <span className="font-medium">{CHECK_LABELS[id]}</span>
                  <span className="ml-auto text-xs text-ink-soft">
                    {c.state === 'fail' ? 'failed' : c.state === 'warn' ? 'needs attention' : info ? (c.messages.length ? `${c.messages.length} documented` : 'none') : 'passed'}
                  </span>
                </summary>
                {c.messages.length > 0 && (
                  <ul className="max-h-48 list-disc overflow-auto px-8 pb-2 text-xs">
                    {c.messages.slice(0, 200).map((m, i) => (
                      <li key={i} className={c.state === 'fail' ? 'text-burgundy' : ''}>
                        {m}
                      </li>
                    ))}
                  </ul>
                )}
              </details>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function ResultView({ run, report, final, url, savedAs, onAgain }: { run: RunResult; report: ValidationReport | null; final: BackupStatus; url: string | null; savedAs: string | null; onAgain: () => void }) {
  const t = run.manifest?.totals
  const errors = run.issues.filter((i) => i.level === 'error')
  const warnings = run.issues.filter((i) => i.level === 'warning')
  const reasons = Array.from(new Set([...(final === run.status ? run.reasons : []), ...(report?.reasons ?? []), ...(report?.result === 'INVALID' ? ['The finished ZIP failed its integrity re-check (see below).'] : [])]))
  const exclusions = report?.exclusions ?? run.exclusions
  return (
    <div className="mt-5 space-y-4">
      <StatusBanner status={final} reasons={final === 'FAILED' && !report ? run.reasons : reasons} />

      {exclusions.length > 0 && final !== 'FAILED' && (
        <div className="rounded-md border border-ink/15 p-3 text-sm">
          <p className="font-semibold">Not in this backup, by design</p>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {exclusions.map((x) => (
              <li key={x.table}>
                <b className="font-mono">{x.table}</b> — {x.why}
              </li>
            ))}
            <li>Passwords and sign-in sessions (kept by Supabase Auth; never exportable).</li>
          </ul>
        </div>
      )}

      {t && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat k="Tables" v={`${t.tables_included}`} sub={`${t.tables_seen} seen`} />
          <Stat k="Records" v={t.records.toLocaleString()} />
          <Stat k="Files" v={`${t.storage_files_exported} / ${t.storage_files_found}`} sub={fmtBytes(t.storage_bytes_exported)} />
          <Stat k="ZIP size" v={run.zip ? fmtBytes(run.zip.size) : '—'} />
        </dl>
      )}

      {report && <Checks report={report} />}

      <Issues errors={errors} warnings={warnings} />

      <div className="flex flex-wrap items-center gap-2">
        {url && run.zip && (
          <a
            className={cx('min-h-[44px] rounded-full px-6', isUsable(final) ? 'btn-accent' : 'btn-ghost border border-burgundy/40 text-burgundy')}
            href={url}
            download={backupFileName(new Date(run.manifest?.created_at ?? Date.now()))}
          >
            <Download size={18} /> {isUsable(final) ? 'Download backup' : 'Download INCOMPLETE backup'} ({fmtBytes(run.zip.size)})
          </a>
        )}
        {savedAs && final !== 'FAILED' && (
          <p className="flex items-center gap-2 text-sm">
            <HardDrive size={16} /> Saved on this computer as <b>{savedAs}</b>
            {!isUsable(final) && <span className="text-burgundy">— INCOMPLETE, keep your previous backup</span>}.
          </p>
        )}
        {savedAs && final === 'FAILED' && <p className="text-sm text-burgundy">The file {savedAs} was written but is not a usable backup. Delete it and create a new backup.</p>}
        <button className="btn-ghost min-h-[44px]" onClick={onAgain}>
          {isUsable(final) ? 'Done' : 'Try again'}
        </button>
      </div>
      {isUsable(final) && <p className="text-xs text-ink-soft">Keep this file somewhere other than this computer too, such as an external drive or your own cloud storage.</p>}
    </div>
  )
}

function CheckFile({ disabled }: { disabled: boolean }) {
  const [state, setState] = useState<{ busy: boolean; name?: string; frac?: number; report?: ValidationReport }>({ busy: false })
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="mt-6 border-t border-ink/10 pt-4">
      <h3 className="mb-1 font-semibold">Check a backup file</h3>
      <p className="mb-2 text-xs text-ink-soft">Pick a backup ZIP from your computer to confirm it opens and that every table, photo and hash is intact. This only reads the file.</p>
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          setState({ busy: true, name: f.name, frac: 0 })
          const report = await validateBackup(f, (frac) => setState((s) => ({ ...s, frac })))
          setState({ busy: false, name: f.name, report })
        }}
      />
      <button className="btn-ghost min-h-[44px]" disabled={disabled || state.busy} onClick={() => input.current?.click()}>
        {state.busy ? <Loader2 size={16} className="animate-spin" /> : <FileSearch size={16} />} {state.busy ? `Checking… ${Math.round((state.frac ?? 0) * 100)}%` : 'Choose a backup file'}
      </button>
      {state.report && (
        <div className="mt-3 space-y-2 text-sm">
          <StatusBanner
            status={finalStatus(state.report.status, { status: state.report.status, result: state.report.result, zipFailed: state.report.checks.zip.state === 'fail' })}
            reasons={state.report.reasons}
            note={`${state.name}${state.report.claimedStatus ? ` · the backup itself says ${state.report.claimedStatus}` : ''}`}
          />
          <Checks report={state.report} />
          <p className="font-semibold">
            Integrity: {state.report.result === 'VALID' ? 'passed' : state.report.result === 'VALID_WITH_WARNINGS' ? 'passed, with warnings' : 'FAILED'}
          </p>
          <p className="text-xs text-ink-soft">
            {state.report.createdAt ? `Created ${fmtDate(state.report.createdAt)} · ` : ''}
            {state.report.tablesChecked} tables · {state.report.recordsChecked.toLocaleString()} records · {state.report.filesOk} of {state.report.filesExpected} files verified · {fmtBytes(state.report.bytes)}
          </p>
        </div>
      )}
    </div>
  )
}

