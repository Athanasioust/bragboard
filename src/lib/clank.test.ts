import { describe, expect, it } from 'vitest'
import {
  AP_CHARACTERS,
  CLANK_EXPANSIONS,
  characterOf,
  hasExpansion,
  isClank,
  isClankOutcomeGame,
  outcomeFromValues,
  outcomeToValues,
  sessionCharacter,
  sessionExpansions,
  type ClankOutcome,
} from './clank'
import { isClank as isClankFromAchievements } from './achievements'
import { isKnockedOut } from './scoring'
import type { CustomField } from './types'

const bool = (key: string): CustomField => ({ key, label: key, type: 'boolean' })
const clankFields = [bool('escaped'), bool('knocked_out_in_depths'), bool('mastery_token')]

describe('isClankOutcomeGame', () => {
  it('needs both escaped and knocked_out_in_depths', () => {
    expect(isClankOutcomeGame({ custom_fields: clankFields })).toBe(true)
    expect(isClankOutcomeGame({ custom_fields: [bool('escaped'), bool('knocked_out_in_depths')] })).toBe(true)
    expect(isClankOutcomeGame({ custom_fields: [bool('escaped')] })).toBe(false)
    expect(isClankOutcomeGame({ custom_fields: [bool('knocked_out_in_depths')] })).toBe(false)
    expect(isClankOutcomeGame({ custom_fields: [] })).toBe(false)
  })

  it('does not rely on the name and handles missing games', () => {
    expect(isClankOutcomeGame({ custom_fields: clankFields })).toBe(true)
    expect(isClankOutcomeGame(undefined)).toBe(false)
    expect(isClankOutcomeGame(null)).toBe(false)
    expect(isClankOutcomeGame({ custom_fields: null as unknown as CustomField[] })).toBe(false)
  })
})

describe('outcomeToValues', () => {
  it('escaped: keeps points and gets the Mastery token', () => {
    expect(outcomeToValues('escaped')).toEqual({ outcome: 'escaped', escaped: true, knocked_out_in_depths: false, mastery_token: true })
  })
  it('rescued: no Mastery token, not knocked out in the depths', () => {
    expect(outcomeToValues('rescued')).toEqual({ outcome: 'rescued', escaped: false, knocked_out_in_depths: false, mastery_token: false })
  })
  it('depths: knocked out in the depths', () => {
    expect(outcomeToValues('depths')).toEqual({ outcome: 'depths', escaped: false, knocked_out_in_depths: true, mastery_token: false })
  })
  it('round-trips through outcomeFromValues', () => {
    for (const o of ['escaped', 'rescued', 'depths'] as ClankOutcome[]) expect(outcomeFromValues(outcomeToValues(o))).toBe(o)
  })
})

describe('outcomeFromValues', () => {
  it('uses a valid stored outcome first', () => {
    expect(outcomeFromValues({ outcome: 'rescued', escaped: true })).toBe('rescued')
    expect(outcomeFromValues({ outcome: 'depths' })).toBe('depths')
  })

  it('infers from old booleans', () => {
    expect(outcomeFromValues({ escaped: false, knocked_out_in_depths: true, mastery_token: false })).toBe('depths')
    expect(outcomeFromValues({ escaped: true, knocked_out_in_depths: false, mastery_token: false })).toBe('escaped')
    expect(outcomeFromValues({ escaped: false, knocked_out_in_depths: false, mastery_token: false })).toBe('rescued')
    // Knocked out wins over escaped when both were ticked.
    expect(outcomeFromValues({ escaped: true, knocked_out_in_depths: true })).toBe('depths')
    expect(outcomeFromValues({ mastery_token: false })).toBe('rescued')
  })

  it('ignores an invalid outcome and falls back to the booleans', () => {
    expect(outcomeFromValues({ outcome: 'flew away', escaped: true })).toBe('escaped')
    expect(outcomeFromValues({ outcome: 3 })).toBeNull()
  })

  it('returns null when nothing is known', () => {
    expect(outcomeFromValues({})).toBeNull()
    expect(outcomeFromValues(undefined)).toBeNull()
    expect(outcomeFromValues(null)).toBeNull()
    // Values from another game are not a Clank! outcome.
    expect(outcomeFromValues({ points: 3, notes: 'x' })).toBeNull()
    expect(outcomeFromValues({ escaped: null })).toBeNull()
  })
})

describe('isKnockedOut with outcomes', () => {
  const clank = { custom_fields: clankFields }
  it('follows the outcome', () => {
    expect(isKnockedOut(clank, outcomeToValues('depths'))).toBe(true)
    expect(isKnockedOut(clank, outcomeToValues('rescued'))).toBe(false)
    expect(isKnockedOut(clank, outcomeToValues('escaped'))).toBe(false)
    expect(isKnockedOut(clank, { outcome: 'depths' })).toBe(true)
  })
  it('still reads old booleans', () => {
    expect(isKnockedOut(clank, { knocked_out_in_depths: true })).toBe(true)
    expect(isKnockedOut(clank, {})).toBe(false)
  })
})

describe('isClank', () => {
  it('matches by name and stays importable from achievements', () => {
    expect(isClank({ name: 'Clank! Catacombs' })).toBe(true)
    expect(isClank({ name: 'Azul' })).toBe(false)
    expect(isClankFromAchievements).toBe(isClank)
  })
})

describe('expansions', () => {
  it('defines Adventuring Party with 6 unique characters', () => {
    expect(CLANK_EXPANSIONS.map((e) => e.id)).toEqual(['adventuring_party'])
    expect(AP_CHARACTERS).toHaveLength(6)
    expect(new Set(AP_CHARACTERS.map((c) => c.id)).size).toBe(6)
    expect(AP_CHARACTERS.find((c) => c.id === 'dallan')?.name).toBe("D'allan")
  })

  it('reads expansions safely from old sessions', () => {
    expect(sessionExpansions({ expansions: ['adventuring_party'] })).toEqual(['adventuring_party'])
    expect(sessionExpansions({} as { expansions: string[] })).toEqual([])
    expect(sessionExpansions({ expansions: null as unknown as string[] })).toEqual([])
    expect(sessionExpansions(undefined)).toEqual([])
    expect(hasExpansion({ expansions: ['adventuring_party'] }, 'adventuring_party')).toBe(true)
    expect(hasExpansion({ expansions: [] }, 'adventuring_party')).toBe(false)
  })

  it('reads a character only when it is a known one, and only with the expansion on', () => {
    expect(characterOf({ custom_values: { ap_character: 'whiskers' } })).toBe('whiskers')
    expect(characterOf({ custom_values: { ap_character: 'nobody' } })).toBeNull()
    expect(characterOf({ custom_values: {} })).toBeNull()
    expect(characterOf({ custom_values: undefined as unknown as Record<string, never> })).toBeNull()
    const entry = { custom_values: { ap_character: 'agnet' } }
    expect(sessionCharacter({ expansions: ['adventuring_party'] }, entry)).toBe('agnet')
    expect(sessionCharacter({ expansions: [] }, entry)).toBeNull()
  })
})
