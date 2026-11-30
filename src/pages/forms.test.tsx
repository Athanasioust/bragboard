// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom'
import { DataProvider, useData } from '../state/DataContext'
import Players from './Players'
import Games from './Games'
import LogGame from './LogGame'

// Run against the in-memory demo data layer, never a real backend.
vi.mock('../lib/supabase', () => ({ supabase: null, isConfigured: false }))
vi.mock('../components/confetti', () => ({ celebrate: () => {} }))

afterEach(() => {
  cleanup()
  localStorage.clear()
})

function renderAt(path: string, routes: React.ReactNode) {
  return render(
    <DataProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>{routes}</Routes>
      </MemoryRouter>
    </DataProvider>,
  )
}

/** Put text in a field the way a mobile keyboard can: the DOM changes, but React gets no change event. */
function setFieldWithoutReactEvent(el: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
}

async function openNewPlayerForm() {
  renderAt('/players', <Route path="/players" element={<Players />} />)
  await userEvent.click(screen.getByRole('button', { name: /add/i }))
  return screen.getByRole('dialog', { name: 'New player' })
}

describe('Add player form', () => {
  it('saves a typed name', async () => {
    const dialog = await openNewPlayerForm()
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Zoë')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Zoë')).toBeTruthy()
    expect(screen.queryByText('Give them a name.')).toBeNull()
  })

  it('saves a pasted name', async () => {
    const dialog = await openNewPlayerForm()
    const input = within(dialog).getByLabelText('Name')
    await userEvent.click(input)
    await userEvent.paste('Pasted Pete')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Pasted Pete')).toBeTruthy()
  })

  it('saves when the keyboard filled the field without a change event', async () => {
    const dialog = await openNewPlayerForm()
    setFieldWithoutReactEvent(within(dialog).getByLabelText('Name') as HTMLInputElement, 'Imeko')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Imeko')).toBeTruthy()
  })

  it('submits with the keyboard Enter / Done key', async () => {
    const dialog = await openNewPlayerForm()
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Enter Ed{Enter}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Enter Ed')).toBeTruthy()
  })

  it('rejects an empty name, then clears the error as soon as you type', async () => {
    const dialog = await openNewPlayerForm()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(within(dialog).getByText('Give them a name.')).toBeTruthy()

    await userEvent.type(within(dialog).getByLabelText('Name'), 'Late')
    expect(within(dialog).queryByText('Give them a name.')).toBeNull()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Late')).toBeTruthy()
  })

  it('trims whitespace around the name before saving', async () => {
    const dialog = await openNewPlayerForm()
    await userEvent.type(within(dialog).getByLabelText('Name'), '   Stelios   ')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Stelios')).toBeTruthy()
  })

  it('has only a name field and colors (no emoji picker), with a letter avatar', async () => {
    const dialog = await openNewPlayerForm()
    expect(within(dialog).getAllByRole('textbox')).toHaveLength(1)
    expect(within(dialog).queryByText(/emoji/i)).toBeNull()
    expect(within(dialog).getAllByRole('button', { name: /^Color #/ }).length).toBeGreaterThan(0)
    await userEvent.type(within(dialog).getByLabelText('Name'), 'stelios')
    expect(dialog.textContent).toContain('S')
  })

  it('shows players with the first letter of their name, not an emoji', async () => {
    await openNewPlayerForm()
    await userEvent.type(screen.getByLabelText('Name'), 'zoë')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const card = screen.getByText('zoë').closest('.card') as HTMLElement
    expect(card.textContent?.startsWith('Z')).toBe(true)
  })

  it('rejects a name that is only spaces', async () => {
    const dialog = await openNewPlayerForm()
    await userEvent.type(within(dialog).getByLabelText('Name'), '   ')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(within(dialog).getByText('Give them a name.')).toBeTruthy()
  })
})

describe('Add game form', () => {
  it('saves when the keyboard filled the name without a change event', async () => {
    renderAt('/games', <Route path="/games" element={<Games />} />)
    await userEvent.click(screen.getByRole('button', { name: /add/i }))
    const dialog = screen.getByRole('dialog', { name: 'New game' })
    setFieldWithoutReactEvent(within(dialog).getAllByRole('textbox')[0] as HTMLInputElement, 'Azul')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Azul')).toBeTruthy()
  })
})

describe('Log a game', () => {
  function SavedSession() {
    const { id } = useParams()
    const { data } = useData()
    const s = data.sessions.find((x) => x.id === id)
    if (!s) return <div>missing</div>
    return (
      <ul>
        {s.players.map((p) => (
          <li key={p.player_id}>{`${p.player_id}:${p.score}:${p.is_winner ? 'win' : 'loss'}`}</li>
        ))}
        <li>{`notes:${s.notes}`}</li>
      </ul>
    )
  }

  it('saves the scores the fields show, even if the keyboard skipped a change event', async () => {
    renderAt(
      '/log',
      <>
        <Route path="/log" element={<LogGame />} />
        <Route path="/session/:id" element={<SavedSession />} />
      </>,
    )
    await userEvent.click(await screen.findByRole('button', { name: /Ticket to Ride/ }))
    // Make the player selection deterministic: clear it, then pick Alex and Sam.
    for (const name of ['Alex', 'Sam', 'Jordan', 'Riley', 'Casey']) {
      if (screen.queryByLabelText(`${name} score`)) await userEvent.click(screen.getAllByRole('button', { name: new RegExp(name) })[0])
    }
    expect(screen.queryByLabelText(/score$/)).toBeNull()
    await userEvent.click(screen.getAllByRole('button', { name: /Alex/ })[0])
    await userEvent.click(screen.getAllByRole('button', { name: /Sam/ })[0])

    await userEvent.type(screen.getByLabelText('Alex score'), '80')
    // Sam's score lands in the field without React hearing about it.
    setFieldWithoutReactEvent(screen.getByLabelText('Sam score') as HTMLInputElement, '95')
    const notes = screen.getByLabelText('Notes (optional)') as HTMLTextAreaElement
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(notes, 'close one')

    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))

    expect(await screen.findByText('p2:95:win')).toBeTruthy() // Sam
    expect(screen.getByText('p1:80:loss')).toBeTruthy() // Alex
    expect(screen.getByText('notes:close one')).toBeTruthy()
  })

  it('scores 0 for a Clank! player knocked out in the depths', async () => {
    renderAt(
      '/log',
      <>
        <Route path="/log" element={<LogGame />} />
        <Route path="/session/:id" element={<SavedSession />} />
      </>,
    )
    await userEvent.click(await screen.findByRole('button', { name: /^🎲 ?Clank!$/ }))
    for (const name of ['Alex', 'Sam', 'Jordan', 'Riley', 'Casey']) {
      if (screen.queryByLabelText(`${name} score`)) await userEvent.click(screen.getAllByRole('button', { name: new RegExp(name) })[0])
    }
    await userEvent.click(screen.getAllByRole('button', { name: /Alex/ })[0])
    await userEvent.click(screen.getAllByRole('button', { name: /Sam/ })[0])

    const alexScore = screen.getByLabelText('Alex score') as HTMLInputElement
    await userEvent.type(alexScore, '80')
    await userEvent.type(screen.getByLabelText('Sam score'), '30')
    const alexCard = alexScore.closest('.card') as HTMLElement
    await userEvent.click(within(alexCard).getByRole('button', { name: /Knocked out in the depths/ }))

    expect(alexScore.disabled).toBe(true)
    expect(alexScore.value).toBe('0')
    expect(within(alexCard).queryByText(/Artifact/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))

    expect(await screen.findByText('p2:30:win')).toBeTruthy() // Sam
    expect(screen.getByText('p1:0:loss')).toBeTruthy() // Alex
  })
})
