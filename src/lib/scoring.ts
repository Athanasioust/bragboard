import type { CustomValues, Game, ScoringType } from './types'
import { isClankOutcomeGame, outcomeFromValues } from './clank'

export interface ScoreEntry {
  player_id: string
  score: number | null
}

export interface ComputedResult {
  player_id: string
  rank: number
  is_winner: boolean
}

/**
 * Compute ranks and winners for a game from the entered scores.
 * Uses standard competition ranking (1, 1, 3): tied players share a rank,
 * and everyone sharing rank 1 is a winner.
 *
 * - high_wins / low_wins: ordered by score; players without a score rank last.
 * - win_loss: `winners` decides; winners are rank 1, everyone else rank 2.
 * - coop: everybody shares rank 1 and wins or loses together with `coopWon`.
 */
export function computeResults(
  scoringType: ScoringType,
  entries: ScoreEntry[],
  opts: { winners?: string[]; coopWon?: boolean | null } = {},
): ComputedResult[] {
  if (scoringType === 'coop') {
    return entries.map((e) => ({ player_id: e.player_id, rank: 1, is_winner: opts.coopWon === true }))
  }

  if (scoringType === 'win_loss') {
    const winners = new Set(opts.winners ?? [])
    return entries.map((e) => {
      const won = winners.has(e.player_id)
      return { player_id: e.player_id, rank: won ? 1 : winners.size > 0 ? 2 : 1, is_winner: won }
    })
  }

  const dir = scoringType === 'high_wins' ? -1 : 1
  const scored = entries.filter((e) => isNum(e.score))
  const unscored = entries.filter((e) => !isNum(e.score))
  const sorted = [...scored].sort((a, b) => dir * ((a.score as number) - (b.score as number)))

  const results = new Map<string, ComputedResult>()
  sorted.forEach((e, i) => {
    const prev = sorted[i - 1]
    const rank = prev && prev.score === e.score ? results.get(prev.player_id)!.rank : i + 1
    results.set(e.player_id, { player_id: e.player_id, rank, is_winner: rank === 1 })
  })
  const lastRank = sorted.length + 1
  for (const e of unscored) {
    results.set(e.player_id, { player_id: e.player_id, rank: lastRank, is_winner: false })
  }
  // Keep the caller's order.
  return entries.map((e) => results.get(e.player_id)!)
}

/** Recompute ranks from a manual winner selection (used by the override UI). */
export function ranksFromWinners(entries: { player_id: string; rank: number; is_winner: boolean }[]) {
  return entries.map((e) => ({ ...e, rank: e.is_winner ? 1 : Math.max(2, e.rank) }))
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/** Clank!: a player knocked out in the depths (dead) always scores 0. */
export const KNOCKED_OUT_KEY = 'knocked_out_in_depths'

/**
 * True when the game tracks "knocked out in the depths" and this player ended there.
 * For Clank! outcome games the stored outcome takes precedence over the older boolean.
 */
export function isKnockedOut(game: Pick<Game, 'custom_fields'> | undefined, values: CustomValues | undefined): boolean {
  if (!game || !game.custom_fields.some((f) => f.key === KNOCKED_OUT_KEY)) return false
  if (isClankOutcomeGame(game)) return outcomeFromValues(values) === 'depths'
  return values?.[KNOCKED_OUT_KEY] === true
}
