import type { AppData, CustomValues, Game, Session, SessionPlayer } from '../types'
import { cleanCharacterName, type CharacterOption } from '../characterSearch'
import { characterRows, type CharacterRow } from '../characterStats'

// The Binding of Isaac: Four Souls. Each player plays one character; the first
// to collect 4 souls wins (exactly one winner). Stays a 'win_loss' game, so
// ratings are unchanged; characters and souls are extra per-player values.

/** Any Four Souls title, recognised by name. */
export const isFourSouls = (g: Pick<Game, 'name'> | null | undefined) => !!g && /four souls/i.test(g.name)

/** Per player: the character played (free text, trimmed). */
export const FS_CHARACTER_KEY = 'character'
/** Per player: souls collected (integer 0 to 10). */
export const SOULS_KEY = 'souls'
export const SOULS_TO_WIN = 4
export const MAX_SOULS = 10

// ---------------------------------------------------------------------
// Characters
// ---------------------------------------------------------------------

export const FOUR_SOULS_SETS: { set: string; characters: string[] }[] = [
  {
    set: 'Base game',
    characters: ['Isaac', 'Maggy', 'Cain', 'Judas', 'Samson', 'Eve', 'Lilith', 'Blue Baby', 'Lazarus', 'Eden', 'The Forgotten'],
  },
  { set: 'Gold Box', characters: ['Apollyon', 'Azazel', 'The Keeper', 'The Lost'] },
  { set: 'Four Souls+', characters: ['Dark Judas', 'Whore of Babylon', 'Bum-bo', 'Guppy'] },
  {
    set: 'Requiem',
    characters: [
      'Bethany', 'Jacob & Esau', 'Flash Isaac', 'The Deserter', 'The Zealot', 'The Empty', 'The Benighted', 'The Miser',
      'The Baleful', 'The Capricious', 'The Fettered', 'The Enigma', 'The Soiled', 'The Harlot', 'The Curdled', 'The Savage',
      'The Deceiver', 'The Dauntless', 'The Hoarder', 'The Broken',
    ],
  },
  { set: 'Summer of Isaac', characters: ['Gish', 'Clubby the Seal', 'Stacy'] },
  { set: 'Promo', characters: ['Tapeworm'] },
  {
    set: 'Warp Zone',
    characters: [
      'Edmund', 'Baba', 'Johnny', 'Abe', 'Bum-bo the Weird', 'Crewmate', 'Quote', 'Blue Archer', 'Salad Fingers', 'Blind Johnny',
      'Psycho Goreman', 'Boyfriend', 'Pink Knight', 'Yung Venuz', 'The Knight', 'Captain Viridian', 'The Silent', 'Guy Spelunky',
      'Ash', 'Steven',
    ],
  },
]

/** Every preset character once (first set wins on duplicate names), with its set. */
export const FOUR_SOULS_CHARACTERS: CharacterOption[] = (() => {
  const seen = new Set<string>()
  const out: CharacterOption[] = []
  for (const { set, characters } of FOUR_SOULS_SETS) {
    for (const name of characters) {
      const key = name.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ name, set })
    }
  }
  return out
})()

const PRESET_BY_KEY = new Map(FOUR_SOULS_CHARACTERS.map((c) => [c.name.toLowerCase(), c.name]))

/** Grouping key for a character name: case and extra spaces ignored. */
export const characterKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

/** The character an entry played (trimmed), or null when none was stored. */
export function fourSoulsCharacterOf(values: CustomValues | null | undefined): string | null {
  return cleanCharacterName(values?.[FS_CHARACTER_KEY])
}

// ---------------------------------------------------------------------
// Souls
// ---------------------------------------------------------------------

/** A souls count as a whole number from 0 to 10, or null when it isn't a number. */
export function clampSouls(v: unknown): number | null {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  if (typeof n !== 'number' || !Number.isFinite(n)) return null
  return Math.min(MAX_SOULS, Math.max(0, Math.round(n)))
}

/** Souls an entry collected, or null when not recorded (old sessions). */
export function soulsOf(values: CustomValues | null | undefined): number | null {
  return clampSouls(values?.[SOULS_KEY])
}

/**
 * The player to pre-select as winner: the one player with the most souls, if
 * that is at least 4. Null when nobody has 4 souls or the top count is tied.
 */
export function autoFourSoulsWinner(entries: { player_id: string; souls: number | null | undefined }[]): string | null {
  let best: string | null = null
  let top = -1
  let tied = false
  for (const e of entries) {
    const s = typeof e.souls === 'number' && Number.isFinite(e.souls) ? e.souls : null
    if (s === null) continue
    if (s > top) {
      top = s
      best = e.player_id
      tied = false
    } else if (s === top) {
      tied = true
    }
  }
  return best !== null && !tied && top >= SOULS_TO_WIN ? best : null
}

/** Does anybody have enough souls to have won? */
export const someoneHasFourSouls = (souls: (number | null | undefined)[]) => souls.some((s) => typeof s === 'number' && s >= SOULS_TO_WIN)

/** The Four Souls values worth storing for one player (character trimmed, souls clamped). */
export function fourSoulsValues(values: CustomValues | null | undefined): CustomValues {
  const out: CustomValues = {}
  const character = fourSoulsCharacterOf(values)
  if (character) out[FS_CHARACTER_KEY] = character
  const souls = soulsOf(values)
  if (souls !== null) out[SOULS_KEY] = souls
  return out
}

// ---------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------

function fourSoulsSessions(data: AppData, gameId?: string): Session[] {
  const ids = new Set(data.games.filter((g) => isFourSouls(g) && (!gameId || g.id === gameId)).map((g) => g.id))
  return data.sessions.filter((s) => ids.has(s.game_id))
}

function rowsFor(entries: SessionPlayer[]): CharacterRow[] {
  return characterRows(
    entries.map((entry) => {
      const name = fourSoulsCharacterOf(entry.custom_values)
      if (!name) return { character: null, entry }
      const id = characterKey(name)
      return { character: { id, name: PRESET_BY_KEY.get(id) ?? name }, entry }
    }),
  ).map((r) => ({ ...r, avgScore: null }))
}

/** Per character in one Four Souls game: games, wins, win rate. Names grouped case-insensitively. */
export function fourSoulsCharacterStats(data: AppData, gameId: string): CharacterRow[] {
  return rowsFor(fourSoulsSessions(data, gameId).flatMap((s) => s.players))
}

/** Per character one player has used, across every Four Souls title. */
export function playerFourSoulsCharacterStats(data: AppData, playerId: string): CharacterRow[] {
  return rowsFor(fourSoulsSessions(data).flatMap((s) => s.players.filter((e) => e.player_id === playerId)))
}

/** A player's average souls per Four Souls game, counting only games where souls were recorded. */
export function playerAverageSouls(data: AppData, playerId: string): { avg: number; games: number } | null {
  const counts = fourSoulsSessions(data)
    .flatMap((s) => s.players.filter((e) => e.player_id === playerId))
    .map((e) => soulsOf(e.custom_values))
    .filter((v): v is number => v !== null)
  return counts.length ? { avg: counts.reduce((a, b) => a + b, 0) / counts.length, games: counts.length } : null
}

export interface ClosestCall {
  session: Session
  playerId: string
  souls: number
}

/**
 * The game where a player who did not win came closest: the most souls without
 * winning (3 = one soul away). Ties go to the most recent game. Null without data.
 */
export function closestCall(data: AppData, gameId: string): ClosestCall | null {
  let best: ClosestCall | null = null
  for (const session of fourSoulsSessions(data, gameId)) {
    for (const e of session.players) {
      if (e.is_winner) continue
      const souls = soulsOf(e.custom_values)
      if (souls === null || souls <= 0) continue
      if (!best || souls >= best.souls) best = { session, playerId: e.player_id, souls }
    }
  }
  return best
}
