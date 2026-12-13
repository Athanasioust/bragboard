import type { SessionPlayer } from './types'

// Per-character stats shared by every game that has characters (Clank! Adventuring Party, Four Souls, ...).

export interface CharacterRow {
  /** Stable grouping key (an id, or a lower-cased name for free-text characters). */
  characterId: string
  name: string
  icon?: string
  /** Optional accent color for the name (Root factions). */
  color?: string
  played: number
  wins: number
  winRate: number
  /** Average score, or null when none of the plays has a score. */
  avgScore: number | null
}

export interface CharacterPlay {
  /** The character this entry played, or null to skip the entry. */
  character: { id: string; name: string; icon?: string } | null
  entry: Pick<SessionPlayer, 'is_winner' | 'score'>
}

/** Group plays by character: times played, wins, win rate and average score. Most played first. */
export function characterRows(plays: Iterable<CharacterPlay>): CharacterRow[] {
  const rows = new Map<string, { name: string; icon?: string; played: number; wins: number; scoreSum: number; scored: number }>()
  for (const { character, entry } of plays) {
    if (!character) continue
    const r = rows.get(character.id) ?? { name: character.name, icon: character.icon, played: 0, wins: 0, scoreSum: 0, scored: 0 }
    r.played++
    if (entry.is_winner) r.wins++
    if (typeof entry.score === 'number' && Number.isFinite(entry.score)) {
      r.scoreSum += entry.score
      r.scored++
    }
    rows.set(character.id, r)
  }
  return [...rows.entries()]
    .map(([id, r]) => ({
      characterId: id,
      name: r.name,
      ...(r.icon ? { icon: r.icon } : {}),
      played: r.played,
      wins: r.wins,
      winRate: r.played ? r.wins / r.played : 0,
      avgScore: r.scored ? r.scoreSum / r.scored : null,
    }))
    .sort((a, b) => b.played - a.played || b.wins - a.wins || a.name.localeCompare(b.name))
}
