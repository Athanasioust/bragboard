import { describe, expect, it } from 'vitest'
import { escapeValue, knockoutsByTableSize, riskProfile } from './clankStats'
import { appData, day, game, player, session } from './testUtils'
import type { Session } from './types'

const clank = { ...game('clank', 'high_wins'), name: 'Clank!' }
const other = game('other', 'high_wins')
const players = ['a', 'b', 'c', 'd', 'e'].map(player)
const data = (sessions: Session[]) => appData(players, [clank, other], sessions)
const ESC = { escaped: true }
const KO = { knocked_out_in_depths: true }
const cl = (n: number, scores: Record<string, number | null>, custom: Record<string, Record<string, boolean>> = {}, g = clank) =>
  session(g, day(n), scores, { custom })

describe('escapeValue', () => {
  it('handles empty data', () => {
    const v = escapeValue(data([]), 'clank')
    expect(v).toEqual({
      escaped: { count: 0, avg: null },
      stayedAlive: { count: 0, avg: null },
      knockedOut: { count: 0, avg: null },
    })
  })

  it('averages scores by outcome, only for the chosen game', () => {
    const s = [
      cl(0, { a: 60, b: 40, c: 0 }, { a: ESC, c: KO }),
      cl(1, { a: 80, b: 20, c: 0 }, { a: ESC, b: { escaped: false }, c: KO }),
      cl(2, { a: 100, b: 0 }, { a: ESC, b: KO }, other),
    ]
    const v = escapeValue(data(s), 'clank')
    expect(v.escaped).toEqual({ count: 2, avg: 70 })
    expect(v.stayedAlive).toEqual({ count: 2, avg: 30 })
    expect(v.knockedOut).toEqual({ count: 2, avg: 0 })
  })

  it('counts entries without a score but leaves them out of the average', () => {
    const v = escapeValue(data([cl(0, { a: null, b: 10 }, { a: ESC })]), 'clank')
    expect(v.escaped).toEqual({ count: 1, avg: null })
  })
})

describe('riskProfile', () => {
  it('handles empty data', () => {
    expect(riskProfile(data([]), 'clank')).toEqual([])
  })

  it('needs at least 3 games per player', () => {
    const s = [cl(0, { a: 10, b: 0 }, { b: KO }), cl(1, { a: 10, b: 5 }), cl(2, { b: 10, a: 0 }, { a: KO }), cl(3, { a: 10, c: 5 })]
    const rows = riskProfile(data(s), 'clank')
    expect(rows.map((r) => r.playerId).sort()).toEqual(['a', 'b'])
    const a = rows.find((r) => r.playerId === 'a')!
    expect(a).toMatchObject({ played: 4, wins: 3, knockouts: 1, winRate: 0.75, knockoutRate: 0.25 })
    const b = rows.find((r) => r.playerId === 'b')!
    expect(b.knockoutRate).toBeCloseTo(1 / 3)
    expect(b.winRate).toBeCloseTo(1 / 3)
  })

  it('respects a custom minimum and ignores other games', () => {
    const s = [cl(0, { a: 10, b: 0 }), cl(1, { a: 10, b: 0 }, {}, other)]
    expect(riskProfile(data(s), 'clank', 1).map((r) => r.played)).toEqual([1, 1])
  })
})

describe('knockoutsByTableSize', () => {
  it('handles empty data', () => {
    expect(knockoutsByTableSize(data([]), 'clank')).toEqual([])
  })

  it('groups by player count, merges 5+ and hides empty groups', () => {
    const s = [
      cl(0, { a: 10, b: 0 }, { b: KO }),
      cl(1, { a: 10, b: 5 }),
      cl(2, { a: 10, b: 0, c: 0, d: 0, e: 0 }, { b: KO, c: KO, d: KO }),
      cl(3, { a: 10 }), // solo games are left out
    ]
    expect(knockoutsByTableSize(data(s), 'clank')).toEqual([
      { size: '2', games: 2, entries: 4, knockouts: 1, knockoutRate: 0.25 },
      { size: '5+', games: 1, entries: 5, knockouts: 3, knockoutRate: 0.6 },
    ])
  })
})
