// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom'
import type { AppData } from '../lib/types'
import { appData, day, game, player, session } from '../lib/testUtils'
import { monthHeading } from '../lib/history'
import { DataProvider } from '../state/DataContext'
import { Layout } from '../components/Layout'
import PlayerProfile from './PlayerProfile'
import History from './History'

const store = vi.hoisted(() => ({ data: null as unknown }))
vi.mock('../lib/supabase', () => ({ supabase: null, isConfigured: false }))
vi.mock('../lib/demo', () => ({ demoData: () => store.data }))

const scrollIntoView = vi.fn()
const scrollTo = vi.fn()

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.stubGlobal('scrollTo', scrollTo)
  Element.prototype.scrollIntoView = scrollIntoView
})

/**
 * Player a: 30 score games (10 won), 12 co-op games (8 won), 1 lost duel = 43 games, 18 wins.
 * Player b was in all of them, player c in none, and nobody played "unplayed".
 */
function makeData(): AppData {
  const chess = game('chess')
  const pandemic = game('pandemic', 'coop')
  const duel = game('duel', 'win_loss')
  const sessions = [
    ...Array.from({ length: 30 }, (_, i) => session(chess, day(i), i < 10 ? { a: 9, b: 1 } : { a: 1, b: 9 })),
    ...Array.from({ length: 12 }, (_, i) => session(pandemic, day(30 + i), { a: null, b: null }, { coopWon: i < 8 })),
    session(duel, day(42), { a: null, b: null }, { winners: ['b'] }),
  ]
  return appData([player('a'), player('b'), player('c')], [chess, pandemic, duel, game('unplayed')], sessions)
}

beforeEach(() => {
  store.data = makeData()
  scrollIntoView.mockClear()
  scrollTo.mockClear()
})
afterEach(() => {
  cleanup()
  localStorage.clear()
})

function open(...entries: string[]) {
  const router = createMemoryRouter(
    [
      {
        element: <Layout />,
        children: [
          { path: '/', element: <div>home</div> },
          { path: '/history', element: <History /> },
          { path: '/players/:id', element: <PlayerProfile /> },
          { path: '/session/:id', element: <Link to="/players/b">other player</Link> },
        ],
      },
    ],
    { initialEntries: entries },
  )
  render(
    <DataProvider>
      <RouterProvider router={router} />
    </DataProvider>,
  )
  return router
}

const section = () => screen.getByRole('region', { name: 'Game history' })
const cards = (root: HTMLElement = section()) =>
  within(root).queryAllByRole('link').filter((l) => l.getAttribute('href')?.includes('/session/'))
const summary = () => section().querySelector('p')!.textContent
const click = (name: string) => userEvent.click(within(section()).getByRole('button', { name }))
const pickGame = (name: string) => userEvent.selectOptions(within(section()).getByRole('combobox'), name)

describe('Profile game history', () => {
  it('shows 20 games, then 20 more each time, newest first', async () => {
    open('/players/a')
    expect(summary()).toBe('43 games · 18 wins (8 co-op) · 42%')
    expect(cards()).toHaveLength(20)
    expect(cards()[0].textContent).toContain('duel')
    expect(within(section()).getAllByRole('heading', { level: 3 })[0].textContent).toBe(monthHeading('2025-02'))
    await click('Show more')
    expect(cards()).toHaveLength(40)
    await click('Show more')
    expect(cards()).toHaveLength(43)
    expect(within(section()).queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('filters by game and result, updates the summary and resets the length', async () => {
    const router = open('/players/a')
    expect(within(section()).getAllByRole('option').map((o) => o.textContent)).toEqual(['All games', 'chess', 'pandemic', 'duel'])
    await click('Show more')
    await pickGame('chess')
    expect(cards()).toHaveLength(20)
    expect(summary()).toBe('30 games · 10 wins · 33%')
    await click('Won')
    expect(summary()).toBe('10 games · 10 wins · 100%')
    await pickGame('pandemic')
    expect(summary()).toBe('8 games · 8 wins (8 co-op) · 100%')
    await click('Lost')
    expect(summary()).toBe('4 games · 0 wins · 0%')
    await pickGame('duel')
    expect(summary()).toBe('1 game · 0 wins · 0%')
    expect(router.state.location.search).toBe('?game=duel&result=lost')
  })

  it('keeps both changes when two clicks land before a re-render', () => {
    const router = open('/players/b')
    act(() => {
      within(section()).getByRole('button', { name: 'Won' }).click()
      within(section()).getByRole('button', { name: 'Show more' }).click()
    })
    expect(router.state.location.search).toBe('?result=won&show=40')
    expect(summary()).toBe('29 games · 29 wins (8 co-op) · 100%')
    expect(cards()).toHaveLength(29)
  })

  it('shows co-op wins separately, following the filters', async () => {
    open('/players/a')
    expect(summary()).toBe('43 games · 18 wins (8 co-op) · 42%')
    await click('Won')
    expect(summary()).toBe('18 games · 18 wins (8 co-op) · 100%')
  })

  it('shows nothing extra when there are no co-op wins', async () => {
    open('/players/a?game=chess')
    expect(summary()).toBe('30 games · 10 wins · 33%')
    await pickGame('All games')
    await click('Lost')
    expect(summary()).toBe('25 games · 0 wins · 0%')
    cleanup()
    const data = store.data as AppData
    store.data = { ...data, sessions: data.sessions.filter((s) => s.game_id !== 'pandemic') }
    open('/players/a')
    expect(summary()).toBe('31 games · 10 wins · 32%')
  })

  it('clears filters that match nothing', async () => {
    const router = open('/players/a?game=duel&result=won')
    expect(within(section()).getByText('No games match')).toBeTruthy()
    expect(summary()).toBe('0 games · 0 wins · 0%')
    await click('Clear filters')
    expect(cards()).toHaveLength(20)
    expect(router.state.location.search).toBe('')
  })

  it('ignores invalid params', () => {
    for (const q of ['game=unplayed&result=maybe&show=abc', 'show=-20', 'show=0', 'show=7', 'show=1e3']) {
      open(`/players/a?${q}`)
      expect(summary()).toBe('43 games · 18 wins (8 co-op) · 42%')
      expect(cards()).toHaveLength(20)
      cleanup()
    }
  })

  it('Back from a game restores filters, length and scroll without extra history entries', async () => {
    const router = open('/', '/players/a')
    await pickGame('chess')
    await click('Show more')
    expect(cards()).toHaveLength(30)
    vi.stubGlobal('scrollY', 1234)
    await userEvent.click(cards()[25])
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0)
    await userEvent.click(screen.getByText('other player'))
    expect(summary()).toBe('43 games · 29 wins (8 co-op) · 67%')
    expect(router.state.location.search).toBe('')

    await router.navigate(-2)
    expect(await screen.findByText('30 games · 10 wins · 33%')).toBeTruthy()
    expect(cards()).toHaveLength(30)
    expect(scrollTo).toHaveBeenLastCalledWith(0, 1234)

    await router.navigate(-1)
    expect(await screen.findByText('home')).toBeTruthy()
  })

  it('shows a result badge for the profile player', () => {
    open('/players/a?game=chess')
    expect(within(cards()[0]).getByTestId('player-result').textContent).toBe('2nd of 2')
    cleanup()
    open('/players/b?game=chess')
    expect(within(cards()[0]).getByTestId('player-result').textContent).toBe('Won')
  })

  it('the jump button counts all games and scrolls to the section', async () => {
    open('/players/a?result=won')
    await userEvent.click(screen.getByRole('button', { name: 'Game history (43)' }))
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView.mock.contexts[0]).toBe(section())
  })

  it('hides the section and the button for a player without games', () => {
    open('/players/c')
    expect(screen.getByRole('heading', { name: 'C' })).toBeTruthy()
    expect(screen.queryByText(/Game history/)).toBeNull()
  })

  it('survives old sessions with missing data', () => {
    const data = store.data as AppData
    for (const s of data.sessions) {
      s.coop_won = null
      for (const p of s.players) Object.assign(p, { rank: undefined, score: undefined, is_winner: undefined })
    }
    open('/players/a')
    expect(summary()).toBe('43 games · 0 wins · 0%')
    expect(within(cards()[0]).getByTestId('player-result').textContent).toBe('Lost')
    expect(document.body.textContent).not.toMatch(/NaN|undefined/)
  })
})

describe('History page', () => {
  it('still shows 30 games by month, newest first, without result badges', async () => {
    open('/history')
    const main = screen.getByRole('main')
    expect(within(main).getByText('43 games')).toBeTruthy()
    expect(cards(main)).toHaveLength(30)
    expect(within(main).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(
      ['2025-02', '2025-01'].map(monthHeading),
    )
    expect(screen.queryByTestId('player-result')).toBeNull()
    await userEvent.click(within(main).getByRole('button', { name: 'Show more' }))
    expect(cards(main)).toHaveLength(43)
  })

  it('still filters by game', async () => {
    open('/history')
    const main = screen.getByRole('main')
    await userEvent.click(within(main).getByRole('button', { name: 'Filter' }))
    await userEvent.selectOptions(within(main).getByLabelText('Game'), 'pandemic')
    expect(within(main).getByText('12 games')).toBeTruthy()
    expect(cards(main)).toHaveLength(12)
  })
})
