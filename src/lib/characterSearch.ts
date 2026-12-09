// Search helper for the CharacterPicker (pure, so it can be unit tested).

export interface CharacterOption {
  name: string
  /** The set or box the character comes from, shown as a small grey label. */
  set?: string
}

const isWordChar = (ch: string) => /[\p{L}\p{N}]/u.test(ch)

/**
 * True when `query` starts the name or starts any word in it
 * ("lost" matches "The Lost", "esau" matches "Jacob & Esau", "bo" matches "Bum-bo").
 * Case-insensitive. An empty query matches everything.
 */
export function matchesWordPrefix(name: string, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const n = name.toLowerCase()
  for (let i = n.indexOf(q); i !== -1; i = n.indexOf(q, i + 1)) {
    if (i === 0 || !isWordChar(n[i - 1])) return true
  }
  return false
}

/**
 * Options matching the query: names whose full name starts with the query first,
 * then the other matches; each group alphabetical.
 */
export function filterCharacters<T extends CharacterOption>(options: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase()
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  const matches = options.filter((o) => matchesWordPrefix(o.name, q))
  if (!q) return [...matches].sort(byName)
  const starts = matches.filter((o) => o.name.toLowerCase().startsWith(q)).sort(byName)
  const rest = matches.filter((o) => !o.name.toLowerCase().startsWith(q)).sort(byName)
  return [...starts, ...rest]
}

/** A typed character name ready to store: trimmed, inner spaces collapsed, null when empty. */
export function cleanCharacterName(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim().replace(/\s+/g, ' ')
  return s ? s : null
}
