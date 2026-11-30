import { describe, expect, it } from 'vitest'
import { computeResults, isKnockedOut } from './scoring'

const byId = (rs: ReturnType<typeof computeResults>) => Object.fromEntries(rs.map((r) => [r.player_id, r]))

describe('computeResults', () => {
  it('ranks high_wins by score, highest first', () => {
    const r = byId(computeResults('high_wins', [
      { player_id: 'a', score: 10 },
      { player_id: 'b', score: 30 },
      { player_id: 'c', score: 20 },
    ]))
    expect([r.b.rank, r.c.rank, r.a.rank]).toEqual([1, 2, 3])
    expect(r.b.is_winner).toBe(true)
    expect(r.a.is_winner || r.c.is_winner).toBe(false)
  })

  it('ranks low_wins by score, lowest first', () => {
    const r = byId(computeResults('low_wins', [
      { player_id: 'a', score: 10 },
      { player_id: 'b', score: 30 },
    ]))
    expect(r.a.rank).toBe(1)
    expect(r.a.is_winner).toBe(true)
    expect(r.b.rank).toBe(2)
  })

  it('shares ranks on ties and allows multiple winners (1, 1, 3)', () => {
    const r = byId(computeResults('high_wins', [
      { player_id: 'a', score: 50 },
      { player_id: 'b', score: 50 },
      { player_id: 'c', score: 40 },
      { player_id: 'd', score: 40 },
      { player_id: 'e', score: 10 },
    ]))
    expect([r.a.rank, r.b.rank, r.c.rank, r.d.rank, r.e.rank]).toEqual([1, 1, 3, 3, 5])
    expect(r.a.is_winner && r.b.is_winner).toBe(true)
    expect(r.c.is_winner).toBe(false)
  })

  it('puts players without a score last and never makes them winners', () => {
    const r = byId(computeResults('high_wins', [
      { player_id: 'a', score: null },
      { player_id: 'b', score: 5 },
      { player_id: 'c', score: null },
    ]))
    expect(r.b.rank).toBe(1)
    expect(r.a.rank).toBe(2)
    expect(r.c.rank).toBe(2)
    expect(r.a.is_winner).toBe(false)
  })

  it('handles negative and decimal scores', () => {
    const r = byId(computeResults('high_wins', [
      { player_id: 'a', score: -2.5 },
      { player_id: 'b', score: -1 },
    ]))
    expect(r.b.is_winner).toBe(true)
  })

  it('keeps the input order', () => {
    const rs = computeResults('high_wins', [
      { player_id: 'a', score: 1 },
      { player_id: 'b', score: 2 },
    ])
    expect(rs.map((r) => r.player_id)).toEqual(['a', 'b'])
  })

  it('win_loss: tapped winners are rank 1, others rank 2', () => {
    const r = byId(computeResults('win_loss', [
      { player_id: 'a', score: null },
      { player_id: 'b', score: null },
      { player_id: 'c', score: null },
    ], { winners: ['b', 'c'] }))
    expect(r.b).toMatchObject({ rank: 1, is_winner: true })
    expect(r.c).toMatchObject({ rank: 1, is_winner: true })
    expect(r.a).toMatchObject({ rank: 2, is_winner: false })
  })

  it('win_loss with no winner yet: nobody wins', () => {
    const rs = computeResults('win_loss', [{ player_id: 'a', score: null }], { winners: [] })
    expect(rs[0].is_winner).toBe(false)
  })

  it('coop: everyone wins or loses together', () => {
    const won = computeResults('coop', [{ player_id: 'a', score: null }, { player_id: 'b', score: null }], { coopWon: true })
    expect(won.every((r) => r.is_winner && r.rank === 1)).toBe(true)
    const lost = computeResults('coop', [{ player_id: 'a', score: null }], { coopWon: false })
    expect(lost[0].is_winner).toBe(false)
  })
})

describe('isKnockedOut', () => {
  const clank = { custom_fields: [{ key: 'knocked_out_in_depths', label: 'Knocked out in the depths', type: 'boolean' as const }] }
  const other = { custom_fields: [] }

  it('is true only when the game tracks the field and it is ticked', () => {
    expect(isKnockedOut(clank, { knocked_out_in_depths: true })).toBe(true)
    expect(isKnockedOut(clank, { knocked_out_in_depths: false })).toBe(false)
    expect(isKnockedOut(clank, {})).toBe(false)
    expect(isKnockedOut(other, { knocked_out_in_depths: true })).toBe(false)
    expect(isKnockedOut(undefined, { knocked_out_in_depths: true })).toBe(false)
  })
})
