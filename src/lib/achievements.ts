import type { AppData, Game, Player, Session, SessionPlayer } from './types'
import { sessionDeltas, START_RATING, topRated, type Ratings } from './elo'
import { sessionUpset } from './eloStats'
import { finishedAbove, indexBy, isCompetitive, sortSessions, winningMargin } from './stats'
import { ADVENTURING_PARTY, hasExpansion, isClank, outcomeFromValues, sessionCharacter } from './clank'
import { NIGHT_MAP, clankMapOf, isClankBoardGame } from './games/clank'
import { catanTarget, isCatan, isCitiesKnightsSession } from './games/catan'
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
  /** Different Clank! maps played so far (sessions without a known map never count). */
  clankMapsPlayed: number
  /** Clank! map id -> wins on that map. */
  clankMapWins: ReadonlyMap<string, number>
  /** Consecutive Clank! games (this player's own) not ending in the Depths (unknown outcome breaks it). */
  clankSurvivalStreak: number
  /** Different games (game ids) this player has won at least once. */
  distinctGamesWon: number
  /** Four Souls wins so far. */
  fourSoulsWins: number
  /** Different Four Souls characters this player has won with (case-insensitive). */
  fourSoulsCharactersWon: number
  /** Catan wins so far, across every Catan title. */
  catanWins: number
  /**
   * The overall #1 rated player right after this session, among players with at least
   * GOAT_MIN_GAMES rated games (null when nobody qualifies or the top is tied).
   */
  leaderAfter: string | null
  /** The sole winner of this session and their pre-game Elo win chance (as for "Biggest upset"). */
  upset: { playerId: string; chance: number } | null
  /** Did this player lose the previous competitive game they played with `playerId`, who won it? */
  lostLastTimeTo: (playerId: string) => boolean
  /** Games this player has played on this session's date, this one included. */
  gamesToday: number
  /** Competitive score games with 3+ players this player finished in 2nd place. */
  secondPlaces: number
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

/** Which game an achievement belongs to. 'general' ones can be earned in any game. */
export type AchievementGroupId = 'general' | 'clank' | 'four_souls' | 'catan' | 'root'
export type GameGroupId = Exclude<AchievementGroupId, 'general'>

export const ACHIEVEMENT_GROUPS: readonly { id: AchievementGroupId; label: string; icon: string }[] = [
  { id: 'general', label: 'General', icon: '🏅' },
  { id: 'clank', label: 'Clank!', icon: '🐉' },
  { id: 'four_souls', label: 'Four Souls', icon: '👻' },
  { id: 'catan', label: 'Catan', icon: '🌾' },
  { id: 'root', label: 'Root', icon: '🌳' },
]

export const achievementGroup = (id: AchievementGroupId) => ACHIEVEMENT_GROUPS.find((g) => g.id === id)!

/** The achievement group of a game (every Clank! title is 'clank'), or null for other games. */
export function gameGroupOf(game: Pick<Game, 'name'> | null | undefined): GameGroupId | null {
  if (!game || typeof game.name !== 'string') return null
  if (isClank(game)) return 'clank'
  if (isFourSouls(game)) return 'four_souls'
  if (isCatan(game)) return 'catan'
  if (isRoot(game)) return 'root'
  return null
}

/** The game groups this player has played at least once, in ACHIEVEMENT_GROUPS order. */
export function playedGameGroups(data: AppData, playerId: string): GameGroupId[] {
  const games = indexBy(data.games)
  const played = new Set<GameGroupId>()
  for (const s of data.sessions) {
    if (!s.players?.some((p) => p.player_id === playerId)) continue
    const group = gameGroupOf(games.get(s.game_id))
    if (group) played.add(group)
  }
  return ACHIEVEMENT_GROUPS.map((g) => g.id).filter((id): id is GameGroupId => id !== 'general' && played.has(id))
}

/** The badge sections of a player profile: General first, then only the games they played. */
export const profileAchievementGroups = (data: AppData, playerId: string): AchievementGroupId[] => [
  'general',
  ...playedGameGroups(data, playerId),
]

export interface AchievementDef {
  id: string
  name: string
  description: string
  icon: string
  game: AchievementGroupId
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
const outcome = (e: SessionPlayer | null | undefined) => outcomeFromValues(e?.custom_values)
const rootEnd = (s: Session) => rootOptions(s)?.end ?? null
const maxOf = (m: ReadonlyMap<string, number>) => Math.max(0, ...m.values())
const wonWithAll = (c: AchievementContext, ids: string[]) => ids.every((id) => c.root.factionsWon.has(id))

/** Finished last (tied counts) while someone else finished above them. */
const finishedWorst = (c: AchievementContext) =>
  c.others.length > 0 &&
  !c.others.some((o) => finishedAbove(c.entry, o, c.game)) &&
  c.others.some((o) => finishedAbove(o, c.entry, c.game))

/** Rated games a player needs before they can be the GOAT (#1 overall). */
export const GOAT_MIN_GAMES = 5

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
    game: 'general',
    check: (c) => c.winStreak >= 3,
  },
  {
    id: 'unstoppable',
    name: 'Unstoppable',
    description: 'Win 5 games in a row',
    icon: '🚀',
    game: 'general',
    check: (c) => c.winStreak >= 5,
  },
  {
    id: 'giant-slayer',
    name: 'Giant Slayer',
    description: 'Beat the #1 rated player',
    icon: '🗡️',
    game: 'general',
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
    game: 'general',
    check: (c) => c.lossStreak >= 5,
  },
  {
    id: 'photo-finish',
    name: 'Photo Finish',
    description: 'Win by exactly 1 point',
    icon: '📸',
    game: 'general',
    check: (c) => c.margin?.winner === c.player.id && c.margin.margin === 1,
  },
  {
    id: 'landslide',
    name: 'Landslide',
    description: 'Win with at least 50% more points than second place',
    icon: '🌋',
    game: 'general',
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
    game: 'general',
    check: (c) => c.distinctGames >= 10,
  },
  {
    id: 'veteran',
    name: 'Veteran',
    description: 'Play 50 games',
    icon: '🎖️',
    game: 'general',
    check: (c) => c.gamesPlayed >= 50,
  },
  {
    id: 'escape-artist',
    name: 'Escape Artist',
    description: 'Escape 5 times in Clank! games',
    icon: '🏃',
    game: 'clank',
    check: (c) => c.countTrue('escaped', isClank) >= 5,
  },
  {
    id: 'dragon-snack',
    name: 'Dragon Snack',
    description: 'Get knocked out in the depths 3 times in Clank! games',
    icon: '🐉',
    game: 'clank',
    check: (c) => c.countTrue('knocked_out_in_depths', isClank) >= 3,
  },
  {
    id: 'dungeon-lord',
    name: 'Dungeon Lord',
    description: 'Win 5 Clank! games',
    icon: '👑',
    game: 'clank',
    check: (c) => c.clankWins >= 5,
  },
  {
    id: 'smash-and-grab',
    name: 'Saved by the Villagers',
    description: 'Win a Clank! game after being rescued above the Depths',
    icon: '🛟',
    game: 'clank',
    check: (c) => isClank(c.game) && c.won && outcome(c.entry) === 'rescued',
  },
  {
    id: 'lone-survivor',
    name: 'Lone Survivor',
    description: 'Be the only one to escape in a Clank! game with 3 or more players',
    icon: '🦸',
    game: 'clank',
    check: (c) => isClank(c.game) && c.others.length >= 2 && escaped(c.entry) && !c.others.some(escaped),
  },
  {
    id: 'total-party-kill',
    name: 'Total Party Kill',
    description: 'Everyone gets knocked out in the depths in a Clank! game',
    icon: '☠️',
    game: 'clank',
    check: (c) => isClank(c.game) && knockedOut(c.entry) && c.others.every(knockedOut),
  },
  {
    id: 'back-from-the-dead',
    name: 'Back From the Dead',
    description: 'Win a Clank! game right after getting knocked out in the depths in your last one',
    icon: '🧟',
    game: 'clank',
    check: (c) => isClank(c.game) && c.won && knockedOut(c.previousClankEntry),
  },
  {
    id: 'clean-getaway',
    name: 'Clean Getaway',
    description: 'Escape in 3 Clank! games in a row',
    icon: '💨',
    game: 'clank',
    check: (c) => c.clankEscapeStreak >= 3,
  },
  {
    id: 'greedy-goblin',
    name: 'Greedy Goblin',
    description: 'Get knocked out in the depths in 3 Clank! games in a row',
    icon: '🎲',
    game: 'clank',
    check: (c) => c.clankKnockoutStreak >= 3,
  },
  {
    id: 'dragons-favorite-meal',
    name: "Dragon's Favorite Meal",
    description: 'Get knocked out in the depths 10 times in Clank! games',
    icon: '🍖',
    game: 'clank',
    check: (c) => c.countTrue('knocked_out_in_depths', isClank) >= 10,
  },
  {
    id: 'master-thief',
    name: 'Master Thief',
    description: 'Escape 15 times in Clank! games',
    icon: '🎓',
    game: 'clank',
    check: (c) => c.countTrue('escaped', isClank) >= 15,
  },
  {
    id: 'so-close',
    name: 'So Close',
    description: 'Escape with the mastery token in a Clank! game and still finish last',
    icon: '😤',
    game: 'clank',
    check: (c) => isClank(c.game) && escaped(c.entry) && flag(c.entry, 'mastery_token') && finishedWorst(c),
  },
  {
    id: 'treasure-hoarder',
    name: 'Treasure Hoarder',
    description: 'Score 100 or more in a single Clank! game',
    icon: '💰',
    game: 'clank',
    check: (c) => isClank(c.game) && typeof c.entry.score === 'number' && c.entry.score >= 100,
  },
  {
    id: 'explorer',
    name: 'Explorer',
    description: 'Win at least once in both Clank! and Clank! Catacombs',
    icon: '🏺',
    game: 'clank',
    check: (c) => c.distinctClankGamesWon >= 2,
  },
  {
    id: 'party-animal',
    name: 'Party Animal',
    description: 'Play 5 Clank! games with Adventuring Party',
    icon: '🎉',
    game: 'clank',
    check: (c) => c.partyGames >= 5,
  },
  {
    id: 'jack-of-all-trades',
    name: 'Jack of All Trades',
    description: 'Win Clank! with 3 different Adventuring Party characters',
    icon: '🃏',
    game: 'clank',
    check: (c) => [...c.characterWins.values()].filter((n) => n > 0).length >= 3,
  },
  {
    id: 'signature-move',
    name: 'Signature Move',
    description: 'Win 3 Clank! games with the same Adventuring Party character',
    icon: '⭐',
    game: 'clank',
    check: (c) => [...c.characterWins.values()].some((n) => n >= 3),
  },
  {
    id: 'full-house',
    name: 'Full House',
    description: 'Play a Clank! game with 6 players',
    icon: '🏠',
    game: 'clank',
    check: (c) => isClank(c.game) && c.session.players.length >= 6,
  },
  {
    id: 'soul-collector',
    name: 'Soul Collector',
    description: 'Collect 25 souls in total across Four Souls games',
    icon: '👻',
    game: 'four_souls',
    check: (c) => c.fourSoulsTotal >= 25,
  },
  {
    id: 'heartbreaker',
    name: 'Heartbreaker',
    description: 'Finish a Four Souls game with 3 souls and lose',
    icon: '💔',
    game: 'four_souls',
    check: (c) => isFourSouls(c.game) && !c.won && soulsOf(c.entry.custom_values) === 3,
  },
  {
    id: 'flawless',
    name: 'Flawless',
    description: 'Win a Four Souls game where every other player has 0 souls',
    icon: '✨',
    game: 'four_souls',
    check: (c) =>
      isFourSouls(c.game) && c.won && c.others.length > 0 && c.others.every((o) => soulsOf(o.custom_values) === 0),
  },
  {
    id: 'identity-crisis',
    name: 'Identity Crisis',
    description: 'Play 10 different Four Souls characters',
    icon: '🎭',
    game: 'four_souls',
    check: (c) => c.fourSoulsCharacters >= 10,
  },
  {
    id: 'root-woodland-ruler',
    name: 'Woodland Ruler',
    description: 'Win Root with 5 different factions',
    icon: '🌳',
    game: 'root',
    check: (c) => c.root.factionsWon.size >= 5,
  },
  {
    id: 'root-dominant',
    name: 'Dominant',
    description: 'Win a Root game by Dominance',
    icon: '🎴',
    game: 'root',
    check: (c) => isRoot(c.game) && c.won && rootEnd(c.session) === 'dominance',
  },
  {
    id: 'root-better-together',
    name: 'Better Together',
    description: 'Win a Root game in a Coalition',
    icon: '🤝',
    game: 'root',
    check: (c) => isRoot(c.game) && c.won && rootEnd(c.session) === 'coalition',
  },
  {
    id: 'root-lone-wanderer',
    name: 'Lone Wanderer',
    description: 'Win Root as a Vagabond (not in a Coalition) with 4 or more players',
    icon: '🦝',
    game: 'root',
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
    icon: '🥸',
    game: 'root',
    check: (c) => c.root.vagabondsPlayed.size >= 6,
  },
  {
    id: 'root-full-woodland',
    name: 'Full Woodland',
    description: `Play all ${ROOT_FACTIONS.length} Root factions at least once`,
    icon: '🐾',
    game: 'root',
    check: (c) => c.root.factionsPlayed.size >= ROOT_FACTIONS.length,
  },
  {
    id: 'root-landslide',
    name: 'Overrun',
    description: 'Win a Root game by 30 VP with at least 10 VP more than second place',
    icon: '💥',
    game: 'root',
    check: (c) => {
      if (!isRoot(c.game) || !c.won || rootEnd(c.session) !== 'points') return false
      const own = vp(c.entry)
      const rest = c.others.map(vp).filter((v): v is number => v !== null)
      return own !== null && rest.length > 0 && own - Math.max(...rest) >= 10
    },
  },
  {
    id: 'root-photo-finish',
    name: 'Neck and Neck',
    description: 'Win Root by 30 VP while another player had 28 VP or more',
    icon: '🏁',
    game: 'root',
    check: (c) => isRoot(c.game) && c.won && rootEnd(c.session) === 'points' && c.others.some((o) => (vp(o) ?? 0) >= 28),
  },
  {
    id: 'root-woodland-tyrant',
    name: 'Woodland Tyrant',
    description: 'Win a Root game while every other player has under 15 VP',
    icon: '🐺',
    game: 'root',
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
    icon: '💐',
    game: 'root',
    check: (c) => c.root.highVpLosses >= 3,
  },
  {
    id: 'root-world-traveler',
    name: 'World Traveler',
    description: `Play Root on all ${ROOT_MAPS.length} maps`,
    icon: '🗺️',
    game: 'root',
    check: (c) => c.root.mapsPlayed.size >= ROOT_MAPS.length,
  },
  {
    id: 'root-home-turf',
    name: 'Home Turf',
    description: 'Win 3 Root games on the same map',
    icon: '📍',
    game: 'root',
    check: (c) => maxOf(c.root.mapWins) >= 3,
  },
  {
    id: 'root-loyal-subject',
    name: 'Loyal Subject',
    description: 'Play the same Root faction 10 times',
    icon: '🫡',
    game: 'root',
    check: (c) => maxOf(c.root.factionPlays) >= 10,
  },
  {
    id: 'root-crowded-woods',
    name: 'Crowded Woods',
    description: 'Play a 6-player Root game',
    icon: '🏕️',
    game: 'root',
    check: (c) => isRoot(c.game) && c.session.players.length >= 6,
  },
  {
    id: 'root-birds-of-a-feather',
    name: 'Birds of a Feather',
    description: 'Win Root with the Eyrie Dynasties and with the Corvid Conspiracy',
    icon: '🐦',
    game: 'root',
    check: (c) => wonWithAll(c, ['eyrie', 'corvids']),
  },
  {
    id: 'root-militant-mind',
    name: 'Militant Mind',
    description: 'Win Root with Marquise de Cat, Lord of the Hundreds and Keepers in Iron',
    icon: '⚔️',
    game: 'root',
    check: (c) => wonWithAll(c, ['marquise', 'hundreds', 'keepers']),
  },
  // ---- Clank! maps -----------------------------------------------------
  {
    id: 'clank-cartographer',
    name: 'Cartographer',
    description: 'Play Clank! on 5 different maps',
    icon: '🧭',
    game: 'clank',
    check: (c) => c.clankMapsPlayed >= 5,
  },
  {
    id: 'clank-night-owl',
    name: 'Night Owl',
    description: 'Win 3 Clank! games on the Night map',
    icon: '🌙',
    game: 'clank',
    check: (c) => (c.clankMapWins.get(NIGHT_MAP) ?? 0) >= 3,
  },
  // ---- General ---------------------------------------------------------
  {
    id: 'cursed',
    name: 'Cursed',
    description: 'Lose 10 games in a row',
    icon: '💀',
    game: 'general',
    check: (c) => c.lossStreak >= 10,
  },
  {
    id: 'centurion',
    name: 'Centurion',
    description: 'Play 100 games',
    icon: '💯',
    game: 'general',
    check: (c) => c.gamesPlayed >= 100,
  },
  {
    id: 'jack-of-all-games',
    name: 'Jack of All Games',
    description: 'Win at least once in 5 different games',
    icon: '🏆',
    game: 'general',
    check: (c) => c.distinctGamesWon >= 5,
  },
  {
    id: 'the-goat',
    name: 'The GOAT',
    description: `Be #1 in the overall rating after a game (with at least ${GOAT_MIN_GAMES} rated games)`,
    icon: '🐐',
    game: 'general',
    check: (c) => c.leaderAfter === c.player.id,
  },
  {
    id: 'underdog',
    name: 'Underdog',
    description: 'Win a game where your win chance was under 25%',
    icon: '🐭',
    game: 'general',
    check: (c) => c.upset?.playerId === c.player.id && c.upset.chance < 0.25,
  },
  {
    id: 'revenge',
    name: 'Revenge',
    description: 'Beat a player who won the previous game you played together',
    icon: '🔁',
    game: 'general',
    check: (c) => isCompetitive(c.game) && c.won && c.others.some((o) => c.lostLastTimeTo(o.player_id) && c.beat(o.player_id)),
  },
  {
    id: 'marathon-night',
    name: 'Marathon Night',
    description: 'Play 5 games on the same day',
    icon: '🌃',
    game: 'general',
    check: (c) => c.gamesToday >= 5,
  },
  {
    id: 'always-second',
    name: 'Always Second',
    description: 'Finish 2nd in 5 games with 3 or more players',
    icon: '🥈',
    game: 'general',
    check: (c) => c.secondPlaces >= 5,
  },
  // ---- Catan -----------------------------------------------------------
  {
    id: 'catan-settler',
    name: 'Settler of Catan',
    description: 'Win 5 Catan games',
    icon: '🌾',
    game: 'catan',
    check: (c) => c.catanWins >= 5,
  },
  {
    id: 'catan-knight',
    name: 'Knight of Catan',
    description: 'Win a Catan game with Cities & Knights',
    icon: '🏰',
    game: 'catan',
    check: (c) => isCatan(c.game) && c.won && isCitiesKnightsSession(c.session),
  },
  {
    id: 'catan-exactly-enough',
    name: 'Exactly Enough',
    description: 'Win a Catan game with exactly the target VP',
    icon: '🎯',
    game: 'catan',
    check: (c) => isCatan(c.game) && c.won && vp(c.entry) === catanTarget(c.session.expansions),
  },
  {
    id: 'catan-one-turn-short',
    name: 'One Turn Short',
    description: 'Lose a Catan game with 1 VP less than the target',
    icon: '😬',
    game: 'catan',
    check: (c) => isCatan(c.game) && !c.won && vp(c.entry) === catanTarget(c.session.expansions) - 1,
  },
  {
    id: 'catan-overachiever',
    name: 'Overachiever',
    description: 'Win a Catan game with at least 2 VP more than the target',
    icon: '📈',
    game: 'catan',
    check: (c) => isCatan(c.game) && c.won && (vp(c.entry) ?? -Infinity) >= catanTarget(c.session.expansions) + 2,
  },
  // ---- Clank! ----------------------------------------------------------
  {
    id: 'clank-survivor',
    name: 'Survivor',
    description: 'Play 10 Clank! games in a row without dying in the Depths',
    icon: '🛡️',
    game: 'clank',
    check: (c) => c.clankSurvivalStreak >= 10,
  },
  {
    id: 'clank-dragon-slayer',
    name: 'Dragon Slayer',
    description: 'Win 15 Clank! games',
    icon: '🐲',
    game: 'clank',
    check: (c) => c.clankWins >= 15,
  },
  {
    id: 'clank-lucky-escape',
    name: 'Lucky Escape',
    description: 'Escape and win a Clank! game where every other player died in the Depths',
    icon: '🍀',
    game: 'clank',
    check: (c) =>
      isClank(c.game) &&
      c.won &&
      outcome(c.entry) === 'escaped' &&
      c.others.length > 0 &&
      c.others.every((o) => outcome(o) === 'depths'),
  },
  // ---- Four Souls ------------------------------------------------------
  {
    id: 'fs-soul-lord',
    name: 'Soul Lord',
    description: 'Win 5 Four Souls games',
    icon: '😈',
    game: 'four_souls',
    check: (c) => c.fourSoulsWins >= 5,
  },
  {
    id: 'fs-shapeshifter',
    name: 'Shapeshifter',
    description: 'Win Four Souls with 5 different characters',
    icon: '🔀',
    game: 'four_souls',
    check: (c) => c.fourSoulsCharactersWon >= 5,
  },
  // ---- Root ------------------------------------------------------------
  {
    id: 'root-underdog-of-the-woods',
    name: 'Underdog of the Woods',
    description: 'Win a Root game with 5 or more players',
    icon: '🌲',
    game: 'root',
    check: (c) => isRoot(c.game) && c.won && c.session.players.length >= 5,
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
  clankMaps: Set<string>
  clankMapWins: Map<string, number>
  clankSurvivalStreak: number
  gamesWon: Set<string>
  fourSoulsWins: number
  fourSoulsCharactersWon: Set<string>
  catanWins: number
  /** other player id -> they won the last competitive game we played together and this player did not */
  lostLastTimeTo: Map<string, boolean>
  /** date -> games played that day */
  perDay: Map<string, number>
  secondPlaces: number
}

/** Replay history and return every earned achievement, in the order earned. */
export function computeAchievements(data: AppData, defs: AchievementDef[] = ACHIEVEMENTS): EarnedAchievement[] {
  const games = indexBy(data.games)
  const players = indexBy(data.players)
  const state = new Map<string, PlayerState>()
  const ratings: Ratings = new Map()
  /** player id -> sessions that changed their overall rating */
  const ratedGames = new Map<string, number>()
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
          clankMaps: new Set(),
          clankMapWins: new Map(),
          clankSurvivalStreak: 0,
          gamesWon: new Set(),
          fourSoulsWins: 0,
          fourSoulsCharactersWon: new Set(),
          catanWins: 0,
          lostLastTimeTo: new Map(),
          perDay: new Map(),
          secondPlaces: 0,
        }),
      )
    return s
  }

  for (const session of data.sessions) {
    const game = games.get(session.game_id)
    if (!game) continue
    const leaderBefore = topRated(ratings)
    const margin = winningMargin(session, game)

    // Overall ratings: the change this session makes, its upset, and the #1 right after it.
    const deltas = sessionDeltas(session, game, ratings)
    const before: Record<string, number> = {}
    for (const pid of Object.keys(deltas)) before[pid] = ratings.get(pid) ?? START_RATING
    const upset = sessionUpset(session, before, new Set(Object.keys(before).filter((pid) => ratings.has(pid))))
    const ratingsAfter = new Map(ratings)
    const ratedAfter = new Map(ratedGames)
    for (const [pid, d] of Object.entries(deltas)) {
      ratingsAfter.set(pid, before[pid] + d)
      ratedAfter.set(pid, (ratedAfter.get(pid) ?? 0) + 1)
    }
    const leaderAfter = soleLeader(ratingsAfter, (pid) => (ratedAfter.get(pid) ?? 0) >= GOAT_MIN_GAMES)
    const competitive = isCompetitive(game)
    const clankMap = isClankBoardGame(game) ? clankMapOf(session)?.id : undefined

    for (const entry of session.players) {
      const player = players.get(entry.player_id)
      if (!player) continue
      const st = get(entry.player_id)
      st.played++
      st.games.add(game.id)
      st.perDay.set(session.played_at, (st.perDay.get(session.played_at) ?? 0) + 1)
      const won = game.scoring_type === 'coop' ? session.coop_won === true : entry.is_winner
      if (won) st.gamesWon.add(game.id)
      // 2nd place only means something when scores rank the players (not win / loss).
      if (competitive && game.scoring_type !== 'win_loss' && entry.rank === 2 && session.players.length >= 3) st.secondPlaces++
      if (competitive) {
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
        const end = outcome(entry)
        st.clankSurvivalStreak = end && end !== 'depths' ? st.clankSurvivalStreak + 1 : 0
        st.lastClankEntry = entry
        if (clankMap) {
          st.clankMaps.add(clankMap)
          if (won) st.clankMapWins.set(clankMap, (st.clankMapWins.get(clankMap) ?? 0) + 1)
        }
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
        if (won) {
          st.fourSoulsWins++
          if (character) st.fourSoulsCharactersWon.add(characterKey(character))
        }
      }

      if (isCatan(game) && won) st.catanWins++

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
        clankMapsPlayed: st.clankMaps.size,
        clankMapWins: st.clankMapWins,
        clankSurvivalStreak: st.clankSurvivalStreak,
        distinctGamesWon: st.gamesWon.size,
        fourSoulsWins: st.fourSoulsWins,
        fourSoulsCharactersWon: st.fourSoulsCharactersWon.size,
        catanWins: st.catanWins,
        leaderAfter,
        upset,
        lostLastTimeTo: (otherId) => st.lostLastTimeTo.get(otherId) === true,
        gamesToday: st.perDay.get(session.played_at) ?? 0,
        secondPlaces: st.secondPlaces,
      }

      for (const def of defs) {
        if (st.earned.has(def.id)) continue
        if (def.check(ctx)) {
          st.earned.add(def.id)
          out.push({ achievement: def, playerId: entry.player_id, sessionId: session.id, date: session.played_at })
        }
      }
    }

    // Who won the last game each pair played together: only now, so "Revenge" looks at the game before.
    if (competitive) {
      for (const a of session.players) {
        const st = state.get(a.player_id)
        if (!st) continue
        for (const b of session.players) {
          if (b.player_id !== a.player_id) st.lostLastTimeTo.set(b.player_id, b.is_winner && !a.is_winner)
        }
      }
    }

    // Update overall ratings after evaluating, so "leaderBefore" is truly before.
    for (const [pid, r] of ratingsAfter) ratings.set(pid, r)
    for (const [pid, n] of ratedAfter) ratedGames.set(pid, n)
  }
  return out
}

/** The single highest rated eligible player, or null when nobody qualifies or the top is tied. */
function soleLeader(ratings: Ratings, eligible: (playerId: string) => boolean): string | null {
  let best: string | null = null
  let bestR = -Infinity
  let tied = false
  for (const [pid, r] of ratings) {
    if (!eligible(pid)) continue
    if (r > bestR) {
      best = pid
      bestR = r
      tied = false
    } else if (r === bestR) tied = true
  }
  return tied ? null : best
}

export function achievementsFor(earned: EarnedAchievement[], playerId: string) {
  return earned.filter((e) => e.playerId === playerId)
}

// ---------------------------------------------------------------------
// How rare each achievement is
// ---------------------------------------------------------------------

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'

export const RARITY_LABELS: Record<Rarity, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
}

/** Common 50%+, Uncommon 25 to 49%, Rare 10 to 24%, Epic under 10%, Legendary: nobody has it yet. */
export function rarityOf(holders: number, denominator: number): Rarity {
  if (holders <= 0 || denominator <= 0) return 'legendary'
  const percent = (holders / denominator) * 100
  if (percent >= 50) return 'common'
  if (percent >= 25) return 'uncommon'
  if (percent >= 10) return 'rare'
  return 'epic'
}

export interface AchievementStat {
  achievement: AchievementDef
  /** Every player who has it, in the order they unlocked it. */
  holders: EarnedAchievement[]
  firstUnlock: { playerId: string; sessionId: string; date: string } | null
  /**
   * Players who could have it: those who played the achievement's game at least once
   * (any Clank! title for 'clank'), or who logged any game for 'general' ones.
   */
  denominator: number
  /** holders / denominator, 0 to 100; null when nobody has played it yet. */
  percent: number | null
  rarity: Rarity
}

/** Holders, first unlock, share of eligible players and rarity of every achievement. */
export function achievementStats(
  sessions: Session[],
  games: Game[],
  players: Player[],
  defs: AchievementDef[] = ACHIEVEMENTS,
): AchievementStat[] {
  const gamesById = indexBy(games)
  const known = new Set(players.map((p) => p.id))
  const playedBy = new Map<AchievementGroupId, Set<string>>(ACHIEVEMENT_GROUPS.map((g) => [g.id, new Set<string>()]))
  for (const s of sessions) {
    const game = gamesById.get(s.game_id)
    if (!game) continue
    const group = gameGroupOf(game)
    for (const e of s.players ?? []) {
      if (!known.has(e.player_id)) continue
      playedBy.get('general')!.add(e.player_id)
      if (group) playedBy.get(group)!.add(e.player_id)
    }
  }
  const earned = computeAchievements({ sessions: sortSessions(sessions), games, players }, defs)
  return defs.map((achievement) => {
    const eligible = playedBy.get(achievement.game) ?? new Set<string>()
    const holders = earned.filter((e) => e.achievement.id === achievement.id && eligible.has(e.playerId))
    const denominator = eligible.size
    const first = holders[0]
    return {
      achievement,
      holders,
      firstUnlock: first ? { playerId: first.playerId, sessionId: first.sessionId, date: first.date } : null,
      denominator,
      percent: denominator ? (holders.length / denominator) * 100 : null,
      rarity: rarityOf(holders.length, denominator),
    }
  })
}
