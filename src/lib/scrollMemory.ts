/** Scroll positions by history entry (location.key), so Back can return to the same spot. */
const positions = new Map<string, number>()

export function rememberScroll(key: string) {
  positions.set(key, window.scrollY)
}

export function rememberedScroll(key: string) {
  return positions.get(key) ?? 0
}
