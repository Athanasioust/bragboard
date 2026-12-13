import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { demoData } from '../lib/demo'
import { sortSessions } from '../lib/stats'
import type { AppData, Game, Player, Session, SessionPlayer } from '../lib/types'

const CACHE_KEY = 'bragboard-cache-v1'

export type SessionInput = Pick<Session, 'game_id' | 'played_at' | 'notes' | 'coop_won'> & {
  id?: string
  expansions?: string[]
  game_options?: Record<string, unknown>
}
export type SessionPlayerInput = Omit<SessionPlayer, 'session_id'>

export interface ExportPayload {
  app: 'bragboard'
  version: 1
  exported_at: string
  players: Player[]
  games: Game[]
  sessions: Omit<Session, 'players'>[]
  session_players: SessionPlayer[]
}

interface DataContextValue {
  data: AppData
  mode: 'live' | 'demo'
  loading: boolean
  error: string | null
  /** True when showing cached data because the network failed. */
  stale: boolean
  refresh: () => Promise<void>
  user: User | null
  isAdmin: boolean
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  savePlayer: (p: Partial<Player> & { name: string }) => Promise<void>
  saveGame: (g: Partial<Game> & { name: string }) => Promise<void>
  deleteGame: (id: string) => Promise<void>
  saveSession: (s: SessionInput, players: SessionPlayerInput[]) => Promise<string>
  deleteSession: (id: string) => Promise<void>
  importData: (payload: ExportPayload) => Promise<void>
}

const Ctx = createContext<DataContextValue | null>(null)

const EMPTY: AppData = { players: [], games: [], sessions: [] }

function readCache(): AppData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as AppData
    // Caches written before expansions / game options existed lack them on sessions.
    return { ...data, sessions: (data.sessions ?? []).map(withExpansions) }
  } catch {
    return null
  }
}

/** Old rows, caches and exports have no expansions or game options: default to none. */
function withExpansions<T extends { expansions?: unknown; game_options?: unknown }>(
  s: T,
): T & { expansions: string[]; game_options: Record<string, unknown> } {
  const list = Array.isArray(s.expansions) ? s.expansions.filter((x): x is string => typeof x === 'string') : []
  return { ...s, expansions: list, game_options: cleanOptions(s.game_options) }
}

/** game_options as a plain object: anything else (missing, null, an array) becomes {}. */
export function cleanOptions(v: unknown): Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** Page through a table (PostgREST returns at most 1000 rows per request). */
async function fetchAll<T>(table: string, select = '*'): Promise<T[]> {
  if (!supabase) return []
  const pageSize = 1000
  const out: T[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .order('created_at', { ascending: true })
      .range(from, from + pageSize - 1)
    if (error) throw error
    out.push(...((data ?? []) as T[]))
    if (!data || data.length < pageSize) return out
  }
}

async function fetchSessionPlayers(): Promise<SessionPlayer[]> {
  if (!supabase) return []
  const pageSize = 1000
  const out: SessionPlayer[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('session_players')
      .select('*')
      .order('session_id')
      .order('player_id')
      .range(from, from + pageSize - 1)
    if (error) throw error
    out.push(...((data ?? []) as SessionPlayer[]))
    if (!data || data.length < pageSize) return out
  }
}

async function fetchEverything(): Promise<AppData> {
  const [players, games, sessions, sps] = await Promise.all([
    fetchAll<Player>('players'),
    fetchAll<Game>('games'),
    fetchAll<Omit<Session, 'players'>>('sessions'),
    fetchSessionPlayers(),
  ])
  const bySession = new Map<string, SessionPlayer[]>()
  for (const sp of sps) {
    const list = bySession.get(sp.session_id) ?? []
    list.push({
      ...sp,
      score: num(sp.score),
      rank: num(sp.rank),
      custom_values: sp.custom_values ?? {},
    })
    bySession.set(sp.session_id, list)
  }
  return {
    players,
    games: games.map((g) => ({ ...g, custom_fields: Array.isArray(g.custom_fields) ? g.custom_fields : [] })),
    sessions: sortSessions(sessions.map((s) => ({ ...withExpansions(s), players: bySession.get(s.id) ?? [] }))),
  }
}

export function payloadToAppData(payload: ExportPayload): AppData {
  const bySession = new Map<string, SessionPlayer[]>()
  for (const sp of payload.session_players) {
    const list = bySession.get(sp.session_id) ?? []
    list.push(sp)
    bySession.set(sp.session_id, list)
  }
  return {
    players: payload.players,
    games: payload.games,
    sessions: sortSessions(payload.sessions.map((s) => ({ ...withExpansions(s), players: bySession.get(s.id) ?? [] }))),
  }
}

function check<T extends { error: unknown }>(res: T): T {
  if (res.error) throw res.error
  return res
}

export function DataProvider({ children }: { children: ReactNode }) {
  const mode: 'live' | 'demo' = supabase ? 'live' : 'demo'
  const [data, setData] = useState<AppData>(() => (supabase ? (readCache() ?? EMPTY) : demoData()))
  const [loading, setLoading] = useState(mode === 'live')
  const [error, setError] = useState<string | null>(null)
  const [stale, setStale] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [isAdmin, setIsAdmin] = useState(mode === 'demo')

  const refresh = useCallback(async () => {
    if (!supabase) return
    try {
      const fresh = await fetchEverything()
      setData(fresh)
      setError(null)
      setStale(false)
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(fresh))
      } catch {
        /* storage full: ignore */
      }
    } catch (e) {
      const cached = readCache()
      if (cached) {
        setData(cached)
        setStale(true)
      } else {
        setError(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e))
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const onOnline = () => void refresh()
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [refresh])

  // Auth
  useEffect(() => {
    if (!supabase) return
    const sb = supabase
    const apply = async (u: User | null) => {
      setUser(u)
      if (!u) return setIsAdmin(false)
      const { data: ok } = await sb.rpc('is_admin')
      setIsAdmin(ok === true)
    }
    sb.auth.getSession().then(({ data: { session } }) => apply(session?.user ?? null))
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      // Defer: calling Supabase inside this callback can deadlock.
      setTimeout(() => void apply(session?.user ?? null), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const requireDb = () => {
    if (!supabase) throw new Error('Demo mode: connect Supabase to save data.')
    return supabase
  }

  // Demo mode: edits only live in memory so the app can be tried without a backend.
  const demo = useMemo(() => {
    const now = () => new Date().toISOString()
    const uid = () => crypto.randomUUID()
    return {
      savePlayer(p: Partial<Player> & { name: string }) {
        setData((d) => {
          const row = { name: p.name.trim(), color: p.color ?? '#8b5cf6', archived: p.archived ?? false }
          return p.id
            ? { ...d, players: d.players.map((x) => (x.id === p.id ? { ...x, ...row } : x)) }
            : { ...d, players: [...d.players, { id: uid(), created_at: now(), ...row }] }
        })
      },
      saveGame(g: Partial<Game> & { name: string }) {
        setData((d) => {
          const row = { name: g.name.trim(), scoring_type: g.scoring_type ?? 'high_wins', image_url: g.image_url || null, custom_fields: g.custom_fields ?? [] }
          return g.id
            ? { ...d, games: d.games.map((x) => (x.id === g.id ? { ...x, ...row } : x)) }
            : { ...d, games: [...d.games, { id: uid(), created_at: now(), ...row }] }
        })
      },
      saveSession(s: SessionInput, players: SessionPlayerInput[]) {
        const id = s.id ?? uid()
        setData((d) => {
          const existing = d.sessions.find((x) => x.id === id)
          const session: Session = {
            id,
            game_id: s.game_id,
            played_at: s.played_at,
            notes: s.notes,
            coop_won: s.coop_won,
            expansions: s.expansions ?? [],
            game_options: cleanOptions(s.game_options),
            created_at: existing?.created_at ?? now(),
            players: players.map((p) => ({ ...p, session_id: id })),
          }
          return { ...d, sessions: sortSessions([...d.sessions.filter((x) => x.id !== id), session]) }
        })
        return id
      },
    }
  }, [])

  const value = useMemo<DataContextValue>(
    () => ({
      data,
      mode,
      loading,
      error,
      stale,
      refresh,
      user,
      isAdmin,
      async signIn(email, password) {
        const { error } = await requireDb().auth.signInWithPassword({ email, password })
        if (error) throw error
      },
      async signOut() {
        await requireDb().auth.signOut()
      },
      async savePlayer(p) {
        if (!supabase) return demo.savePlayer(p)
        const db = requireDb()
        // emoji is deliberately not written: the column keeps its database default.
        const row = { name: p.name.trim(), color: p.color, archived: p.archived ?? false }
        if (p.id) check(await db.from('players').update(row).eq('id', p.id))
        else check(await db.from('players').insert(row))
        await refresh()
      },
      async saveGame(g) {
        if (!supabase) return demo.saveGame(g)
        const db = requireDb()
        const row = {
          name: g.name.trim(),
          scoring_type: g.scoring_type,
          image_url: g.image_url || null,
          custom_fields: g.custom_fields ?? [],
        }
        if (g.id) check(await db.from('games').update(row).eq('id', g.id))
        else check(await db.from('games').insert(row))
        await refresh()
      },
      async deleteGame(id) {
        if (!supabase) return setData((d) => ({ ...d, games: d.games.filter((g) => g.id !== id) }))
        check(await requireDb().from('games').delete().eq('id', id))
        await refresh()
      },
      async saveSession(s, players) {
        if (!supabase) return demo.saveSession(s, players)
        const res = check(
          await requireDb().rpc('save_session', {
            p_session: { ...s, expansions: s.expansions ?? [], game_options: cleanOptions(s.game_options) },
            p_players: players,
          }),
        )
        await refresh()
        return res.data as string
      },
      async deleteSession(id) {
        if (!supabase) return setData((d) => ({ ...d, sessions: d.sessions.filter((x) => x.id !== id) }))
        check(await requireDb().from('sessions').delete().eq('id', id))
        await refresh()
      },
      async importData(payload) {
        if (!supabase) return setData(payloadToAppData(payload))
        const db = requireDb()
        if (payload.players.length) check(await db.from('players').upsert(payload.players))
        if (payload.games.length) check(await db.from('games').upsert(payload.games))
        const chunk = <T,>(arr: T[], n = 500) =>
          Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n))
        for (const part of chunk(payload.sessions)) check(await db.from('sessions').upsert(part))
        for (const part of chunk(payload.session_players))
          check(await db.from('session_players').upsert(part, { onConflict: 'session_id,player_id' }))
        await refresh()
      },
    }),
    [data, mode, loading, error, stale, refresh, user, isAdmin],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useData() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useData must be used inside DataProvider')
  return ctx
}

/** Convenience lookups shared by most pages. */
export function useLookups() {
  const { data } = useData()
  return useMemo(() => {
    const players = new Map(data.players.map((p) => [p.id, p]))
    const games = new Map(data.games.map((g) => [g.id, g]))
    return { players, games }
  }, [data])
}
