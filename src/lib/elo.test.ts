import { describe, expect, it } from 'vitest'
import { computeRatings, expectedScore, sessionDeltas, START_RATING, topRated } from './elo'
import { day, game, session } from './testUtils'

const high = game('g1', 'high_wins')
const wl = game('g2', 'win_loss')
const coop = game('g3', 'coop')
const games = new Map([high, wl, coop].map((g) => [g.id, g]))

describe('expectedScore', () => {
  it('is 0.5 for equal ratings and symmetric', () => {
    expect(expectedScore(1000, 1000)).toBe(0.5)
    expect(expectedScore(1200, 1000) + expectedScore(1000, 1200)).toBeCloseTo(1)
    expect(expectedScore(1400, 1000)).toBeCloseTo(0.909, 3)
  })
})

describe('sessionDeltas', () => {
  it('two equal players: winner +16, loser -16 (K=32)', () => {
    const s = session(high, day(0), { a: 10, b: 5 })
    const d = sessionDeltas(s, high, new Map())
    expect(d.a).toBeCloseTo(16)
    expect(d.b).toBeCloseTo(-16)
  })

  it('scales K by 1/(n-1) in multiplayer games', () => {
    const s = session(high, day(0), { a: 30, b: 20, c: 10 })
    const d = sessionDeltas(s, high, new Map())
    // a wins both matchups: 2 * 16 * (1 - 0.5) = 16
    expect(d.a).toBeCloseTo(16)
    expect(d.b).toBeCloseTo(0)
    expect(d.c).toBeCloseTo(-16)
  })

  it('is zero-sum', () => {
    const s = session(high, day(0), { a: 30, b: 20, c: 25, d: 1 })
    const d = sessionDeltas(s, high, new Map([['a', 1100], ['b', 950], ['c', 1020]]))
    expect(Object.values(d).reduce((x, y) => x + y, 0)).toBeCloseTo(0)
  })

  it('counts ties as half a win', () => {
    const s = session(high, day(0), { a: 10, b: 10 })
    const d = sessionDeltas(s, high, new Map([['a', 1100], ['b', 1000]]))
    // The higher rated player loses points by only drawing.
    expect(d.a).toBeLessThan(0)
    expect(d.b).toBeGreaterThan(0)
    expect(d.a + d.b).toBeCloseTo(0)
  })

  it('win_loss: only winner vs loser pairs count', () => {
    const s = session(wl, day(0), { a: null, b: null, c: null }, { winners: ['a'] })
    const d = sessionDeltas(s, wl, new Map())
    // a vs b and a vs c with K = 32/2 = 16: a gets +8 +8, b vs c ignored.
    expect(d.a).toBeCloseTo(16)
    expect(d.b).toBeCloseTo(-8)
    expect(d.c).toBeCloseTo(-8)
  })

  it('coop games do not change ratings', () => {
    const s = session(coop, day(0), { a: null, b: null }, { coopWon: true })
    expect(sessionDeltas(s, coop, new Map())).toEqual({})
  })

  it('single-player sessions do not change ratings', () => {
    const s = session(high, day(0), { a: 10 })
    expect(sessionDeltas(s, high, new Map())).toEqual({})
  })
})

describe('computeRatings', () => {
  it('starts at 1000 and replays in order', () => {
    const sessions = [session(high, day(0), { a: 10, b: 5 }), session(high, day(1), { a: 10, b: 5 })]
    const { ratings, history } = computeRatings(sessions, games)
    expect(history).toHaveLength(2)
    expect(history[0].before.a).toBe(START_RATING)
    expect(ratings.get('a')).toBeGreaterThan(1016)
    expect(ratings.get('a')! - 1000).toBeCloseTo(1000 - ratings.get('b')!)
    // The second win is worth less: a is now the favourite.
    expect(history[1].deltas.a).toBeLessThan(history[0].deltas.a)
  })

  it('filters by game for per-game ratings', () => {
    const sessions = [
      session(high, day(0), { a: 10, b: 5 }),
      session(wl, day(1), { a: null, b: null }, { winners: ['b'] }),
    ]
    const overall = computeRatings(sessions, games)
    const perGame = computeRatings(sessions, games, 'g2')
    expect(overall.history).toHaveLength(2)
    expect(perGame.history).toHaveLength(1)
    expect(perGame.ratings.get('b')).toBeCloseTo(1016)
  })

  it('topRated finds the highest rating', () => {
    expect(topRated(new Map([['a', 990], ['b', 1040]]))).toBe('b')
    expect(topRated(new Map())).toBeNull()
  })
})
