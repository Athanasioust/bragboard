import { useMemo, useState } from 'react'
import { Filter, X } from 'lucide-react'
import { useData } from '../state/DataContext'
import { SessionCard } from '../components/SessionCard'
import { EmptyState, PageHeader } from '../components/ui'
import { formatDate } from '../lib/date'

export default function History() {
  const { data, loading } = useData()
  const [gameId, setGameId] = useState('')
  const [playerId, setPlayerId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [limit, setLimit] = useState(30)

  const filtered = useMemo(
    () =>
      [...data.sessions]
        .reverse()
        .filter(
          (s) =>
            (!gameId || s.game_id === gameId) &&
            (!playerId || s.players.some((p) => p.player_id === playerId)) &&
            (!from || s.played_at >= from) &&
            (!to || s.played_at <= to),
        ),
    [data.sessions, gameId, playerId, from, to],
  )

  const active = [gameId, playerId, from, to].filter(Boolean).length
  const clear = () => {
    setGameId('')
    setPlayerId('')
    setFrom('')
    setTo('')
  }

  // Group by month for easier scanning.
  const groups: { month: string; items: typeof filtered }[] = []
  for (const s of filtered.slice(0, limit)) {
    const m = s.played_at.slice(0, 7)
    const g = groups[groups.length - 1]
    if (g && g.month === m) g.items.push(s)
    else groups.push({ month: m, items: [s] })
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="History"
        subtitle={`${filtered.length} game${filtered.length === 1 ? '' : 's'}`}
        action={
          <button className="btn-secondary relative" onClick={() => setShowFilters((v) => !v)}>
            <Filter size={16} /> Filter
            {active > 0 && (
              <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand-500 text-[11px] text-white">
                {active}
              </span>
            )}
          </button>
        }
      />

      {showFilters && (
        <div className="card animate-fade-up mb-4 grid grid-cols-2 gap-3">
          <label className="col-span-2 sm:col-span-1">
            <span className="label">Game</span>
            <select className="input" value={gameId} onChange={(e) => setGameId(e.target.value)}>
              <option value="">All games</option>
              {data.games.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </label>
          <label className="col-span-2 sm:col-span-1">
            <span className="label">Player</span>
            <select className="input" value={playerId} onChange={(e) => setPlayerId(e.target.value)}>
              <option value="">Everyone</option>
              {data.players.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="label">From</span>
            <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            <span className="label">To</span>
            <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          {active > 0 && (
            <button className="btn-ghost col-span-2" onClick={clear}>
              <X size={16} /> Clear filters
            </button>
          )}
        </div>
      )}

      {loading && data.sessions.length === 0 ? (
        <div className="muted py-10 text-center">Loading…</div>
      ) : filtered.length === 0 ? (
        <EmptyState icon="📜" title={active ? 'No games match' : 'No games logged yet'} />
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((g) => (
            <section key={g.month}>
              <h2 className="muted mb-2 text-xs font-bold uppercase tracking-wider">
                {formatDate(`${g.month}-01`, { month: 'long', year: 'numeric' })}
              </h2>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {g.items.map((s) => (
                  <SessionCard key={s.id} session={s} />
                ))}
              </div>
            </section>
          ))}
          {filtered.length > limit && (
            <button className="btn-secondary mx-auto" onClick={() => setLimit((l) => l + 30)}>
              Show more
            </button>
          )}
        </div>
      )}
    </div>
  )
}
