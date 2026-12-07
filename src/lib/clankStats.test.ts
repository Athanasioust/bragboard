import { describe, expect, it } from 'vitest'
import { characterStats, escapeValue, knockoutsByTableSize, playerCharacterStats, riskProfile, usesAdventuringParty } from './clankStats'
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

describe('Adventuring Party characters', () => {
  const AP = { expansions: ['adventuring_party'] }
  const ap = (n: number, scores: Record<string, number | null>, chars: Record<string, string>, g = clank, opts = AP) =>
    session(g, day(n), scores, { ...opts, custom: Object.fromEntries(Object.entries(chars).map(([p, c]) => [p, { ap_character: c }])) })

  it('handles empty data and old sessions without expansions', () => {
    expect(characterStats(data([]), 'clank')).toEqual([])
    expect(playerCharacterStats(data([]), 'a')).toEqual([])
    expect(usesAdventuringParty(data([]), 'clank')).toBe(false)
    const old = cl(0, { a: 10, b: 5 })
    delete (old as Partial<Session>).expansions
    expect(characterStats(data([old]), 'clank')).toEqual([])
    expect(usesAdventuringParty(data([old]), 'clank')).toBe(false)
  })

  it('counts plays, wins, win rate and average score per character', () => {
    const sessions = [
      ap(0, { a: 50, b: 30 }, { a: 'whiskers', b: 'garignar' }),
      ap(1, { a: 20, b: 40 }, { a: 'whiskers', b: 'garignar' }),
      ap(2, { a: 60, c: 10 }, { a: 'whiskers' }), // c: standard deck
      ap(3, { a: 60, b: 10 }, { a: 'lenara', b: 'bogus' }, other), // other game
    ]
    const rows = characterStats(data(sessions), 'clank')
    expect(rows.map((r) => r.characterId)).toEqual(['whiskers', 'garignar'])
    expect(rows[0]).toMatchObject({ name: 'Whiskers', icon: '🐈', played: 3, wins: 2 })
    expect(rows[0].winRate).toBeCloseTo(2 / 3)
    expect(rows[0].avgScore).toBeCloseTo(130 / 3)
    expect(rows[1]).toMatchObject({ played: 2, wins: 1, winRate: 0.5, avgScore: 35 })
    expect(usesAdventuringParty(data(sessions), 'clank')).toBe(true)
  })

  it('ignores characters stored on sessions without the expansion', () => {
    const s = ap(0, { a: 50, b: 30 }, { a: 'whiskers' }, clank, { expansions: [] })
    expect(characterStats(data([s]), 'clank')).toEqual([])
  })

  it('average score is null (not NaN) when there are no scores', () => {
    const rows = characterStats(data([ap(0, { a: null, b: null }, { a: 'agnet' })]), 'clank')
    expect(rows[0].avgScore).toBeNull()
    expect(rows[0].winRate).toBe(0)
  })

  it('per player, across every Clank! title, sorted by games played', () => {
    const catacombs = { ...game('cat', 'high_wins'), name: 'Clank! Catacombs' }
    const d = appData(players, [clank, catacombs, other], [
      ap(0, { a: 50, b: 30 }, { a: 'dallan' }),
      ap(1, { a: 10, b: 30 }, { a: 'agnet' }, catacombs),
      ap(2, { a: 10, b: 30 }, { a: 'agnet' }),
      ap(3, { a: 99, b: 30 }, { a: 'lenara' }, other),
    ])
    const rows = playerCharacterStats(d, 'a')
    expect(rows.map((r) => [r.characterId, r.played, r.wins])).toEqual([
      ['agnet', 2, 0],
      ['dallan', 1, 1],
    ])
    expect(playerCharacterStats(d, 'b')).toEqual([])
  })
})
