import { describe, expect, it } from 'vitest'
import { ACHIEVEMENTS, computeAchievements, type AchievementDef } from './achievements'
import { appData, day, game, player, session } from './testUtils'
import type { Session } from './types'

const high = game('high', 'high_wins')
const wl = game('wl', 'win_loss')
const coop = game('coop', 'coop')
const clank = { ...game('clank', 'high_wins'), name: 'Clank!' }
const players = ['a', 'b', 'c', 'd'].map(player)
const allGames = [high, wl, coop, clank]

const earnedIds = (sessions: Session[], playerId: string, games = allGames) =>
  computeAchievements(appData(players, games, sessions))
    .filter((e) => e.playerId === playerId)
    .map((e) => e.achievement.id)

/** n wins in a row for `winner` against `loser`. */
const wins = (n: number, winner: string, loser: string, start = 0) =>
  Array.from({ length: n }, (_, i) => session(high, day(start + i), { [winner]: 10, [loser]: 5 }))

describe('streak achievements', () => {
  it('Hat-trick after 3 wins in a row, not 2', () => {
    expect(earnedIds(wins(2, 'a', 'b'), 'a')).not.toContain('hat-trick')
    expect(earnedIds(wins(3, 'a', 'b'), 'a')).toContain('hat-trick')
  })

  it('Hat-trick is earned on the date of the third win', () => {
    const earned = computeAchievements(appData(players, allGames, wins(4, 'a', 'b')))
    const hat = earned.find((e) => e.achievement.id === 'hat-trick' && e.playerId === 'a')!
    expect(hat.date).toBe(day(2))
  })

  it('a loss breaks the streak', () => {
    const s = [...wins(2, 'a', 'b'), session(high, day(5), { b: 10, a: 5 }), ...wins(2, 'a', 'b', 6)]
    expect(earnedIds(s, 'a')).not.toContain('hat-trick')
  })

  it('co-op games do not break or extend a streak', () => {
    const s = [...wins(2, 'a', 'b'), session(coop, day(3), { a: null, b: null }, { coopWon: false }), ...wins(1, 'a', 'b', 4)]
    expect(earnedIds(s, 'a')).toContain('hat-trick')
  })

  it('Unstoppable after 5 wins and Participation Trophy after 5 losses', () => {
    const s = wins(5, 'a', 'b')
    expect(earnedIds(s, 'a')).toEqual(expect.arrayContaining(['hat-trick', 'unstoppable']))
    expect(earnedIds(s, 'b')).toContain('participation-trophy')
    expect(earnedIds(wins(4, 'a', 'b'), 'b')).not.toContain('participation-trophy')
  })

  it('each badge is earned only once', () => {
    const earned = computeAchievements(appData(players, allGames, wins(10, 'a', 'b')))
    expect(earned.filter((e) => e.playerId === 'a' && e.achievement.id === 'hat-trick')).toHaveLength(1)
  })
})

describe('score achievements', () => {
  it('Photo Finish: win by exactly one point', () => {
    expect(earnedIds([session(high, day(0), { a: 21, b: 20 })], 'a')).toContain('photo-finish')
    expect(earnedIds([session(high, day(0), { a: 22, b: 20 })], 'a')).not.toContain('photo-finish')
    expect(earnedIds([session(high, day(0), { a: 21, b: 20 })], 'b')).not.toContain('photo-finish')
  })

  it('Landslide: at least 50% more points than second place', () => {
    expect(earnedIds([session(high, day(0), { a: 30, b: 20, c: 5 })], 'a')).toContain('landslide')
    expect(earnedIds([session(high, day(0), { a: 29, b: 20 })], 'a')).not.toContain('landslide')
  })
})

describe('Giant Slayer', () => {
  it('beating the current #1 earns it', () => {
    // b becomes #1, then c beats b.
    const s = [...wins(3, 'b', 'a'), session(high, day(10), { c: 10, b: 5 })]
    expect(earnedIds(s, 'c')).toContain('giant-slayer')
  })

  it('beating someone who is not #1 does not', () => {
    const s = [...wins(3, 'b', 'a'), session(high, day(10), { c: 10, a: 5 })]
    expect(earnedIds(s, 'c')).not.toContain('giant-slayer')
  })

  it('the #1 cannot slay themselves, and nobody slays before anyone is rated', () => {
    expect(earnedIds(wins(3, 'b', 'a'), 'b')).not.toContain('giant-slayer')
    expect(earnedIds(wins(1, 'a', 'b'), 'a')).not.toContain('giant-slayer')
  })

  it('works in win/loss games', () => {
    const s = [...wins(3, 'b', 'a'), session(wl, day(10), { c: null, b: null }, { winners: ['c'] })]
    expect(earnedIds(s, 'c')).toContain('giant-slayer')
  })
})

describe('count achievements', () => {
  it('Collector after 10 different games', () => {
    const many = Array.from({ length: 10 }, (_, i) => game(`g${i}`))
    const s = many.map((g, i) => session(g, day(i), { a: 1, b: 2 }))
    expect(earnedIds(s, 'a', many)).toContain('collector')
    expect(earnedIds(s.slice(0, 9), 'a', many)).not.toContain('collector')
  })

  it('Veteran after 50 games (co-op included)', () => {
    const s = Array.from({ length: 50 }, (_, i) => session(coop, day(i), { a: null, b: null }, { coopWon: true }))
    expect(earnedIds(s, 'a')).toContain('veteran')
    expect(earnedIds(s.slice(1), 'a')).not.toContain('veteran')
  })
})

describe('Clank! achievements', () => {
  const escaped = (n: number, g = clank) =>
    Array.from({ length: n }, (_, i) =>
      session(g, day(i), { a: 10, b: 5 }, { custom: { a: { escaped: true, knocked_out_in_depths: false }, b: { knocked_out_in_depths: true } } }),
    )

  it('Escape Artist after escaping 5 times', () => {
    expect(earnedIds(escaped(5), 'a')).toContain('escape-artist')
    expect(earnedIds(escaped(4), 'a')).not.toContain('escape-artist')
  })

  it('Dragon Snack after 3 knockouts in the depths', () => {
    expect(earnedIds(escaped(3), 'b')).toContain('dragon-snack')
    expect(earnedIds(escaped(2), 'b')).not.toContain('dragon-snack')
  })

  it('only counts Clank! games', () => {
    expect(earnedIds(escaped(5, high), 'a')).not.toContain('escape-artist')
  })
})

describe('extensibility', () => {
  it('accepts custom achievement definitions', () => {
    const firstWin: AchievementDef = { id: 'first-win', name: 'First blood', description: 'Win a game', icon: '🩸', check: (c) => c.won }
    const earned = computeAchievements(appData(players, allGames, wins(2, 'a', 'b')), [...ACHIEVEMENTS, firstWin])
    expect(earned.filter((e) => e.achievement.id === 'first-win').map((e) => e.playerId)).toEqual(['a'])
  })
})
