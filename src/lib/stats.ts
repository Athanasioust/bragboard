import type { AppData, CustomField, Game, Player, Session, SessionPlayer } from './types'
import { computeRatings, START_RATING } from './elo'
import { isClankOutcomeGame, MASTERY_KEY } from './clank'

// ---------------------------------------------------------------------
// Conventions
// - Sessions are chronological (oldest first).
// - "Competitive" means every scoring type except coop. Wins, win rate,
//   streaks, head-to-head and ratings only use competitive games.
// - "Played" counts every game, co-op included.
// ---------------------------------------------------------------------

export function indexBy<T extends { id: string }>(items: T[]) {
  return new Map(items.map((i) => [i.id, i]))
}

export function isCompetitive(game: Game | undefined) {
  return !!game && game.scoring_type !== 'coop'
}

export function sortSessions(sessions: Session[]) {
  return [...sessions].sort(
    (a, b) => a.played_at.localeCompare(b.played_at) || a.created_at.localeCompare(b.created_at),
  )
}

export interface TimelineEntry {
  session: Session
  game: Game
  entry: SessionPlayer
  won: boolean
}

/** Every session a player took part in, chronologically. */
export function playerTimeline(data: AppData, playerId: string, opts: { competitiveOnly?: boolean } = {}) {
  const games = indexBy(data.games)
  const out: TimelineEntry[] = []
  for (const session of data.sessions) {
    const entry = session.players.find((p) => p.player_id === playerId)
    const game = games.get(session.game_id)
    if (!entry || !game) continue
    if (opts.competitiveOnly && !isCompetitive(game)) continue
    out.push({ session, game, entry, won: entry.is_winner })
  }
  return out
}

// ---------------------------------------------------------------------
// Streaks
// ---------------------------------------------------------------------
export interface StreakInfo {
  longestWin: number
  longestLoss: number
  current: number // positive = win streak, negative = losing streak
}

export function streaksFromResults(results: boolean[]): StreakInfo {
  let longestWin = 0
  let longestLoss = 0
  let run = 0
  for (const won of results) {
    if (won) run = run > 0 ? run + 1 : 1
    else run = run < 0 ? run - 1 : -1
    if (run > longestWin) longestWin = run
    if (-run > longestLoss) longestLoss = -run
  }
  return { longestWin, longestLoss, current: run }
}

export function playerStreaks(data: AppData, playerId: string) {
  return streaksFromResults(playerTimeline(data, playerId, { competitiveOnly: true }).map((t) => t.won))
}

// ---------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------
export interface LeaderboardRow {
  player: Player
  played: number
  competitivePlayed: number
  wins: number
  winRate: number
  rating: number
  coopPlayed: number
  coopWins: number
}

export function leaderboard(data: AppData, gameId?: string): LeaderboardRow[] {
  const games = indexBy(data.games)
  const sessions = gameId ? data.sessions.filter((s) => s.game_id === gameId) : data.sessions
  const { ratings } = computeRatings(sessions, games)
  const rows = new Map<string, LeaderboardRow>()
  for (const p of data.players) {
    rows.set(p.id, {
      player: p,
      played: 0,
      competitivePlayed: 0,
      wins: 0,
      winRate: 0,
      rating: ratings.get(p.id) ?? START_RATING,
      coopPlayed: 0,
      coopWins: 0,
    })
  }
  for (const s of sessions) {
    const game = games.get(s.game_id)
    for (const sp of s.players) {
      const row = rows.get(sp.player_id)
      if (!row || !game) continue
      row.played++
      if (isCompetitive(game)) {
        row.competitivePlayed++
        if (sp.is_winner) row.wins++
      } else {
        row.coopPlayed++
        if (s.coop_won) row.coopWins++
      }
    }
  }
  return [...rows.values()]
    .filter((r) => r.played > 0)
    .map((r) => ({ ...r, winRate: r.competitivePlayed ? r.wins / r.competitivePlayed : 0 }))
    .sort((a, b) => b.rating - a.rating || b.wins - a.wins || b.winRate - a.winRate)
}

// ---------------------------------------------------------------------
// Time series for charts
// ---------------------------------------------------------------------
export type SeriesRow = { label: string } & Record<string, number | string>

/** Cumulative wins per player, one row per date that had a competitive game. */
export function winsOverTime(data: AppData, playerIds: string[], gameId?: string): SeriesRow[] {
  const games = indexBy(data.games)
  const totals: Record<string, number> = Object.fromEntries(playerIds.map((id) => [id, 0]))
  const rows: SeriesRow[] = []
  for (const s of data.sessions) {
    if (gameId && s.game_id !== gameId) continue
    if (!isCompetitive(games.get(s.game_id))) continue
    for (const sp of s.players) if (sp.is_winner && sp.player_id in totals) totals[sp.player_id]++
    const last = rows[rows.length - 1]
    if (last && last.label === s.played_at) Object.assign(last, totals)
    else rows.push({ label: s.played_at, ...totals })
  }
  return rows
}

/** Rating per player after each date (last value of the day). */
export function ratingOverTime(data: AppData, playerIds: string[], gameId?: string): SeriesRow[] {
  const { history } = computeRatings(data.sessions, indexBy(data.games), gameId)
  const rows: SeriesRow[] = []
  for (const point of history) {
    const row: SeriesRow = { label: point.date }
    for (const id of playerIds) {
      if (id in point.ratings) row[id] = Math.round(point.ratings[id])
    }
    const last = rows[rows.length - 1]
    if (last && last.label === point.date) Object.assign(last, row)
    else rows.push(row)
  }
  return rows
}

// ---------------------------------------------------------------------
// Head to head
// ---------------------------------------------------------------------
export interface PairRecord {
  above: number // times A finished above B
  together: number // competitive games both played
}

export function finishedAbove(a: SessionPlayer, b: SessionPlayer, game: Game) {
  if (game.scoring_type === 'win_loss') return a.is_winner && !b.is_winner
  if (a.rank == null) return false
  if (b.rank == null) return true
  return a.rank < b.rank
}

/** matrix.get(a)?.get(b) = how A did against B. */
export function headToHead(data: AppData, gameId?: string) {
  const games = indexBy(data.games)
  const matrix = new Map<string, Map<string, PairRecord>>()
  const cell = (a: string, b: string) => {
    let row = matrix.get(a)
    if (!row) matrix.set(a, (row = new Map()))
    let c = row.get(b)
    if (!c) row.set(b, (c = { above: 0, together: 0 }))
    return c
  }
  for (const s of data.sessions) {
    if (gameId && s.game_id !== gameId) continue
    const game = games.get(s.game_id)
    if (!game || !isCompetitive(game)) continue
    for (const a of s.players) {
      for (const b of s.players) {
        if (a.player_id === b.player_id) continue
        const c = cell(a.player_id, b.player_id)
        c.together++
        if (finishedAbove(a, b, game)) c.above++
      }
    }
  }
  return matrix
}

/** The player who beats `playerId` most, and the one they beat most. */
export function rivals(data: AppData, playerId: string) {
  const matrix = headToHead(data)
  let nemesis: { playerId: string; count: number } | null = null
  let victim: { playerId: string; count: number } | null = null
  for (const [other, row] of matrix) {
    if (other === playerId) continue
    const lostTo = row.get(playerId)?.above ?? 0
    const beat = matrix.get(playerId)?.get(other)?.above ?? 0
    if (lostTo > 0 && (!nemesis || lostTo > nemesis.count)) nemesis = { playerId: other, count: lostTo }
    if (beat > 0 && (!victim || beat > victim.count)) victim = { playerId: other, count: beat }
  }
  return { nemesis, victim }
}

// ---------------------------------------------------------------------
// Margins
// ---------------------------------------------------------------------
/**
 * Winning margin for score-based games with a single winner:
 * the gap between the winner and the next best score.
 */
export function winningMargin(session: Session, game: Game) {
  if (game.scoring_type !== 'high_wins' && game.scoring_type !== 'low_wins') return null
  const winners = session.players.filter((p) => p.is_winner)
  if (winners.length !== 1 || winners[0].score == null) return null
  const others = session.players
    .filter((p) => !p.is_winner && p.score != null)
    .map((p) => p.score as number)
  if (others.length === 0) return null
  const w = winners[0].score
  const second = game.scoring_type === 'high_wins' ? Math.max(...others) : Math.min(...others)
  const margin = game.scoring_type === 'high_wins' ? w - second : second - w
  return { winner: winners[0].player_id, winnerScore: w, secondScore: second, margin }
}

// ---------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------
export interface Records {
  highestScore: { playerId: string; score: number; session: Session; game: Game } | null
  biggestMargin: { playerId: string; margin: number; session: Session; game: Game } | null
  closestWin: { playerId: string; margin: number; session: Session; game: Game } | null
  longestWinStreak: { playerId: string; length: number } | null
  longestLossStreak: { playerId: string; length: number } | null
}

export function records(data: AppData): Records {
  const games = indexBy(data.games)
  const r: Records = {
    highestScore: null,
    biggestMargin: null,
    closestWin: null,
    longestWinStreak: null,
    longestLossStreak: null,
  }
  for (const s of data.sessions) {
    const game = games.get(s.game_id)
    if (!game) continue
    if (game.scoring_type === 'high_wins') {
      for (const p of s.players) {
        if (p.score != null && (!r.highestScore || p.score > r.highestScore.score)) {
          r.highestScore = { playerId: p.player_id, score: p.score, session: s, game }
        }
      }
    }
    const m = winningMargin(s, game)
    if (m && m.margin > 0) {
      if (!r.biggestMargin || m.margin > r.biggestMargin.margin)
        r.biggestMargin = { playerId: m.winner, margin: m.margin, session: s, game }
      if (!r.closestWin || m.margin < r.closestWin.margin)
        r.closestWin = { playerId: m.winner, margin: m.margin, session: s, game }
    }
  }
  for (const p of data.players) {
    const st = playerStreaks(data, p.id)
    if (st.longestWin > 0 && (!r.longestWinStreak || st.longestWin > r.longestWinStreak.length))
      r.longestWinStreak = { playerId: p.id, length: st.longestWin }
    if (st.longestLoss > 0 && (!r.longestLossStreak || st.longestLoss > r.longestLossStreak.length))
      r.longestLossStreak = { playerId: p.id, length: st.longestLoss }
  }
  return r
}

// ---------------------------------------------------------------------
// Per game
// ---------------------------------------------------------------------
export interface GameStats {
  game: Game
  sessions: number
  avgScore: number | null
  best: { playerId: string; score: number; session: Session } | null
  worst: { playerId: string; score: number; session: Session } | null
  distribution: { bucket: string; count: number }[]
  winsByPlayer: { playerId: string; wins: number; played: number }[]
  coopWinRate: number | null
}

export function gameStats(data: AppData, gameId: string): GameStats | null {
  const game = data.games.find((g) => g.id === gameId)
  if (!game) return null
  const sessions = data.sessions.filter((s) => s.game_id === gameId)
  const scores: { playerId: string; score: number; session: Session }[] = []
  const wins = new Map<string, { wins: number; played: number }>()
  for (const s of sessions) {
    for (const p of s.players) {
      if (p.score != null) scores.push({ playerId: p.player_id, score: p.score, session: s })
      const w = wins.get(p.player_id) ?? { wins: 0, played: 0 }
      w.played++
      if (p.is_winner) w.wins++
      wins.set(p.player_id, w)
    }
  }
  const lowWins = game.scoring_type === 'low_wins'
  let best: GameStats['best'] = null
  let worst: GameStats['worst'] = null
  for (const sc of scores) {
    const better = (a: number, b: number) => (lowWins ? a < b : a > b)
    if (!best || better(sc.score, best.score)) best = sc
    if (!worst || better(worst.score, sc.score)) worst = sc
  }
  return {
    game,
    sessions: sessions.length,
    avgScore: scores.length ? scores.reduce((a, b) => a + b.score, 0) / scores.length : null,
    best,
    worst,
    distribution: histogram(scores.map((s) => s.score)),
    winsByPlayer: [...wins.entries()]
      .map(([playerId, w]) => ({ playerId, ...w }))
      .sort((a, b) => b.wins - a.wins || a.played - b.played),
    coopWinRate:
      game.scoring_type === 'coop' && sessions.length
        ? sessions.filter((s) => s.coop_won).length / sessions.length
        : null,
  }
}

export function histogram(values: number[], maxBuckets = 8) {
  if (values.length === 0) return []
  const min = Math.min(...values)
  const max = Math.max(...values)
  if (min === max) return [{ bucket: String(min), count: values.length }]
  const rawSize = (max - min + 1) / maxBuckets
  const size = Math.max(1, Math.ceil(rawSize))
  const start = Math.floor(min / size) * size
  const buckets: { bucket: string; count: number }[] = []
  for (let lo = start; lo <= max; lo += size) {
    const hi = lo + size - 1
    buckets.push({ bucket: size === 1 ? String(lo) : `${lo}–${hi}`, count: 0 })
  }
  for (const v of values) {
    buckets[Math.min(buckets.length - 1, Math.floor((v - start) / size))].count++
  }
  return buckets
}

// ---------------------------------------------------------------------
// Activity
// ---------------------------------------------------------------------
export function activityByMonth(data: AppData) {
  const months = new Map<string, number>()
  for (const s of data.sessions) {
    const m = s.played_at.slice(0, 7)
    months.set(m, (months.get(m) ?? 0) + 1)
  }
  if (months.size === 0) return []
  // Fill gaps so the bar chart shows quiet months too.
  const keys = [...months.keys()].sort()
  const out: { month: string; count: number }[] = []
  let [y, mo] = keys[0].split('-').map(Number)
  const [ey, emo] = keys[keys.length - 1].split('-').map(Number)
  while (y < ey || (y === ey && mo <= emo)) {
    const key = `${y}-${String(mo).padStart(2, '0')}`
    out.push({ month: key, count: months.get(key) ?? 0 })
    mo++
    if (mo > 12) {
      mo = 1
      y++
    }
  }
  return out
}

export function mostPlayedGames(data: AppData) {
  const counts = new Map<string, number>()
  for (const s of data.sessions) counts.set(s.game_id, (counts.get(s.game_id) ?? 0) + 1)
  return [...counts.entries()]
    .map(([gameId, count]) => ({ gameId, count }))
    .sort((a, b) => b.count - a.count)
}

// ---------------------------------------------------------------------
// Custom field stats
// ---------------------------------------------------------------------
export interface CustomFieldStat {
  field: CustomField
  perPlayer: {
    playerId: string
    entries: number // sessions where the field was filled in
    trueCount?: number
    rate?: number
    avg?: number
    total?: number
    counts?: Record<string, number>
  }[]
}

/** Stats for the custom fields of one game (fields are matched by key). */
export function customFieldStats(data: AppData, gameIds: string[]): CustomFieldStat[] {
  const games = data.games.filter((g) => gameIds.includes(g.id))
  const fields = new Map<string, CustomField>()
  for (const g of games) {
    for (const f of g.custom_fields) {
      // Clank! outcome games: the Mastery token always equals Escaped, so showing it twice only confuses.
      if (f.key === MASTERY_KEY && isClankOutcomeGame(g)) continue
      if (!fields.has(f.key)) fields.set(f.key, f)
    }
  }
  const sessions = data.sessions.filter((s) => gameIds.includes(s.game_id))

  return [...fields.values()]
    .filter((f) => f.type !== 'text')
    .map((field) => {
      const per = new Map<string, CustomFieldStat['perPlayer'][number]>()
      for (const s of sessions) {
        for (const p of s.players) {
          const v = p.custom_values?.[field.key]
          if (v === undefined || v === null || v === '') continue
          const row = per.get(p.player_id) ?? { playerId: p.player_id, entries: 0 }
          row.entries++
          if (field.type === 'boolean') {
            row.trueCount = (row.trueCount ?? 0) + (v === true ? 1 : 0)
          } else if (field.type === 'number' && typeof v === 'number') {
            row.total = (row.total ?? 0) + v
          } else if (field.type === 'select') {
            row.counts = row.counts ?? {}
            row.counts[String(v)] = (row.counts[String(v)] ?? 0) + 1
          }
          per.set(p.player_id, row)
        }
      }
      const perPlayer = [...per.values()].map((r) => ({
        ...r,
        rate: r.trueCount !== undefined ? r.trueCount / r.entries : undefined,
        avg: r.total !== undefined ? r.total / r.entries : undefined,
      }))
      return { field, perPlayer }
    })
}

/** Count of sessions where a boolean custom field was true for a player. */
export function countCustomTrue(data: AppData, playerId: string, key: string) {
  let n = 0
  for (const s of data.sessions) {
    const p = s.players.find((x) => x.player_id === playerId)
    if (p?.custom_values?.[key] === true) n++
  }
  return n
}
