// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { MemoryRouter, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import type { Session } from '../lib/types'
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

  /** Every saved field of the session, as JSON, so tests can check exactly what was stored. */
  function SessionDump() {
    const { id } = useParams()
    const { data } = useData()
    const s = data.sessions.find((x) => x.id === id)
    return <pre data-testid="dump">{s ? JSON.stringify(s) : 'missing'}</pre>
  }

  async function readDump() {
    const el = await screen.findByTestId('dump')
    return JSON.parse(el.textContent!) as Session
  }

  const logRoutes = (
    <>
      <Route path="/log" element={<LogGame />} />
      <Route path="/log/:id" element={<LogGame />} />
      <Route path="/session/:id" element={<SessionDump />} />
    </>
  )

  /** Pick Clank! and exactly the given players, and the map unless `map` is ''. */
  async function startClank(names: string[], map = 'day') {
    await userEvent.click(await screen.findByRole('button', { name: /^🎲 ?Clank!$/ }))
    for (const name of ['Alex', 'Sam', 'Jordan', 'Riley', 'Casey']) {
      if (screen.queryByLabelText(`${name} score`)) await userEvent.click(screen.getAllByRole('button', { name: new RegExp(name) })[0])
    }
    for (const name of names) await userEvent.click(screen.getAllByRole('button', { name: new RegExp(name) })[0])
    if (map) await userEvent.selectOptions(screen.getByLabelText('Map'), map)
  }

  const cardOf = (name: string) => screen.getByLabelText(`${name} score`).closest('.card') as HTMLElement
  const outcomeButton = (name: string, label: RegExp) => within(cardOf(name)).getByRole('button', { name: label })

  it('logs Clank! outcomes (Escaped / Rescued / Depths) and Adventuring Party characters', async () => {
    renderAt('/log', logRoutes)
    await startClank(['Alex', 'Sam', 'Jordan'])

    // The three old chips are gone: one outcome picker per player instead.
    expect(within(cardOf('Alex')).queryByRole('button', { name: /Knocked out in the depths/ })).toBeNull()
    expect(within(cardOf('Alex')).queryByRole('button', { name: /Mastery token/ })).toBeNull()

    await userEvent.type(screen.getByLabelText('Alex score'), '80')
    await userEvent.type(screen.getByLabelText('Sam score'), '30')
    await userEvent.type(screen.getByLabelText('Jordan score'), '50')

    await userEvent.click(outcomeButton('Alex', /Depths/))
    const alexScore = screen.getByLabelText('Alex score') as HTMLInputElement
    expect(alexScore.disabled).toBe(true)
    expect(alexScore.value).toBe('0')
    expect(outcomeButton('Alex', /Depths/).getAttribute('aria-pressed')).toBe('true')
    await userEvent.click(outcomeButton('Sam', /Escaped/))

    // Adventuring Party: characters taken by someone else are disabled.
    await userEvent.click(screen.getByRole('button', { name: /Adventuring Party/ }))
    await userEvent.selectOptions(screen.getByLabelText('Alex character'), 'monkeybot_prime')
    const samSelect = screen.getByLabelText('Sam character') as HTMLSelectElement
    const samMonkeybot = within(samSelect).getByRole('option', { name: /Monkeybot Prime/ }) as HTMLOptionElement
    expect(samMonkeybot.disabled).toBe(true)
    expect(samMonkeybot.textContent).toContain('Alex')
    expect((within(samSelect).getByRole('option', { name: /Whiskers/ }) as HTMLOptionElement).disabled).toBe(false)
    await userEvent.selectOptions(samSelect, 'whiskers')
    expect((within(screen.getByLabelText('Jordan character')).getByRole('option', { name: /Whiskers/ }) as HTMLOptionElement).disabled).toBe(true)

    // Jordan has no outcome yet: saving is blocked.
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    expect(await screen.findByText('Pick how Jordan ended the game')).toBeTruthy()
    expect(screen.queryByTestId('dump')).toBeNull()

    await userEvent.click(outcomeButton('Jordan', /Rescued/))
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))

    const saved = await readDump()
    expect(saved.expansions).toEqual(['adventuring_party'])
    expect(saved.game_options).toEqual({ map: 'day' })
    const entry = (pid: string) => saved.players.find((p) => p.player_id === pid)!
    // Alex: depths, score forced to 0.
    expect(entry('p1').score).toBe(0)
    expect(entry('p1').custom_values).toEqual({
      outcome: 'depths',
      escaped: false,
      knocked_out_in_depths: true,
      mastery_token: false,
      ap_character: 'monkeybot_prime',
    })
    // Sam: escaped, so the Mastery token too.
    expect(entry('p2').custom_values).toEqual({
      outcome: 'escaped',
      escaped: true,
      knocked_out_in_depths: false,
      mastery_token: true,
      ap_character: 'whiskers',
    })
    // Jordan: rescued, standard deck (no character stored), keeps points and wins.
    expect(entry('p3').custom_values).toEqual({ outcome: 'rescued', escaped: false, knocked_out_in_depths: false, mastery_token: false })
    expect(entry('p3').score).toBe(50)
    expect(entry('p3').is_winner).toBe(true)
    for (const p of saved.players) expect(p.custom_values.mastery_token).toBe(p.custom_values.escaped)
  })

  it('turning Adventuring Party off clears the characters', async () => {
    renderAt('/log', logRoutes)
    await startClank(['Alex', 'Sam'])
    await userEvent.click(screen.getByRole('button', { name: /Adventuring Party/ }))
    await userEvent.selectOptions(screen.getByLabelText('Alex character'), 'lenara')
    await userEvent.click(screen.getByRole('button', { name: /Adventuring Party/ }))
    expect(screen.queryByLabelText('Alex character')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /Adventuring Party/ }))
    expect((screen.getByLabelText('Alex character') as HTMLSelectElement).value).toBe('')
    await userEvent.click(screen.getByRole('button', { name: /Adventuring Party/ }))

    await userEvent.click(outcomeButton('Alex', /Escaped/))
    await userEvent.click(outcomeButton('Sam', /Rescued/))
    await userEvent.type(screen.getByLabelText('Alex score'), '20')
    await userEvent.type(screen.getByLabelText('Sam score'), '10')
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))

    const saved = await readDump()
    expect(saved.expansions).toEqual([])
    for (const p of saved.players) expect(p.custom_values).not.toHaveProperty('ap_character')
  })

  it('editing an old Clank! session preselects the outcome from the old booleans', async () => {
    function Seed() {
      const { saveSession } = useData()
      const navigate = useNavigate()
      useEffect(() => {
        void Promise.resolve(
          saveSession({ game_id: 'g1', played_at: '2025-06-01', notes: null, coop_won: null }, [
            // Old format: booleans only, no outcome, mastery token not ticked.
            { player_id: 'p1', score: 40, is_winner: true, rank: 1, custom_values: { escaped: true, knocked_out_in_depths: false, mastery_token: false } },
            { player_id: 'p2', score: 0, is_winner: false, rank: 3, custom_values: { escaped: false, knocked_out_in_depths: true, mastery_token: false } },
            { player_id: 'p3', score: 25, is_winner: false, rank: 2, custom_values: { escaped: false, knocked_out_in_depths: false, mastery_token: false } },
          ]),
        ).then((id) => navigate(`/log/${id}`))
      }, [])
      return null
    }
    renderAt(
      '/seed',
      <>
        <Route path="/seed" element={<Seed />} />
        {logRoutes}
      </>,
    )
    // The button shows before the form has loaded the session: wait for the players themselves.
    for (const name of ['Alex', 'Sam', 'Jordan']) await screen.findByLabelText(`${name} score`, {}, { timeout: 5000 })
    expect(outcomeButton('Alex', /Escaped/).getAttribute('aria-pressed')).toBe('true')
    expect(outcomeButton('Sam', /Depths/).getAttribute('aria-pressed')).toBe('true')
    expect(outcomeButton('Jordan', /Rescued/).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByLabelText('Alex character')).toBeNull()
    // Old session without a map: nothing preselected, and saving asks for one.
    expect((screen.getByLabelText('Map') as HTMLSelectElement).value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: /Save changes/ }))
    expect(await screen.findByText('Pick the map', { selector: 'div' })).toBeTruthy()
    await userEvent.selectOptions(screen.getByLabelText('Map'), 'sunken_b')

    fireEvent.click(screen.getByRole('button', { name: /Save changes/ }))
    const saved = await readDump()
    expect(saved.expansions).toEqual([])
    expect(saved.game_options).toEqual({ map: 'sunken_b' })
    const alex = saved.players.find((p) => p.player_id === 'p1')!
    expect(alex.custom_values).toMatchObject({ outcome: 'escaped', escaped: true, mastery_token: true })
    expect(saved.players.find((p) => p.player_id === 'p2')!.custom_values.outcome).toBe('depths')
  })

  it('Clank!: saving is blocked until a map is picked, and the map is saved in game_options', async () => {
    renderAt('/log', logRoutes)
    await startClank(['Alex', 'Sam'], '')
    const map = screen.getByLabelText('Map') as HTMLSelectElement
    // No default map, grouped by box.
    expect(map.value).toBe('')
    expect(within(map).getAllByRole('group').map((g) => g.getAttribute('label'))).toEqual([
      'Base game',
      'Sunken Treasures',
      "The Mummy's Curse",
      'Expeditions: Gold and Silk',
      'Expeditions: Temple of the Ape Lords',
    ])
    await userEvent.type(screen.getByLabelText('Alex score'), '40')
    await userEvent.type(screen.getByLabelText('Sam score'), '30')
    await userEvent.click(outcomeButton('Alex', /Escaped/))
    await userEvent.click(outcomeButton('Sam', /Rescued/))

    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    expect(await screen.findByText('Pick the map', { selector: 'div' })).toBeTruthy()
    expect(screen.queryByTestId('dump')).toBeNull()

    await userEvent.selectOptions(map, 'night')
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    const saved = await readDump()
    expect(saved.game_options).toEqual({ map: 'night' })
  })

  it('switching away from Clank! clears its map', async () => {
    renderAt('/log', logRoutes)
    await startClank(['Alex'], 'jungle')
    await userEvent.click(screen.getByRole('button', { name: /Ticket to Ride$/ }))
    expect(screen.queryByLabelText('Map')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /^🎲 ?Clank!$/ }))
    expect((screen.getByLabelText('Map') as HTMLSelectElement).value).toBe('')
  })

  it('editing a Clank! session preselects the saved map', async () => {
    function Seed() {
      const { saveSession } = useData()
      const navigate = useNavigate()
      useEffect(() => {
        void Promise.resolve(
          saveSession({ game_id: 'g1', played_at: '2025-06-01', notes: null, coop_won: null, game_options: { map: 'mummy_a' } }, [
            { player_id: 'p1', score: 40, is_winner: true, rank: 1, custom_values: { outcome: 'escaped', escaped: true, knocked_out_in_depths: false, mastery_token: true } },
            { player_id: 'p2', score: 20, is_winner: false, rank: 2, custom_values: { outcome: 'rescued', escaped: false, knocked_out_in_depths: false, mastery_token: false } },
          ]),
        ).then((id) => navigate(`/log/${id}`))
      }, [])
      return null
    }
    renderAt(
      '/seed',
      <>
        <Route path="/seed" element={<Seed />} />
        {logRoutes}
      </>,
    )
    await screen.findByLabelText('Alex score', {}, { timeout: 5000 })
    await waitFor(() => expect((screen.getByLabelText('Map') as HTMLSelectElement).value).toBe('mummy_a'))
    fireEvent.click(screen.getByRole('button', { name: /Save changes/ }))
    expect((await readDump()).game_options).toEqual({ map: 'mummy_a' })
  })

  it('Clank! Catacombs has no map picker and saves without a map', async () => {
    renderAt('/log', logRoutes)
    await userEvent.click(await screen.findByRole('button', { name: /Clank! Catacombs$/ }))
    for (const name of ['Alex', 'Sam', 'Jordan', 'Riley', 'Casey']) {
      if (screen.queryByLabelText(`${name} score`)) await userEvent.click(screen.getAllByRole('button', { name: new RegExp(name) })[0])
    }
    for (const name of ['Alex', 'Sam']) await userEvent.click(screen.getAllByRole('button', { name: new RegExp(name) })[0])
    expect(screen.queryByLabelText('Map')).toBeNull()
    await userEvent.type(screen.getByLabelText('Alex score'), '40')
    await userEvent.type(screen.getByLabelText('Sam score'), '30')
    await userEvent.click(outcomeButton('Alex', /Escaped/))
    await userEvent.click(outcomeButton('Sam', /Rescued/))
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    const saved = await readDump()
    expect(saved.game_options).toEqual({})
  })

  /** Pick a game and exactly the given players. `field` names a per-player control that shows for selected players. */
  async function startGame(gameName: RegExp, names: string[], field: (name: string) => string) {
    await userEvent.click(await screen.findByRole('button', { name: gameName }))
    for (const name of ['Alex', 'Sam', 'Jordan', 'Riley', 'Casey']) {
      if (screen.queryByLabelText(field(name))) await userEvent.click(screen.getAllByRole('button', { name: new RegExp(name) })[0])
    }
    for (const name of names) await userEvent.click(screen.getAllByRole('button', { name: new RegExp(name) })[0])
  }

  const soulsField = (name: string) => `${name} souls`
  const fsCard = (name: string) => screen.getByRole('group', { name: soulsField(name) }).closest('.card') as HTMLElement
  async function addSouls(name: string, n: number) {
    for (let i = 0; i < n; i++) await userEvent.click(screen.getByRole('button', { name: `${name} one soul more` }))
  }

  it('logs Four Souls characters and souls, and pre-selects the winner', async () => {
    renderAt('/log', logRoutes)
    await startGame(/Four Souls$/, ['Alex', 'Sam', 'Jordan'], soulsField)
    expect(screen.getByText(/Nobody has 4 souls yet/)).toBeTruthy()

    // Character picker: "lost" finds "The Lost" by a later word.
    const alexChar = screen.getByRole('combobox', { name: 'Alex character' })
    await userEvent.type(alexChar, 'lost')
    const list = screen.getByRole('listbox', { name: 'Alex character suggestions' })
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['The LostGold Box'])
    await userEvent.click(within(list).getByRole('option', { name: /The Lost/ }))
    expect((alexChar as HTMLInputElement).value).toBe('The Lost')
    expect(screen.queryByRole('listbox')).toBeNull()

    // Keyboard: "esau", arrow down, Enter.
    const jordanChar = screen.getByRole('combobox', { name: 'Jordan character' })
    await userEvent.type(jordanChar, 'esau{ArrowDown}{Enter}')
    expect((jordanChar as HTMLInputElement).value).toBe('Jacob & Esau')

    // Free text that isn't a preset is allowed, and trimmed when saved.
    await userEvent.type(screen.getByRole('combobox', { name: 'Sam character' }), '  My Homebrew  {Escape}')

    // Souls: Sam 2, Alex 3: nobody can win yet.
    await addSouls('Sam', 2)
    await addSouls('Alex', 3)
    expect(screen.getByText(/Nobody has 4 souls yet/)).toBeTruthy()
    expect(within(fsCard('Alex')).getByRole('button', { name: /Won\?/ })).toBeTruthy()

    // The 4th soul makes Alex the winner automatically.
    await addSouls('Alex', 1)
    expect(screen.queryByText(/Nobody has 4 souls yet/)).toBeNull()
    expect(within(fsCard('Alex')).getByRole('button', { name: /^Won$/ })).toBeTruthy()
    expect(within(fsCard('Sam')).getByRole('button', { name: /Won\?/ })).toBeTruthy()

    // A tie at the top undoes the automatic pick...
    await addSouls('Sam', 2)
    expect(within(fsCard('Alex')).getByRole('button', { name: /Won\?/ })).toBeTruthy()
    expect(within(fsCard('Sam')).getByRole('button', { name: /Won\?/ })).toBeTruthy()
    // ...and breaking it picks the leader again. Souls stop at 0.
    await userEvent.click(screen.getByRole('button', { name: 'Sam one soul less' }))
    expect(within(fsCard('Alex')).getByRole('button', { name: /^Won$/ })).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Jordan one soul less' }) as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    const saved = await readDump()
    const entry = (pid: string) => saved.players.find((p) => p.player_id === pid)!
    expect(entry('p1').custom_values).toEqual({ character: 'The Lost', souls: 4 })
    expect(entry('p1').is_winner).toBe(true)
    expect(entry('p2').custom_values).toEqual({ character: 'My Homebrew', souls: 3 })
    expect(entry('p2').is_winner).toBe(false)
    // Jordan's souls were never touched: only the character is stored.
    expect(entry('p3').custom_values).toEqual({ character: 'Jacob & Esau' })
    expect(saved.players.filter((p) => p.is_winner)).toHaveLength(1)
    for (const p of saved.players) expect(p.score).toBeNull()
  })

  it('editing a Four Souls session restores characters and souls', async () => {
    function Seed() {
      const { saveSession } = useData()
      const navigate = useNavigate()
      useEffect(() => {
        void Promise.resolve(
          saveSession({ game_id: 'g4', played_at: '2025-06-01', notes: null, coop_won: null }, [
            { player_id: 'p1', score: null, is_winner: false, rank: 2, custom_values: { character: 'Isaac', souls: 3 } },
            { player_id: 'p2', score: null, is_winner: true, rank: 1, custom_values: { character: 'Blue Baby', souls: 4 } },
            // An old entry: nothing stored.
            { player_id: 'p3', score: null, is_winner: false, rank: 2, custom_values: {} },
          ]),
        ).then((id) => navigate(`/log/${id}`))
      }, [])
      return null
    }
    renderAt(
      '/seed',
      <>
        <Route path="/seed" element={<Seed />} />
        {logRoutes}
      </>,
    )
    for (const name of ['Alex', 'Sam', 'Jordan']) await screen.findByRole('group', { name: soulsField(name) }, { timeout: 5000 })
    expect((screen.getByRole('combobox', { name: 'Alex character' }) as HTMLInputElement).value).toBe('Isaac')
    expect((screen.getByRole('combobox', { name: 'Sam character' }) as HTMLInputElement).value).toBe('Blue Baby')
    expect((screen.getByRole('combobox', { name: 'Jordan character' }) as HTMLInputElement).value).toBe('')
    expect(screen.getByLabelText('Alex souls count').textContent).toBe('3')
    expect(screen.getByLabelText('Sam souls count').textContent).toBe('4')
    expect(screen.getByLabelText('Jordan souls count').textContent).toBe('0')
    expect(within(fsCard('Sam')).getByRole('button', { name: /^Won$/ })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Save changes/ }))
    const saved = await readDump()
    expect(saved.players.find((p) => p.player_id === 'p1')!.custom_values).toEqual({ character: 'Isaac', souls: 3 })
    expect(saved.players.find((p) => p.player_id === 'p2')!.custom_values).toEqual({ character: 'Blue Baby', souls: 4 })
    expect(saved.players.find((p) => p.player_id === 'p3')!.custom_values).toEqual({})
    expect(saved.players.find((p) => p.player_id === 'p2')!.is_winner).toBe(true)
  })

  const scoreField = (name: string) => `${name} score`
  const catanCard = (name: string) => screen.getByLabelText(scoreField(name)).closest('.card') as HTMLElement

  it('logs a base Catan game: VP scores and one winner', async () => {
    renderAt('/log', logRoutes)
    await startGame(/Catan$/, ['Alex', 'Sam', 'Jordan'], scoreField)
    expect(screen.getByText('First to 10 VP wins')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Cities & Knights/ }).getAttribute('aria-pressed')).toBe('false')

    await userEvent.type(screen.getByLabelText('Alex score'), '7')
    await userEvent.type(screen.getByLabelText('Sam score'), '10')
    // Only whole numbers can be typed.
    await userEvent.type(screen.getByLabelText('Jordan score'), '8.5')
    expect((screen.getByLabelText('Jordan score') as HTMLInputElement).value).toBe('85')
    await userEvent.clear(screen.getByLabelText('Jordan score'))
    await userEvent.type(screen.getByLabelText('Jordan score'), '8')
    expect(screen.queryByText(/Nobody reached/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    const saved = await readDump()
    expect(saved.expansions).toEqual([])
    const entry = (pid: string) => saved.players.find((p) => p.player_id === pid)!
    expect([entry('p1').score, entry('p2').score, entry('p3').score]).toEqual([7, 10, 8])
    expect(saved.players.filter((p) => p.is_winner).map((p) => p.player_id)).toEqual(['p2'])
    expect([entry('p2').rank, entry('p3').rank, entry('p1').rank]).toEqual([1, 2, 3])
  })

  it('logs a Cities & Knights game: 13 VP target, a tie needs a single winner', async () => {
    renderAt('/log', logRoutes)
    await startGame(/Catan$/, ['Alex', 'Sam', 'Jordan'], scoreField)
    await userEvent.click(screen.getByRole('button', { name: /Cities & Knights/ }))
    expect(screen.getByText('First to 13 VP wins')).toBeTruthy()

    await userEvent.type(screen.getByLabelText('Alex score'), '12')
    await userEvent.type(screen.getByLabelText('Sam score'), '12')
    await userEvent.type(screen.getByLabelText('Jordan score'), '5')
    expect(screen.getByText('Nobody reached 13 VP')).toBeTruthy()
    expect(screen.getByText(/Tied for first/)).toBeTruthy()

    // A tie for first can't be saved as is.
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    expect(await screen.findByText(/Only one player can win in Catan/, { selector: 'div' })).toBeTruthy()
    expect(screen.queryByTestId('dump')).toBeNull()

    // Settle it with "Adjust results": both start as winners, keep only Alex.
    await userEvent.click(screen.getByRole('button', { name: /Adjust results/ }))
    await userEvent.click(within(catanCard('Sam')).getByRole('button', { name: /Winner/ }))
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))

    const saved = await readDump()
    expect(saved.expansions).toEqual(['cities_knights'])
    const entry = (pid: string) => saved.players.find((p) => p.player_id === pid)!
    expect([entry('p1').score, entry('p2').score, entry('p3').score]).toEqual([12, 12, 5])
    expect(saved.players.filter((p) => p.is_winner).map((p) => p.player_id)).toEqual(['p1'])
    expect(entry('p1').rank).toBe(1)
    expect(entry('p2').rank).toBe(2)
  })

  // ------------------------------------------------------------------- Root
  const factionField = (name: string) => `${name} faction`
  const pickFaction = (name: string, faction: string) => userEvent.selectOptions(screen.getByLabelText(factionField(name)), faction)
  const pickVagabond = (name: string, id: string) => userEvent.selectOptions(screen.getByLabelText(`${name} Vagabond`), id)
  const option = (field: string, value: string) =>
    within(screen.getByLabelText(field)).getAllByRole('option').find((o) => (o as HTMLOptionElement).value === value) as HTMLOptionElement
  const errorShown = (text: string | RegExp) => screen.findByText(text, { selector: 'div' })

  it('logs a Root game won by 30 VP: map, factions, Vagabond, VP, one winner', async () => {
    renderAt('/log', logRoutes)
    await startGame(/Root$/, ['Alex', 'Sam', 'Jordan'], factionField)
    expect((screen.getByLabelText('Map') as HTMLSelectElement).value).toBe('fall')
    await userEvent.selectOptions(screen.getByLabelText('Map'), 'winter')
    expect(screen.getByRole('button', { name: /30 VP/ }).getAttribute('aria-pressed')).toBe('true')

    await pickFaction('Alex', 'marquise')
    // A faction another player took is disabled, with their name.
    expect(option(factionField('Sam'), 'marquise').disabled).toBe(true)
    expect(option(factionField('Sam'), 'marquise').textContent).toContain('(Alex)')
    await pickFaction('Sam', 'eyrie')
    await userEvent.type(screen.getByLabelText('Alex score'), '31')
    await userEvent.type(screen.getByLabelText('Sam score'), '24')
    await userEvent.type(screen.getByLabelText('Jordan score'), '18')

    // Blocked: Jordan has no faction, then no Vagabond character.
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    expect(await errorShown('Pick a faction for Jordan.')).toBeTruthy()
    await pickFaction('Jordan', 'vagabond')
    expect(option(factionField('Sam'), 'vagabond').disabled).toBe(false) // a second Vagabond is allowed
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    expect(await errorShown('Pick a Vagabond character for Jordan.')).toBeTruthy()
    await pickVagabond('Jordan', 'ranger')

    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    const saved = await readDump()
    const entry = (pid: string) => saved.players.find((p) => p.player_id === pid)!
    expect(saved.game_options).toEqual({ map: 'winter', end: 'points' })
    expect(entry('p1').custom_values).toEqual({ root_faction: 'marquise' })
    expect(entry('p2').custom_values).toEqual({ root_faction: 'eyrie' })
    expect(entry('p3').custom_values).toEqual({ root_faction: 'vagabond', root_vagabond: 'ranger' })
    expect(saved.players.filter((p) => p.is_winner).map((p) => p.player_id)).toEqual(['p1'])
    expect([entry('p1').rank, entry('p2').rank, entry('p3').rank]).toEqual([1, 2, 3])
    expect([entry('p1').score, entry('p2').score, entry('p3').score]).toEqual([31, 24, 18])
  })

  it('Root 30 VP: a tie for first needs one winner, a winner under 30 VP only warns', async () => {
    renderAt('/log', logRoutes)
    await startGame(/Root$/, ['Alex', 'Sam'], factionField)
    await pickFaction('Alex', 'lizards')
    await pickFaction('Sam', 'duchy')
    await userEvent.type(screen.getByLabelText('Alex score'), '29')
    await userEvent.type(screen.getByLabelText('Sam score'), '29')
    expect(screen.getByText(/Tied for first/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    expect(await errorShown(/Only one player can win by points/)).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: /Adjust results/ }))
    const card = (name: string) => screen.getByLabelText(`${name} score`).closest('.card') as HTMLElement
    await userEvent.click(within(card('Alex')).getByRole('button', { name: /Winner/ }))
    expect(screen.getByText('The winner has under 30 VP.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    const saved = await readDump()
    expect(saved.players.filter((p) => p.is_winner).map((p) => p.player_id)).toEqual(['p2'])
    expect(saved.players.find((p) => p.player_id === 'p1')!.rank).toBe(2)
  })

  it('logs a Root game won by Dominance: one picked winner, never a Vagabond', async () => {
    renderAt('/log', logRoutes)
    await startGame(/Root$/, ['Alex', 'Sam', 'Jordan'], factionField)
    await pickFaction('Alex', 'eyrie')
    await pickFaction('Sam', 'marquise')
    await pickFaction('Jordan', 'vagabond')
    await pickVagabond('Jordan', 'tinker')
    await userEvent.type(screen.getByLabelText('Alex score'), '8')
    await userEvent.type(screen.getByLabelText('Sam score'), '28')
    await userEvent.type(screen.getByLabelText('Jordan score'), '20')
    await userEvent.click(screen.getByRole('button', { name: /Dominance/ }))
    // No "Adjust results" here: the winner is picked below.
    expect(screen.queryByRole('button', { name: /Adjust results/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    expect(await errorShown('Pick who won by Dominance.')).toBeTruthy()
    const group = screen.getByRole('group', { name: 'Dominance winner' })
    expect(within(group).queryByRole('button', { name: /Jordan/ })).toBeNull()
    await userEvent.click(within(group).getByRole('button', { name: /Alex/ }))
    expect(screen.getByText(/at least 10 VP/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    const saved = await readDump()
    const entry = (pid: string) => saved.players.find((p) => p.player_id === pid)!
    expect(saved.game_options).toEqual({ map: 'fall', end: 'dominance' })
    expect(saved.players.filter((p) => p.is_winner).map((p) => p.player_id)).toEqual(['p1'])
    expect([entry('p1').rank, entry('p2').rank, entry('p3').rank]).toEqual([1, 2, 3])
    expect(entry('p3').custom_values).toEqual({ root_faction: 'vagabond', root_vagabond: 'tinker' })
  })

  it('logs a Root Coalition: the winner and the Vagabond partner both win, at rank 1', async () => {
    renderAt('/log', logRoutes)
    await startGame(/Root$/, ['Alex', 'Sam', 'Jordan', 'Riley'], factionField)
    await userEvent.selectOptions(screen.getByLabelText('Map'), 'gorge')
    await pickFaction('Alex', 'alliance')
    await pickFaction('Sam', 'vagabond')
    await pickVagabond('Sam', 'thief')
    await pickFaction('Riley', 'vagabond')
    // Two Vagabonds already: nobody else can take it, and the Thief is taken.
    expect(option(factionField('Jordan'), 'vagabond').disabled).toBe(true)
    expect(option(factionField('Jordan'), 'vagabond').textContent).toContain('(Sam & Riley)')
    expect(option('Riley Vagabond', 'thief').disabled).toBe(true)
    await pickVagabond('Riley', 'ranger')
    await pickFaction('Jordan', 'eyrie')
    for (const [name, vp] of [['Alex', '18'], ['Sam', '15'], ['Jordan', '25'], ['Riley', '10']])
      await userEvent.type(screen.getByLabelText(`${name} score`), vp)

    await userEvent.click(screen.getByRole('button', { name: /Coalition/ }))
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    expect(await errorShown('Pick the winning player of the Coalition.')).toBeTruthy()
    const winnerGroup = screen.getByRole('group', { name: 'Coalition winner' })
    expect(within(winnerGroup).queryByRole('button', { name: /Sam/ })).toBeNull()
    await userEvent.click(within(winnerGroup).getByRole('button', { name: /Alex/ }))
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    expect(await errorShown('Pick the Vagabond in the Coalition.')).toBeTruthy()
    const partnerGroup = screen.getByRole('group', { name: 'Vagabond partner' })
    expect(within(partnerGroup).queryByRole('button', { name: /Jordan/ })).toBeNull()
    await userEvent.click(within(partnerGroup).getByRole('button', { name: /Sam/ }))

    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    const saved = await readDump()
    const entry = (pid: string) => saved.players.find((p) => p.player_id === pid)!
    expect(saved.game_options).toEqual({ map: 'gorge', end: 'coalition' })
    expect(saved.players.filter((p) => p.is_winner).map((p) => p.player_id).sort()).toEqual(['p1', 'p2'])
    expect([entry('p1').rank, entry('p2').rank, entry('p3').rank, entry('p4').rank]).toEqual([1, 1, 3, 4])
    expect(entry('p2').custom_values).toEqual({ root_faction: 'vagabond', root_vagabond: 'thief' })
    expect(entry('p4').custom_values).toEqual({ root_faction: 'vagabond', root_vagabond: 'ranger' })
    expect(entry('p3').custom_values).toEqual({ root_faction: 'eyrie' })
  })

  it('editing a Root Coalition restores map, ending, factions, Vagabonds and winners', async () => {
    function Seed() {
      const { saveSession } = useData()
      const navigate = useNavigate()
      useEffect(() => {
        void Promise.resolve(
          saveSession({ game_id: 'g7', played_at: '2025-06-01', notes: null, coop_won: null, game_options: { map: 'marsh', end: 'coalition' } }, [
            { player_id: 'p1', score: 20, is_winner: true, rank: 1, custom_values: { root_faction: 'corvids' } },
            { player_id: 'p2', score: 14, is_winner: true, rank: 1, custom_values: { root_faction: 'vagabond', root_vagabond: 'cheat' } },
            { player_id: 'p3', score: 26, is_winner: false, rank: 3, custom_values: { root_faction: 'keepers' } },
          ]),
        ).then((id) => navigate(`/log/${id}`))
      }, [])
      return null
    }
    renderAt(
      '/seed',
      <>
        <Route path="/seed" element={<Seed />} />
        {logRoutes}
      </>,
    )
    for (const name of ['Alex', 'Sam', 'Jordan']) await screen.findByLabelText(factionField(name), undefined, { timeout: 5000 })
    expect((screen.getByLabelText('Map') as HTMLSelectElement).value).toBe('marsh')
    expect(screen.getByRole('button', { name: /Coalition/ }).getAttribute('aria-pressed')).toBe('true')
    expect((screen.getByLabelText(factionField('Alex')) as HTMLSelectElement).value).toBe('corvids')
    expect((screen.getByLabelText('Sam Vagabond') as HTMLSelectElement).value).toBe('cheat')
    expect(within(screen.getByRole('group', { name: 'Coalition winner' })).getByRole('button', { name: /Alex/ }).getAttribute('aria-pressed')).toBe('true')
    expect(within(screen.getByRole('group', { name: 'Vagabond partner' })).getByRole('button', { name: /Sam/ }).getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: /Save changes/ }))
    const saved = await readDump()
    expect(saved.game_options).toEqual({ map: 'marsh', end: 'coalition' })
    expect(saved.players.filter((p) => p.is_winner).map((p) => p.player_id).sort()).toEqual(['p1', 'p2'])
    expect(saved.players.find((p) => p.player_id === 'p3')!.rank).toBe(3)
  })

  it('switching away from Root clears its map, ending and factions', async () => {
    renderAt('/log', logRoutes)
    await startGame(/Root$/, ['Alex', 'Sam'], factionField)
    await userEvent.selectOptions(screen.getByLabelText('Map'), 'lake')
    await pickFaction('Alex', 'eyrie')
    await userEvent.click(screen.getByRole('button', { name: /Dominance/ }))
    await userEvent.click(screen.getByRole('button', { name: /Ticket to Ride$/ }))
    expect(screen.queryByLabelText('Map')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /Root$/ }))
    expect((screen.getByLabelText('Map') as HTMLSelectElement).value).toBe('fall')
    // Picking Root again preselects last game's players: none of them has a faction yet.
    const pickers = screen.getAllByLabelText(/ faction$/) as HTMLSelectElement[]
    expect(pickers.length).toBeGreaterThan(0)
    expect(pickers.every((s) => s.value === '')).toBe(true)
    expect(screen.getByRole('button', { name: /30 VP/ }).getAttribute('aria-pressed')).toBe('true')
  })

  it('a non-Root game saves empty game options', async () => {
    renderAt('/log', logRoutes)
    await startGame(/Ticket to Ride$/, ['Alex', 'Sam'], scoreField)
    await userEvent.type(screen.getByLabelText('Alex score'), '80')
    await userEvent.type(screen.getByLabelText('Sam score'), '60')
    fireEvent.click(screen.getByRole('button', { name: /Save game/ }))
    const saved = await readDump()
    expect(saved.game_options).toEqual({})
    expect(saved.players.every((p) => !('root_faction' in p.custom_values))).toBe(true)
  })

  it('switching away from Catan clears Cities & Knights', async () => {
    renderAt('/log', logRoutes)
    await startGame(/Catan$/, ['Alex'], scoreField)
    await userEvent.click(screen.getByRole('button', { name: /Cities & Knights/ }))
    await userEvent.click(screen.getByRole('button', { name: /Ticket to Ride$/ }))
    await userEvent.click(screen.getByRole('button', { name: /Catan$/ }))
    expect(screen.getByRole('button', { name: /Cities & Knights/ }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText('First to 10 VP wins')).toBeTruthy()
  })
})
