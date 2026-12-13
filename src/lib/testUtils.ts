import { computeResults } from './scoring'
import type { AppData, CustomValues, Game, Player, ScoringType, Session } from './types'

export function player(id: string): Player {
  return { id, name: id.toUpperCase(), color: '#888888', archived: false, created_at: '2025-01-01' }
}

export function game(id: string, scoring_type: ScoringType = 'high_wins', custom_fields: Game['custom_fields'] = []): Game {
  return { id, name: id, scoring_type, image_url: null, custom_fields, created_at: '2025-01-01' }
}

let counter = 0

/**
 * Build a session. `scores` maps player -> score (high/low_wins); for
 * win_loss pass `winners`, for coop pass `coopWon`.
 */
export function session(
  g: Game,
  date: string,
  scores: Record<string, number | null>,
  opts: {
    winners?: string[]
    coopWon?: boolean
    custom?: Record<string, CustomValues>
    expansions?: string[]
    gameOptions?: Record<string, unknown>
  } = {},
): Session {
  counter++
  const id = `s${counter}`
  const entries = Object.entries(scores).map(([player_id, score]) => ({ player_id, score }))
  const results = computeResults(g.scoring_type, entries, { winners: opts.winners, coopWon: opts.coopWon })
  return {
    id,
    game_id: g.id,
    played_at: date,
    notes: null,
    coop_won: g.scoring_type === 'coop' ? (opts.coopWon ?? false) : null,
    expansions: opts.expansions ?? [],
    game_options: opts.gameOptions ?? {},
    created_at: `${date}T00:00:00.${String(counter).padStart(6, '0')}Z`,
    players: results.map((r) => ({
      session_id: id,
      player_id: r.player_id,
      score: scores[r.player_id],
      rank: r.rank,
      is_winner: r.is_winner,
      custom_values: opts.custom?.[r.player_id] ?? {},
    })),
  }
}

export function appData(players: Player[], games: Game[], sessions: Session[]): AppData {
  return { players, games, sessions }
}

/** The date n days after 2025-01-01. */
export function day(n: number) {
  const d = new Date(Date.UTC(2025, 0, 1 + n))
  return d.toISOString().slice(0, 10)
}
