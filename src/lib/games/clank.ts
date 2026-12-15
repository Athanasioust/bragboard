// Clank! lives in ../clank (and ../clankStats); re-exported here so every special game
// can be found in src/lib/games/. Existing imports of ../clank keep working.
import type { AppData, Game, Session } from '../types'
import { isClank, outcomeFromValues } from '../clank'

export * from '../clank'
export * from '../clankStats'

// ---------------------------------------------------------------------
// Maps (the original Clank! board game only, not Clank! Catacombs)
// ---------------------------------------------------------------------

/** The original Clank! (any Clank! title except Catacombs): the one played on a map. */
export const isClankBoardGame = (g: Pick<Game, 'name'> | null | undefined) => !!g && isClank(g) && !/catacombs/i.test(g.name)

export interface ClankMap {
  id: string
  name: string
  box: string
}

/** Every map, by box. One list so names are easy to change later; ids are stored and must stay. */
export const CLANK_MAPS: readonly ClankMap[] = [
  { id: 'day', name: 'Day', box: 'Base game' },
  { id: 'night', name: 'Night', box: 'Base game' },
  { id: 'sunken_a', name: 'Sunken Treasures (Side A)', box: 'Sunken Treasures' },
  { id: 'sunken_b', name: 'Sunken Treasures (Side B)', box: 'Sunken Treasures' },
  { id: 'mummy_a', name: "Mummy's Curse (Side A)", box: "The Mummy's Curse" },
  { id: 'mummy_b', name: "Mummy's Curse (Side B)", box: "The Mummy's Curse" },
  { id: 'dwarven_mine', name: 'Dwarven Mine', box: 'Expeditions: Gold and Silk' },
  { id: 'spider_queen', name: "Spider Queen's Lair", box: 'Expeditions: Gold and Silk' },
  { id: 'jungle', name: 'Jungle', box: 'Expeditions: Temple of the Ape Lords' },
  { id: 'temple', name: 'Temple', box: 'Expeditions: Temple of the Ape Lords' },
]

export const NIGHT_MAP = 'night'
export const UNKNOWN_MAP_LABEL = 'Unknown map'
export const PICK_MAP_MESSAGE = 'Pick the map'

const MAP_BY_ID = new Map(CLANK_MAPS.map((m) => [m.id, m]))

export const findClankMap = (id: unknown): ClankMap | undefined => (typeof id === 'string' ? MAP_BY_ID.get(id) : undefined)

/** The map a session was played on, or null (old sessions, unknown ids, other games). */
export function clankMapOf(session: Pick<Session, 'game_options'> | null | undefined): ClankMap | null {
  const o = session?.game_options
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null
  return findClankMap((o as Record<string, unknown>).map) ?? null
}

/** The map's name, or "Unknown map". */
export const clankMapName = (session: Pick<Session, 'game_options'> | null | undefined) => clankMapOf(session)?.name ?? UNKNOWN_MAP_LABEL

/** game_options to save for a Clank! session. */
export const clankGameOptions = (map: string): Record<string, unknown> => ({ map })

export interface ClankMapRow {
  /** null for sessions without a (known) map. */
  map: ClankMap | null
  name: string
  games: number
  /** Average score of the winners, null without scored wins. */
  avgWinningScore: number | null
  /** Share of player entries that escaped / died in the Depths; null when no outcome is known. */
  escapeRate: number | null
  depthsRate: number | null
}

/**
 * Per map of one Clank! game (or every Clank! board game without a gameId): games played,
 * average winning score, escape rate and death-in-the-Depths rate. Maps in list order, only
 * those played; an "Unknown map" row last, only when such games exist.
 */
export function clankMapStats(data: AppData, gameId?: string): ClankMapRow[] {
  const boardGames = new Set(data.games.filter(isClankBoardGame).map((g) => g.id))
  const acc = new Map<string, { games: number; winScores: number[]; known: number; escaped: number; depths: number }>()
  for (const s of data.sessions) {
    if (gameId ? s.game_id !== gameId : !boardGames.has(s.game_id)) continue
    const key = clankMapOf(s)?.id ?? ''
    const r = acc.get(key) ?? { games: 0, winScores: [], known: 0, escaped: 0, depths: 0 }
    r.games++
    for (const e of s.players ?? []) {
      if (e.is_winner && typeof e.score === 'number' && Number.isFinite(e.score)) r.winScores.push(e.score)
      const outcome = outcomeFromValues(e.custom_values)
      if (!outcome) continue
      r.known++
      if (outcome === 'escaped') r.escaped++
      if (outcome === 'depths') r.depths++
    }
    acc.set(key, r)
  }
  const row = (map: ClankMap | null, r: NonNullable<ReturnType<typeof acc.get>>): ClankMapRow => ({
    map,
    name: map?.name ?? UNKNOWN_MAP_LABEL,
    games: r.games,
    avgWinningScore: r.winScores.length ? r.winScores.reduce((a, b) => a + b, 0) / r.winScores.length : null,
    escapeRate: r.known ? r.escaped / r.known : null,
    depthsRate: r.known ? r.depths / r.known : null,
  })
  const rows = CLANK_MAPS.filter((m) => acc.has(m.id)).map((m) => row(m, acc.get(m.id)!))
  const unknown = acc.get('')
  if (unknown) rows.push(row(null, unknown))
  return rows
}
