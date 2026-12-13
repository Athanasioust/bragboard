import { describe, expect, it } from 'vitest'
import {
  COALITION_NO_VAGABOND_MESSAGE,
  COALITION_PARTNER_MESSAGE,
  COALITION_PICK_MESSAGE,
  COALITION_WINNER_VAGABOND_MESSAGE,
  DOMINANCE_PICK_MESSAGE,
  DOMINANCE_VAGABOND_MESSAGE,
  ROOT_FACTIONS,
  ROOT_MAPS,
  ROOT_TIE_MESSAGE,
  ROOT_VAGABONDS,
  avgWinningVpByPlayerCount,
  byBox,
  factionHolders,
  factionOf,
  favoriteFaction,
  isRoot,
  isValidRootVP,
  playerRootFactionStats,
  rootEndings,
  rootFactionStats,
  rootMapStats,
  rootOptions,
  rootRanks,
  rootSetupProblem,
  rootTopTie,
  rootValues,
  rootVagabondStats,
  rootWarning,
  rootWinners,
  vagabondHolder,
  vagabondOf,
  withoutRoot,
  type RootEnd,
  type RootEntry,
} from './root'
import { appData, day, game, player, session } from '../testUtils'
import { computeRatings, sessionDeltas } from '../elo'
import type { CustomValues, Session } from '../types'

const root = { ...game('root', 'high_wins'), name: 'Root' }
const other = game('other', 'high_wins')
const players = ['a', 'b', 'c', 'd'].map(player)

const F = (faction: string, vagabond?: string): CustomValues => ({ root_faction: faction, ...(vagabond ? { root_vagabond: vagabond } : {}) })

/** A Root session with the given VP, factions, ending and winners (ranked like the app does). */
function rootSession(
  date: string,
  scores: Record<string, number | null>,
  factions: Record<string, CustomValues>,
  opts: { end?: RootEnd; map?: string; winners?: string[] } = {},
): Session {
  const s = session(root, date, scores, { custom: factions, gameOptions: { map: opts.map ?? 'fall', end: opts.end ?? 'points' } })
  const entries = Object.entries(scores).map(([player_id, score]) => ({ player_id, score, faction: factionOf(factions[player_id]) }))
  const winners = opts.winners ?? rootWinners(entries, 'points').winners
  const ranks = rootRanks(entries, winners)
  s.players = s.players.map((p) => {
    const r = ranks.find((x) => x.player_id === p.player_id)!
    return { ...p, rank: r.rank, is_winner: r.is_winner }
  })
  return s
}

describe('Root data', () => {
  it('recognises Root titles by name', () => {
    expect(isRoot({ name: 'Root' })).toBe(true)
    expect(isRoot({ name: 'root: The Riverfolk Expansion' })).toBe(true)
    expect(isRoot({ name: 'Rooted' })).toBe(false)
    expect(isRoot({ name: 'Grass Root' })).toBe(false)
    expect(isRoot(null)).toBe(false)
  })

  it('has 13 factions, 12 Vagabonds and 6 maps with unique ids', () => {
    expect(ROOT_FACTIONS).toHaveLength(13)
    expect(new Set(ROOT_FACTIONS.map((f) => f.id)).size).toBe(13)
    expect(ROOT_VAGABONDS).toHaveLength(12)
    expect(new Set(ROOT_VAGABONDS.map((v) => v.id)).size).toBe(12)
    expect(ROOT_MAPS.map((m) => m.name)).toEqual(['Fall', 'Winter', 'Lake', 'Mountain', 'Marsh', 'Gorge'])
    expect(byBox(ROOT_FACTIONS).map((g) => g.box)).toEqual(['Base game', 'Riverfolk', 'Underworld', 'Marauder', 'Homeland'])
  })

  it('reads factions and Vagabonds safely', () => {
    expect(factionOf(F('eyrie'))).toBe('eyrie')
    expect(factionOf({ root_faction: 'dragons' })).toBeNull()
    expect(factionOf({})).toBeNull()
    expect(factionOf(null)).toBeNull()
    expect(vagabondOf(F('vagabond', 'thief'))).toBe('thief')
    // A Vagabond character only counts for the Vagabond faction.
    expect(vagabondOf({ root_faction: 'eyrie', root_vagabond: 'thief' })).toBeNull()
    expect(vagabondOf(F('vagabond', 'nobody'))).toBeNull()
  })

  it('keeps only the faction, and the character for a Vagabond', () => {
    expect(rootValues({ root_faction: 'eyrie', root_vagabond: 'thief', junk: 1 })).toEqual({ root_faction: 'eyrie' })
    expect(rootValues(F('vagabond', 'ranger'))).toEqual({ root_faction: 'vagabond', root_vagabond: 'ranger' })
    expect(rootValues({ root_faction: 'vagabond' })).toEqual({ root_faction: 'vagabond' })
    expect(rootValues({})).toEqual({})
    expect(withoutRoot({ ...F('vagabond', 'thief'), other: true })).toEqual({ other: true })
  })

  it('reads session options, ignoring missing or broken ones', () => {
    expect(rootOptions({ game_options: { map: 'lake', end: 'coalition' } })).toEqual({ map: 'lake', end: 'coalition' })
    expect(rootOptions({ game_options: {} })).toBeNull()
    expect(rootOptions({ game_options: { map: 'moon', end: 'points' } })).toBeNull()
    expect(rootOptions({ game_options: { map: 'fall', end: 'surrender' } })).toBeNull()
    expect(rootOptions({} as Session)).toBeNull()
    expect(rootOptions(null)).toBeNull()
  })

  it('accepts whole VP from 0 to 45', () => {
    expect([0, 30, 45].every(isValidRootVP)).toBe(true)
    expect([-1, 46, 12.5, null, undefined, NaN].some((v) => isValidRootVP(v as number))).toBe(false)
  })
})

describe('Root factions and Vagabonds', () => {
  it('a faction is taken once, the Vagabond twice', () => {
    const picks = [
      { player_id: 'a', faction: 'eyrie' },
      { player_id: 'b', faction: 'vagabond', vagabond: 'thief' },
      { player_id: 'c', faction: null },
    ]
    expect(factionHolders(picks, 'c', 'eyrie')).toEqual(['a'])
    expect(factionHolders(picks, 'a', 'eyrie')).toEqual([]) // your own pick is not "taken"
    expect(factionHolders(picks, 'c', 'vagabond')).toEqual([]) // one Vagabond: a second one is fine
    const two = [...picks.slice(0, 2), { player_id: 'c', faction: 'vagabond', vagabond: 'ranger' }, { player_id: 'd', faction: null }]
    expect(factionHolders(two, 'd', 'vagabond')).toEqual(['b', 'c'])
    expect(factionHolders(two, 'b', 'vagabond')).toEqual([])
  })

  it('a Vagabond character can not be played by both Vagabonds', () => {
    const picks = [
      { player_id: 'a', faction: 'vagabond', vagabond: 'thief' },
      { player_id: 'b', faction: 'vagabond', vagabond: null },
    ]
    expect(vagabondHolder(picks, 'b', 'thief')).toBe('a')
    expect(vagabondHolder(picks, 'a', 'thief')).toBeNull()
    expect(vagabondHolder(picks, 'b', 'ranger')).toBeNull()
  })

  it('blocks bad tables with a clear message', () => {
    const name = (id: string) => id.toUpperCase()
    const ok = [
      { player_id: 'a', faction: 'marquise' },
      { player_id: 'b', faction: 'vagabond', vagabond: 'thief' },
      { player_id: 'c', faction: 'vagabond', vagabond: 'ranger' },
    ]
    expect(rootSetupProblem(ok, name)).toBeNull()
    expect(rootSetupProblem(ok.slice(0, 1), name)).toMatch(/at least 2 players/)
    const seven = Array.from({ length: 7 }, (_, i) => ({ player_id: `p${i}`, faction: ROOT_FACTIONS[i].id }))
    expect(rootSetupProblem(seven, name)).toMatch(/at most 6 players/)
    expect(rootSetupProblem([...ok, { player_id: 'd', faction: null }], name)).toBe('Pick a faction for D.')
    expect(rootSetupProblem([{ player_id: 'a', faction: 'eyrie' }, { player_id: 'b', faction: 'eyrie' }], name)).toMatch(/Only one player can play the Eyrie Dynasties/)
    expect(rootSetupProblem([...ok, { player_id: 'd', faction: 'vagabond', vagabond: 'tinker' }], name)).toMatch(/At most 2 players/)
    expect(rootSetupProblem([ok[0], { player_id: 'b', faction: 'vagabond', vagabond: null }], name)).toBe('Pick a Vagabond character for B.')
    expect(rootSetupProblem([ok[0], ok[1], { player_id: 'c', faction: 'vagabond', vagabond: 'thief' }], name)).toMatch(/different characters/)
  })
})

describe('Root winners and ranks', () => {
  const entries: RootEntry[] = [
    { player_id: 'a', score: 31, faction: 'marquise' },
    { player_id: 'b', score: 24, faction: 'eyrie' },
    { player_id: 'c', score: 18, faction: 'vagabond' },
    { player_id: 'd', score: 24, faction: 'alliance' },
  ]

  it('30 VP: the single top scorer wins; non-winners ranked by VP, ties share', () => {
    const { winners, problem } = rootWinners(entries, 'points')
    expect(problem).toBeNull()
    expect(winners).toEqual(['a'])
    expect(rootRanks(entries, winners).map((r) => [r.player_id, r.rank, r.is_winner])).toEqual([
      ['a', 1, true],
      ['b', 2, false],
      ['c', 4, false],
      ['d', 2, false],
    ])
  })

  it('30 VP: a tie for top needs exactly one winner picked by hand', () => {
    const tied = entries.map((e) => (e.player_id === 'b' ? { ...e, score: 31 } : e))
    expect(rootTopTie(tied).sort()).toEqual(['a', 'b'])
    expect(rootWinners(tied, 'points')).toEqual({ winners: [], problem: ROOT_TIE_MESSAGE })
    const picked = rootWinners(tied, 'points', { winner: 'b' })
    expect(picked).toEqual({ winners: ['b'], problem: null })
    // The other tied player ranks below the winner.
    expect(rootRanks(tied, picked.winners).find((r) => r.player_id === 'a')!.rank).toBe(2)
  })

  it('30 VP: no scores yet is a problem, and a winner under 30 VP only warns', () => {
    expect(rootWinners(entries.map((e) => ({ ...e, score: null })), 'points').problem).toMatch(/VP/)
    const low = entries.map((e) => (e.player_id === 'a' ? { ...e, score: 28 } : e))
    expect(rootWinners(low, 'points').winners).toEqual(['a'])
    expect(rootWarning(low, 'points', ['a'])).toMatch(/under 30 VP/)
    expect(rootWarning(entries, 'points', ['a'])).toBeNull()
  })

  it('Dominance: one picked winner, not a Vagabond, who may not be the top scorer', () => {
    expect(rootWinners(entries, 'dominance')).toEqual({ winners: [], problem: DOMINANCE_PICK_MESSAGE })
    expect(rootWinners(entries, 'dominance', { winner: 'c' })).toEqual({ winners: [], problem: DOMINANCE_VAGABOND_MESSAGE })
    const { winners } = rootWinners(entries, 'dominance', { winner: 'b' })
    expect(winners).toEqual(['b'])
    expect(rootRanks(entries, winners).map((r) => [r.player_id, r.rank])).toEqual([
      ['a', 2],
      ['b', 1],
      ['c', 4],
      ['d', 3],
    ])
    expect(rootWarning(entries, 'dominance', ['b'])).toBeNull()
    const low = entries.map((e) => (e.player_id === 'b' ? { ...e, score: 8 } : e))
    expect(rootWarning(low, 'dominance', ['b'])).toMatch(/at least 10 VP/)
  })

  it('Coalition: the winning player plus the Vagabond partner, 2 winners at rank 1', () => {
    expect(rootWinners(entries, 'coalition')).toEqual({ winners: [], problem: COALITION_PICK_MESSAGE })
    expect(rootWinners(entries, 'coalition', { winner: 'c', partner: 'c' }).problem).toBe(COALITION_WINNER_VAGABOND_MESSAGE)
    expect(rootWinners(entries, 'coalition', { winner: 'b' }).problem).toBe(COALITION_PARTNER_MESSAGE)
    expect(rootWinners(entries, 'coalition', { winner: 'b', partner: 'd' }).problem).toBe(COALITION_PARTNER_MESSAGE)
    const noVagabond = entries.map((e) => (e.player_id === 'c' ? { ...e, faction: 'riverfolk' } : e))
    expect(rootWinners(noVagabond, 'coalition', { winner: 'b' }).problem).toBe(COALITION_NO_VAGABOND_MESSAGE)

    const { winners, problem } = rootWinners(entries, 'coalition', { winner: 'b', partner: 'c' })
    expect(problem).toBeNull()
    expect(winners).toEqual(['b', 'c'])
    const ranks = rootRanks(entries, winners)
    expect(ranks.filter((r) => r.is_winner).map((r) => r.player_id)).toEqual(['b', 'c'])
    expect(ranks.map((r) => [r.player_id, r.rank])).toEqual([
      ['a', 3],
      ['b', 1],
      ['c', 1],
      ['d', 4],
    ])
  })

  it('players without VP rank last', () => {
    const ranks = rootRanks([{ player_id: 'a', score: 30 }, { player_id: 'b', score: null }, { player_id: 'c', score: 10 }], ['a'])
    expect(ranks.map((r) => r.rank)).toEqual([1, 3, 2])
  })

  it('Elo treats the coalition winners as a tie, and beats the others', () => {
    const s = rootSession(day(0), { a: 31, b: 24, c: 18, d: 20 }, { a: F('marquise'), b: F('eyrie'), c: F('vagabond', 'thief'), d: F('alliance') }, {
      end: 'coalition',
      winners: ['b', 'c'],
    })
    const deltas = sessionDeltas(s, root, new Map())
    expect(deltas.b).toBeCloseTo(deltas.c)
    expect(deltas.b).toBeGreaterThan(0)
    expect(deltas.a).toBeLessThan(0)
    expect(Object.values(deltas).reduce((x, y) => x + y, 0)).toBeCloseTo(0)
    const { ratings } = computeRatings([s], new Map([[root.id, root]]))
    expect(ratings.get('b')).toBeCloseTo(ratings.get('c')!)
  })
})

describe('Root stats', () => {
  const sessions = [
    rootSession(day(0), { a: 30, b: 20, c: 12 }, { a: F('marquise'), b: F('eyrie'), c: F('vagabond', 'thief') }, { map: 'fall' }),
    rootSession(day(1), { a: 22, b: 30, c: 25 }, { a: F('marquise'), b: F('corvids'), c: F('vagabond', 'ranger') }, { map: 'winter' }),
    rootSession(day(2), { a: 14, b: 20, c: 16 }, { a: F('eyrie'), b: F('marquise'), c: F('vagabond', 'thief') }, {
      map: 'fall',
      end: 'dominance',
      winners: ['a'],
    }),
    rootSession(day(3), { a: 18, b: 15, c: 12, d: 26 }, { a: F('alliance'), b: F('eyrie'), c: F('vagabond', 'thief'), d: F('lizards') }, {
      map: 'fall',
      end: 'coalition',
      winners: ['a', 'c'],
    }),
  ]
  const data = appData(players, [root, other], [...sessions, session(other, day(4), { a: 10, b: 5 })])

  it('factions: games, wins, win rate and average VP, most played first', () => {
    const rows = rootFactionStats(data, root.id)
    expect(rows[0]).toMatchObject({ characterId: 'vagabond', played: 4, wins: 1, icon: '🦝' })
    const marquise = rows.find((r) => r.characterId === 'marquise')!
    expect(marquise).toMatchObject({ name: 'Marquise de Cat', played: 3, wins: 1, color: '#f97316' })
    expect(marquise.winRate).toBeCloseTo(1 / 3)
    expect(marquise.avgScore).toBeCloseTo((30 + 22 + 20) / 3)
  })

  it('Vagabond characters: games, wins, win rate', () => {
    const rows = rootVagabondStats(data, root.id)
    expect(rows.map((r) => [r.name, r.played, r.wins])).toEqual([
      ['Thief', 3, 1],
      ['Ranger', 1, 0],
    ])
  })

  it('how games ended: counts and shares', () => {
    const { total, rows } = rootEndings(data, root.id)
    expect(total).toBe(4)
    expect(rows).toEqual([
      { end: 'points', count: 2, share: 0.5 },
      { end: 'dominance', count: 1, share: 0.25 },
      { end: 'coalition', count: 1, share: 0.25 },
    ])
  })

  it('maps: games and the faction that wins most often there', () => {
    const rows = rootMapStats(data, root.id)
    expect(rows.map((r) => [r.map, r.games])).toEqual([
      ['fall', 3],
      ['winter', 1],
    ])
    expect(rows[1].best).toMatchObject({ wins: 1, played: 1, winRate: 1 })
    expect(rows[1].best!.faction.id).toBe('corvids')
  })

  it('average winning VP by player count (coalition: the winning player only)', () => {
    expect(avgWinningVpByPlayerCount(data, root.id)).toEqual([
      { players: 3, avg: (30 + 30 + 14) / 3, games: 3 },
      { players: 4, avg: 18, games: 1 },
    ])
  })

  it('per player: factions and favorite faction', () => {
    expect(playerRootFactionStats(data, 'c').map((r) => r.characterId)).toEqual(['vagabond'])
    expect(favoriteFaction(data, 'a')).toMatchObject({ characterId: 'marquise', played: 2, wins: 1 })
    expect(favoriteFaction(data, 'zzz')).toBeNull()
  })

  it('empty data and old sessions without Root values give empty stats, never NaN', () => {
    const empty = appData([], [root], [])
    expect(rootFactionStats(empty)).toEqual([])
    expect(rootVagabondStats(empty)).toEqual([])
    expect(rootEndings(empty)).toEqual({ total: 0, rows: expect.any(Array) })
    expect(rootEndings(empty).rows.every((r) => r.share === 0)).toBe(true)
    expect(rootMapStats(empty)).toEqual([])
    expect(avgWinningVpByPlayerCount(empty)).toEqual([])
    const old = appData(players, [root], [session(root, day(0), { a: 30, b: 20 })])
    expect(rootFactionStats(old)).toEqual([])
    expect(rootEndings(old).total).toBe(0)
    expect(rootMapStats(old)).toEqual([])
    expect(avgWinningVpByPlayerCount(old)).toEqual([{ players: 2, avg: 30, games: 1 }])
  })
})
