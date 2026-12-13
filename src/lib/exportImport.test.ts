import { describe, expect, it } from 'vitest'
import { parseImport, previewImport, sessionsToCsv, toExportPayload } from './exportImport'
import { appData, day, game, player, session } from './testUtils'
import { payloadToAppData } from '../state/DataContext'

const g = game('g1', 'high_wins')
const data = appData([player('a'), player('b')], [g], [session(g, day(0), { a: 10, b: 5 })])
data.sessions[0].notes = 'Close, "really" close'

describe('export / import', () => {
  it('round-trips through JSON', () => {
    const json = JSON.stringify(toExportPayload(data))
    const parsed = parseImport(json)
    expect(parsed.players).toHaveLength(2)
    expect(parsed.sessions).toHaveLength(1)
    expect(parsed.session_players).toHaveLength(2)
  })

  it('still imports older files whose players have an emoji', () => {
    const p = toExportPayload(data)
    const withEmoji = { ...p, players: p.players.map((pl) => ({ ...pl, emoji: '🦊' })) }
    const parsed = parseImport(JSON.stringify(withEmoji))
    expect(parsed.players).toHaveLength(2)
    expect(parsed.players[0].name).toBe('A')
  })

  it('imports files whose players have no emoji at all', () => {
    const parsed = parseImport(JSON.stringify(toExportPayload(data)))
    expect(parsed.players.every((pl) => !('emoji' in pl))).toBe(true)
  })

  it('round-trips expansions and Adventuring Party characters', () => {
    const clank = { ...game('clank', 'high_wins'), name: 'Clank!' }
    const s = session(clank, day(1), { a: 30, b: 20 }, {
      expansions: ['adventuring_party'],
      custom: { a: { outcome: 'escaped', escaped: true, knocked_out_in_depths: false, mastery_token: true, ap_character: 'whiskers' } },
    })
    const d = appData([player('a'), player('b')], [clank], [s])
    const parsed = parseImport(JSON.stringify(toExportPayload(d)))
    expect(parsed.sessions[0].expansions).toEqual(['adventuring_party'])
    expect(parsed.session_players.find((sp) => sp.player_id === 'a')!.custom_values).toMatchObject({ outcome: 'escaped', ap_character: 'whiskers' })
    expect(payloadToAppData(parsed).sessions[0].expansions).toEqual(['adventuring_party'])
    expect(sessionsToCsv(d)).toContain(',adventuring_party')
  })

  it('imports old exports without expansions as []', () => {
    const p = toExportPayload(data)
    const old = { ...p, sessions: p.sessions.map(({ expansions: _e, ...s }) => s) }
    const parsed = parseImport(JSON.stringify(old))
    expect(parsed.sessions[0].expansions).toEqual([])
    const junk = { ...p, sessions: p.sessions.map((s) => ({ ...s, expansions: 'nope' })) }
    expect(parseImport(JSON.stringify(junk)).sessions[0].expansions).toEqual([])
    expect(payloadToAppData({ ...parsed, sessions: old.sessions as typeof parsed.sessions }).sessions[0].expansions).toEqual([])
  })

  it('round-trips Root game options, factions and Vagabonds', () => {
    const root = { ...game('root', 'high_wins'), name: 'Root' }
    const s = session(root, day(2), { a: 18, b: 22 }, {
      gameOptions: { map: 'lake', end: 'coalition' },
      custom: { a: { root_faction: 'vagabond', root_vagabond: 'thief' }, b: { root_faction: 'eyrie' } },
    })
    const d = appData([player('a'), player('b')], [root], [s])
    const parsed = parseImport(JSON.stringify(toExportPayload(d)))
    expect(parsed.sessions[0].game_options).toEqual({ map: 'lake', end: 'coalition' })
    expect(parsed.session_players.find((sp) => sp.player_id === 'a')!.custom_values).toEqual({ root_faction: 'vagabond', root_vagabond: 'thief' })
    expect(payloadToAppData(parsed).sessions[0].game_options).toEqual({ map: 'lake', end: 'coalition' })
    expect(sessionsToCsv(d)).toContain('""map"":""lake""')
  })

  it('imports old exports without game options as {}', () => {
    const p = toExportPayload(data)
    const old = { ...p, sessions: p.sessions.map(({ game_options: _o, ...s }) => s) }
    const parsed = parseImport(JSON.stringify(old))
    expect(parsed.sessions[0].game_options).toEqual({})
    for (const junk of [null, 'nope', [1, 2], 3]) {
      const bad = { ...p, sessions: p.sessions.map((s) => ({ ...s, game_options: junk })) }
      expect(parseImport(JSON.stringify(bad)).sessions[0].game_options).toEqual({})
    }
    expect(payloadToAppData({ ...parsed, sessions: old.sessions as typeof parsed.sessions }).sessions[0].game_options).toEqual({})
  })

  it('rejects files that are not Bragboard exports', () => {
    expect(() => parseImport('not json')).toThrow(/valid JSON/)
    expect(() => parseImport('{"foo":1}')).toThrow(/not a Bragboard/)
  })

  it('rejects scores pointing at unknown players', () => {
    const p = toExportPayload(data)
    p.session_players[0].player_id = 'ghost'
    expect(() => parseImport(JSON.stringify(p))).toThrow(/player/)
  })

  it('previews new vs updated rows', () => {
    const p = toExportPayload(data)
    p.players.push(player('c'))
    const preview = previewImport(data, p)
    expect(preview[0]).toEqual({ table: 'Players', total: 3, added: 1, updated: 2 })
    expect(preview[2]).toMatchObject({ table: 'Sessions', added: 0, updated: 1 })
  })

  it('writes CSV with one row per player and escapes quotes', () => {
    const csv = sessionsToCsv(data).split('\r\n')
    expect(csv).toHaveLength(3)
    expect(csv[1]).toContain('"Close, ""really"" close"')
    expect(csv[1]).toContain(',A,10,1,yes,')
  })
})
