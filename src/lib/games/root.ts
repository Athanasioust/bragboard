import type { AppData, CustomValues, Game, Session, SessionPlayer } from '../types'
import type { ComputedResult } from '../scoring'
import { characterRows, type CharacterRow } from '../characterStats'

// Root: 2 to 6 players, one faction each (only the Vagabond can be taken twice).
// A game ends one of three ways:
//  - points: the first player to reach 30 VP wins (one winner, may score above 30);
//  - dominance: a player with an activated Dominance card wins (one winner, any VP);
//  - coalition: a Vagabond in a coalition wins together with their partner (two winners).
// Stays a 'high_wins' game: VP are the scores, ranks drive Elo as usual.

/** Any Root title, recognised by name ("Root", "Root: The Riverfolk Expansion", ...). */
export const isRoot = (g: Pick<Game, 'name'> | null | undefined) => !!g && /^root\b/i.test(g.name.trim())

/** Per player: the faction played (a faction id). */
export const ROOT_FACTION_KEY = 'root_faction'
/** Per player: the Vagabond character (only when the faction is the Vagabond). */
export const ROOT_VAGABOND_KEY = 'root_vagabond'

export const MIN_ROOT_PLAYERS = 2
export const MAX_ROOT_PLAYERS = 6
export const MAX_VAGABONDS = 2
export const ROOT_WIN_VP = 30
export const DOMINANCE_MIN_VP = 10
export const MAX_ROOT_VP = 45

// ---------------------------------------------------------------------
// Factions, Vagabonds, maps, endings
// ---------------------------------------------------------------------

export interface RootFaction {
  id: string
  name: string
  box: string
  icon: string
  color: string
}

export const VAGABOND = 'vagabond'

export const ROOT_FACTIONS: readonly RootFaction[] = [
  { id: 'marquise', name: 'Marquise de Cat', box: 'Base game', icon: '🐈', color: '#f97316' },
  { id: 'eyrie', name: 'Eyrie Dynasties', box: 'Base game', icon: '🦅', color: '#3b82f6' },
  { id: 'alliance', name: 'Woodland Alliance', box: 'Base game', icon: '🐁', color: '#22c55e' },
  { id: VAGABOND, name: 'Vagabond', box: 'Base game', icon: '🦝', color: '#94a3b8' },
  { id: 'riverfolk', name: 'Riverfolk Company', box: 'Riverfolk', icon: '🦦', color: '#14b8a6' },
  { id: 'lizards', name: 'Lizard Cult', box: 'Riverfolk', icon: '🦎', color: '#eab308' },
  { id: 'duchy', name: 'Underground Duchy', box: 'Underworld', icon: '⛏️', color: '#a16207' },
  { id: 'corvids', name: 'Corvid Conspiracy', box: 'Underworld', icon: '🐦‍⬛', color: '#a855f7' },
  { id: 'hundreds', name: 'Lord of the Hundreds', box: 'Marauder', icon: '🐀', color: '#ef4444' },
  { id: 'keepers', name: 'Keepers in Iron', box: 'Marauder', icon: '🦡', color: '#64748b' },
  { id: 'lilypad', name: 'Lilypad Diaspora', box: 'Homeland', icon: '🐸', color: '#84cc16' },
  { id: 'twilight', name: 'Twilight Council', box: 'Homeland', icon: '🦇', color: '#6366f1' },
  { id: 'knaves', name: 'Knaves of the Deepwood', box: 'Homeland', icon: '🦨', color: '#15803d' },
]

export interface RootVagabond {
  id: string
  name: string
  box: string
}

export const ROOT_VAGABONDS: readonly RootVagabond[] = [
  { id: 'thief', name: 'Thief', box: 'Base game' },
  { id: 'tinker', name: 'Tinker', box: 'Base game' },
  { id: 'ranger', name: 'Ranger', box: 'Base game' },
  { id: 'vagrant', name: 'Vagrant', box: 'Riverfolk' },
  { id: 'scoundrel', name: 'Scoundrel', box: 'Riverfolk' },
  { id: 'arbiter', name: 'Arbiter', box: 'Riverfolk' },
  { id: 'adventurer', name: 'Adventurer', box: 'Vagabond Pack' },
  { id: 'ronin', name: 'Ronin', box: 'Vagabond Pack' },
  { id: 'harrier', name: 'Harrier', box: 'Vagabond Pack' },
  { id: 'jailor', name: 'Jailor', box: 'Homeland' },
  { id: 'cheat', name: 'Cheat', box: 'Homeland' },
  { id: 'gladiator', name: 'Gladiator', box: 'Homeland' },
]

export const ROOT_MAPS = [
  { id: 'fall', name: 'Fall' },
  { id: 'winter', name: 'Winter' },
  { id: 'lake', name: 'Lake' },
  { id: 'mountain', name: 'Mountain' },
  { id: 'marsh', name: 'Marsh' },
  { id: 'gorge', name: 'Gorge' },
] as const

export type RootMap = (typeof ROOT_MAPS)[number]['id']
export const DEFAULT_ROOT_MAP: RootMap = 'fall'

export type RootEnd = 'points' | 'dominance' | 'coalition'

export const ROOT_ENDS: readonly { value: RootEnd; icon: string; label: string; badge: string }[] = [
  { value: 'points', icon: '🏆', label: '30 VP', badge: 'Won by 30 VP' },
  { value: 'dominance', icon: '👑', label: 'Dominance', badge: 'Won by Dominance' },
  { value: 'coalition', icon: '🤝', label: 'Coalition', badge: 'Won by Coalition' },
]

const FACTION_BY_ID = new Map(ROOT_FACTIONS.map((f) => [f.id, f]))
const VAGABOND_BY_ID = new Map(ROOT_VAGABONDS.map((v) => [v.id, v]))
const MAP_BY_ID = new Map<string, { id: RootMap; name: string }>(ROOT_MAPS.map((m) => [m.id, m]))

export const findFaction = (id: string | null | undefined) => (id ? FACTION_BY_ID.get(id) : undefined)
export const findVagabond = (id: string | null | undefined) => (id ? VAGABOND_BY_ID.get(id) : undefined)
export const findMap = (id: string | null | undefined) => (id ? MAP_BY_ID.get(id) : undefined)
export const endInfo = (end: RootEnd) => ROOT_ENDS.find((e) => e.value === end)!
export const isRootEnd = (v: unknown): v is RootEnd => v === 'points' || v === 'dominance' || v === 'coalition'

/** The boxes in order, each with its factions (or Vagabonds): for grouped pickers. */
export function byBox<T extends { box: string }>(items: readonly T[]): { box: string; items: T[] }[] {
  const out: { box: string; items: T[] }[] = []
  for (const it of items) {
    const group = out.find((g) => g.box === it.box)
    if (group) group.items.push(it)
    else out.push({ box: it.box, items: [it] })
  }
  return out
}

// ---------------------------------------------------------------------
// Per player values and per session options
// ---------------------------------------------------------------------

/** The faction id an entry played, or null when missing or unknown (old sessions). */
export function factionOf(values: CustomValues | null | undefined): string | null {
  const v = values?.[ROOT_FACTION_KEY]
  return typeof v === 'string' && FACTION_BY_ID.has(v) ? v : null
}

/** The Vagabond character id, only when the entry played the Vagabond. */
export function vagabondOf(values: CustomValues | null | undefined): string | null {
  if (factionOf(values) !== VAGABOND) return null
  const v = values?.[ROOT_VAGABOND_KEY]
  return typeof v === 'string' && VAGABOND_BY_ID.has(v) ? v : null
}

export const isVagabond = (values: CustomValues | null | undefined) => factionOf(values) === VAGABOND

/** The Root values worth storing for one player: the faction, plus the character for a Vagabond. */
export function rootValues(values: CustomValues | null | undefined): CustomValues {
  const out: CustomValues = {}
  const faction = factionOf(values)
  if (!faction) return out
  out[ROOT_FACTION_KEY] = faction
  const vagabond = vagabondOf(values)
  if (vagabond) out[ROOT_VAGABOND_KEY] = vagabond
  return out
}

/** Values without any Root key (when switching games or a player leaves the table). */
export function withoutRoot(values: CustomValues): CustomValues {
  if (!(ROOT_FACTION_KEY in values) && !(ROOT_VAGABOND_KEY in values)) return values
  const { [ROOT_FACTION_KEY]: _f, [ROOT_VAGABOND_KEY]: _v, ...rest } = values
  return rest
}

export interface RootOptions {
  map: RootMap
  end: RootEnd
}

/** A session's Root options, or null when it has none (old sessions, other games). */
export function rootOptions(session: Pick<Session, 'game_options'> | null | undefined): RootOptions | null {
  const o = session?.game_options
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null
  const map = findMap(typeof o.map === 'string' ? o.map : null)
  if (!map || !isRootEnd(o.end)) return null
  return { map: map.id, end: o.end }
}

/** game_options to save for a Root session. */
export const rootGameOptions = (map: RootMap, end: RootEnd): Record<string, unknown> => ({ map, end })

// ---------------------------------------------------------------------
// Setup rules
// ---------------------------------------------------------------------

export interface RootPick {
  player_id: string
  faction: string | null
  vagabond?: string | null
}

/**
 * Who already holds a faction, other than `playerId`. Every faction is taken by
 * its first holder, except the Vagabond, which is only taken once two other players have it.
 * Returns the holders' player ids (empty when the faction is free).
 */
export function factionHolders(picks: RootPick[], playerId: string, factionId: string): string[] {
  const holders = picks.filter((p) => p.player_id !== playerId && p.faction === factionId).map((p) => p.player_id)
  const limit = factionId === VAGABOND ? MAX_VAGABONDS : 1
  return holders.length >= limit ? holders : []
}

/** The player (other than `playerId`) already playing this Vagabond character, or null. */
export function vagabondHolder(picks: RootPick[], playerId: string, vagabondId: string): string | null {
  return picks.find((p) => p.player_id !== playerId && p.faction === VAGABOND && p.vagabond === vagabondId)?.player_id ?? null
}

/** Why this table can't be saved (player count and factions), or null when it can. `nameOf` names a player. */
export function rootSetupProblem(picks: RootPick[], nameOf: (id: string) => string = (id) => id): string | null {
  if (picks.length < MIN_ROOT_PLAYERS) return `Root needs at least ${MIN_ROOT_PLAYERS} players.`
  if (picks.length > MAX_ROOT_PLAYERS) return `Root is for at most ${MAX_ROOT_PLAYERS} players.`
  const missing = picks.find((p) => !findFaction(p.faction))
  if (missing) return `Pick a faction for ${nameOf(missing.player_id)}.`
  const counts = new Map<string, number>()
  for (const p of picks) counts.set(p.faction!, (counts.get(p.faction!) ?? 0) + 1)
  for (const [faction, n] of counts) {
    if (faction === VAGABOND) {
      if (n > MAX_VAGABONDS) return `At most ${MAX_VAGABONDS} players can play the Vagabond.`
    } else if (n > 1) {
      return `Only one player can play the ${findFaction(faction)!.name}.`
    }
  }
  const vagabonds = picks.filter((p) => p.faction === VAGABOND)
  const noCharacter = vagabonds.find((p) => !findVagabond(p.vagabond))
  if (noCharacter) return `Pick a Vagabond character for ${nameOf(noCharacter.player_id)}.`
  if (vagabonds.length === 2 && vagabonds[0].vagabond === vagabonds[1].vagabond)
    return 'The two Vagabonds must be different characters.'
  return null
}

/** A Root score: a whole number of VP from 0 to 45. */
export const isValidRootVP = (v: number | null | undefined): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_ROOT_VP

// ---------------------------------------------------------------------
// Winners and ranks
// ---------------------------------------------------------------------

export interface RootEntry {
  player_id: string
  score: number | null
  faction: string | null
}

export interface RootSelection {
  /** points: the winner picked by hand (a tie for first); dominance: the winner; coalition: the winning player. */
  winner?: string | null
  /** coalition: the Vagabond partner. */
  partner?: string | null
}

export const ROOT_TIE_MESSAGE =
  'Tied for first. Only one player can win by points: tap "Adjust results" and mark the winner (the player taking the current turn).'
export const ROOT_ONE_WINNER_MESSAGE = 'Only one player can win by points: mark exactly one winner.'
export const DOMINANCE_PICK_MESSAGE = 'Pick who won by Dominance.'
export const DOMINANCE_VAGABOND_MESSAGE = 'A Vagabond can not win by Dominance: they win in a Coalition instead.'
export const COALITION_PICK_MESSAGE = 'Pick the winning player of the Coalition.'
export const COALITION_WINNER_VAGABOND_MESSAGE = 'The winning player of a Coalition can not be a Vagabond.'
export const COALITION_PARTNER_MESSAGE = 'Pick the Vagabond in the Coalition.'
export const COALITION_NO_VAGABOND_MESSAGE = 'A Coalition needs a Vagabond in the game.'

const hasScore = (e: { score: number | null }): e is { score: number } => typeof e.score === 'number' && Number.isFinite(e.score)

/** Players tied for the most VP (empty when one player leads alone or nobody scored). */
export function rootTopTie(entries: { player_id: string; score: number | null }[]): string[] {
  const scored = entries.filter(hasScore) as { player_id: string; score: number }[]
  if (scored.length === 0) return []
  const top = Math.max(...scored.map((e) => e.score))
  const tied = scored.filter((e) => e.score === top).map((e) => e.player_id)
  return tied.length > 1 ? tied : []
}

/**
 * The winners of a Root game for the chosen ending, or the reason there are none yet.
 * points: the single top scorer, or `selection.winner` (picked by hand, for a tie).
 * dominance: `selection.winner`, never a Vagabond.
 * coalition: `selection.winner` (not a Vagabond) and `selection.partner` (a Vagabond).
 */
export function rootWinners(
  entries: RootEntry[],
  end: RootEnd,
  selection: RootSelection = {},
): { winners: string[]; problem: string | null } {
  const has = (id: string | null | undefined): id is string => !!id && entries.some((e) => e.player_id === id)
  const factionFor = (id: string) => entries.find((e) => e.player_id === id)?.faction ?? null
  if (end === 'points') {
    if (has(selection.winner)) return { winners: [selection.winner], problem: null }
    const scored = entries.filter(hasScore) as { player_id: string; score: number }[]
    if (scored.length === 0) return { winners: [], problem: "Enter everyone's VP." }
    const tie = rootTopTie(entries)
    if (tie.length > 0) return { winners: [], problem: ROOT_TIE_MESSAGE }
    const top = Math.max(...scored.map((e) => e.score))
    return { winners: [scored.find((e) => e.score === top)!.player_id], problem: null }
  }
  if (end === 'dominance') {
    if (!has(selection.winner)) return { winners: [], problem: DOMINANCE_PICK_MESSAGE }
    if (factionFor(selection.winner) === VAGABOND) return { winners: [], problem: DOMINANCE_VAGABOND_MESSAGE }
    return { winners: [selection.winner], problem: null }
  }
  // coalition
  if (!entries.some((e) => e.faction === VAGABOND)) return { winners: [], problem: COALITION_NO_VAGABOND_MESSAGE }
  if (!has(selection.winner)) return { winners: [], problem: COALITION_PICK_MESSAGE }
  if (factionFor(selection.winner) === VAGABOND) return { winners: [], problem: COALITION_WINNER_VAGABOND_MESSAGE }
  if (!has(selection.partner) || factionFor(selection.partner) !== VAGABOND || selection.partner === selection.winner)
    return { winners: [], problem: COALITION_PARTNER_MESSAGE }
  return { winners: [selection.winner, selection.partner], problem: null }
}

/**
 * Ranks for a Root game: the winners share rank 1, everyone else is ranked below
 * them by VP (ties share a rank, standard competition ranking; no VP = last).
 * Keeps the caller's order.
 */
export function rootRanks(entries: { player_id: string; score: number | null }[], winners: string[]): ComputedResult[] {
  const won = new Set(winners.filter((id) => entries.some((e) => e.player_id === id)))
  const rest = entries.filter((e) => !won.has(e.player_id))
  const scored = (rest.filter(hasScore) as { player_id: string; score: number }[]).sort((a, b) => b.score - a.score)
  const ranks = new Map<string, number>()
  scored.forEach((e, i) => {
    const prev = scored[i - 1]
    ranks.set(e.player_id, prev && prev.score === e.score ? ranks.get(prev.player_id)! : won.size + i + 1)
  })
  const last = won.size + scored.length + 1
  return entries.map((e) => ({
    player_id: e.player_id,
    rank: won.has(e.player_id) ? 1 : (ranks.get(e.player_id) ?? last),
    is_winner: won.has(e.player_id),
  }))
}

/** A gentle warning about the winners' VP (never blocks saving), or null. */
export function rootWarning(entries: RootEntry[], end: RootEnd, winners: string[]): string | null {
  const scoreOf = (id: string) => entries.find((e) => e.player_id === id)?.score
  if (end === 'points' && winners.length === 1) {
    const s = scoreOf(winners[0])
    if (typeof s === 'number' && s < ROOT_WIN_VP) return `The winner has under ${ROOT_WIN_VP} VP.`
  }
  if (end === 'dominance' && winners.length === 1) {
    const s = scoreOf(winners[0])
    if (typeof s === 'number' && s < DOMINANCE_MIN_VP) return `Dominance can only be activated with at least ${DOMINANCE_MIN_VP} VP.`
  }
  return null
}

// ---------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------

function rootSessions(data: AppData, gameId?: string): Session[] {
  const ids = new Set(data.games.filter((g) => isRoot(g) && (!gameId || g.id === gameId)).map((g) => g.id))
  return data.sessions.filter((s) => ids.has(s.game_id))
}

function factionRows(entries: SessionPlayer[]): CharacterRow[] {
  return characterRows(
    entries.map((entry) => {
      const f = findFaction(factionOf(entry.custom_values))
      return { character: f ? { id: f.id, name: f.name, icon: f.icon } : null, entry }
    }),
  ).map((r) => ({ ...r, color: findFaction(r.characterId)?.color }))
}

/** Per faction: games, wins, win rate, average VP. Most played first. */
export function rootFactionStats(data: AppData, gameId?: string): CharacterRow[] {
  return factionRows(rootSessions(data, gameId).flatMap((s) => s.players))
}

/** Per faction one player has used, across every Root title. */
export function playerRootFactionStats(data: AppData, playerId: string): CharacterRow[] {
  return factionRows(rootSessions(data).flatMap((s) => s.players.filter((e) => e.player_id === playerId)))
}

/** Per Vagabond character: games, wins, win rate. */
export function rootVagabondStats(data: AppData, gameId?: string): CharacterRow[] {
  return characterRows(
    rootSessions(data, gameId)
      .flatMap((s) => s.players)
      .map((entry) => {
        const v = findVagabond(vagabondOf(entry.custom_values))
        return { character: v ? { id: v.id, name: v.name } : null, entry }
      }),
  ).map((r) => ({ ...r, avgScore: null }))
}

/** A player's most played faction with its record, or null without Root factions. */
export function favoriteFaction(data: AppData, playerId: string): CharacterRow | null {
  return playerRootFactionStats(data, playerId)[0] ?? null
}

export interface EndingCount {
  end: RootEnd
  count: number
  share: number
}

/** How games ended, among the games where the ending was recorded. All three endings, always. */
export function rootEndings(data: AppData, gameId?: string): { total: number; rows: EndingCount[] } {
  const ends = rootSessions(data, gameId).map((s) => rootOptions(s)?.end).filter(isRootEnd)
  const total = ends.length
  return {
    total,
    rows: ROOT_ENDS.map(({ value }) => {
      const count = ends.filter((e) => e === value).length
      return { end: value, count, share: total ? count / total : 0 }
    }),
  }
}

export interface MapRow {
  map: RootMap
  name: string
  games: number
  /** The faction with the best win rate on this map (most wins breaks ties), or null without wins. */
  best: { faction: RootFaction; wins: number; played: number; winRate: number } | null
}

/** Per map played: games, and the faction that wins most often there. Most played first. */
export function rootMapStats(data: AppData, gameId?: string): MapRow[] {
  const rows = new Map<RootMap, { games: number; factions: Map<string, { played: number; wins: number }> }>()
  for (const s of rootSessions(data, gameId)) {
    const o = rootOptions(s)
    if (!o) continue
    const r = rows.get(o.map) ?? { games: 0, factions: new Map() }
    r.games++
    for (const e of s.players) {
      const f = factionOf(e.custom_values)
      if (!f) continue
      const fr = r.factions.get(f) ?? { played: 0, wins: 0 }
      fr.played++
      if (e.is_winner) fr.wins++
      r.factions.set(f, fr)
    }
    rows.set(o.map, r)
  }
  return [...rows.entries()]
    .map(([map, r]) => {
      let best: MapRow['best'] = null
      for (const [id, fr] of r.factions) {
        if (fr.wins === 0) continue
        const winRate = fr.wins / fr.played
        if (!best || winRate > best.winRate || (winRate === best.winRate && fr.wins > best.wins))
          best = { faction: findFaction(id)!, wins: fr.wins, played: fr.played, winRate }
      }
      return { map, name: findMap(map)!.name, games: r.games, best }
    })
    .sort((a, b) => b.games - a.games || ROOT_MAPS.findIndex((m) => m.id === a.map) - ROOT_MAPS.findIndex((m) => m.id === b.map))
}

/**
 * Average VP of the winner by number of players. In a Coalition only the winning
 * player counts (not the Vagabond partner). Fewest players first.
 */
export function avgWinningVpByPlayerCount(data: AppData, gameId?: string): { players: number; avg: number; games: number }[] {
  const by = new Map<number, number[]>()
  for (const s of rootSessions(data, gameId)) {
    const winners = s.players.filter((e) => e.is_winner && hasScore(e))
    const main = winners.length > 1 ? (winners.find((e) => !isVagabond(e.custom_values)) ?? winners[0]) : winners[0]
    if (!main) continue
    const list = by.get(s.players.length) ?? []
    list.push(main.score as number)
    by.set(s.players.length, list)
  }
  return [...by.entries()]
    .map(([players, list]) => ({ players, avg: list.reduce((a, b) => a + b, 0) / list.length, games: list.length }))
    .sort((a, b) => a.players - b.players)
}
