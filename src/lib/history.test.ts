import { describe, expect, it } from 'vitest'
import { filterTimeline, groupByMonth, monthHeading, playerResult } from './history'
import { playerTimeline } from './stats'
import { appData, game, player, session } from './testUtils'

const high = game('high')
const low = game('low', 'low_wins')
const duel = game('duel', 'win_loss')
const coop = game('coop', 'coop')

describe('groupByMonth', () => {
  const group = (dates: string[]) => groupByMonth(dates, (d) => d)

  it('groups neighbours by month and keeps the order', () => {
    expect(group(['2025-03-20', '2025-03-01', '2025-02-28', '2024-03-05'])).toEqual([
      { month: '2025-03', items: ['2025-03-20', '2025-03-01'] },
      { month: '2025-02', items: ['2025-02-28'] },
      { month: '2024-03', items: ['2024-03-05'] },
    ])
  })

  it('handles an empty list and missing dates', () => {
    expect(group([])).toEqual([])
    const [g] = groupByMonth([{ d: undefined as unknown as string }], (x) => x.d)
    expect(g.items).toHaveLength(1)
    expect(monthHeading(g.month)).toBe('Unknown date')
  })

  it('names the month with its year', () => {
    expect(monthHeading('2025-03')).toMatch(/2025/)
  })
})

describe('playerResult', () => {
  const resultOf = (s: ReturnType<typeof session>, g: typeof high, id: string) =>
    playerResult(g, s, s.players.find((p) => p.player_id === id)!)

  it('co-op uses the team result, whatever is_winner says', () => {
    const entry = { is_winner: false, rank: 1 }
    expect(playerResult(coop, { coop_won: true, players: [] }, entry)).toEqual({ won: true, label: 'Won' })
    expect(playerResult(coop, { coop_won: false, players: [] }, { ...entry, is_winner: true })).toEqual({ won: false, label: 'Lost' })
    expect(playerResult(coop, { coop_won: null, players: [] }, entry)).toEqual({ won: false, label: 'Lost' })
  })

  it('win/loss games say Won or Lost, never a rank', () => {
    const s = session(duel, '2025-01-01', { a: null, b: null }, { winners: ['a'] })
    expect(resultOf(s, duel, 'a')).toEqual({ won: true, label: 'Won' })
    expect(resultOf(s, duel, 'b')).toEqual({ won: false, label: 'Lost' })
  })

  it('score games show the rank of everyone who did not win', () => {
    const s = session(high, '2025-01-01', { a: 40, b: 30, c: 20, d: 10 })
    expect(['a', 'b', 'c', 'd'].map((id) => resultOf(s, high, id).label)).toEqual(['Won', '2nd of 4', '3rd of 4', '4th of 4'])
    const l = session(low, '2025-01-01', { a: 40, b: 30 })
    expect(resultOf(l, low, 'b')).toEqual({ won: true, label: 'Won' })
    expect(resultOf(l, low, 'a')).toEqual({ won: false, label: '2nd of 2' })
  })

  it('ties: shared winners all won, others share a rank', () => {
    const top = session(high, '2025-01-01', { a: 40, b: 40, c: 20 })
    expect(['a', 'b', 'c'].map((id) => resultOf(top, high, id).label)).toEqual(['Won', 'Won', '3rd of 3'])
    const mid = session(high, '2025-01-01', { a: 40, b: 30, c: 30 })
    expect(['b', 'c'].map((id) => resultOf(mid, high, id).label)).toEqual(['2nd of 3', '2nd of 3'])
  })

  it('falls back to Lost when the rank is missing or unusable', () => {
    const s = session(high, '2025-01-01', { a: 40, b: 30 })
    for (const rank of [null, undefined, NaN, 0]) {
      expect(playerResult(high, s, { is_winner: false, rank: rank as number | null })).toEqual({ won: false, label: 'Lost' })
    }
  })

  it('uses correct ordinals', () => {
    const s = { coop_won: null, players: Array.from({ length: 30 }, () => session(high, '2025-01-01', { a: 1 }).players[0]) }
    const label = (rank: number) => playerResult(high, s, { is_winner: false, rank }).label
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(label)).toEqual(
      ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd'].map((o) => `${o} of 30`),
    )
  })
})

describe('filterTimeline', () => {
  const coopWin = session(coop, '2025-01-01', { a: null, b: null }, { coopWon: true })
  // Old rows can have is_winner out of step with the team result.
  coopWin.players.forEach((p) => (p.is_winner = false))
  const coopLoss = session(coop, '2025-01-02', { a: null, b: null }, { coopWon: false })
  const highWin = session(high, '2025-01-03', { a: 9, b: 1 })
  const highLoss = session(high, '2025-01-04', { a: 1, b: 9 })
  const timeline = playerTimeline(appData([player('a'), player('b')], [high, coop], [coopWin, coopLoss, highWin, highLoss]), 'a')
  const ids = (gameId: string, result: 'all' | 'won' | 'lost') => filterTimeline(timeline, { gameId, result }).map((t) => t.session.id)

  it('keeps everything by default, in order', () => {
    expect(ids('', 'all')).toEqual([coopWin.id, coopLoss.id, highWin.id, highLoss.id])
  })

  it('filters by result, counting co-op by team result', () => {
    expect(ids('', 'won')).toEqual([coopWin.id, highWin.id])
    expect(ids('', 'lost')).toEqual([coopLoss.id, highLoss.id])
  })

  it('combines the game and result filters', () => {
    expect(ids('high', 'all')).toEqual([highWin.id, highLoss.id])
    expect(ids('coop', 'won')).toEqual([coopWin.id])
    expect(ids('nope', 'all')).toEqual([])
  })
})
