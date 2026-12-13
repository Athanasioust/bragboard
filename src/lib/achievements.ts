import type { AppData, Game, Player, Session, SessionPlayer } from './types'
import { sessionDeltas, START_RATING, topRated, type Ratings } from './elo'
import { finishedAbove, indexBy, isCompetitive, winningMargin } from './stats'
import { ADVENTURING_PARTY, hasExpansion, isClank, sessionCharacter } from './clank'
import { characterKey, fourSoulsCharacterOf, isFourSouls, soulsOf } from './games/fourSouls'
import { ROOT_FACTIONS, ROOT_MAPS, factionOf, isRoot, isVagabond, rootOptions, vagabondOf } from './games/root'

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
  /** Clank! wins so far, across every Clank! title. */
  clankWins: number
  /** How many different Clank! titles (game ids) this player has won. */
  distinctClankGamesWon: number
  /** This player's entry in their previous Clank! session (null if this is their first). */
  previousClankEntry: SessionPlayer | null
  /** Consecutive Clank! games (this player's own) in which they escaped / were knocked out in the depths. */
  clankEscapeStreak: number
  clankKnockoutStreak: number
  /** Clank! games played with the Adventuring Party expansion. */
  partyGames: number
  /** Adventuring Party character id -> Clank! wins with that character. */
  characterWins: ReadonlyMap<string, number>
  /** Souls collected so far, across every Four Souls game. */
  fourSoulsTotal: number
  /** Different Four Souls characters played so far (names compared case-insensitively). */
  fourSoulsCharacters: number
  /** Root progress so far, across every Root title. */
  root: RootProgress
}

export interface RootProgress {
  /** Faction ids this player has won with. */
  factionsWon: ReadonlySet<string>
  /** Faction ids this player has played. */
  factionsPlayed: ReadonlySet<string>
  /** Vagabond character ids this player has played. */
  vagabondsPlayed: ReadonlySet<string>
  /** Map ids this player has played on. */
  mapsPlayed: ReadonlySet<string>
  /** Map id -> wins on that map. */
  mapWins: ReadonlyMap<string, number>
  /** Faction id -> games played with it. */
  factionPlays: ReadonlyMap<string, number>
  /** Root games lost with 25 VP or more. */
  highVpLosses: number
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

// isClank lives in ./clank; re-exported so existing imports keep working.
export { isClank }

const flag = (e: SessionPlayer | null | undefined, key: string) => e?.custom_values?.[key] === true
const escaped = (e: SessionPlayer | null | undefined) => flag(e, 'escaped')
const knockedOut = (e: SessionPlayer | null | undefined) => flag(e, 'knocked_out_in_depths')

const vp = (e: SessionPlayer | null | undefined) => (typeof e?.score === 'number' && Number.isFinite(e.score) ? e.score : null)
const rootEnd = (s: Session) => rootOptions(s)?.end ?? null
const maxOf = (m: ReadonlyMap<string, number>) => Math.max(0, ...m.values())
const wonWithAll = (c: AchievementContext, ids: string[]) => ids.every((id) => c.root.factionsWon.has(id))

/** Finished last (tied counts) while someone else finished above them. */
const finishedWorst = (c: AchievementContext) =>
  c.others.length > 0 &&
  !c.others.some((o) => finishedAbove(c.entry, o, c.game)) &&
  c.others.some((o) => finishedAbove(o, c.entry, c.game))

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
  {
    id: 'dungeon-lord',
    name: 'Dungeon Lord',
    description: 'Win 5 Clank! games',
    icon: '👑',
    check: (c) => c.clankWins >= 5,
  },
  {
    id: 'smash-and-grab',
    name: 'Smash and Grab',
    description: 'Win a Clank! game without escaping or getting knocked out',
    icon: '🏴‍☠️',
    check: (c) => isClank(c.game) && c.won && !escaped(c.entry) && !knockedOut(c.entry),
  },
  {
    id: 'lone-survivor',
    name: 'Lone Survivor',
    description: 'Be the only one to escape in a Clank! game with 3 or more players',
    icon: '🦸',
    check: (c) => isClank(c.game) && c.others.length >= 2 && escaped(c.entry) && !c.others.some(escaped),
  },
  {
    id: 'total-party-kill',
    name: 'Total Party Kill',
    description: 'Everyone gets knocked out in the depths in a Clank! game',
    icon: '🐉',
    check: (c) => isClank(c.game) && knockedOut(c.entry) && c.others.every(knockedOut),
  },
  {
    id: 'back-from-the-dead',
    name: 'Back From the Dead',
    description: 'Win a Clank! game right after getting knocked out in the depths in your last one',
    icon: '🧟',
    check: (c) => isClank(c.game) && c.won && knockedOut(c.previousClankEntry),
  },
  {
    id: 'clean-getaway',
    name: 'Clean Getaway',
    description: 'Escape in 3 Clank! games in a row',
    icon: '🏃‍♂️',
    check: (c) => c.clankEscapeStreak >= 3,
  },
  {
    id: 'greedy-goblin',
    name: 'Greedy Goblin',
    description: 'Get knocked out in the depths in 3 Clank! games in a row',
    icon: '🎲',
    check: (c) => c.clankKnockoutStreak >= 3,
  },
  {
    id: 'dragons-favorite-meal',
    name: "Dragon's Favorite Meal",
    description: 'Get knocked out in the depths 10 times in Clank! games',
    icon: '🍖',
    check: (c) => c.countTrue('knocked_out_in_depths', isClank) >= 10,
  },
  {
    id: 'master-thief',
    name: 'Master Thief',
    description: 'Earn the mastery token 5 times in Clank! games',
    icon: '🎓',
    check: (c) => c.countTrue('mastery_token', isClank) >= 5,
  },
  {
    id: 'so-close',
    name: 'So Close',
    description: 'Escape with the mastery token in a Clank! game and still finish last',
    icon: '😤',
    check: (c) => isClank(c.game) && escaped(c.entry) && flag(c.entry, 'mastery_token') && finishedWorst(c),
  },
  {
    id: 'treasure-hoarder',
    name: 'Treasure Hoarder',
    description: 'Score 100 or more in a single Clank! game',
    icon: '💰',
    check: (c) => isClank(c.game) && typeof c.entry.score === 'number' && c.entry.score >= 100,
  },
  {
    id: 'explorer',
    name: 'Explorer',
    description: 'Win 2 different Clank! games',
    icon: '🗺️',
    check: (c) => c.distinctClankGamesWon >= 2,
  },
  {
    id: 'party-animal',
    name: 'Party Animal',
    description: 'Play 5 Clank! games with Adventuring Party',
    icon: '🎉',
    check: (c) => c.partyGames >= 5,
  },
  {
    id: 'jack-of-all-trades',
    name: 'Jack of All Trades',
    description: 'Win Clank! with 3 different Adventuring Party characters',
    icon: '🃏',
    check: (c) => [...c.characterWins.values()].filter((n) => n > 0).length >= 3,
  },
  {
    id: 'signature-move',
    name: 'Signature Move',
    description: 'Win 3 Clank! games with the same Adventuring Party character',
    icon: '⭐',
    check: (c) => [...c.characterWins.values()].some((n) => n >= 3),
  },
  {
    id: 'full-house',
    name: 'Full House',
    description: 'Play a Clank! game with 6 players',
    icon: '🏠',
    check: (c) => isClank(c.game) && c.session.players.length >= 6,
  },
  {
    id: 'soul-collector',
    name: 'Soul Collector',
    description: 'Collect 25 souls in total across Four Souls games',
    icon: '👻',
    check: (c) => c.fourSoulsTotal >= 25,
  },
  {
    id: 'heartbreaker',
    name: 'Heartbreaker',
    description: 'Finish a Four Souls game with 3 souls and lose',
    icon: '💔',
    check: (c) => isFourSouls(c.game) && !c.won && soulsOf(c.entry.custom_values) === 3,
  },
  {
    id: 'flawless',
    name: 'Flawless',
    description: 'Win a Four Souls game where every other player has 0 souls',
    icon: '✨',
    check: (c) =>
      isFourSouls(c.game) && c.won && c.others.length > 0 && c.others.every((o) => soulsOf(o.custom_values) === 0),
  },
  {
    id: 'identity-crisis',
    name: 'Identity Crisis',
    description: 'Play 10 different Four Souls characters',
    icon: '🎭',
    check: (c) => c.fourSoulsCharacters >= 10,
  },
  {
    id: 'root-woodland-ruler',
    name: 'Woodland Ruler',
    description: 'Win Root with 5 different factions',
    icon: '🌳',
    check: (c) => c.root.factionsWon.size >= 5,
  },
  {
    id: 'root-dominant',
    name: 'Dominant',
    description: 'Win a Root game by Dominance',
    icon: '👑',
    check: (c) => isRoot(c.game) && c.won && rootEnd(c.session) === 'dominance',
  },
  {
    id: 'root-better-together',
    name: 'Better Together',
    description: 'Win a Root game in a Coalition',
    icon: '🤝',
    check: (c) => isRoot(c.game) && c.won && rootEnd(c.session) === 'coalition',
  },
  {
    id: 'root-lone-wanderer',
    name: 'Lone Wanderer',
    description: 'Win Root as a Vagabond (not in a Coalition) with 4 or more players',
    icon: '🦝',
    check: (c) =>
      isRoot(c.game) &&
      c.won &&
      isVagabond(c.entry.custom_values) &&
      rootEnd(c.session) !== 'coalition' &&
      c.session.players.filter((p) => p.is_winner).length === 1 &&
      c.session.players.length >= 4,
  },
  {
    id: 'root-master-of-disguise',
    name: 'Master of Disguise',
    description: 'Play 6 different Vagabond characters in Root',
    icon: '🎭',
    check: (c) => c.root.vagabondsPlayed.size >= 6,
  },
  {
    id: 'root-full-woodland',
    name: 'Full Woodland',
    description: `Play all ${ROOT_FACTIONS.length} Root factions at least once`,
    icon: '🐾',
    check: (c) => c.root.factionsPlayed.size >= ROOT_FACTIONS.length,
  },
  {
    id: 'root-landslide',
    name: 'Landslide',
    description: 'Win a Root game with 35 VP or more',
    icon: '💥',
    check: (c) => isRoot(c.game) && c.won && (vp(c.entry) ?? 0) >= 35,
  },
  {
    id: 'root-photo-finish',
    name: 'Photo Finish',
    description: 'Win Root by 30 VP while another player had 28 VP or more',
    icon: '📸',
    check: (c) => isRoot(c.game) && c.won && rootEnd(c.session) === 'points' && c.others.some((o) => (vp(o) ?? 0) >= 28),
  },
  {
    id: 'root-woodland-tyrant',
    name: 'Woodland Tyrant',
    description: 'Win a Root game while every other player has under 15 VP',
    icon: '🗡️',
    check: (c) =>
      isRoot(c.game) &&
      c.won &&
      c.others.length > 0 &&
      c.others.every((o) => {
        const s = vp(o)
        return s !== null && s < 15
      }),
  },
  {
    id: 'root-always-the-bridesmaid',
    name: 'Always the Bridesmaid',
    description: 'Lose 3 Root games with 25 VP or more',
    icon: '🥈',
    check: (c) => c.root.highVpLosses >= 3,
  },
  {
    id: 'root-world-traveler',
    name: 'World Traveler',
    description: `Play Root on all ${ROOT_MAPS.length} maps`,
    icon: '🗺️',
    check: (c) => c.root.mapsPlayed.size >= ROOT_MAPS.length,
  },
  {
    id: 'root-home-turf',
    name: 'Home Turf',
    description: 'Win 3 Root games on the same map',
    icon: '📍',
    check: (c) => maxOf(c.root.mapWins) >= 3,
  },
  {
    id: 'root-loyal-subject',
    name: 'Loyal Subject',
    description: 'Play the same Root faction 10 times',
    icon: '🛡️',
    check: (c) => maxOf(c.root.factionPlays) >= 10,
  },
  {
    id: 'root-crowded-woods',
    name: 'Crowded Woods',
    description: 'Play a 6-player Root game',
    icon: '🌲',
    check: (c) => isRoot(c.game) && c.session.players.length >= 6,
  },
  {
    id: 'root-birds-of-a-feather',
    name: 'Birds of a Feather',
    description: 'Win Root with the Eyrie Dynasties and with the Corvid Conspiracy',
    icon: '🐦',
    check: (c) => wonWithAll(c, ['eyrie', 'corvids']),
  },
  {
    id: 'root-militant-mind',
    name: 'Militant Mind',
    description: 'Win Root with Marquise de Cat, Lord of the Hundreds and Keepers in Iron',
    icon: '⚔️',
    check: (c) => wonWithAll(c, ['marquise', 'hundreds', 'keepers']),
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
  clankWins: number
  clankGamesWon: Set<string>
  lastClankEntry: SessionPlayer | null
  clankEscapeStreak: number
  clankKnockoutStreak: number
  partyGames: number
  characterWins: Map<string, number>
  fourSoulsTotal: number
  fourSoulsCharacters: Set<string>
  root: {
    factionsWon: Set<string>
    factionsPlayed: Set<string>
    vagabondsPlayed: Set<string>
    mapsPlayed: Set<string>
    mapWins: Map<string, number>
    factionPlays: Map<string, number>
    highVpLosses: number
  }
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
    if (!s)
      state.set(
        id,
        (s = {
          winStreak: 0,
          lossStreak: 0,
          played: 0,
          games: new Set(),
          trueIn: new Map(),
          earned: new Set(),
          clankWins: 0,
          clankGamesWon: new Set(),
          lastClankEntry: null,
          clankEscapeStreak: 0,
          clankKnockoutStreak: 0,
          partyGames: 0,
          characterWins: new Map(),
          fourSoulsTotal: 0,
          fourSoulsCharacters: new Set(),
          root: {
            factionsWon: new Set(),
            factionsPlayed: new Set(),
            vagabondsPlayed: new Set(),
            mapsPlayed: new Set(),
            mapWins: new Map(),
            factionPlays: new Map(),
            highVpLosses: 0,
          },
        }),
      )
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
      const previousClankEntry = st.lastClankEntry
      if (isClank(game)) {
        if (won) {
          st.clankWins++
          st.clankGamesWon.add(game.id)
        }
        st.clankEscapeStreak = escaped(entry) ? st.clankEscapeStreak + 1 : 0
        st.clankKnockoutStreak = knockedOut(entry) ? st.clankKnockoutStreak + 1 : 0
        st.lastClankEntry = entry
        if (hasExpansion(session, ADVENTURING_PARTY)) {
          st.partyGames++
          const character = sessionCharacter(session, entry)
          if (character && won) st.characterWins.set(character, (st.characterWins.get(character) ?? 0) + 1)
        }
      }

      if (isFourSouls(game)) {
        st.fourSoulsTotal += soulsOf(entry.custom_values) ?? 0
        const character = fourSoulsCharacterOf(entry.custom_values)
        if (character) st.fourSoulsCharacters.add(characterKey(character))
      }

      if (isRoot(game)) {
        // Old sessions may have no faction or map: those parts are simply skipped.
        const r = st.root
        const faction = factionOf(entry.custom_values)
        if (faction) {
          r.factionsPlayed.add(faction)
          r.factionPlays.set(faction, (r.factionPlays.get(faction) ?? 0) + 1)
          if (won) r.factionsWon.add(faction)
        }
        const vagabond = vagabondOf(entry.custom_values)
        if (vagabond) r.vagabondsPlayed.add(vagabond)
        const map = rootOptions(session)?.map
        if (map) {
          r.mapsPlayed.add(map)
          if (won) r.mapWins.set(map, (r.mapWins.get(map) ?? 0) + 1)
        }
        if (!won && (vp(entry) ?? 0) >= 25) r.highVpLosses++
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
        clankWins: st.clankWins,
        distinctClankGamesWon: st.clankGamesWon.size,
        previousClankEntry,
        clankEscapeStreak: st.clankEscapeStreak,
        clankKnockoutStreak: st.clankKnockoutStreak,
        partyGames: st.partyGames,
        characterWins: st.characterWins,
        fourSoulsTotal: st.fourSoulsTotal,
        fourSoulsCharacters: st.fourSoulsCharacters.size,
        root: st.root,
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
