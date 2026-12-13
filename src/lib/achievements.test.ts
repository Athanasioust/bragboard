import { describe, expect, it } from 'vitest'
import { ACHIEVEMENTS, computeAchievements, type AchievementDef } from './achievements'
import { appData, day, game, player, session } from './testUtils'
import type { CustomValues, Session } from './types'
import { ROOT_FACTIONS, ROOT_MAPS, rootRanks, type RootEnd } from './games/root'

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

describe('more Clank! achievements', () => {
  type Flags = Record<string, Record<string, boolean>>
  const catacombs = { ...game('catacombs', 'high_wins'), name: 'Clank! Catacombs' }
  const games = [...allGames, catacombs]
  const ids = (sessions: Session[], playerId: string) => earnedIds(sessions, playerId, games)
  const cl = (n: number, scores: Record<string, number>, custom: Flags = {}, g = clank) => session(g, day(n), scores, { custom })
  const ESC = { escaped: true }
  const KO = { knocked_out_in_depths: true }

  it('Dungeon Lord after 5 Clank! wins, not 4, and other games do not count', () => {
    const s = Array.from({ length: 5 }, (_, i) => cl(i, { a: 10, b: 5 }))
    expect(ids(s, 'a')).toContain('dungeon-lord')
    expect(ids(s.slice(1), 'a')).not.toContain('dungeon-lord')
    expect(ids([...s.slice(1), session(high, day(9), { a: 10, b: 5 })], 'a')).not.toContain('dungeon-lord')
  })

  it('Dungeon Lord counts wins across Clank! titles', () => {
    const s = [...Array.from({ length: 4 }, (_, i) => cl(i, { a: 10, b: 5 })), cl(5, { a: 10, b: 5 }, {}, catacombs)]
    expect(ids(s, 'a')).toContain('dungeon-lord')
  })

  it('Smash and Grab: win without escaping or being knocked out', () => {
    expect(ids([cl(0, { a: 10, b: 5 }, { b: ESC })], 'a')).toContain('smash-and-grab')
    expect(ids([cl(0, { a: 10, b: 5 }, { a: ESC })], 'a')).not.toContain('smash-and-grab')
    expect(ids([cl(0, { a: 10, b: 5 })], 'b')).not.toContain('smash-and-grab')
    expect(ids([session(high, day(0), { a: 10, b: 5 })], 'a')).not.toContain('smash-and-grab')
  })

  it('Lone Survivor: the only escapee with 3+ players', () => {
    expect(ids([cl(0, { a: 10, b: 5, c: 0 }, { a: ESC, c: KO })], 'a')).toContain('lone-survivor')
    expect(ids([cl(0, { a: 10, b: 5, c: 0 }, { a: ESC, b: ESC })], 'a')).not.toContain('lone-survivor')
    expect(ids([cl(0, { a: 10, b: 5 }, { a: ESC })], 'a')).not.toContain('lone-survivor')
    expect(ids([cl(0, { a: 10, b: 5, c: 0 }, { b: ESC })], 'a')).not.toContain('lone-survivor')
  })

  it('Total Party Kill: everyone knocked out, awarded to all', () => {
    const tpk = [cl(0, { a: 0, b: 0, c: 0 }, { a: KO, b: KO, c: KO })]
    for (const p of ['a', 'b', 'c']) expect(ids(tpk, p)).toContain('total-party-kill')
    expect(ids([cl(0, { a: 0, b: 0, c: 5 }, { a: KO, b: KO, c: ESC })], 'a')).not.toContain('total-party-kill')
  })

  it('Back From the Dead: win right after being knocked out in your previous Clank! game', () => {
    const ko = cl(0, { a: 0, b: 5 }, { a: KO })
    expect(ids([ko, cl(1, { a: 10, b: 5 })], 'a')).toContain('back-from-the-dead')
    // Non-Clank! games in between do not matter.
    expect(ids([ko, session(high, day(1), { b: 10, a: 5 }), cl(2, { a: 10, b: 5 })], 'a')).toContain('back-from-the-dead')
    // A Clank! game in between does.
    expect(ids([ko, cl(1, { b: 10, a: 5 }), cl(2, { a: 10, b: 5 })], 'a')).not.toContain('back-from-the-dead')
    expect(ids([cl(0, { a: 10, b: 5 })], 'a')).not.toContain('back-from-the-dead')
  })

  it('Clean Getaway: escape in 3 consecutive Clank! games', () => {
    const esc = (n: number) => cl(n, { a: 10, b: 5 }, { a: ESC })
    expect(ids([esc(0), esc(1), esc(2)], 'a')).toContain('clean-getaway')
    expect(ids([esc(0), session(high, day(1), { a: 1, b: 2 }), esc(2), esc(3)], 'a')).toContain('clean-getaway')
    expect(ids([esc(0), esc(1), cl(2, { a: 10, b: 5 }), esc(3)], 'a')).not.toContain('clean-getaway')
  })

  it('Greedy Goblin: knocked out in 3 consecutive Clank! games', () => {
    const ko = (n: number) => cl(n, { a: 0, b: 5 }, { a: KO })
    expect(ids([ko(0), ko(1), ko(2)], 'a')).toContain('greedy-goblin')
    expect(ids([ko(0), ko(1), cl(2, { a: 10, b: 5 }), ko(3)], 'a')).not.toContain('greedy-goblin')
  })

  it("Dragon's Favorite Meal after 10 knockouts in the depths", () => {
    const s = Array.from({ length: 10 }, (_, i) => cl(i * 2, { a: 0, b: 5 }, { a: KO }))
    expect(ids(s, 'a')).toContain('dragons-favorite-meal')
    expect(ids(s.slice(1), 'a')).not.toContain('dragons-favorite-meal')
  })

  it('Master Thief after 5 mastery tokens', () => {
    const s = Array.from({ length: 5 }, (_, i) => cl(i, { a: 5, b: 10 }, { a: { mastery_token: true } }))
    expect(ids(s, 'a')).toContain('master-thief')
    expect(ids(s.slice(1), 'a')).not.toContain('master-thief')
  })

  it('So Close: escaped with the mastery token but finished last', () => {
    const flags = { escaped: true, mastery_token: true }
    expect(ids([cl(0, { a: 5, b: 10, c: 8 }, { a: flags })], 'a')).toContain('so-close')
    expect(ids([cl(0, { a: 9, b: 10, c: 8 }, { a: flags })], 'a')).not.toContain('so-close')
    expect(ids([cl(0, { a: 5, b: 10 }, { a: ESC })], 'a')).not.toContain('so-close')
    // Everyone tied is not "worst".
    expect(ids([cl(0, { a: 5, b: 5 }, { a: flags })], 'a')).not.toContain('so-close')
  })

  it('Treasure Hoarder: 100+ points in one Clank! game', () => {
    expect(ids([cl(0, { a: 100, b: 5 })], 'a')).toContain('treasure-hoarder')
    expect(ids([cl(0, { a: 99, b: 5 })], 'a')).not.toContain('treasure-hoarder')
    expect(ids([session(high, day(0), { a: 150, b: 5 })], 'a')).not.toContain('treasure-hoarder')
  })

  it('Explorer: wins in 2 different Clank! titles', () => {
    expect(ids([cl(0, { a: 10, b: 5 }), cl(1, { a: 10, b: 5 }, {}, catacombs)], 'a')).toContain('explorer')
    expect(ids([cl(0, { a: 10, b: 5 }), cl(1, { a: 10, b: 5 })], 'a')).not.toContain('explorer')
    expect(ids([cl(0, { a: 10, b: 5 }), cl(1, { b: 10, a: 5 }, {}, catacombs)], 'a')).not.toContain('explorer')
  })
})

describe('Adventuring Party achievements', () => {
  const AP = ['adventuring_party']
  /** A Clank! game a wins against b, a playing `character`. */
  const apWin = (n: number, character: string | null, opts: { expansions?: string[]; winner?: string } = {}) => {
    const winner = opts.winner ?? 'a'
    const loser = winner === 'a' ? 'b' : 'a'
    return session(clank, day(n), { [winner]: 10, [loser]: 5 }, {
      expansions: opts.expansions ?? AP,
      custom: character ? { a: { ap_character: character } } : {},
    })
  }

  it('Party Animal after 5 Clank! games with Adventuring Party, win or lose', () => {
    const four = [0, 1, 2, 3].map((n) => apWin(n, null, { winner: n % 2 ? 'a' : 'b' }))
    expect(earnedIds(four, 'a')).not.toContain('party-animal')
    expect(earnedIds([...four, apWin(4, null, { winner: 'b' })], 'a')).toContain('party-animal')
    expect(earnedIds([...four, apWin(4, null, { winner: 'b' })], 'b')).toContain('party-animal')
  })

  it('Party Animal ignores games without the expansion and non-Clank! games', () => {
    const s = [0, 1, 2, 3, 4].map((n) => apWin(n, null, { expansions: [] }))
    expect(earnedIds(s, 'a')).not.toContain('party-animal')
    const other = [0, 1, 2, 3, 4].map((n) => session(high, day(n), { a: 10, b: 5 }, { expansions: AP }))
    expect(earnedIds(other, 'a')).not.toContain('party-animal')
  })

  it('Jack of All Trades: a win with 3 different characters', () => {
    const two = [apWin(0, 'whiskers'), apWin(1, 'agnet'), apWin(2, 'agnet')]
    expect(earnedIds(two, 'a')).not.toContain('jack-of-all-trades')
    expect(earnedIds([...two, apWin(3, 'lenara')], 'a')).toContain('jack-of-all-trades')
    // A loss with the third character does not count.
    expect(earnedIds([...two, apWin(3, 'lenara', { winner: 'b' })], 'a')).not.toContain('jack-of-all-trades')
  })

  it('Signature Move: 3 wins with the same character', () => {
    const s = [apWin(0, 'garignar'), apWin(1, 'garignar'), apWin(2, 'dallan')]
    expect(earnedIds(s, 'a')).not.toContain('signature-move')
    expect(earnedIds([...s, apWin(3, 'garignar')], 'a')).toContain('signature-move')
  })

  it('characters only count when the session used Adventuring Party', () => {
    const s = [0, 1, 2].map((n) => apWin(n, 'garignar', { expansions: [] }))
    expect(earnedIds(s, 'a')).not.toContain('signature-move')
  })

  it('old sessions without expansions do not crash', () => {
    const s = apWin(0, 'garignar')
    delete (s as Partial<Session>).expansions
    expect(earnedIds([s], 'a')).not.toContain('party-animal')
  })

  it('Full House: a Clank! game with 6 players', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f']
    const ps = six.map(player)
    const scores = (n: number) => Object.fromEntries(six.slice(0, n).map((p, i) => [p, 10 - i]))
    const fullHouse = (sessions: Session[]) =>
      computeAchievements(appData(ps, [clank, high], sessions)).filter((e) => e.achievement.id === 'full-house').map((e) => e.playerId)
    expect(fullHouse([session(clank, day(0), scores(5))])).toEqual([])
    expect(fullHouse([session(clank, day(0), scores(6))])).toEqual(six)
    expect(fullHouse([session(high, day(0), scores(6))])).toEqual([])
  })
})

describe('Four Souls achievements', () => {
  const fs = { ...game('fs', 'win_loss'), name: 'Four Souls' }
  const games = [...allGames, fs]
  const ids = (sessions: Session[], playerId: string) => earnedIds(sessions, playerId, games)
  /** A Four Souls game won by `winner`, with souls (and characters) per player. */
  const fsGame = (n: number, winner: string, souls: Record<string, number | null>, characters: Record<string, string> = {}) =>
    session(fs, day(n), Object.fromEntries(Object.keys(souls).map((p) => [p, null])), {
      winners: [winner],
      custom: Object.fromEntries(
        Object.entries(souls).map(([p, s]) => [p, { ...(s === null ? {} : { souls: s }), ...(characters[p] ? { character: characters[p] } : {}) }]),
      ),
    })

  it('Soul Collector after 25 souls in total, not 24', () => {
    // 6 games x 4 souls = 24.
    const six = Array.from({ length: 6 }, (_, i) => fsGame(i, 'a', { a: 4, b: 1 }))
    expect(ids(six, 'a')).not.toContain('soul-collector')
    expect(ids([...six, fsGame(6, 'b', { a: 1, b: 4 })], 'a')).toContain('soul-collector')
  })

  it('Soul Collector only counts Four Souls games', () => {
    const lots = Array.from({ length: 10 }, (_, i) => session(wl, day(i), { a: null, b: null }, { winners: ['a'], custom: { a: { souls: 4 } } }))
    expect(ids(lots, 'a')).not.toContain('soul-collector')
  })

  it('Heartbreaker: lose a Four Souls game with 3 souls', () => {
    expect(ids([fsGame(0, 'a', { a: 4, b: 3 })], 'b')).toContain('heartbreaker')
    expect(ids([fsGame(0, 'a', { a: 4, b: 2 })], 'b')).not.toContain('heartbreaker')
    // Winning with 3 souls (an override) is not heartbreak.
    expect(ids([fsGame(0, 'b', { a: 2, b: 3 })], 'b')).not.toContain('heartbreaker')
  })

  it('Flawless: win while every other player has 0 souls', () => {
    expect(ids([fsGame(0, 'a', { a: 4, b: 0, c: 0 })], 'a')).toContain('flawless')
    expect(ids([fsGame(0, 'a', { a: 4, b: 0, c: 1 })], 'a')).not.toContain('flawless')
    // Souls not recorded for someone: unknown, so no badge.
    expect(ids([fsGame(0, 'a', { a: 4, b: 0, c: null })], 'a')).not.toContain('flawless')
    // The losers don't get it.
    expect(ids([fsGame(0, 'a', { a: 4, b: 0 })], 'b')).not.toContain('flawless')
  })

  it('Identity Crisis after 10 different characters (names compared case-insensitively)', () => {
    const names = ['Isaac', 'Maggy', 'Cain', 'Judas', 'Samson', 'Eve', 'Lilith', 'Blue Baby', 'Lazarus']
    const nine = names.map((c, i) => fsGame(i, 'a', { a: 4, b: 0 }, { a: c }))
    const repeat = fsGame(9, 'a', { a: 4, b: 0 }, { a: ' ISAAC ' })
    expect(ids([...nine, repeat], 'a')).not.toContain('identity-crisis')
    expect(ids([...nine, repeat, fsGame(10, 'b', { a: 0, b: 4 }, { a: 'My Homebrew' })], 'a')).toContain('identity-crisis')
  })

  it('old Four Souls sessions without souls or characters do not crash or earn anything', () => {
    const old = [session(fs, day(0), { a: null, b: null }, { winners: ['a'] })]
    for (const p of ['a', 'b']) {
      const got = ids(old, p)
      for (const id of ['soul-collector', 'heartbreaker', 'flawless', 'identity-crisis']) expect(got).not.toContain(id)
    }
  })

  it('the new badges have unique ids', () => {
    const all = ACHIEVEMENTS.map((a) => a.id)
    expect(new Set(all).size).toBe(all.length)
    expect(all).toEqual(expect.arrayContaining(['soul-collector', 'heartbreaker', 'flawless', 'identity-crisis', 'so-close']))
  })
})

describe('extensibility', () => {
  it('accepts custom achievement definitions', () => {
    const firstWin: AchievementDef = { id: 'first-win', name: 'First blood', description: 'Win a game', icon: '🩸', check: (c) => c.won }
    const earned = computeAchievements(appData(players, allGames, wins(2, 'a', 'b')), [...ACHIEVEMENTS, firstWin])
    expect(earned.filter((e) => e.achievement.id === 'first-win').map((e) => e.playerId)).toEqual(['a'])
  })
})

describe('Root achievements', () => {
  const root = { ...game('root', 'high_wins'), name: 'Root' }
  const six = ['a', 'b', 'c', 'd', 'e', 'f'].map(player)
  const games = [...allGames, root]
  const F = (faction: string, vagabond?: string): CustomValues => ({ root_faction: faction, ...(vagabond ? { root_vagabond: vagabond } : {}) })

  /**
   * One Root game. `table` maps player -> [VP, faction, vagabond?]. Winners default to
   * the top scorer (30 VP ending); pass `winners` for Dominance / Coalition.
   */
  function rg(
    n: number,
    table: Record<string, [number | null, string?, string?]>,
    opts: { end?: RootEnd; map?: string; winners?: string[] } = {},
  ): Session {
    const scores = Object.fromEntries(Object.entries(table).map(([pid, [vp]]) => [pid, vp]))
    const custom = Object.fromEntries(
      Object.entries(table).filter(([, [, f]]) => f).map(([pid, [, f, v]]) => [pid, F(f!, v)]),
    )
    const s = session(root, day(n), scores, { custom, gameOptions: { map: opts.map ?? 'fall', end: opts.end ?? 'points' } })
    if (opts.winners) {
      const ranks = rootRanks(Object.entries(scores).map(([player_id, score]) => ({ player_id, score })), opts.winners)
      s.players = s.players.map((p) => ({ ...p, ...ranks.find((r) => r.player_id === p.player_id)! }))
    }
    return s
  }
  const ids = (sessions: Session[], pid = 'a') =>
    computeAchievements(appData(six, games, sessions))
      .filter((e) => e.playerId === pid)
      .map((e) => e.achievement.id)
  const win = (n: number, faction: string, opts: { map?: string; vp?: number } = {}) =>
    rg(n, { a: [opts.vp ?? 31, faction], b: [20, faction === 'eyrie' ? 'marquise' : 'eyrie'] }, { map: opts.map })

  it('every Root badge has a root- id', () => {
    const rootIds = ACHIEVEMENTS.filter((a) => a.id.startsWith('root-')).map((a) => a.id)
    expect(rootIds).toHaveLength(16)
  })

  it('Woodland Ruler: win with 5 different factions, not 4', () => {
    const four = ['marquise', 'eyrie', 'alliance', 'riverfolk'].map((f, i) => win(i, f))
    expect(ids(four)).not.toContain('root-woodland-ruler')
    expect(ids([...four, win(9, 'lizards')])).toContain('root-woodland-ruler')
    // Winning 5 times with the same faction doesn't count.
    expect(ids([0, 1, 2, 3, 4].map((n) => win(n, 'marquise')))).not.toContain('root-woodland-ruler')
  })

  it('Dominant: win by Dominance (not by points, not losing it)', () => {
    const dom = rg(0, { a: [12, 'eyrie'], b: [25, 'marquise'] }, { end: 'dominance', winners: ['a'] })
    expect(ids([dom])).toContain('root-dominant')
    expect(ids([dom], 'b')).not.toContain('root-dominant')
    expect(ids([win(0, 'eyrie')])).not.toContain('root-dominant')
  })

  it('Better Together: both coalition winners earn it, the others do not', () => {
    const co = rg(0, { a: [20, 'vagabond', 'thief'], b: [22, 'eyrie'], c: [25, 'marquise'] }, { end: 'coalition', winners: ['b', 'a'] })
    expect(ids([co], 'a')).toContain('root-better-together')
    expect(ids([co], 'b')).toContain('root-better-together')
    expect(ids([co], 'c')).not.toContain('root-better-together')
  })

  it('Lone Wanderer: win as a Vagabond with 4+ players, not in a coalition', () => {
    const solo = (n: number, size: number) =>
      rg(n, Object.fromEntries(['a', 'b', 'c', 'd'].slice(0, size).map((p, i) => [p, p === 'a' ? [30, 'vagabond', 'ranger'] : [10 + i, ROOT_FACTIONS[i].id]])))
    expect(ids([solo(0, 4)])).toContain('root-lone-wanderer')
    expect(ids([solo(0, 3)])).not.toContain('root-lone-wanderer')
    const co = rg(0, { a: [20, 'vagabond', 'thief'], b: [22, 'eyrie'], c: [25, 'marquise'], d: [5, 'alliance'] }, { end: 'coalition', winners: ['b', 'a'] })
    expect(ids([co])).not.toContain('root-lone-wanderer')
  })

  it('Master of Disguise: 6 different Vagabond characters', () => {
    const vb = (n: number, v: string) => rg(n, { a: [10, 'vagabond', v], b: [30, 'eyrie'] })
    const five = ['thief', 'tinker', 'ranger', 'vagrant', 'scoundrel'].map((v, i) => vb(i, v))
    expect(ids(five)).not.toContain('root-master-of-disguise')
    expect(ids([...five, vb(5, 'thief')])).not.toContain('root-master-of-disguise')
    expect(ids([...five, vb(6, 'arbiter')])).toContain('root-master-of-disguise')
  })

  it('Full Woodland: all 13 factions at least once', () => {
    const all = ROOT_FACTIONS.map((f, i) => rg(i, { a: [10, f.id, f.id === 'vagabond' ? 'thief' : undefined], b: [30, f.id === 'eyrie' ? 'marquise' : 'eyrie'] }))
    expect(ids(all.slice(0, 12))).not.toContain('root-full-woodland')
    expect(ids(all)).toContain('root-full-woodland')
  })

  it('Landslide: win with 35+ VP', () => {
    expect(ids([win(0, 'eyrie', { vp: 35 })])).toContain('root-landslide')
    expect(ids([win(0, 'eyrie', { vp: 34 })])).not.toContain('root-landslide')
    // 35 VP without winning doesn't count.
    expect(ids([rg(0, { a: [35, 'eyrie'], b: [20, 'marquise'] }, { end: 'dominance', winners: ['b'] })])).not.toContain('root-landslide')
  })

  it('Photo Finish: win by 30 VP while another player had 28+', () => {
    expect(ids([rg(0, { a: [30, 'eyrie'], b: [28, 'marquise'] })])).toContain('root-photo-finish')
    expect(ids([rg(0, { a: [30, 'eyrie'], b: [27, 'marquise'] })])).not.toContain('root-photo-finish')
    expect(ids([rg(0, { a: [15, 'eyrie'], b: [29, 'marquise'] }, { end: 'dominance', winners: ['a'] })])).not.toContain('root-photo-finish')
  })

  it('Woodland Tyrant: win while every other player has under 15 VP', () => {
    expect(ids([rg(0, { a: [30, 'eyrie'], b: [14, 'marquise'], c: [3, 'alliance'] })])).toContain('root-woodland-tyrant')
    expect(ids([rg(0, { a: [30, 'eyrie'], b: [15, 'marquise'], c: [3, 'alliance'] })])).not.toContain('root-woodland-tyrant')
    // A missing score doesn't count as under 15.
    expect(ids([rg(0, { a: [30, 'eyrie'], b: [null, 'marquise'] })])).not.toContain('root-woodland-tyrant')
  })

  it('Always the Bridesmaid: lose 3 Root games with 25+ VP', () => {
    const lose = (n: number, vp: number) => rg(n, { a: [vp, 'eyrie'], b: [30, 'marquise'] })
    expect(ids([lose(0, 25), lose(1, 29)])).not.toContain('root-always-the-bridesmaid')
    expect(ids([lose(0, 25), lose(1, 29), lose(2, 24)])).not.toContain('root-always-the-bridesmaid')
    expect(ids([lose(0, 25), lose(1, 29), lose(2, 26)])).toContain('root-always-the-bridesmaid')
  })

  it('World Traveler: play on all 6 maps', () => {
    const maps = ROOT_MAPS.map((m, i) => rg(i, { a: [10, 'eyrie'], b: [30, 'marquise'] }, { map: m.id }))
    expect(ids(maps.slice(0, 5))).not.toContain('root-world-traveler')
    expect(ids(maps)).toContain('root-world-traveler')
  })

  it('Home Turf: win 3 games on the same map', () => {
    expect(ids([win(0, 'eyrie', { map: 'lake' }), win(1, 'eyrie', { map: 'lake' }), win(2, 'eyrie', { map: 'fall' })])).not.toContain('root-home-turf')
    expect(ids([win(0, 'eyrie', { map: 'lake' }), win(1, 'eyrie', { map: 'lake' }), win(2, 'eyrie', { map: 'lake' })])).toContain('root-home-turf')
  })

  it('Loyal Subject: play the same faction 10 times', () => {
    const plays = (n: number) => Array.from({ length: n }, (_, i) => rg(i, { a: [10, 'duchy'], b: [30, 'eyrie'] }))
    expect(ids(plays(9))).not.toContain('root-loyal-subject')
    expect(ids(plays(10))).toContain('root-loyal-subject')
  })

  it('Crowded Woods: a 6-player Root game', () => {
    const table = (size: number) =>
      rg(0, Object.fromEntries(six.slice(0, size).map((p, i) => [p.id, [10 + i, ROOT_FACTIONS[i].id, ROOT_FACTIONS[i].id === 'vagabond' ? 'thief' : undefined]])))
    expect(ids([table(5)])).not.toContain('root-crowded-woods')
    expect(ids([table(6)])).toContain('root-crowded-woods')
  })

  it('Birds of a Feather: win with the Eyrie and with the Corvids', () => {
    expect(ids([win(0, 'eyrie')])).not.toContain('root-birds-of-a-feather')
    expect(ids([win(0, 'eyrie'), rg(1, { a: [10, 'corvids'], b: [30, 'eyrie'] })])).not.toContain('root-birds-of-a-feather')
    expect(ids([win(0, 'eyrie'), win(5, 'corvids')])).toContain('root-birds-of-a-feather')
  })

  it('Militant Mind: win with the Marquise, the Hundreds and the Keepers', () => {
    expect(ids([win(0, 'marquise'), win(1, 'hundreds')])).not.toContain('root-militant-mind')
    expect(ids([win(0, 'marquise'), win(1, 'hundreds'), win(2, 'keepers')])).toContain('root-militant-mind')
  })

  it('old Root sessions without factions, map or ending never crash or earn Root badges', () => {
    const old = session(root, day(0), { a: 36, b: 5 })
    const earned = ids([old])
    expect(earned.filter((id) => id.startsWith('root-') && id !== 'root-landslide' && id !== 'root-woodland-tyrant')).toEqual([])
    const blank = session(root, day(1), { a: null, b: null })
    expect(() => ids([old, blank])).not.toThrow()
  })

  it('Root badges ignore other games', () => {
    const other = Array.from({ length: 10 }, (_, i) => session(high, day(i), { a: 40, b: 5 }, { custom: { a: F('eyrie') } }))
    expect(ids(other).filter((id) => id.startsWith('root-'))).toEqual([])
  })
})
