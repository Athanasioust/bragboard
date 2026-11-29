import type { Game, Session } from './types'

export const START_RATING = 1000
export const K_FACTOR = 32

export type Ratings = Map<string, number>

export interface RatingPoint {
  sessionId: string
  date: string
  /** Ratings of every rated player after this session. */
  ratings: Record<string, number>
  /** Rating change per participant in this session. */
  deltas: Record<string, number>
  /** Ratings of the participants before this session. */
  before: Record<string, number>
}

export interface RatingResult {
  ratings: Ratings
  history: RatingPoint[]
}

export function expectedScore(ra: number, rb: number) {
  return 1 / (1 + Math.pow(10, (rb - ra) / 400))
}

/**
 * Rating change for one session. Each session is broken down into pairwise
 * matchups between participants based on rank (lower rank = better). Ties
 * count as 0.5. K is scaled by 1/(n-1) so big games don't swing too hard.
 * For win_loss games only winner-vs-loser pairs count. Co-op games: no change.
 */
export function sessionDeltas(
  session: Session,
  game: Game,
  ratings: Ratings,
  k = K_FACTOR,
): Record<string, number> {
  const deltas: Record<string, number> = {}
  if (game.scoring_type === 'coop') return deltas
  const ps = session.players.filter((p) => p.rank != null || game.scoring_type === 'win_loss')
  const n = ps.length
  if (n < 2) return deltas
  const kEff = k / (n - 1)
  for (const p of ps) deltas[p.player_id] = 0

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = ps[i]
      const b = ps[j]
      let sa: number
      if (game.scoring_type === 'win_loss') {
        if (a.is_winner === b.is_winner) continue
        sa = a.is_winner ? 1 : 0
      } else {
        const ra = a.rank as number
        const rb = b.rank as number
        sa = ra < rb ? 1 : ra > rb ? 0 : 0.5
      }
      const Ra = ratings.get(a.player_id) ?? START_RATING
      const Rb = ratings.get(b.player_id) ?? START_RATING
      const ea = expectedScore(Ra, Rb)
      deltas[a.player_id] += kEff * (sa - ea)
      deltas[b.player_id] += kEff * (1 - sa - (1 - ea))
    }
  }
  return deltas
}

/**
 * Replay sessions (must be chronological) and compute ratings.
 * Pass a gameId to compute per-game ratings; omit for overall.
 */
export function computeRatings(
  sessions: Session[],
  gamesById: Map<string, Game>,
  gameId?: string,
): RatingResult {
  const ratings: Ratings = new Map()
  const history: RatingPoint[] = []
  for (const s of sessions) {
    if (gameId && s.game_id !== gameId) continue
    const game = gamesById.get(s.game_id)
    if (!game || game.scoring_type === 'coop') continue
    const deltas = sessionDeltas(s, game, ratings)
    if (Object.keys(deltas).length === 0) continue
    const before: Record<string, number> = {}
    for (const pid of Object.keys(deltas)) {
      before[pid] = ratings.get(pid) ?? START_RATING
    }
    for (const [pid, d] of Object.entries(deltas)) {
      ratings.set(pid, before[pid] + d)
    }
    history.push({ sessionId: s.id, date: s.played_at, ratings: Object.fromEntries(ratings), deltas, before })
  }
  return { ratings, history }
}

/** Player with the highest rating, or null if nobody is rated. */
export function topRated(ratings: Ratings): string | null {
  let best: string | null = null
  let bestR = -Infinity
  for (const [pid, r] of ratings) {
    if (r > bestR) {
      best = pid
      bestR = r
    }
  }
  return best
}
