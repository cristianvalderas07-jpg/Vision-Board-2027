export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export function fmtDate(d: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!d) return ''
  const date = d.length === 10 ? new Date(d + 'T12:00:00') : new Date(d)
  return date.toLocaleDateString('en-GB', opts)
}

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`
  return fmtDate(iso, { day: 'numeric', month: 'short' })
}

export const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const MONTHS_2027 = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`)
export const monthName = (m: string, style: 'long' | 'short' = 'long') =>
  new Date(m + '-15T12:00:00').toLocaleDateString('en-GB', { month: style })

export function greeting() {
  const h = new Date().getHours()
  return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

/** Position between two neighbours, for drag-to-reorder without renumbering everything */
export function between(a: number | undefined, b: number | undefined) {
  if (a === undefined && b === undefined) return 1
  if (a === undefined) return b! - 1
  if (b === undefined) return a + 1
  return (a + b) / 2
}

export const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0)
