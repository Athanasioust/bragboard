import type { CustomValues, Game, Session, SessionPlayer } from './types'

// Everything Clank!-specific that is shared by logging, display, stats and achievements.

/** Any Clank! title (Clank!, Clank! Catacombs, ...), recognised by name. */
export const isClank = (g: Pick<Game, 'name'>) => /clank/i.test(g.name)

// ---------------------------------------------------------------------
// Outcome: how a player ended the game
// ---------------------------------------------------------------------

/**
 * - escaped: left the dungeon, keeps all points and gets the Mastery token
 * - rescued: knocked out above the Depths, keeps points, no Mastery token
 * - depths: knocked out in the Depths, scores 0
 */
export type ClankOutcome = 'escaped' | 'rescued' | 'depths'

export const OUTCOME_KEY = 'outcome'
export const ESCAPED_KEY = 'escaped'
export const DEPTHS_KEY = 'knocked_out_in_depths'
export const MASTERY_KEY = 'mastery_token'
/** The custom fields the outcome picker replaces. */
export const OUTCOME_FIELD_KEYS = [ESCAPED_KEY, DEPTHS_KEY, MASTERY_KEY] as const

export const CLANK_OUTCOMES: { value: ClankOutcome; icon: string; label: string; sub: string }[] = [
  { value: 'escaped', icon: '🏃', label: 'Escaped', sub: '+ Mastery' },
  { value: 'rescued', icon: '🛡️', label: 'Rescued', sub: 'kept points' },
  { value: 'depths', icon: '💀', label: 'Depths', sub: '0 points' },
]

const OUTCOME_VALUES = new Set<string>(CLANK_OUTCOMES.map((o) => o.value))
export const isClankOutcome = (v: unknown): v is ClankOutcome => typeof v === 'string' && OUTCOME_VALUES.has(v)

export function outcomeInfo(outcome: ClankOutcome) {
  return CLANK_OUTCOMES.find((o) => o.value === outcome)!
}

/** True for games that track both "escaped" and "knocked out in the depths" (the Clank! fields). */
export function isClankOutcomeGame(game: Pick<Game, 'custom_fields'> | null | undefined): boolean {
  const fields = game?.custom_fields
  if (!Array.isArray(fields)) return false
  return fields.some((f) => f.key === ESCAPED_KEY) && fields.some((f) => f.key === DEPTHS_KEY)
}

/** The custom values one outcome stands for. Mastery token always equals escaped. */
export function outcomeToValues(outcome: ClankOutcome) {
  return {
    [OUTCOME_KEY]: outcome,
    [ESCAPED_KEY]: outcome === 'escaped',
    [DEPTHS_KEY]: outcome === 'depths',
    [MASTERY_KEY]: outcome === 'escaped',
  } as { outcome: ClankOutcome; escaped: boolean; knocked_out_in_depths: boolean; mastery_token: boolean }
}

/**
 * Read the outcome of an entry. Uses the stored `outcome` when valid, otherwise
 * infers it from the older booleans. Null when nothing Clank!-related is stored.
 */
export function outcomeFromValues(values: CustomValues | null | undefined): ClankOutcome | null {
  if (!values || typeof values !== 'object') return null
  if (isClankOutcome(values[OUTCOME_KEY])) return values[OUTCOME_KEY]
  if (values[DEPTHS_KEY] === true) return 'depths'
  if (values[ESCAPED_KEY] === true) return 'escaped'
  if (OUTCOME_FIELD_KEYS.some((k) => typeof values[k] === 'boolean')) return 'rescued'
  return null
}

// ---------------------------------------------------------------------
// Expansions
// ---------------------------------------------------------------------

export interface ClankCharacter {
  id: string
  name: string
  icon: string
}

export interface ClankExpansion {
  id: string
  name: string
  characters: ClankCharacter[]
}

export const ADVENTURING_PARTY = 'adventuring_party'
/** Per player: the Adventuring Party character id (absent = standard starting deck). */
export const CHARACTER_KEY = 'ap_character'

export const CLANK_EXPANSIONS: ClankExpansion[] = [
  {
    id: ADVENTURING_PARTY,
    name: 'Adventuring Party',
    characters: [
      { id: 'monkeybot_prime', name: 'Monkeybot Prime', icon: '🤖' },
      { id: 'whiskers', name: 'Whiskers', icon: '🐈' },
      { id: 'garignar', name: 'Garignar', icon: '🪓' },
      { id: 'agnet', name: 'Agnet', icon: '🛡️' },
      { id: 'lenara', name: 'Lenara', icon: '🔮' },
      { id: 'dallan', name: "D'allan", icon: '💎' },
    ],
  },
]

export const AP_CHARACTERS = CLANK_EXPANSIONS.find((e) => e.id === ADVENTURING_PARTY)!.characters

export function findExpansion(id: string) {
  return CLANK_EXPANSIONS.find((e) => e.id === id)
}

export function findCharacter(id: string | null | undefined): ClankCharacter | undefined {
  return id ? AP_CHARACTERS.find((c) => c.id === id) : undefined
}

/** A session's expansions, safe for old sessions that have none stored. */
export function sessionExpansions(session: Pick<Session, 'expansions'> | null | undefined): string[] {
  const list = session?.expansions
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
}

export function hasExpansion(session: Pick<Session, 'expansions'> | null | undefined, id: string) {
  return sessionExpansions(session).includes(id)
}

/** The Adventuring Party character this entry played, if any (and only if it is a known one). */
export function characterOf(entry: Pick<SessionPlayer, 'custom_values'> | null | undefined): string | null {
  const v = entry?.custom_values?.[CHARACTER_KEY]
  return typeof v === 'string' && findCharacter(v) ? v : null
}

/** Character used in a session, only counted when the session used Adventuring Party. */
export function sessionCharacter(session: Pick<Session, 'expansions'>, entry: Pick<SessionPlayer, 'custom_values'>): string | null {
  return hasExpansion(session, ADVENTURING_PARTY) ? characterOf(entry) : null
}
