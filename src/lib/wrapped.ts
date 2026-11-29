import type { AppData, Game, Player } from './types'
import { computeRatings, START_RATING } from './elo'
import { computeAchievements, type EarnedAchievement } from './achievements'
import { finishedAbove, indexBy, isCompetitive } from './stats'

export interface WrappedData {
  year: number
  totalGames: number
  distinctGames: number
  mostPlayed: { game: Game; count: number } | null
  mvp: { player: Player; wins: number; played: number } | null
  rivalry: { a: Player; b: Player; together: number; aAbove: number; bAbove: number } | null
  mostImproved: { player: Player; from: number; to: number; change: number } | null
  bestGames: { player: Player; game: Game; wins: number; played: number }[]
  badges: EarnedAchievement[]
}

export function wrappedYears(data: AppData): number[] {
  return [...new Set(data.sessions.map((s) => Number(s.played_at.slice(0, 4))))].sort((a, b) => b - a)
}

export function computeWrapped(data: AppData, year: number): WrappedData {
  const games = indexBy(data.games)
  const players = indexBy(data.players)
  const prefix = String(year)
  const sessions = data.sessions.filter((s) => s.played_at.startsWith(prefix))

  // Most played game
  const gameCounts = new Map<string, number>()
  for (const s of sessions) gameCounts.set(s.game_id, (gameCounts.get(s.game_id) ?? 0) + 1)
  const topGame = [...gameCounts.entries()].sort((a, b) => b[1] - a[1])[0]

  // MVP: most competitive wins (ties: fewer games played)
  const perPlayer = new Map<string, { wins: number; played: number; byGame: Map<string, { wins: number; played: number }> }>()
  const pairs = new Map<string, { together: number; aAbove: number; bAbove: number }>()
  for (const s of sessions) {
    const game = games.get(s.game_id)
    if (!game) continue
    for (const sp of s.players) {
      const pp = perPlayer.get(sp.player_id) ?? { wins: 0, played: 0, byGame: new Map() }
      const won = isCompetitive(game) ? sp.is_winner : s.coop_won === true
      if (isCompetitive(game)) {
        pp.played++
        if (won) pp.wins++
      }
      const g = pp.byGame.get(game.id) ?? { wins: 0, played: 0 }
      g.played++
      if (won) g.wins++
      pp.byGame.set(game.id, g)
      perPlayer.set(sp.player_id, pp)
    }
    // Rivalries: every pair that sat at the same table.
    const ids = s.players.map((p) => p.player_id).sort()
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const key = `${ids[i]}|${ids[j]}`
        const rec = pairs.get(key) ?? { together: 0, aAbove: 0, bAbove: 0 }
        rec.together++
        if (isCompetitive(game)) {
          const a = s.players.find((p) => p.player_id === ids[i])!
          const b = s.players.find((p) => p.player_id === ids[j])!
          if (finishedAbove(a, b, game)) rec.aAbove++
          if (finishedAbove(b, a, game)) rec.bAbove++
        }
        pairs.set(key, rec)
      }
    }
  }

  const mvpEntry = [...perPlayer.entries()]
    .filter(([id, p]) => players.has(id) && p.wins > 0)
    .sort((a, b) => b[1].wins - a[1].wins || a[1].played - b[1].played)[0]

  const rivalryEntry = [...pairs.entries()]
    .filter(([key]) => key.split('|').every((id) => players.has(id)))
    .sort((a, b) => b[1].together - a[1].together || Math.abs(a[1].aAbove - a[1].bAbove) - Math.abs(b[1].aAbove - b[1].bAbove))[0]

  // Most improved: overall rating at the end of the year vs the start.
  const { history } = computeRatings(data.sessions, games)
  const ratingAt = (date: string, pid: string) => {
    let r = START_RATING
    for (const point of history) {
      if (point.date > date) break
      if (pid in point.ratings) r = point.ratings[pid]
    }
    return r
  }
  let mostImproved: WrappedData['mostImproved'] = null
  for (const [pid, p] of perPlayer) {
    const player = players.get(pid)
    if (!player || p.played === 0) continue
    const from = ratingAt(`${year - 1}-12-31`, pid)
    const to = ratingAt(`${year}-12-31`, pid)
    if (!mostImproved || to - from > mostImproved.change) mostImproved = { player, from, to, change: to - from }
  }
  if (mostImproved && mostImproved.change <= 0) mostImproved = null

  // Best game per player: highest win rate, preferring games played at least twice.
  const bestGames: WrappedData['bestGames'] = []
  for (const [pid, p] of perPlayer) {
    const player = players.get(pid)
    if (!player) continue
    const options = [...p.byGame.entries()].filter(([gid]) => games.has(gid))
    const pool = options.some(([, g]) => g.played >= 2) ? options.filter(([, g]) => g.played >= 2) : options
    const best = pool.sort(
      (a, b) => b[1].wins / b[1].played - a[1].wins / a[1].played || b[1].wins - a[1].wins || b[1].played - a[1].played,
    )[0]
    if (best) bestGames.push({ player, game: games.get(best[0])!, ...best[1] })
  }
  bestGames.sort((a, b) => b.wins / b.played - a.wins / a.played)

  return {
    year,
    totalGames: sessions.length,
    distinctGames: gameCounts.size,
    mostPlayed: topGame ? { game: games.get(topGame[0])!, count: topGame[1] } : null,
    mvp: mvpEntry ? { player: players.get(mvpEntry[0])!, ...mvpEntry[1] } : null,
    rivalry: rivalryEntry
      ? {
          a: players.get(rivalryEntry[0].split('|')[0])!,
          b: players.get(rivalryEntry[0].split('|')[1])!,
          ...rivalryEntry[1],
        }
      : null,
    mostImproved,
    bestGames,
    badges: computeAchievements(data).filter((e) => e.date.startsWith(prefix)),
  }
}
