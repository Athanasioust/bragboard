export const pct = (v: number) => `${Math.round(v * 100)}%`
export const num = (v: number | null | undefined, digits = 1) =>
  v == null ? '–' : Number.isInteger(v) ? String(v) : v.toFixed(digits)
export const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}
