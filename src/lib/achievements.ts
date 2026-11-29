import type { AppData, Game, Player, Session, SessionPlayer } from './types'
import { sessionDeltas, START_RATING, topRated, type Ratings } from './elo'
import { finishedAbove, indexBy, isCompetitive, winningMargin } from './stats'

/**
 * Everything an achievement can look at, from one player's point of view,
 * right after a session they played. All counts include this session.
 */
export interface AchievementContext {
  player: Player
  session: Session
  game: Game
  entry: SessionPlayer
  /** Every participant of this session. */
  others: SessionPlayer[]
  /** Did this player win? (competitive games; for co-op: did the team win) */
  won: boolean
  /** Current competitive win / loss streak (0 if the other kind is running). */
  winStreak: number
  lossStreak: number
  gamesPlayed: number
  distinctGames: number
  /** The overall #1 rated player just before this session (null if nobody was rated). */
  leaderBefore: string | null
  /** Winning margin of this session, if it was a score game with a single winner. */
  margin: ReturnType<typeof winningMargin>
  /** How often a boolean custom field has been true for this player so far, optionally only in matching games. */
  countTrue: (key: string, gameFilter?: (g: Game) => boolean) => number
  /** Did this player finish above the given player in this session? */
  beat: (playerId: string) => boolean
}

export interface AchievementDef {
  id: string
  name: string
  description: string
  icon: string
  check: (ctx: AchievementContext) => boolean
}

export interface EarnedAchievement {
  achievement: AchievementDef
  playerId: string
  sessionId: string
  date: string
}

export const isClank = (g: Game) => /clank/i.test(g.name)

/**
 * The list of achievements. To add one, append an object here: `check` runs
 * after every session a player took part in, and the first time it returns
 * true the badge is earned (with that session's date).
 */
export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'hat-trick',
    name: 'Hat-trick',
    description: 'Win 3 games in a row',
    icon: '🎩',
    check: (c) => c.winStreak >= 3,
  },
  {
    id: 'unstoppable',
    name: 'Unstoppable',
    description: 'Win 5 games in a row',
    icon: '🚀',
    check: (c) => c.winStreak >= 5,
  },
  {
    id: 'giant-slayer',
    name: 'Giant Slayer',
    description: 'Beat the #1 rated player',
    icon: '🗡️',
    check: (c) =>
      isCompetitive(c.game) &&
      c.leaderBefore !== null &&
      c.leaderBefore !== c.player.id &&
      c.others.some((o) => o.player_id === c.leaderBefore) &&
      c.beat(c.leaderBefore),
  },
  {
    id: 'participation-trophy',
    name: 'Participation Trophy',
    description: 'Lose 5 games in a row',
    icon: '🥄',
    check: (c) => c.lossStreak >= 5,
  },
  {
    id: 'photo-finish',
    name: 'Photo Finish',
    description: 'Win by exactly 1 point',
    icon: '📸',
    check: (c) => c.margin?.winner === c.player.id && c.margin.margin === 1,
  },
  {
    id: 'landslide',
    name: 'Landslide',
    description: 'Win with at least 50% more points than second place',
    icon: '🌋',
    check: (c) =>
      c.game.scoring_type === 'high_wins' &&
      c.margin?.winner === c.player.id &&
      c.margin.winnerScore > 0 &&
      c.margin.winnerScore >= 1.5 * Math.max(0, c.margin.secondScore),
  },
  {
    id: 'collector',
    name: 'Collector',
    description: 'Play 10 different games',
    icon: '🗃️',
    check: (c) => c.distinctGames >= 10,
  },
  {
    id: 'veteran',
    name: 'Veteran',
    description: 'Play 50 games',
    icon: '🎖️',
    check: (c) => c.gamesPlayed >= 50,
  },
  {
    id: 'escape-artist',
    name: 'Escape Artist',
    description: 'Escape 5 times in Clank! games',
    icon: '🏃',
    check: (c) => c.countTrue('escaped', isClank) >= 5,
  },
  {
    id: 'dragon-snack',
    name: 'Dragon Snack',
    description: 'Get knocked out in the depths 3 times in Clank! games',
    icon: '🐉',
    check: (c) => c.countTrue('knocked_out_in_depths', isClank) >= 3,
  },
]

interface PlayerState {
  winStreak: number
  lossStreak: number
  played: number
  games: Set<string>
  /** key -> list of game ids where the field was true (one per session) */
  trueIn: Map<string, string[]>
  earned: Set<string>
}

/** Replay history and return every earned achievement, in the order earned. */
export function computeAchievements(data: AppData, defs: AchievementDef[] = ACHIEVEMENTS): EarnedAchievement[] {
  const games = indexBy(data.games)
  const players = indexBy(data.players)
  const state = new Map<string, PlayerState>()
  const ratings: Ratings = new Map()
  const out: EarnedAchievement[] = []

  const get = (id: string) => {
    let s = state.get(id)
    if (!s) state.set(id, (s = { winStreak: 0, lossStreak: 0, played: 0, games: new Set(), trueIn: new Map(), earned: new Set() }))
    return s
  }

  for (const session of data.sessions) {
    const game = games.get(session.game_id)
    if (!game) continue
    const leaderBefore = topRated(ratings)
    const margin = winningMargin(session, game)

    for (const entry of session.players) {
      const player = players.get(entry.player_id)
      if (!player) continue
      const st = get(entry.player_id)
      st.played++
      st.games.add(game.id)
      const won = game.scoring_type === 'coop' ? session.coop_won === true : entry.is_winner
      if (isCompetitive(game)) {
        if (won) {
          st.winStreak++
          st.lossStreak = 0
        } else {
          st.lossStreak++
          st.winStreak = 0
        }
      }
      for (const [key, v] of Object.entries(entry.custom_values ?? {})) {
        if (v === true) {
          const list = st.trueIn.get(key) ?? []
          list.push(game.id)
          st.trueIn.set(key, list)
        }
      }

      const ctx: AchievementContext = {
        player,
        session,
        game,
        entry,
        others: session.players.filter((p) => p.player_id !== entry.player_id),
        won,
        winStreak: st.winStreak,
        lossStreak: st.lossStreak,
        gamesPlayed: st.played,
        distinctGames: st.games.size,
        leaderBefore,
        margin,
        countTrue: (key, filter) =>
          (st.trueIn.get(key) ?? []).filter((gid) => {
            const g = games.get(gid)
            return g && (!filter || filter(g))
          }).length,
        beat: (otherId) => {
          const other = session.players.find((p) => p.player_id === otherId)
          return !!other && finishedAbove(entry, other, game)
        },
      }

      for (const def of defs) {
        if (st.earned.has(def.id)) continue
        if (def.check(ctx)) {
          st.earned.add(def.id)
          out.push({ achievement: def, playerId: entry.player_id, sessionId: session.id, date: session.played_at })
        }
      }
    }

    // Update overall ratings after evaluating, so "leaderBefore" is truly before.
    const deltas = sessionDeltas(session, game, ratings)
    const before = new Map(ratings)
    for (const [pid, d] of Object.entries(deltas)) ratings.set(pid, (before.get(pid) ?? START_RATING) + d)
  }
  return out
}

export function achievementsFor(earned: EarnedAchievement[], playerId: string) {
  return earned.filter((e) => e.playerId === playerId)
}
