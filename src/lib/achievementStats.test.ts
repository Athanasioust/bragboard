import { describe, expect, it } from 'vitest'
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_GROUPS,
  achievementStats,
  computeAchievements,
  gameGroupOf,
  playedGameGroups,
  profileAchievementGroups,
  rarityOf,
  type AchievementDef,
} from './achievements'
import { appData, day, game, player, session } from './testUtils'
import type { Session } from './types'

const high = game('high', 'high_wins')
const clank = { ...game('clank', 'high_wins'), name: 'Clank!' }
const catacombs = { ...game('catacombs', 'high_wins'), name: 'Clank! Catacombs' }
const catan = { ...game('catan', 'high_wins'), name: 'Catan' }
const fs = { ...game('fs', 'win_loss'), name: 'Four Souls' }
const root = { ...game('root', 'high_wins'), name: 'Root' }
const games = [high, clank, catacombs, catan, fs, root]

describe('achievement list', () => {
  it('every achievement has a known game tag', () => {
    const groups = new Set(ACHIEVEMENT_GROUPS.map((g) => g.id))
    for (const a of ACHIEVEMENTS) expect(groups.has(a.game), a.id).toBe(true)
  })

  it('ids, names and icons are unique', () => {
    for (const key of ['id', 'name', 'icon'] as const) {
      const all = ACHIEVEMENTS.map((a) => a[key])
      expect(new Set(all).size, key).toBe(all.length)
    }
  })

  it('game-specific badges are tagged with their game', () => {
    const tag = (id: string) => ACHIEVEMENTS.find((a) => a.id === id)!.game
    expect(tag('hat-trick')).toBe('general')
    expect(tag('the-goat')).toBe('general')
    expect(tag('explorer')).toBe('clank')
    expect(tag('clank-cartographer')).toBe('clank')
    expect(tag('soul-collector')).toBe('four_souls')
    expect(tag('catan-knight')).toBe('catan')
    expect(ACHIEVEMENTS.filter((a) => a.id.startsWith('root-')).every((a) => a.game === 'root')).toBe(true)
  })

  it('user-facing text has no em dashes', () => {
    for (const a of ACHIEVEMENTS) expect(`${a.name} ${a.description}`).not.toMatch(/—/)
  })
})

describe('achievement groups', () => {
  it('maps games to groups (every Clank! title is clank)', () => {
    expect(gameGroupOf(clank)).toBe('clank')
    expect(gameGroupOf(catacombs)).toBe('clank')
    expect(gameGroupOf(catan)).toBe('catan')
    expect(gameGroupOf(fs)).toBe('four_souls')
    expect(gameGroupOf(root)).toBe('root')
    expect(gameGroupOf(high)).toBeNull()
    expect(gameGroupOf(undefined)).toBeNull()
  })

  it('profile shows General first, then only the games the player played', () => {
    const players = ['a', 'b', 'c'].map(player)
    const data = appData(players, games, [
      session(catacombs, day(0), { a: 10, b: 5 }),
      session(root, day(1), { a: 30, c: 5 }),
      session(high, day(2), { b: 3, c: 4 }),
    ])
    expect(playedGameGroups(data, 'a')).toEqual(['clank', 'root'])
    expect(profileAchievementGroups(data, 'a')).toEqual(['general', 'clank', 'root'])
    expect(profileAchievementGroups(data, 'b')).toEqual(['general', 'clank'])
    expect(profileAchievementGroups(data, 'c')).toEqual(['general', 'root'])
    expect(profileAchievementGroups(data, 'nobody')).toEqual(['general'])
  })
})

describe('rarityOf', () => {
  it('uses the thresholds: Common 50%+, Uncommon 25 to 49%, Rare 10 to 24%, Epic under 10%', () => {
    expect(rarityOf(1, 2)).toBe('common')
    expect(rarityOf(4, 4)).toBe('common')
    expect(rarityOf(49, 100)).toBe('uncommon')
    expect(rarityOf(1, 4)).toBe('uncommon')
    expect(rarityOf(24, 100)).toBe('rare')
    expect(rarityOf(1, 10)).toBe('rare')
    expect(rarityOf(9, 100)).toBe('epic')
    expect(rarityOf(1, 11)).toBe('epic')
  })

  it('Legendary when nobody has it yet, or nobody played', () => {
    expect(rarityOf(0, 5)).toBe('legendary')
    expect(rarityOf(0, 0)).toBe('legendary')
  })
})

describe('achievementStats', () => {
  const players = ['a', 'b', 'c', 'd', 'e'].map(player)
  const def = (id: string, game: AchievementDef['game'], check: AchievementDef['check']): AchievementDef => ({
    id,
    name: id,
    description: id,
    icon: id,
    game,
    check,
  })
  const firstWin = def('first-win', 'general', (c) => c.won)
  const clankWin = def('clank-win', 'clank', (c) => c.won && c.game.name.startsWith('Clank'))
  const never = def('never', 'catan', () => false)
  const rootWin = def('root-win', 'root', (c) => c.won)
  const defs = [firstWin, clankWin, never, rootWin]

  // a, b, c, d logged games; e never did. Clank! (either title): a, b, c, d. Catan: only c and d. Root: nobody.
  const sessions: Session[] = [
    session(clank, day(0), { a: 10, b: 5 }),
    session(catacombs, day(1), { c: 10, a: 5 }),
    session(catan, day(2), { c: 10, d: 5 }),
    session(clank, day(3), { b: 10, d: 5 }),
  ]
  const stats = achievementStats(sessions, games, players, defs)
  const of = (id: string) => stats.find((s) => s.achievement.id === id)!

  it('one row per achievement', () => {
    expect(stats.map((s) => s.achievement.id)).toEqual(defs.map((d) => d.id))
    expect(achievementStats(sessions, games, players)).toHaveLength(ACHIEVEMENTS.length)
  })

  it('general achievements: everyone who logged a game', () => {
    expect(of('first-win').denominator).toBe(4)
    expect(of('first-win').holders.map((h) => h.playerId)).toEqual(['a', 'c', 'b'])
    expect(of('first-win').percent).toBe(75)
    expect(of('first-win').rarity).toBe('common')
  })

  it('game achievements: players of that game (Clank! and Catacombs together)', () => {
    expect(of('clank-win').denominator).toBe(4)
    expect(of('clank-win').holders).toHaveLength(3)
    expect(of('never').denominator).toBe(2)
  })

  it('first unlock: who unlocked it first, in which session, on which date', () => {
    expect(of('first-win').firstUnlock).toEqual({ playerId: 'a', sessionId: sessions[0].id, date: day(0) })
    expect(of('clank-win').firstUnlock?.playerId).toBe('a')
  })

  it('first unlock follows the date, not the input order', () => {
    const reversed = achievementStats([...sessions].reverse(), games, players, defs)
    expect(reversed.find((s) => s.achievement.id === 'first-win')!.firstUnlock?.playerId).toBe('a')
  })

  it('nobody unlocked it: Legendary, 0%, no first unlock', () => {
    expect(of('never')).toMatchObject({ holders: [], firstUnlock: null, percent: 0, rarity: 'legendary' })
  })

  it('nobody played the game: denominator 0, no percentage', () => {
    expect(of('root-win')).toMatchObject({ denominator: 0, percent: null, rarity: 'legendary', firstUnlock: null })
  })

  it('1 of 4 players is 25%: Uncommon', () => {
    const one = achievementStats(sessions, games, players, [def('only-a', 'general', (c) => c.player.id === 'a')])[0]
    expect(one).toMatchObject({ denominator: 4, percent: 25, rarity: 'uncommon' })
    expect(one.holders).toHaveLength(1)
  })

  it('no sessions at all', () => {
    for (const s of achievementStats([], games, players)) {
      expect(s.denominator).toBe(0)
      expect(s.percent).toBeNull()
      expect(s.rarity).toBe('legendary')
    }
  })
})

describe('old sessions', () => {
  it('missing outcome, souls, characters, map and game_options never crash or give NaN', () => {
    const players = ['a', 'b', 'c'].map(player)
    const old = (g: typeof high, n: number, scores: Record<string, number | null>, winners?: string[]) => {
      const s = session(g, day(n), scores, { winners })
      // Old rows: no game_options at all, empty or missing custom values.
      delete (s as Partial<Session>).game_options
      s.players = s.players.map((p) => ({ ...p, custom_values: undefined as unknown as Record<string, never> }))
      return s
    }
    const sessions = [
      old(clank, 0, { a: 10, b: null }),
      old(catacombs, 1, { b: 10, a: 5 }),
      old(fs, 2, { a: null, b: null }, ['a']),
      old(catan, 3, { a: null, c: 8 }),
      old(root, 4, { a: null, b: null, c: null }),
    ]
    const data = appData(players, games, sessions)
    expect(() => computeAchievements(data)).not.toThrow()
    const stats = achievementStats(sessions, games, players)
    for (const s of stats) {
      expect(Number.isNaN(s.denominator)).toBe(false)
      if (s.percent !== null) expect(Number.isFinite(s.percent)).toBe(true)
    }
    expect(profileAchievementGroups(data, 'a')).toEqual(['general', 'clank', 'four_souls', 'catan', 'root'])
  })
})
