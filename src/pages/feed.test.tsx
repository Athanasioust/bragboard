// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { appData, day, game, player, session } from '../lib/testUtils'
import { achievementFeed } from '../lib/achievementFeed'
import type { AppData } from '../lib/types'
import { DataProvider } from '../state/DataContext'
import Feed from './Feed'
import Home from './Home'

const store = vi.hoisted(() => ({ data: null as unknown }))
vi.mock('../lib/supabase', () => ({ supabase: null, isConfigured: false }))
vi.mock('../lib/demo', () => ({ demoData: () => store.data }))

let data: AppData
beforeEach(() => {
  const chess = game('chess')
  const go = game('go')
  data = appData(
    [player('a'), player('b'), player('c')],
    [chess, go, game('unplayed')],
    [
      ...Array.from({ length: 3 }, (_, i) => session(chess, day(i), { a: 10, b: 9 })),
      ...Array.from({ length: 3 }, (_, i) => session(go, day(3 + i), { a: 1, b: 9 })),
    ],
  )
  store.data = data
})
afterEach(() => {
  cleanup()
  localStorage.clear()
})

const show = (page: React.ReactNode) =>
  render(
    <DataProvider>
      <MemoryRouter>{page}</MemoryRouter>
    </DataProvider>,
  )

describe('Live Achievement Feed', () => {
  it('shows who unlocked what, linking to the game', () => {
    show(<Feed />)
    const rows = screen.getAllByTestId('feed-row')
    const feed = achievementFeed(data)
    expect(rows).toHaveLength(feed.length)
    const hat = rows.find((r) => r.textContent?.includes('A unlocked Hat-trick'))!
    expect(within(hat).getByRole('link', { name: /chess/ }).getAttribute('href')).toBe(`/session/${data.sessions[2].id}`)
  })

  it('filters by player and game, offering only those with unlocks', async () => {
    show(<Feed />)
    expect(screen.queryByRole('option', { name: 'C' })).toBeNull()
    expect(screen.queryByRole('option', { name: 'unplayed' })).toBeNull()
    await userEvent.selectOptions(screen.getByLabelText('Player'), 'b')
    await userEvent.selectOptions(screen.getByLabelText('Game'), 'go')
    const want = achievementFeed(data).filter((f) => f.player.id === 'b' && f.game.id === 'go').length
    expect(want).toBeGreaterThan(0)
    expect(screen.getAllByTestId('feed-row')).toHaveLength(want)
  })

  it('has an empty state', () => {
    store.data = appData([], [], [])
    show(<Feed />)
    expect(screen.getByText('No achievements yet')).toBeTruthy()
  })

  it('shows the latest unlocks on Home with a link to the full feed', () => {
    show(<Home />)
    const section = screen.getByRole('region', { name: 'Live Achievement Feed' })
    expect(within(section).getAllByTestId('feed-row').length).toBeLessThanOrEqual(4)
    expect(within(section).getByRole('link', { name: 'See all' }).getAttribute('href')).toBe('/feed')
  })
})
