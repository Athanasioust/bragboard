import { describe, expect, it } from 'vitest'
import { biggestUpset, eloPredictionAccuracy, highestRatingEver, peakRatings, winChance } from './eloStats'
import { expectedScore, START_RATING } from './elo'
import { appData, day, game, player, session } from './testUtils'
import type { Session } from './types'

const high = game('high', 'high_wins')
const other = game('other', 'high_wins')
const wl = game('wl', 'win_loss')
const coop = game('coop', 'coop')
const players = ['a', 'b', 'c', 'd'].map(player)
const games = [high, other, wl, coop]
const data = (sessions: Session[]) => appData(players, games, sessions)

describe('winChance', () => {
  it('averages the expected score over all opponents', () => {
    const before = { a: 1100, b: 1000, c: 900 }
    expect(winChance(before, 'a')).toBeCloseTo((expectedScore(1100, 1000) + expectedScore(1100, 900)) / 2)
  })

  it('is null without opponents or when the player is missing', () => {
    expect(winChance({ a: 1000 }, 'a')).toBeNull()
    expect(winChance({ a: 1000, b: 1000 }, 'c')).toBeNull()
  })
})

describe('biggestUpset', () => {
  it('handles empty data', () => {
    expect(biggestUpset(data([]))).toBeNull()
  })

  it('ignores sessions where everyone was unrated', () => {
    expect(biggestUpset(data([session(high, day(0), { a: 10, b: 5 })]))).toBeNull()
  })

  it('finds the winner with the lowest pre-game chance', () => {
    const s = [
      session(high, day(0), { a: 10, b: 5 }), // a 1016, b 984
      session(high, day(1), { a: 10, b: 5 }), // favorite wins
      session(high, day(2), { b: 10, a: 5 }), // upset
    ]
    const u = biggestUpset(data(s))!
    expect(u.playerId).toBe('b')
    expect(u.session.id).toBe(s[2].id)
    expect(u.game.id).toBe('high')
    expect(u.chance).toBeLessThan(0.5)
  })

  it('counts a newcomer beating a rated player', () => {
    const s = [session(high, day(0), { a: 10, b: 5 }), session(high, day(1), { c: 10, a: 5 })]
    const u = biggestUpset(data(s))!
    expect(u.playerId).toBe('c')
    expect(u.chance).toBeCloseTo(expectedScore(START_RATING, START_RATING + 16))
  })

  it('ignores ties for first, multiple win/loss winners and co-op games', () => {
    const s = [
      session(high, day(0), { a: 10, b: 5 }),
      session(high, day(1), { b: 10, a: 10 }),
      session(wl, day(2), { a: null, b: null, c: null }, { winners: ['b', 'c'] }),
      session(coop, day(3), { b: null, a: null }, { coopWon: true }),
    ]
    expect(biggestUpset(data(s))).toBeNull()
  })

  it('can be limited to one game', () => {
    const s = [session(high, day(0), { a: 10, b: 5 }), session(other, day(1), { b: 10, a: 5 })]
    expect(biggestUpset(data(s))?.playerId).toBe('b')
    expect(biggestUpset(data(s), 'other')).toBeNull()
  })
})

describe('eloPredictionAccuracy', () => {
  it('handles empty data without NaN', () => {
    expect(eloPredictionAccuracy(data([]))).toEqual({ correct: 0, total: 0, rate: null })
  })

  it('counts when the top rated player won', () => {
    const s = [
      session(high, day(0), { a: 10, b: 5 }), // tied 1000 vs 1000: skipped
      session(high, day(1), { a: 10, b: 5 }), // a favorite, wins
      session(high, day(2), { b: 10, a: 5 }), // a favorite, loses
    ]
    expect(eloPredictionAccuracy(data(s))).toEqual({ correct: 1, total: 2, rate: 0.5 })
  })

  it('skips ties for the top rating and sessions without a single winner', () => {
    const s = [
      session(high, day(0), { a: 10, b: 5 }),
      session(high, day(1), { c: 10, d: 5 }), // c and a both on top afterwards
      session(high, day(2), { a: 10, c: 5 }), // tied favorites: skipped
      session(high, day(3), { a: 10, b: 10 }), // tie for first: skipped
    ]
    expect(eloPredictionAccuracy(data(s)).total).toBe(0)
  })
})

describe('peak ratings', () => {
  it('handles empty data', () => {
    expect(peakRatings(data([])).size).toBe(0)
    expect(highestRatingEver(data([]))).toBeNull()
  })

  it('keeps the highest rating and the date it was reached', () => {
    const s = [session(high, day(0), { a: 10, b: 5 }), session(high, day(1), { b: 10, a: 5 }), session(high, day(2), { c: 10, d: 5 })]
    const peaks = peakRatings(data(s))
    expect(peaks.get('a')).toMatchObject({ rating: 1016, date: day(0), sessionId: s[0].id })
    expect(peaks.get('b')!.date).toBe(day(1))
    expect(peaks.get('b')!.rating).toBeGreaterThan(984)
    // A player who only lost still has a peak (below the start rating).
    expect(peaks.get('d')!.rating).toBe(984)
    // Earliest wins a tie: a and c both reached 1016.
    expect(highestRatingEver(data(s))).toMatchObject({ playerId: 'a', rating: 1016 })
  })

  it('ignores co-op games', () => {
    expect(peakRatings(data([session(coop, day(0), { a: null, b: null }, { coopWon: true })])).size).toBe(0)
  })
})
