import { describe, expect, it } from 'vitest'
import { achievementFeed, groupByDay, unlockTime } from './achievementFeed'
import { computeAchievements } from './achievements'
import { appData, day, game, player, session } from './testUtils'

/** A local time as the ISO string the database would return, so tests pass in any time zone. */
const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min).toISOString()

describe('unlockTime', () => {
  const t = (created_at: string) => unlockTime({ played_at: '2025-03-10', created_at })

  it('uses the logged time for games logged the same day', () => {
    expect(t(at(2025, 3, 10, 21, 43))?.getHours()).toBe(21)
  })
  it('accepts the small hours after a late game night', () => {
    expect(t(at(2025, 3, 11, 1, 30))?.getHours()).toBe(1)
  })
  it('has no time for games logged later, earlier or without a valid timestamp', () => {
    expect(t(at(2025, 3, 11, 9))).toBeNull()
    expect(t(at(2025, 3, 15, 2))).toBeNull()
    expect(t(at(2025, 3, 9, 20))).toBeNull()
    expect(t('')).toBeNull()
  })
})

describe('achievementFeed', () => {
  const chess = game('chess')
  const data = appData(
    [player('a'), player('b')],
    [chess],
    Array.from({ length: 5 }, (_, i) => session(chess, day(i), { a: 10, b: 9 })),
  )

  it('lists every unlock newest first, with its player, game and day', () => {
    const feed = achievementFeed(data)
    expect(feed).toHaveLength(computeAchievements(data).length)
    const dates = feed.map((f) => f.date)
    expect(dates).toEqual([...dates].sort().reverse())
    const hat = feed.find((f) => f.achievement.id === 'hat-trick')
    expect(hat).toMatchObject({ date: day(2), player: { id: 'a' }, game: { id: 'chess' } })
    expect(new Set(feed.map((f) => f.key)).size).toBe(feed.length)
  })

  it('is empty without games', () => {
    expect(achievementFeed(appData([], [], []))).toEqual([])
  })

  it('groups by day without losing or reordering anything', () => {
    const feed = achievementFeed(data)
    const groups = groupByDay(feed)
    expect(groups.flatMap((g) => g.items)).toEqual(feed)
    expect(new Set(groups.map((g) => g.date)).size).toBe(groups.length)
  })
})
