import { describe, expect, it } from 'vitest'
import {
  headToHead,
  histogram,
  leaderboard,
  playerStreaks,
  records,
  rivals,
  streaksFromResults,
  winningMargin,
} from './stats'
import { appData, day, game, player, session } from './testUtils'

const high = game('high', 'high_wins')
const low = game('low', 'low_wins')
const coop = game('coop', 'coop')
const players = ['a', 'b', 'c'].map(player)

describe('streaksFromResults', () => {
  it('finds longest win and loss streaks and the current run', () => {
    const s = streaksFromResults([true, true, false, true, true, true, false, false])
    expect(s.longestWin).toBe(3)
    expect(s.longestLoss).toBe(2)
    expect(s.current).toBe(-2)
  })

  it('handles empty and single results', () => {
    expect(streaksFromResults([])).toEqual({ longestWin: 0, longestLoss: 0, current: 0 })
    expect(streaksFromResults([true]).current).toBe(1)
  })
})

describe('playerStreaks', () => {
  it('ignores co-op games and games the player skipped', () => {
    const data = appData(players, [high, coop], [
      session(high, day(0), { a: 10, b: 5 }),
      session(coop, day(1), { a: null, b: null }, { coopWon: false }),
      session(high, day(2), { b: 10, c: 5 }), // a didn't play
      session(high, day(3), { a: 10, c: 5 }),
    ])
    const s = playerStreaks(data, 'a')
    expect(s.current).toBe(2)
    expect(s.longestWin).toBe(2)
    expect(s.longestLoss).toBe(0)
  })

  it('counts a shared win (tie for first) as a win', () => {
    const data = appData(players, [high], [
      session(high, day(0), { a: 10, b: 10 }),
      session(high, day(1), { a: 10, b: 10 }),
    ])
    expect(playerStreaks(data, 'a').current).toBe(2)
    expect(playerStreaks(data, 'b').current).toBe(2)
  })
})

describe('leaderboard', () => {
  it('counts wins and win rate from competitive games, played from all games', () => {
    const data = appData(players, [high, coop], [
      session(high, day(0), { a: 10, b: 5 }),
      session(high, day(1), { a: 1, b: 5 }),
      session(high, day(2), { a: 10, b: 5 }),
      session(coop, day(3), { a: null, b: null }, { coopWon: true }),
    ])
    const a = leaderboard(data).find((r) => r.player.id === 'a')!
    expect(a.played).toBe(4)
    expect(a.wins).toBe(2)
    expect(a.winRate).toBeCloseTo(2 / 3)
    expect(a.coopWins).toBe(1)
    expect(a.rating).toBeGreaterThan(1000)
  })

  it('excludes players without games and sorts by rating', () => {
    const data = appData(players, [high], [session(high, day(0), { a: 1, b: 5 })])
    const rows = leaderboard(data)
    expect(rows.map((r) => r.player.id)).toEqual(['b', 'a'])
  })
})

describe('headToHead and rivals', () => {
  const data = appData(players, [high], [
    session(high, day(0), { a: 30, b: 20, c: 10 }),
    session(high, day(1), { a: 30, b: 20 }),
    session(high, day(2), { b: 30, a: 20 }),
    session(high, day(3), { c: 30, a: 20 }),
  ])

  it('counts how often A finished above B when both played', () => {
    const m = headToHead(data)
    expect(m.get('a')!.get('b')).toEqual({ above: 2, together: 3 })
    expect(m.get('b')!.get('a')).toEqual({ above: 1, together: 3 })
    expect(m.get('a')!.get('c')).toEqual({ above: 1, together: 2 })
  })

  it('treats ties as nobody above', () => {
    const tie = appData(players, [high], [session(high, day(0), { a: 5, b: 5 })])
    const m = headToHead(tie)
    expect(m.get('a')!.get('b')!.above).toBe(0)
    expect(m.get('b')!.get('a')!.above).toBe(0)
  })

  it('finds nemesis and favorite victim', () => {
    const r = rivals(data, 'b')
    expect(r.nemesis?.playerId).toBe('a') // a beat b twice
    expect(r.nemesis?.count).toBe(2)
    expect(r.victim?.count).toBe(1) // b beat a once and c once
    expect(rivals(data, 'a').victim).toEqual({ playerId: 'b', count: 2 })
  })
})

describe('winningMargin and records', () => {
  it('margin for high and low scoring games', () => {
    expect(winningMargin(session(high, day(0), { a: 50, b: 42, c: 10 }), high)?.margin).toBe(8)
    expect(winningMargin(session(low, day(0), { a: 3, b: 7 }), low)?.margin).toBe(4)
  })

  it('no margin when the win is shared', () => {
    expect(winningMargin(session(high, day(0), { a: 50, b: 50 }), high)).toBeNull()
  })

  it('records the highest score, biggest and closest margins, and streaks', () => {
    const data = appData(players, [high], [
      session(high, day(0), { a: 100, b: 40 }),
      session(high, day(1), { a: 51, b: 50 }),
      session(high, day(2), { b: 60, a: 30 }),
      session(high, day(3), { b: 60, a: 30 }),
      session(high, day(4), { b: 60, a: 30 }),
    ])
    const r = records(data)
    expect(r.highestScore).toMatchObject({ playerId: 'a', score: 100 })
    expect(r.biggestMargin).toMatchObject({ playerId: 'a', margin: 60 })
    expect(r.closestWin).toMatchObject({ playerId: 'a', margin: 1 })
    expect(r.longestWinStreak).toMatchObject({ playerId: 'b', length: 3 })
    expect(r.longestLossStreak).toMatchObject({ playerId: 'a', length: 3 })
  })
})

describe('histogram', () => {
  it('buckets values and keeps every value', () => {
    const h = histogram([1, 2, 3, 10, 20, 30, 40])
    expect(h.reduce((s, b) => s + b.count, 0)).toBe(7)
  })
  it('single value', () => {
    expect(histogram([5, 5])).toEqual([{ bucket: '5', count: 2 }])
  })
})
