import type { AppData, Game, Player, Session } from './types'
import { computeAchievements, type AchievementDef } from './achievements'
import { toISODate } from './date'

export interface FeedItem {
  /** Stable key: a player earns each achievement once. */
  key: string
  achievement: AchievementDef
  player: Player
  game: Game
  session: Session
  /** Day the game was played (YYYY-MM-DD). */
  date: string
  /** When the game was logged, or null when that says nothing about when it was played. */
  loggedAt: Date | null
}

/** Games logged this early (local hour) on the next morning still belong to the night before. */
const LATE_NIGHT_HOUR = 6

/**
 * Sessions only store the day they were played, plus the moment they were logged.
 * That moment is a fair unlock time only if the game was logged on the day (or night)
 * it was played, not when it was added days later.
 */
export function unlockTime(session: Pick<Session, 'played_at' | 'created_at'>): Date | null {
  const logged = new Date(session.created_at)
  if (Number.isNaN(logged.getTime())) return null
  if (toISODate(logged) === session.played_at) return logged
  if (logged.getHours() >= LATE_NIGHT_HOUR) return null
  const eve = new Date(logged)
  eve.setDate(eve.getDate() - 1)
  return toISODate(eve) === session.played_at ? logged : null
}

/** Every achievement unlock, newest first. */
export function achievementFeed(data: AppData): FeedItem[] {
  const players = new Map(data.players.map((p) => [p.id, p]))
  const games = new Map(data.games.map((g) => [g.id, g]))
  const sessions = new Map(data.sessions.map((s) => [s.id, s]))
  const out: FeedItem[] = []
  for (const e of computeAchievements(data)) {
    const session = sessions.get(e.sessionId)
    const player = players.get(e.playerId)
    const game = session && games.get(session.game_id)
    if (!session || !player || !game) continue
    out.push({
      key: `${e.playerId}:${e.achievement.id}`,
      achievement: e.achievement,
      player,
      game,
      session,
      date: session.played_at,
      loggedAt: unlockTime(session),
    })
  }
  return out.reverse()
}

/** Split a feed into runs of the same day, keeping its order. */
export function groupByDay(items: FeedItem[]): { date: string; items: FeedItem[] }[] {
  const groups: { date: string; items: FeedItem[] }[] = []
  for (const item of items) {
    const last = groups[groups.length - 1]
    if (last && last.date === item.date) last.items.push(item)
    else groups.push({ date: item.date, items: [item] })
  }
  return groups
}
