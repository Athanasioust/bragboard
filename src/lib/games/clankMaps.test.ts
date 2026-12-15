import { describe, expect, it } from 'vitest'
import {
  CLANK_MAPS,
  UNKNOWN_MAP_LABEL,
  clankGameOptions,
  clankMapName,
  clankMapOf,
  clankMapStats,
  findClankMap,
  isClankBoardGame,
} from './clank'
import { appData, day, game, player, session } from '../testUtils'
import type { CustomValues, Session } from '../types'

const clank = { ...game('clank', 'high_wins'), name: 'Clank!' }
const catacombs = { ...game('catacombs', 'high_wins'), name: 'Clank! Catacombs' }
const players = ['a', 'b', 'c'].map(player)

describe('Clank! maps', () => {
  it('only the original Clank! has maps, not Catacombs', () => {
    expect(isClankBoardGame(clank)).toBe(true)
    expect(isClankBoardGame({ name: 'Clank! Legacy' })).toBe(true)
    expect(isClankBoardGame(catacombs)).toBe(false)
    expect(isClankBoardGame({ name: 'clank! CATACOMBS' })).toBe(false)
    expect(isClankBoardGame({ name: 'Root' })).toBe(false)
    expect(isClankBoardGame(undefined)).toBe(false)
  })

  it('has the 10 maps with unique ids, in box order', () => {
    expect(CLANK_MAPS.map((m) => m.id)).toEqual([
      'day', 'night', 'sunken_a', 'sunken_b', 'mummy_a', 'mummy_b', 'dwarven_mine', 'spider_queen', 'jungle', 'temple',
    ])
    expect(findClankMap('night')?.name).toBe('Night')
    expect(findClankMap('spider_queen')).toMatchObject({ name: "Spider Queen's Lair", box: 'Expeditions: Gold and Silk' })
    expect(findClankMap('nope')).toBeUndefined()
    expect(findClankMap(3)).toBeUndefined()
  })

  it('reads the map from game_options, safely for old sessions', () => {
    expect(clankMapOf({ game_options: clankGameOptions('temple') })?.id).toBe('temple')
    expect(clankGameOptions('day')).toEqual({ map: 'day' })
    expect(clankMapOf({ game_options: {} })).toBeNull()
    expect(clankMapOf({ game_options: { map: 'atlantis' } })).toBeNull()
    expect(clankMapOf({ game_options: null as unknown as Record<string, unknown> })).toBeNull()
    expect(clankMapOf({ game_options: [] as unknown as Record<string, unknown> })).toBeNull()
    expect(clankMapOf({} as Pick<Session, 'game_options'>)).toBeNull()
    expect(clankMapName({ game_options: {} })).toBe(UNKNOWN_MAP_LABEL)
    expect(clankMapName({ game_options: { map: 'mummy_a' } })).toBe("Mummy's Curse (Side A)")
  })
})

describe('clankMapStats', () => {
  const E = { outcome: 'escaped' }
  const D = { outcome: 'depths' }
  const R = { outcome: 'rescued' }
  const cl = (n: number, map: string | null, scores: Record<string, number | null>, custom: Record<string, CustomValues> = {}, g = clank) =>
    session(g, day(n), scores, { custom, gameOptions: map ? { map } : {} })

  it('per map: games, average winning score, escape and Depths rates, in list order', () => {
    const data = appData(players, [clank, catacombs], [
      cl(0, 'night', { a: 40, b: 0 }, { a: E, b: D }),
      cl(1, 'day', { a: 30, b: 20, c: 0 }, { a: E, b: R, c: D }),
      cl(2, 'night', { a: 20, b: 50 }, { a: R, b: E }),
      // Catacombs never shows up here.
      cl(3, null, { a: 10, b: 5 }, { a: E, b: E }, catacombs),
    ])
    const rows = clankMapStats(data, 'clank')
    expect(rows.map((r) => r.name)).toEqual(['Day', 'Night'])
    const night = rows[1]
    expect(night).toMatchObject({ games: 2, avgWinningScore: 45, escapeRate: 0.5, depthsRate: 0.25 })
    expect(rows[0]).toMatchObject({ games: 1, avgWinningScore: 30 })
    expect(rows[0].escapeRate).toBeCloseTo(1 / 3)
    // Without a gameId: every Clank! board game, Catacombs still left out.
    expect(clankMapStats(data).reduce((n, r) => n + r.games, 0)).toBe(3)
  })

  it('an "Unknown map" row only when such games exist, last', () => {
    const withUnknown = clankMapStats(appData(players, [clank], [cl(0, 'jungle', { a: 1, b: 2 }), cl(1, null, { a: 1, b: 2 })]), 'clank')
    expect(withUnknown.map((r) => r.name)).toEqual(['Jungle', UNKNOWN_MAP_LABEL])
    expect(withUnknown[1].map).toBeNull()
    const without = clankMapStats(appData(players, [clank], [cl(0, 'jungle', { a: 1, b: 2 })]), 'clank')
    expect(without.map((r) => r.name)).toEqual(['Jungle'])
  })

  it('old sessions without outcomes or scores give null, never NaN', () => {
    const rows = clankMapStats(appData(players, [clank], [cl(0, null, { a: null, b: null })]), 'clank')
    expect(rows).toEqual([{ map: null, name: UNKNOWN_MAP_LABEL, games: 1, avgWinningScore: null, escapeRate: null, depthsRate: null }])
    expect(clankMapStats(appData(players, [clank], []), 'clank')).toEqual([])
  })
})
