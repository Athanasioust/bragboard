import type { AppData, Game, Session } from '../types'
import type { ComputedResult } from '../scoring'
import { hasExpansion } from '../clank'

// Catan: the first player to reach the target VP on their own turn wins.
// Base game 10 VP, Cities & Knights 13 VP. Exactly one winner.

/** Any Catan title, recognised by name. */
export const isCatan = (g: Pick<Game, 'name'> | null | undefined) => !!g && /catan/i.test(g.name)

export const CITIES_KNIGHTS = 'cities_knights'
export const CATAN_EXPANSIONS = [{ id: CITIES_KNIGHTS, name: 'Cities & Knights' }] as const
export const MAX_CATAN_VP = 30

export const catanExpansionName = (id: string) => CATAN_EXPANSIONS.find((e) => e.id === id)?.name

/** Victory points needed to win: 13 with Cities & Knights, 10 otherwise. */
export function catanTarget(expansions: readonly string[] | null | undefined): number {
  return Array.isArray(expansions) && expansions.includes(CITIES_KNIGHTS) ? 13 : 10
}

/** A Catan score is a whole number from 0 to 30. */
export const isValidCatanScore = (v: number | null) => v === null || (Number.isInteger(v) && v >= 0 && v <= MAX_CATAN_VP)

/** Players tied for the highest score (empty when the top score is held by one player or nobody scored). */
export function catanTopTie(entries: { player_id: string; score: number | null }[]): string[] {
  const scored = entries.filter((e): e is { player_id: string; score: number } => typeof e.score === 'number' && Number.isFinite(e.score))
  if (scored.length === 0) return []
  const top = Math.max(...scored.map((e) => e.score))
  const tied = scored.filter((e) => e.score === top).map((e) => e.player_id)
  return tied.length > 1 ? tied : []
}

export const CATAN_TIE_MESSAGE =
  'Only one player can win in Catan. Tap "Adjust results" and mark the single winner (the one who reached the target on their turn).'
export const CATAN_ONE_WINNER_MESSAGE = 'Only one player can win in Catan: mark exactly one winner.'

/**
 * Why these results can't be saved for Catan, or null when they can.
 * Without the override a tie for first must be settled first; with it, exactly one winner is needed.
 */
export function catanResultProblem(results: Pick<ComputedResult, 'is_winner'>[], override: boolean): string | null {
  if (results.length === 0) return null
  const winners = results.filter((r) => r.is_winner).length
  if (winners === 1) return null
  if (!override && winners > 1) return CATAN_TIE_MESSAGE
  return CATAN_ONE_WINNER_MESSAGE
}

/** Nobody reached the target (only once at least one score is entered). */
export function nobodyReachedTarget(scores: (number | null)[], target: number): boolean {
  const nums = scores.filter((s): s is number => typeof s === 'number' && Number.isFinite(s))
  return nums.length > 0 && Math.max(...nums) < target
}

// ---------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------

const isCK = (s: Pick<Session, 'expansions'>) => hasExpansion(s, CITIES_KNIGHTS)

/** Average score of the winners, or null without scored wins. */
export function averageWinningScore(data: AppData, gameId: string, filter?: (s: Session) => boolean): { avg: number; games: number } | null {
  const scores = data.sessions
    .filter((s) => s.game_id === gameId && (!filter || filter(s)))
    .flatMap((s) => s.players.filter((p) => p.is_winner && typeof p.score === 'number' && Number.isFinite(p.score)).map((p) => p.score as number))
  return scores.length ? { avg: scores.reduce((a, b) => a + b, 0) / scores.length, games: scores.length } : null
}

export interface VariantRecord {
  played: number
  wins: number
}

export interface CatanVariantRow {
  playerId: string
  base: VariantRecord
  citiesKnights: VariantRecord
}

/** True when this game has both base and Cities & Knights sessions. */
export function hasBothVariants(data: AppData, gameId: string): boolean {
  const sessions = data.sessions.filter((s) => s.game_id === gameId)
  return sessions.some(isCK) && sessions.some((s) => !isCK(s))
}

/** Per player: games and wins in base Catan and with Cities & Knights. Most games first. */
export function catanVariantWinRates(data: AppData, gameId: string): CatanVariantRow[] {
  const rows = new Map<string, CatanVariantRow>()
  for (const s of data.sessions) {
    if (s.game_id !== gameId) continue
    const ck = isCK(s)
    for (const e of s.players) {
      const r = rows.get(e.player_id) ?? { playerId: e.player_id, base: { played: 0, wins: 0 }, citiesKnights: { played: 0, wins: 0 } }
      const v = ck ? r.citiesKnights : r.base
      v.played++
      if (e.is_winner) v.wins++
      rows.set(e.player_id, r)
    }
  }
  return [...rows.values()].sort(
    (a, b) => b.base.played + b.citiesKnights.played - (a.base.played + a.citiesKnights.played) || a.playerId.localeCompare(b.playerId),
  )
}

export const isCitiesKnightsSession = isCK
