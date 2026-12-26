export function todayISO() {
  const d = new Date()
  return toISODate(d)
}

export function toISODate(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts)
}

export function formatShortDate(iso: string) {
  return formatDate(iso, { day: 'numeric', month: 'short' })
}

export function formatMonth(ym: string) {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short', year: '2-digit' })
}

export function relativeDay(iso: string) {
  const today = todayISO()
  if (iso === today) return 'Today'
  const d = new Date()
  d.setDate(d.getDate() - 1)
  if (iso === toISODate(d)) return 'Yesterday'
  return formatDate(iso)
}

export function formatTime(d: Date) {
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}
