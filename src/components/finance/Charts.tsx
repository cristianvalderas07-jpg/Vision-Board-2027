// Small hand-made SVG charts (no chart library). They only ever draw the numbers they're given.
import { useState } from 'react'
import { fmtMoney } from '../../lib/finance'

const INCOME = '#4f9a6a'
const EXPENSE = '#c0603c'
const LINE = 'rgb(var(--accent))'

const monthLabel = (mk: string) => new Date(`${mk}-15T12:00:00`).toLocaleDateString(undefined, { month: 'short' })

function niceMax(v: number) {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}

/** grouped bars: income and spending per month */
export function IncomeExpenseBars({ data, currency }: { data: { month: string; income: number; expenses: number }[]; currency: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 640
  const H = 220
  const pad = { l: 8, r: 8, t: 12, b: 26 }
  const max = niceMax(Math.max(1, ...data.map((d) => Math.max(d.income, d.expenses))))
  const bw = (W - pad.l - pad.r) / Math.max(1, data.length)
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - Math.max(0, v) / max)
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Income and spending by month">
        {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1={pad.l} x2={W - pad.r} y1={y(max * f)} y2={y(max * f)} stroke="currentColor" strokeOpacity={0.08} />)}
        {data.map((d, i) => {
          const x = pad.l + i * bw
          const w = Math.min(22, bw * 0.32)
          return (
            <g key={d.month} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => setHover(i)}>
              <rect x={x} y={pad.t} width={bw} height={H - pad.t - pad.b} fill="transparent" />
              <rect x={x + bw / 2 - w - 1} y={y(d.income)} width={w} height={H - pad.b - y(d.income)} rx={3} fill={INCOME} opacity={hover == null || hover === i ? 1 : 0.4} />
              <rect x={x + bw / 2 + 1} y={y(d.expenses)} width={w} height={H - pad.b - y(d.expenses)} rx={3} fill={EXPENSE} opacity={hover == null || hover === i ? 1 : 0.4} />
              <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize={11} fill="currentColor" opacity={0.6}>{monthLabel(d.month)}</text>
            </g>
          )
        })}
      </svg>
      <figcaption className="mt-1 flex flex-wrap items-center gap-3 text-xs text-ink-soft">
        <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: INCOME }} /> Income</span>
        <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: EXPENSE }} /> Spending</span>
        {hover != null && data[hover] && (
          <span className="ml-auto text-ink" aria-live="polite">
            {new Date(`${data[hover].month}-15T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}: {fmtMoney(data[hover].income, currency)} in · {fmtMoney(data[hover].expenses, currency)} out
          </span>
        )}
      </figcaption>
    </figure>
  )
}

/** one line over time (e.g. cumulative savings), with an optional second dashed line */
export function LineChart({ points, currency, label, second, secondLabel, xLabel }: { points: { x: string; y: number }[]; currency: string; label: string; second?: { x: string; y: number }[]; secondLabel?: string; xLabel?: (x: string) => string }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 640
  const H = 220
  const pad = { l: 8, r: 8, t: 14, b: 26 }
  const all = [...points, ...(second ?? [])].map((p) => p.y)
  const lo = Math.min(0, ...all)
  const hi = niceMax(Math.max(1, ...all))
  const n = Math.max(1, points.length - 1)
  const x = (i: number) => pad.l + ((W - pad.l - pad.r) * i) / n
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / (hi - lo || 1))
  const path = (ps: { y: number }[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ')
  const every = Math.max(1, Math.ceil(points.length / 8))
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        {lo < 0 && <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity={0.25} />}
        {[0.5, 1].map((f) => <line key={f} x1={pad.l} x2={W - pad.r} y1={y(hi * f)} y2={y(hi * f)} stroke="currentColor" strokeOpacity={0.08} />)}
        {second && <path d={path(second)} fill="none" stroke="currentColor" strokeOpacity={0.45} strokeWidth={2} strokeDasharray="5 5" />}
        <path d={path(points)} fill="none" stroke={LINE} strokeWidth={2.5} />
        {points.map((p, i) => (
          <g key={i} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
            <rect x={x(i) - (W / n) / 2} y={pad.t} width={W / n} height={H - pad.t - pad.b} fill="transparent" />
            {(hover === i || points.length <= 14) && <circle cx={x(i)} cy={y(p.y)} r={hover === i ? 4.5 : 2.5} fill={LINE} />}
            {i % every === 0 && <text x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill="currentColor" opacity={0.6}>{xLabel ? xLabel(p.x) : p.x}</text>}
          </g>
        ))}
      </svg>
      <figcaption className="mt-1 flex flex-wrap items-center gap-3 text-xs text-ink-soft">
        <span className="flex items-center gap-1"><i className="h-0.5 w-4" style={{ background: LINE }} /> {label}</span>
        {second && <span className="flex items-center gap-1"><i className="h-0 w-4 border-t-2 border-dashed border-current opacity-60" /> {secondLabel}</span>}
        {hover != null && points[hover] && (
          <span className="ml-auto text-ink" aria-live="polite">
            {xLabel ? xLabel(points[hover].x) : points[hover].x}: {fmtMoney(points[hover].y, currency)}{second?.[hover] ? ` · ${secondLabel} ${fmtMoney(second[hover].y, currency)}` : ''}
          </span>
        )}
      </figcaption>
    </figure>
  )
}

/** horizontal bars, biggest first (spending by category) */
export function CategoryBars({ rows, currency, total }: { rows: { id: string; name: string; color: string; value: number; prev?: number }[]; currency: string; total: number }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="space-y-2" aria-label="Spending by category">
      {rows.map((r) => (
        <li key={r.id}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="flex items-center gap-1.5 truncate"><i className="h-2 w-2 shrink-0 rounded-full" style={{ background: r.color }} /> {r.name}</span>
            <span className="shrink-0 tabular-nums">
              {fmtMoney(r.value, currency)} <span className="text-xs text-ink-soft">{total > 0 ? `${Math.round((r.value / total) * 100)}%` : ''}</span>
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-ink/[.06]">
            <div className="h-2 rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: r.color }} />
          </div>
          {r.prev != null && r.prev > 0 && <div className="mt-0.5 text-[11px] text-ink-soft">previous period {fmtMoney(r.prev, currency)}</div>}
        </li>
      ))}
    </ul>
  )
}

export function Meter({ pct, label, warnAt = 90, good }: { pct: number; label: string; warnAt?: number; good?: boolean }) {
  const c = good ? 'rgb(var(--accent))' : pct >= 100 ? '#b8452f' : pct >= warnAt ? '#d08a3c' : pct >= 75 ? '#c99a2e' : '#4f9a6a'
  return (
    <div className="h-2.5 w-full rounded-full bg-ink/[.07]" role="meter" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-2.5 rounded-full transition-[width]" style={{ width: `${Math.min(100, pct)}%`, background: c }} />
    </div>
  )
}

const PALETTE = ['rgb(var(--accent))', '#4f9a6a', '#8a5fb0', '#d08a3c']
/** several lines on one chart (scenario comparison) */
export function MultiLine({ series, currency, label }: { series: { name: string; points: number[] }[]; currency: string; label: string }) {
  const W = 640
  const H = 230
  const pad = { l: 8, r: 8, t: 14, b: 26 }
  const all = series.flatMap((s) => s.points)
  const lo = Math.min(0, ...all)
  const hi = niceMax(Math.max(1, ...all))
  const n = Math.max(1, Math.max(...series.map((s) => s.points.length)) - 1)
  const x = (i: number) => pad.l + ((W - pad.l - pad.r) * i) / n
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / (hi - lo || 1))
  const every = Math.max(1, Math.ceil((n + 1) / 8))
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label}>
        {lo < 0 && <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity={0.25} />}
        {[0.5, 1].map((f) => <line key={f} x1={pad.l} x2={W - pad.r} y1={y(hi * f)} y2={y(hi * f)} stroke="currentColor" strokeOpacity={0.08} />)}
        {series.map((s, k) => <path key={s.name} d={s.points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(' ')} fill="none" stroke={PALETTE[k % PALETTE.length]} strokeWidth={2.5} />)}
        {Array.from({ length: n + 1 }, (_, i) => i).filter((i) => i % every === 0).map((i) => <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill="currentColor" opacity={0.6}>{i === 0 ? 'now' : `m${i}`}</text>)}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-3 text-xs text-ink-soft">
        {series.map((s, k) => <span key={s.name} className="flex items-center gap-1"><i className="h-0.5 w-4" style={{ background: PALETTE[k % PALETTE.length] }} /> {s.name}: {fmtMoney(s.points.at(-1) ?? 0, currency)}</span>)}
      </figcaption>
    </figure>
  )
}
