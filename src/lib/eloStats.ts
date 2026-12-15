import type { AppData, Game, Session } from './types'
import { computeRatings, expectedScore, type RatingPoint } from './elo'
import { indexBy } from './stats'

// Stats derived from the Elo replay. Pass a gameId for per-game ratings,
// omit it for overall ratings (all competitive games).

interface ReplayedSession {
  point: RatingPoint
  session: Session
  game: Game
  /** Participants who had a rating before this session. */
  ratedBefore: Set<string>
}

function replay(data: AppData, gameId?: string): ReplayedSession[] {
  const games = indexBy(data.games)
  const sessions = indexBy(data.sessions)
  const { history } = computeRatings(data.sessions, games, gameId)
  const out: ReplayedSession[] = []
  let prev: Record<string, number> = {}
  for (const point of history) {
    const session = sessions.get(point.sessionId)
    const game = session && games.get(session.game_id)
    if (session && game) {
      const ratedBefore = new Set(Object.keys(point.before).filter((pid) => pid in prev))
      out.push({ point, session, game, ratedBefore })
    }
    prev = point.ratings
  }
  return out
}

/** The single winner among the rated participants, or null for ties / no winner. */
function soleWinnerOf(session: Session, before: Record<string, number>): string | null {
  const winners = session.players.filter((p) => p.is_winner && p.player_id in before)
  return winners.length === 1 ? winners[0].player_id : null
}

const soleWinner = (r: ReplayedSession) => soleWinnerOf(r.session, r.point.before)

/** Average Elo win probability of `playerId` against everyone else rated in the session. */
export function winChance(before: Record<string, number>, playerId: string): number | null {
  const opponents = Object.keys(before).filter((pid) => pid !== playerId)
  if (!(playerId in before) || opponents.length === 0) return null
  return opponents.reduce((sum, o) => sum + expectedScore(before[playerId], before[o]), 0) / opponents.length
}

export interface Upset {
  playerId: string
  chance: number
  session: Session
  game: Game
}

/**
 * The sole winner of a rated session and their pre-game win chance. Null when
 * nobody had a rating yet (no information), for ties for first and without a winner.
 * `before`: ratings of the rated participants before the session;
 * `ratedBefore`: those of them who already had a rating.
 */
export function sessionUpset(
  session: Session,
  before: Record<string, number>,
  ratedBefore: ReadonlySet<string>,
): { playerId: string; chance: number } | null {
  if (ratedBefore.size === 0) return null
  const winner = soleWinnerOf(session, before)
  if (!winner) return null
  const chance = winChance(before, winner)
  return chance === null ? null : { playerId: winner, chance }
}

/** The win with the lowest pre-game win chance (see sessionUpset for what counts). */
export function biggestUpset(data: AppData, gameId?: string): Upset | null {
  let best: Upset | null = null
  for (const r of replay(data, gameId)) {
    const upset = sessionUpset(r.session, r.point.before, r.ratedBefore)
    if (!upset) continue
    if (!best || upset.chance < best.chance) best = { ...upset, session: r.session, game: r.game }
  }
  return best
}

export interface PredictionAccuracy {
  correct: number
  total: number
  /** correct / total, or null when no session could be judged. */
  rate: number | null
}

/**
 * How often the highest rated participant (before the session) won.
 * Only sessions with exactly one winner and a clear favorite count.
 */
export function eloPredictionAccuracy(data: AppData, gameId?: string): PredictionAccuracy {
  let correct = 0
  let total = 0
  for (const r of replay(data, gameId)) {
    const winner = soleWinner(r)
    if (!winner) continue
    const entries = Object.entries(r.point.before)
    const top = Math.max(...entries.map(([, v]) => v))
    const favorites = entries.filter(([, v]) => v === top)
    if (favorites.length !== 1) continue
    total++
    if (favorites[0][0] === winner) correct++
  }
  return { correct, total, rate: total ? correct / total : null }
}

export interface PeakRating {
  playerId: string
  rating: number
  date: string
  sessionId: string
}

/** Highest rating each player reached after a session (first time reached wins ties). */
export function peakRatings(data: AppData, gameId?: string): Map<string, PeakRating> {
  const peaks = new Map<string, PeakRating>()
  for (const { point } of replay(data, gameId)) {
    for (const pid of Object.keys(point.deltas)) {
      const rating = point.ratings[pid]
      const cur = peaks.get(pid)
      if (!cur || rating > cur.rating) peaks.set(pid, { playerId: pid, rating, date: point.date, sessionId: point.sessionId })
    }
  }
  return peaks
}

/** The highest rating anyone ever reached (earliest wins ties). */
export function highestRatingEver(data: AppData, gameId?: string): PeakRating | null {
  let best: PeakRating | null = null
  for (const p of peakRatings(data, gameId).values()) {
    if (!best || p.rating > best.rating || (p.rating === best.rating && p.date < best.date)) best = p
  }
  return best
}
