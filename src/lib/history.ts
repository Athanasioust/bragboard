import type { Game, Session, SessionPlayer } from './types'
import type { TimelineEntry } from './stats'
import { formatDate } from './date'
import { ordinal } from './format'

export type ResultFilter = 'all' | 'won' | 'lost'

export interface MonthGroup<T> {
  month: string // YYYY-MM
  items: T[]
}

/** Split a date-sorted list into runs of the same month, keeping its order. */
export function groupByMonth<T>(items: T[], dateOf: (item: T) => string): MonthGroup<T>[] {
  const groups: MonthGroup<T>[] = []
  for (const item of items) {
    const month = (dateOf(item) ?? '').slice(0, 7)
    const last = groups[groups.length - 1]
    if (last && last.month === month) last.items.push(item)
    else groups.push({ month, items: [item] })
  }
  return groups
}

/** Heading of a month group, e.g. "March 2025". */
export function monthHeading(month: string) {
  return /^\d{4}-\d{2}$/.test(month) ? formatDate(`${month}-01`, { month: 'long', year: 'numeric' }) : 'Unknown date'
}

/** How a session went for one of its players. Co-op games count the team result. */
export function playerResult(
  game: Pick<Game, 'scoring_type'>,
  session: Pick<Session, 'coop_won' | 'players'>,
  entry: Pick<SessionPlayer, 'is_winner' | 'rank'>,
): { won: boolean; label: string } {
  const won = (game.scoring_type === 'coop' ? session.coop_won : entry.is_winner) === true
  if (won) return { won, label: 'Won' }
  const scoreBased = game.scoring_type === 'high_wins' || game.scoring_type === 'low_wins'
  const { rank } = entry
  if (!scoreBased || rank == null || !Number.isInteger(rank) || rank < 1) return { won, label: 'Lost' }
  return { won, label: `${ordinal(rank)} of ${session.players.length}` }
}

/** Keep the games matching both filters. An empty gameId means every game. */
export function filterTimeline(timeline: TimelineEntry[], { gameId, result }: { gameId: string; result: ResultFilter }) {
  return timeline.filter(
    (t) =>
      (!gameId || t.game.id === gameId) &&
      (result === 'all' || playerResult(t.game, t.session, t.entry).won === (result === 'won')),
  )
}
