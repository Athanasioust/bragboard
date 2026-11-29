export const PLAYER_COLORS = [
  '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#22c55e', '#14b8a6',
  '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899',
]

export const PLAYER_EMOJIS = [
  '🦊', '🐻', '🐼', '🐸', '🦁', '🐯', '🐙', '🦄', '🐲', '🦉', '🐧', '🐢',
  '👑', '🎩', '🧙', '🥷', '🤖', '👽', '💀', '🔥', '⚡', '🌈', '🍕', '🎲',
]

/** Pick readable text color for a background. */
export function contrastText(hex: string) {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#0b0f1a' : '#ffffff'
}

export function withAlpha(hex: string, alpha: number) {
  const a = Math.round(alpha * 255).toString(16).padStart(2, '0')
  return `${hex}${a}`
}
