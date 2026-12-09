import { describe, expect, it } from 'vitest'
import {
  autoFourSoulsWinner,
  clampSouls,
  closestCall,
  fourSoulsCharacterStats,
  fourSoulsValues,
  isFourSouls,
  playerAverageSouls,
  playerFourSoulsCharacterStats,
  someoneHasFourSouls,
  soulsOf,
} from './fourSouls'
import { appData, day, game, player, session } from '../testUtils'
import type { CustomValues, Session } from '../types'

const fs = { ...game('fs', 'win_loss'), name: 'Four Souls' }
const fs2 = { ...game('fs2', 'win_loss'), name: 'The Binding of Isaac: Four Souls Requiem' }
const other = game('other', 'win_loss')
const players = ['a', 'b', 'c'].map(player)
const data = (sessions: Session[]) => appData(players, [fs, fs2, other], sessions)

/** A Four Souls game won by `winner`, with per-player custom values. */
const play = (n: number, winner: string, custom: Record<string, CustomValues>, g = fs) =>
  session(g, day(n), Object.fromEntries(Object.keys(custom).map((p) => [p, null])), { winners: [winner], custom })

describe('isFourSouls', () => {
  it('matches any title with "four souls"', () => {
    expect(isFourSouls(fs)).toBe(true)
    expect(isFourSouls(fs2)).toBe(true)
    expect(isFourSouls({ name: 'FOUR SOULS' })).toBe(true)
    expect(isFourSouls(other)).toBe(false)
    expect(isFourSouls(undefined)).toBe(false)
  })
})

describe('souls clamping', () => {
  it('keeps whole numbers from 0 to 10', () => {
    expect(clampSouls(3)).toBe(3)
    expect(clampSouls(-2)).toBe(0)
    expect(clampSouls(14)).toBe(10)
    expect(clampSouls(2.6)).toBe(3)
    expect(clampSouls('4')).toBe(4)
  })

  it('returns null for missing or invalid values (never NaN)', () => {
    expect(clampSouls(undefined)).toBeNull()
    expect(clampSouls(null)).toBeNull()
    expect(clampSouls('')).toBeNull()
    expect(clampSouls('abc')).toBeNull()
    expect(clampSouls(NaN)).toBeNull()
    expect(clampSouls(true)).toBeNull()
    expect(soulsOf(undefined)).toBeNull()
    expect(soulsOf({})).toBeNull()
  })

  it('stores only the Four Souls values, trimmed and clamped', () => {
    expect(fourSoulsValues({ character: '  The Lost ', souls: 12, other: 'x' })).toEqual({ character: 'The Lost', souls: 10 })
    expect(fourSoulsValues({ character: '   ' })).toEqual({})
    expect(fourSoulsValues({ souls: 0 })).toEqual({ souls: 0 })
    expect(fourSoulsValues(undefined)).toEqual({})
  })
})

describe('winner pre-selection', () => {
  const e = (souls: Record<string, number | null>) => Object.entries(souls).map(([player_id, s]) => ({ player_id, souls: s }))

  it('picks the single player with the most souls when it is 4 or more', () => {
    expect(autoFourSoulsWinner(e({ a: 4, b: 2, c: 3 }))).toBe('a')
    expect(autoFourSoulsWinner(e({ a: 1, b: 5, c: 0 }))).toBe('b')
  })

  it('picks nobody when nobody has 4 souls', () => {
    expect(autoFourSoulsWinner(e({ a: 3, b: 2 }))).toBeNull()
    expect(autoFourSoulsWinner(e({ a: null, b: null }))).toBeNull()
    expect(autoFourSoulsWinner([])).toBeNull()
  })

  it('picks nobody when the top souls count is tied', () => {
    expect(autoFourSoulsWinner(e({ a: 4, b: 4, c: 1 }))).toBeNull()
    expect(autoFourSoulsWinner(e({ a: 3, b: 5, c: 5 }))).toBeNull()
  })

  it('a tie below the leader does not matter', () => {
    expect(autoFourSoulsWinner(e({ a: 4, b: 2, c: 2 }))).toBe('a')
  })

  it('knows when someone has 4 souls', () => {
    expect(someoneHasFourSouls([0, 3, null])).toBe(false)
    expect(someoneHasFourSouls([0, 4])).toBe(true)
    expect(someoneHasFourSouls([])).toBe(false)
  })
})

describe('Four Souls character stats', () => {
  it('counts games, wins and win rate per character, grouping names case-insensitively', () => {
    const d = data([
      play(0, 'a', { a: { character: 'The Lost', souls: 4 }, b: { character: 'Isaac', souls: 1 } }),
      play(1, 'b', { a: { character: 'the lost ', souls: 2 }, b: { character: 'ISAAC', souls: 4 } }),
      play(2, 'a', { a: { character: 'THE LOST', souls: 4 }, c: { character: 'Homebrew Hero', souls: 0 } }),
      play(3, 'a', { a: { character: 'Isaac' }, b: {} }, fs2), // other Four Souls title
    ])
    const rows = fourSoulsCharacterStats(d, 'fs')
    expect(rows.map((r) => [r.name, r.played, r.wins])).toEqual([
      ['The Lost', 3, 2],
      ['Isaac', 2, 1],
      ['Homebrew Hero', 1, 0],
    ])
    expect(rows[0].winRate).toBeCloseTo(2 / 3)
    expect(rows.every((r) => r.avgScore === null)).toBe(true)
  })

  it('per player across every Four Souls title, ignoring other games', () => {
    const d = data([
      play(0, 'a', { a: { character: 'Isaac' }, b: { character: 'Eve' } }),
      play(1, 'b', { a: { character: 'isaac' }, b: { character: 'Eve' } }, fs2),
      session(other, day(2), { a: null, b: null }, { winners: ['a'], custom: { a: { character: 'Isaac' } } }),
    ])
    expect(playerFourSoulsCharacterStats(d, 'a').map((r) => [r.name, r.played, r.wins])).toEqual([['Isaac', 2, 1]])
  })

  it('old sessions without characters or souls give empty stats', () => {
    const d = data([play(0, 'a', { a: {}, b: {} })])
    expect(fourSoulsCharacterStats(d, 'fs')).toEqual([])
    expect(playerAverageSouls(d, 'a')).toBeNull()
    expect(closestCall(d, 'fs')).toBeNull()
  })

  it('averages souls only over games where they were recorded', () => {
    const d = data([
      play(0, 'a', { a: { souls: 4 }, b: { souls: 1 } }),
      play(1, 'b', { a: { souls: 2 }, b: { souls: 4 } }),
      play(2, 'b', { a: {}, b: { souls: 4 } }),
    ])
    expect(playerAverageSouls(d, 'a')).toEqual({ avg: 3, games: 2 })
  })
})

describe('closestCall', () => {
  it('is the most souls collected by a player who did not win', () => {
    const d = data([
      play(0, 'a', { a: { souls: 4 }, b: { souls: 2 } }),
      play(1, 'b', { a: { souls: 3 }, b: { souls: 4 }, c: { souls: 1 } }),
      play(2, 'c', { a: { souls: 1 }, c: { souls: 6 } }),
    ])
    const c = closestCall(d, 'fs')!
    expect(c.playerId).toBe('a')
    expect(c.souls).toBe(3)
    expect(c.session.id).toBe(d.sessions[1].id)
  })

  it('a tie goes to the most recent game, and winners never count', () => {
    const d = data([
      play(0, 'a', { a: { souls: 5 }, b: { souls: 3 } }),
      play(1, 'a', { a: { souls: 4 }, c: { souls: 3 } }),
    ])
    expect(closestCall(d, 'fs')).toMatchObject({ playerId: 'c', souls: 3 })
  })

  it('only looks at the chosen game', () => {
    const d = data([play(0, 'a', { a: { souls: 4 }, b: { souls: 3 } }, fs2)])
    expect(closestCall(d, 'fs')).toBeNull()
    expect(closestCall(d, 'fs2')).toMatchObject({ playerId: 'b' })
  })
})
