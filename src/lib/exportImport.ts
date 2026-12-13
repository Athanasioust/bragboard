import type { AppData, Game, Player, Session, SessionPlayer } from './types'
import type { ExportPayload } from '../state/DataContext'

/** A deep copy of all data in the export format (safe to modify). */
export function toExportPayload(data: AppData): ExportPayload {
  return structuredClone({
    app: 'bragboard',
    version: 1,
    exported_at: new Date().toISOString(),
    players: data.players,
    games: data.games,
    sessions: data.sessions.map(({ players: _players, ...s }) => s),
    session_players: data.sessions.flatMap((s) => s.players),
  })
}

function csvCell(v: unknown) {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** One row per player per session. */
export function sessionsToCsv(data: AppData) {
  const players = new Map(data.players.map((p) => [p.id, p]))
  const games = new Map(data.games.map((g) => [g.id, g]))
  const header = ['session_id', 'date', 'game', 'scoring_type', 'player', 'score', 'rank', 'winner', 'coop_won', 'notes', 'custom_values', 'expansions', 'game_options']
  const rows = [header.join(',')]
  for (const s of data.sessions) {
    const g = games.get(s.game_id)
    for (const sp of [...s.players].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))) {
      rows.push(
        [
          s.id,
          s.played_at,
          g?.name,
          g?.scoring_type,
          players.get(sp.player_id)?.name,
          sp.score,
          sp.rank,
          sp.is_winner ? 'yes' : 'no',
          s.coop_won === null ? '' : s.coop_won ? 'yes' : 'no',
          s.notes,
          Object.keys(sp.custom_values ?? {}).length ? sp.custom_values : '',
          (s.expansions ?? []).join(';'),
          s.game_options && Object.keys(s.game_options).length ? s.game_options : '',
        ]
          .map(csvCell)
          .join(','),
      )
    }
  }
  return rows.join('\r\n')
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0

/** Parse and validate an exported JSON file. Throws a readable error if it's wrong. */
export function parseImport(text: string): ExportPayload {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('This file is not valid JSON.')
  }
  if (!isObj(raw) || raw.app !== 'bragboard') throw new Error('This is not a Bragboard export.')
  for (const key of ['players', 'games', 'sessions', 'session_players']) {
    if (!Array.isArray(raw[key])) throw new Error(`Missing "${key}" list.`)
  }
  const players = raw.players as Player[]
  const games = raw.games as Game[]
  const sessions = raw.sessions as Omit<Session, 'players'>[]
  const sps = raw.session_players as SessionPlayer[]

  players.forEach((p, i) => {
    if (!isObj(p) || !isStr(p.id) || !isStr(p.name)) throw new Error(`Player #${i + 1} is missing an id or name.`)
  })
  games.forEach((g, i) => {
    if (!isObj(g) || !isStr(g.id) || !isStr(g.name)) throw new Error(`Game #${i + 1} is missing an id or name.`)
    if (!['high_wins', 'low_wins', 'win_loss', 'coop'].includes(g.scoring_type)) throw new Error(`Game "${g.name}" has an unknown scoring type.`)
  })
  const playerIds = new Set(players.map((p) => p.id))
  const gameIds = new Set(games.map((g) => g.id))
  const sessionIds = new Set<string>()
  sessions.forEach((s, i) => {
    if (!isObj(s) || !isStr(s.id) || !isStr(s.played_at)) throw new Error(`Session #${i + 1} is missing an id or date.`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.played_at)) throw new Error(`Session #${i + 1} has a bad date: ${s.played_at}`)
    if (!gameIds.has(s.game_id)) throw new Error(`Session on ${s.played_at} refers to a game that isn't in the file.`)
    sessionIds.add(s.id)
  })
  sps.forEach((sp, i) => {
    if (!isObj(sp) || !sessionIds.has(sp.session_id)) throw new Error(`Score #${i + 1} refers to a session that isn't in the file.`)
    if (!playerIds.has(sp.player_id)) throw new Error(`Score #${i + 1} refers to a player that isn't in the file.`)
  })

  return {
    app: 'bragboard',
    version: 1,
    exported_at: String(raw.exported_at ?? ''),
    players: players.map((p) => ({ ...p, archived: !!p.archived })),
    games: games.map((g) => ({ ...g, custom_fields: Array.isArray(g.custom_fields) ? g.custom_fields : [] })),
    // Exports from before expansions / game options existed have none: import them as [] / {}.
    sessions: sessions.map((s) => ({
      ...s,
      expansions: Array.isArray(s.expansions) ? s.expansions.filter(isStr) : [],
      game_options: isObj(s.game_options) ? s.game_options : {},
    })),
    session_players: sps.map((sp) => ({ ...sp, is_winner: !!sp.is_winner, custom_values: sp.custom_values ?? {} })),
  }
}

export interface ImportPreview {
  table: string
  total: number
  added: number
  updated: number
}

/** How many rows of each table are new vs already present (matched by id). */
export function previewImport(current: AppData, payload: ExportPayload): ImportPreview[] {
  const count = (table: string, existing: Set<string>, ids: string[]) => {
    const added = ids.filter((id) => !existing.has(id)).length
    return { table, total: ids.length, added, updated: ids.length - added }
  }
  const currentSps = new Set(current.sessions.flatMap((s) => s.players.map((p) => `${s.id}|${p.player_id}`)))
  return [
    count('Players', new Set(current.players.map((p) => p.id)), payload.players.map((p) => p.id)),
    count('Games', new Set(current.games.map((g) => g.id)), payload.games.map((g) => g.id)),
    count('Sessions', new Set(current.sessions.map((s) => s.id)), payload.sessions.map((s) => s.id)),
    count('Scores', currentSps, payload.session_players.map((sp) => `${sp.session_id}|${sp.player_id}`)),
  ]
}

export function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
