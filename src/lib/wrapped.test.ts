import { describe, expect, it } from 'vitest'
import { computeWrapped, wrappedYears } from './wrapped'
import { appData, game, player, session } from './testUtils'

const high = game('high', 'high_wins')
const other = game('other', 'high_wins')
const players = ['a', 'b', 'c'].map(player)

const data = appData(players, [high, other], [
  session(high, '2024-06-01', { a: 1, b: 10 }),
  session(high, '2024-07-01', { a: 1, b: 10 }),
  session(high, '2025-01-05', { a: 10, b: 1 }),
  session(high, '2025-02-05', { a: 10, b: 1, c: 5 }),
  session(high, '2025-03-05', { a: 10, b: 1 }),
  session(other, '2025-04-05', { c: 10, b: 1 }),
])

describe('computeWrapped', () => {
  it('lists years, newest first', () => {
    expect(wrappedYears(data)).toEqual([2025, 2024])
  })

  it('summarises one year only', () => {
    const w = computeWrapped(data, 2025)
    expect(w.totalGames).toBe(4)
    expect(w.distinctGames).toBe(2)
    expect(w.mostPlayed).toMatchObject({ game: { id: 'high' }, count: 3 })
    expect(w.mvp).toMatchObject({ player: { id: 'a' }, wins: 3 })
  })

  it('finds the biggest rivalry (most games together)', () => {
    const w = computeWrapped(data, 2025)
    expect(w.rivalry).toMatchObject({ a: { id: 'a' }, b: { id: 'b' }, together: 3, aAbove: 3, bAbove: 0 })
  })

  it('most improved compares ratings at the start and end of the year', () => {
    const w = computeWrapped(data, 2025)
    expect(w.mostImproved?.player.id).toBe('a')
    expect(w.mostImproved!.from).toBeLessThan(1000) // a lost twice in 2024
    expect(w.mostImproved!.to).toBeGreaterThan(w.mostImproved!.from)
  })

  it('picks each player best game', () => {
    const w = computeWrapped(data, 2025)
    const c = w.bestGames.find((g) => g.player.id === 'c')!
    expect(c.game.id).toBe('other')
  })

  it('handles a year without games', () => {
    const w = computeWrapped(data, 2023)
    expect(w.totalGames).toBe(0)
    expect(w.mvp).toBeNull()
    expect(w.rivalry).toBeNull()
  })
})
