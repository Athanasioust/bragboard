import type { AppData, Session, SessionPlayer } from './types'
import { ADVENTURING_PARTY, findCharacter, hasExpansion, isClank, sessionCharacter } from './clank'

// Stats for Clank! games, built from the per-player custom fields
// `escaped`, `knocked_out_in_depths` and `mastery_token`.

const escaped = (e: SessionPlayer) => e.custom_values?.escaped === true
const knockedOut = (e: SessionPlayer) => e.custom_values?.knocked_out_in_depths === true

function sessionsOf(data: AppData, gameId: string) {
  return data.sessions.filter((s) => s.game_id === gameId)
}

export interface ScoreGroup {
  count: number
  /** Average score, or null when no entry in the group has a score. */
  avg: number | null
}

export interface EscapeValue {
  escaped: ScoreGroup
  /** Did not escape and was not knocked out. */
  stayedAlive: ScoreGroup
  knockedOut: ScoreGroup
}

/** Average score by outcome. An entry marked escaped counts as escaped even if also marked knocked out. */
export function escapeValue(data: AppData, gameId: string): EscapeValue {
  const groups = { escaped: [] as SessionPlayer[], stayedAlive: [] as SessionPlayer[], knockedOut: [] as SessionPlayer[] }
  for (const s of sessionsOf(data, gameId)) {
    for (const e of s.players) {
      if (escaped(e)) groups.escaped.push(e)
      else if (knockedOut(e)) groups.knockedOut.push(e)
      else groups.stayedAlive.push(e)
    }
  }
  const summarize = (entries: SessionPlayer[]): ScoreGroup => {
    const scores = entries.map((e) => e.score).filter((v): v is number => typeof v === 'number')
    return { count: entries.length, avg: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null }
  }
  return {
    escaped: summarize(groups.escaped),
    stayedAlive: summarize(groups.stayedAlive),
    knockedOut: summarize(groups.knockedOut),
  }
}

export interface RiskRow {
  playerId: string
  played: number
  knockouts: number
  wins: number
  knockoutRate: number
  winRate: number
}

/** Knock-out rate vs win rate per player, for players with at least `minGames` games. */
export function riskProfile(data: AppData, gameId: string, minGames = 3): RiskRow[] {
  const rows = new Map<string, RiskRow>()
  for (const s of sessionsOf(data, gameId)) {
    for (const e of s.players) {
      const r = rows.get(e.player_id) ?? { playerId: e.player_id, played: 0, knockouts: 0, wins: 0, knockoutRate: 0, winRate: 0 }
      r.played++
      if (knockedOut(e)) r.knockouts++
      if (e.is_winner) r.wins++
      rows.set(e.player_id, r)
    }
  }
  return [...rows.values()]
    .filter((r) => r.played >= minGames)
    .map((r) => ({ ...r, knockoutRate: r.knockouts / r.played, winRate: r.wins / r.played }))
}

export interface TableSizeRow {
  /** "2", "3", "4" or "5+" */
  size: string
  games: number
  entries: number
  knockouts: number
  knockoutRate: number
}

const SIZES = ['2', '3', '4', '5+'] as const

/** Knock-out rate per player entry, grouped by how many played. Empty groups and solo games are left out. */
export function knockoutsByTableSize(data: AppData, gameId: string): TableSizeRow[] {
  const rows = new Map<string, TableSizeRow>(SIZES.map((size) => [size, { size, games: 0, entries: 0, knockouts: 0, knockoutRate: 0 }]))
  for (const s of sessionsOf(data, gameId)) {
    const n = s.players.length
    if (n < 2) continue
    const r = rows.get(n >= 5 ? '5+' : String(n))!
    r.games++
    r.entries += n
    r.knockouts += s.players.filter(knockedOut).length
  }
  return [...rows.values()].filter((r) => r.games > 0).map((r) => ({ ...r, knockoutRate: r.knockouts / r.entries }))
}

// ---------------------------------------------------------------------
// Adventuring Party characters
// ---------------------------------------------------------------------

export interface CharacterRow {
  characterId: string
  name: string
  icon: string
  played: number
  wins: number
  winRate: number
  /** Average score, or null when none of the plays has a score. */
  avgScore: number | null
}

function characterRows(plays: { session: Session; entry: SessionPlayer }[]): CharacterRow[] {
  const rows = new Map<string, { played: number; wins: number; scoreSum: number; scored: number }>()
  for (const { session, entry } of plays) {
    const id = sessionCharacter(session, entry)
    if (!id) continue
    const r = rows.get(id) ?? { played: 0, wins: 0, scoreSum: 0, scored: 0 }
    r.played++
    if (entry.is_winner) r.wins++
    if (typeof entry.score === 'number' && Number.isFinite(entry.score)) {
      r.scoreSum += entry.score
      r.scored++
    }
    rows.set(id, r)
  }
  return [...rows.entries()]
    .map(([id, r]) => {
      const c = findCharacter(id)!
      return {
        characterId: id,
        name: c.name,
        icon: c.icon,
        played: r.played,
        wins: r.wins,
        winRate: r.played ? r.wins / r.played : 0,
        avgScore: r.scored ? r.scoreSum / r.scored : null,
      }
    })
    .sort((a, b) => b.played - a.played || b.wins - a.wins || a.name.localeCompare(b.name))
}

/** Per character in one Clank! game: times played, wins, win rate and average score. */
export function characterStats(data: AppData, gameId: string): CharacterRow[] {
  return characterRows(sessionsOf(data, gameId).flatMap((session) => session.players.map((entry) => ({ session, entry }))))
}

/** Per character one player has used, across every Clank! title. */
export function playerCharacterStats(data: AppData, playerId: string): CharacterRow[] {
  const clankIds = new Set(data.games.filter(isClank).map((g) => g.id))
  return characterRows(
    data.sessions
      .filter((s) => clankIds.has(s.game_id))
      .flatMap((session) => session.players.filter((e) => e.player_id === playerId).map((entry) => ({ session, entry }))),
  )
}

/** Did any session of this game use Adventuring Party? */
export function usesAdventuringParty(data: AppData, gameId: string): boolean {
  return sessionsOf(data, gameId).some((s) => hasExpansion(s, ADVENTURING_PARTY))
}
