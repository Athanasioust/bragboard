import { describe, expect, it } from 'vitest'
import {
  CATAN_ONE_WINNER_MESSAGE,
  CATAN_TIE_MESSAGE,
  averageWinningScore,
  catanResultProblem,
  catanTarget,
  catanTopTie,
  catanVariantWinRates,
  hasBothVariants,
  isCatan,
  isCitiesKnightsSession,
  isValidCatanScore,
  nobodyReachedTarget,
} from './catan'
import { computeResults } from '../scoring'
import { appData, day, game, player, session } from '../testUtils'

const catan = { ...game('catan', 'high_wins'), name: 'Catan' }
const players = ['a', 'b', 'c'].map(player)
const CK = ['cities_knights']

describe('isCatan', () => {
  it('matches any title with "catan"', () => {
    expect(isCatan(catan)).toBe(true)
    expect(isCatan({ name: 'Settlers of CATAN' })).toBe(true)
    expect(isCatan({ name: 'Clank!' })).toBe(false)
    expect(isCatan(null)).toBe(false)
  })
})

describe('catanTarget', () => {
  it('is 10 VP for the base game and 13 VP with Cities & Knights', () => {
    expect(catanTarget([])).toBe(10)
    expect(catanTarget(CK)).toBe(13)
    expect(catanTarget(['something_else'])).toBe(10)
  })

  it('handles old sessions without expansions', () => {
    expect(catanTarget(undefined)).toBe(10)
    expect(catanTarget(null)).toBe(10)
  })
})

describe('Catan scores', () => {
  it('are whole numbers from 0 to 30', () => {
    expect(isValidCatanScore(0)).toBe(true)
    expect(isValidCatanScore(30)).toBe(true)
    expect(isValidCatanScore(null)).toBe(true)
    expect(isValidCatanScore(31)).toBe(false)
    expect(isValidCatanScore(-1)).toBe(false)
    expect(isValidCatanScore(9.5)).toBe(false)
  })

  it('warns when nobody reached the target, only once scores are in', () => {
    expect(nobodyReachedTarget([9, 12, null], 13)).toBe(true)
    expect(nobodyReachedTarget([13, 8], 13)).toBe(false)
    expect(nobodyReachedTarget([null, null], 10)).toBe(false)
    expect(nobodyReachedTarget([], 10)).toBe(false)
  })
})

describe('Catan tie handling', () => {
  const e = (scores: Record<string, number | null>) => Object.entries(scores).map(([player_id, score]) => ({ player_id, score }))

  it('finds players tied for the highest score', () => {
    expect(catanTopTie(e({ a: 10, b: 10, c: 7 }))).toEqual(['a', 'b'])
    expect(catanTopTie(e({ a: 10, b: 9, c: 9 }))).toEqual([])
    expect(catanTopTie(e({ a: null, b: null }))).toEqual([])
  })

  it('blocks saving a tie for first until a single winner is picked', () => {
    const tied = computeResults('high_wins', e({ a: 10, b: 10, c: 7 }))
    expect(tied.filter((r) => r.is_winner)).toHaveLength(2)
    expect(catanResultProblem(tied, false)).toBe(CATAN_TIE_MESSAGE)
    expect(CATAN_TIE_MESSAGE).toContain('Adjust results')
  })

  it('with "Adjust results", exactly one winner is required', () => {
    expect(catanResultProblem([{ is_winner: true }, { is_winner: true }], true)).toBe(CATAN_ONE_WINNER_MESSAGE)
    expect(catanResultProblem([{ is_winner: false }, { is_winner: false }], true)).toBe(CATAN_ONE_WINNER_MESSAGE)
    expect(catanResultProblem([{ is_winner: true }, { is_winner: false }], true)).toBeNull()
  })

  it('a clear winner is fine', () => {
    expect(catanResultProblem(computeResults('high_wins', e({ a: 10, b: 8 })), false)).toBeNull()
  })
})

describe('Catan stats', () => {
  const sessions = [
    session(catan, day(0), { a: 10, b: 8, c: 6 }),
    session(catan, day(1), { a: 7, b: 11, c: 9 }),
    session(catan, day(2), { a: 13, b: 12 }, { expansions: CK }),
    session(catan, day(3), { a: 9, b: 14 }, { expansions: CK }),
  ]
  const data = appData(players, [catan], sessions)

  it('averages the winning score, overall and per version', () => {
    expect(averageWinningScore(data, 'catan')).toEqual({ avg: 12, games: 4 })
    expect(averageWinningScore(data, 'catan', (s) => !isCitiesKnightsSession(s))).toEqual({ avg: 10.5, games: 2 })
    expect(averageWinningScore(data, 'catan', isCitiesKnightsSession)).toEqual({ avg: 13.5, games: 2 })
    expect(averageWinningScore(appData(players, [catan], []), 'catan')).toBeNull()
  })

  it('splits win rates by base and Cities & Knights', () => {
    expect(hasBothVariants(data, 'catan')).toBe(true)
    const rows = catanVariantWinRates(data, 'catan')
    expect(rows.find((r) => r.playerId === 'a')).toEqual({ playerId: 'a', base: { played: 2, wins: 1 }, citiesKnights: { played: 2, wins: 1 } })
    expect(rows.find((r) => r.playerId === 'c')).toEqual({ playerId: 'c', base: { played: 2, wins: 0 }, citiesKnights: { played: 0, wins: 0 } })
  })

  it('only reports both versions when both were played', () => {
    expect(hasBothVariants(appData(players, [catan], sessions.slice(0, 2)), 'catan')).toBe(false)
  })
})
