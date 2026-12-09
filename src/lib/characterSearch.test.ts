import { describe, expect, it } from 'vitest'
import { cleanCharacterName, filterCharacters, matchesWordPrefix } from './characterSearch'
import { FOUR_SOULS_CHARACTERS } from './games/fourSouls'

const names = (q: string) => filterCharacters(FOUR_SOULS_CHARACTERS, q).map((c) => c.name)

describe('matchesWordPrefix', () => {
  it('matches the start of any word, case-insensitively', () => {
    expect(matchesWordPrefix('The Lost', 'lost')).toBe(true)
    expect(matchesWordPrefix('The Lost', 'LOST')).toBe(true)
    expect(matchesWordPrefix('Jacob & Esau', 'esau')).toBe(true)
    expect(matchesWordPrefix('Bum-bo', 'bo')).toBe(true)
    expect(matchesWordPrefix('The Lost', 'the lo')).toBe(true)
  })

  it('does not match the middle of a word', () => {
    expect(matchesWordPrefix('The Lost', 'ost')).toBe(false)
    expect(matchesWordPrefix('Isaac', 'saac')).toBe(false)
  })

  it('an empty or blank query matches everything', () => {
    expect(matchesWordPrefix('Isaac', '')).toBe(true)
    expect(matchesWordPrefix('Isaac', '   ')).toBe(true)
  })
})

describe('filterCharacters', () => {
  it('finds names by any word', () => {
    expect(names('lost')).toEqual(['The Lost'])
    expect(names('esau')).toEqual(['Jacob & Esau'])
  })

  it('puts full-name prefixes first, then the rest alphabetically', () => {
    // "Isaac" starts with "is"; "Flash Isaac" only has a word that does.
    expect(names('is')).toEqual(['Isaac', 'Flash Isaac'])
    const johnny = names('johnny')
    expect(johnny).toEqual(['Johnny', 'Blind Johnny'])
    const bum = names('bum')
    expect(bum).toEqual(['Bum-bo', 'Bum-bo the Weird'])
  })

  it('orders a group alphabetically', () => {
    const the = names('the')
    expect(the.length).toBeGreaterThan(10)
    // All start with "The" except names where "the" is a later word.
    const starts = the.filter((n) => n.toLowerCase().startsWith('the'))
    expect(the.slice(0, starts.length)).toEqual([...starts].sort((a, b) => a.localeCompare(b)))
    expect(the.slice(starts.length)).toEqual(['Bum-bo the Weird', 'Clubby the Seal'])
  })

  it('returns every option alphabetically for an empty query, and nothing for an unknown one', () => {
    const all = names('')
    expect(all).toHaveLength(FOUR_SOULS_CHARACTERS.length)
    expect(all).toEqual([...all].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })))
    expect(names('zzz')).toEqual([])
  })

  it('works for any option list and keeps the set label', () => {
    const opts = [{ name: 'Zed', set: 'A' }, { name: 'Alpha Zed' }, { name: 'Zebra', set: 'B' }]
    expect(filterCharacters(opts, 'ze')).toEqual([{ name: 'Zebra', set: 'B' }, { name: 'Zed', set: 'A' }, { name: 'Alpha Zed' }])
  })
})

describe('free text', () => {
  it('is trimmed, inner spaces collapsed, empty becomes null', () => {
    expect(cleanCharacterName('  My Homebrew  ')).toBe('My Homebrew')
    expect(cleanCharacterName('Blue   Baby')).toBe('Blue Baby')
    expect(cleanCharacterName('   ')).toBeNull()
    expect(cleanCharacterName(undefined)).toBeNull()
    expect(cleanCharacterName(3)).toBeNull()
  })
})

describe('Four Souls presets', () => {
  it('has every set and no duplicate names', () => {
    const lower = FOUR_SOULS_CHARACTERS.map((c) => c.name.toLowerCase())
    expect(new Set(lower).size).toBe(lower.length)
    expect(FOUR_SOULS_CHARACTERS).toHaveLength(11 + 4 + 4 + 20 + 3 + 1 + 20)
    expect(FOUR_SOULS_CHARACTERS.find((c) => c.name === 'The Lost')?.set).toBe('Gold Box')
    expect(FOUR_SOULS_CHARACTERS.find((c) => c.name === 'Steven')?.set).toBe('Warp Zone')
  })
})
