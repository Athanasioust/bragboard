import { computeResults } from './scoring'
import { toISODate } from './date'
import type { AppData, Game, Player, Session } from './types'

/**
 * Deterministic sample data, shown when Supabase isn't configured yet so the
 * app can be explored (and developed) without a backend.
 */
export function demoData(): AppData {
  let seed = 42
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)]
  const shuffle = <T,>(arr: T[]) => {
    const a = [...arr]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  const created = '2025-01-01T00:00:00Z'

  const players: Player[] = [
    { id: 'p1', name: 'Alex', color: '#8b5cf6', emoji: '🦊', archived: false, created_at: created },
    { id: 'p2', name: 'Sam', color: '#22c55e', emoji: '🐸', archived: false, created_at: created },
    { id: 'p3', name: 'Jordan', color: '#f59e0b', emoji: '🦁', archived: false, created_at: created },
    { id: 'p4', name: 'Riley', color: '#06b6d4', emoji: '🐙', archived: false, created_at: created },
    { id: 'p5', name: 'Casey', color: '#ec4899', emoji: '🦄', archived: false, created_at: created },
  ]
  const clankFields: Game['custom_fields'] = [
    { key: 'escaped', label: 'Escaped', type: 'boolean' },
    { key: 'knocked_out_in_depths', label: 'Knocked out in the depths', type: 'boolean' },
    { key: 'artifact_value', label: 'Artifact value', type: 'number' },
    { key: 'mastery_token', label: 'Mastery token', type: 'boolean' },
  ]
  const games: Game[] = [
    { id: 'g1', name: 'Clank!', scoring_type: 'high_wins', image_url: null, custom_fields: clankFields, created_at: created },
    { id: 'g2', name: 'Clank! Catacombs', scoring_type: 'high_wins', image_url: null, custom_fields: clankFields, created_at: created },
    { id: 'g3', name: 'Ticket to Ride', scoring_type: 'high_wins', image_url: null, custom_fields: [], created_at: created },
    { id: 'g4', name: 'Four Souls', scoring_type: 'win_loss', image_url: null, custom_fields: [], created_at: created },
    { id: 'g5', name: 'Pandemic', scoring_type: 'coop', image_url: null, custom_fields: [], created_at: created },
  ]
  // Each player has a hidden skill per game so the stats tell a story.
  const skill: Record<string, number> = { p1: 1.15, p2: 1.0, p3: 1.05, p4: 0.9, p5: 0.95 }

  const sessions: Session[] = []
  const start = new Date()
  start.setMonth(start.getMonth() - 14)
  for (let i = 0; i < 90; i++) {
    const d = new Date(start)
    d.setDate(d.getDate() + Math.floor(i * 4.6 + rand() * 3))
    if (d > new Date()) break
    const game = pick(games)
    const count = 2 + Math.floor(rand() * 3)
    const who = shuffle(players).slice(0, count)
    const id = `s${i + 1}`
    const scores = who.map((p) => {
      const base = game.id === 'g3' ? 90 : 60
      return { player_id: p.id, score: game.scoring_type === 'high_wins' ? Math.round(base * skill[p.id] * (0.6 + rand() * 0.7)) : null }
    })
    const winners = game.scoring_type === 'win_loss' ? [who.reduce((a, b) => (skill[a.id] * rand() > skill[b.id] * rand() ? a : b)).id] : undefined
    const coopWon = game.scoring_type === 'coop' ? rand() > 0.45 : null
    const results = computeResults(game.scoring_type, scores, { winners, coopWon })
    sessions.push({
      id,
      game_id: game.id,
      played_at: toISODate(d),
      notes: rand() > 0.85 ? pick(['Epic comeback!', 'Rematch next week', 'Someone flipped the table', 'Close one']) : null,
      coop_won: coopWon,
      created_at: d.toISOString(),
      players: results.map((r, idx) => {
        const custom: Record<string, boolean | number> = {}
        if (game.custom_fields.length) {
          const escaped = rand() > 0.35
          custom.escaped = escaped
          custom.knocked_out_in_depths = !escaped && rand() > 0.5
          custom.artifact_value = Math.round(5 + rand() * 25)
          custom.mastery_token = escaped && rand() > 0.5
        }
        return {
          session_id: id,
          player_id: r.player_id,
          score: scores[idx].score,
          is_winner: r.is_winner,
          rank: r.rank,
          custom_values: custom,
        }
      }),
    })
  }
  return { players, games, sessions }
}
