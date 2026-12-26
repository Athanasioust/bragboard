import { useEffect, useMemo, useState } from 'react'
import { useData } from '../state/DataContext'
import { achievementFeed, groupByDay } from '../lib/achievementFeed'
import { relativeDay } from '../lib/date'
import { FeedRow } from '../components/FeedRow'
import { EmptyState, PageHeader } from '../components/ui'

const PAGE = 30
/** How often the open feed looks for newly logged games. */
export const REFRESH_MS = 60_000

export default function Feed() {
  const { data, loading, mode, stale, refresh } = useData()
  const [playerId, setPlayerId] = useState('')
  const [gameId, setGameId] = useState('')
  const [limit, setLimit] = useState(PAGE)

  // Keep the feed live while it is on screen, and catch up when the app is reopened.
  useEffect(() => {
    if (mode !== 'live') return
    const update = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const timer = setInterval(update, REFRESH_MS)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [mode, refresh])

  const feed = useMemo(() => achievementFeed(data), [data])
  // Only offer players and games that have something in the feed.
  const players = useMemo(() => data.players.filter((p) => feed.some((f) => f.player.id === p.id)), [data.players, feed])
  const games = useMemo(() => data.games.filter((g) => feed.some((f) => f.game.id === g.id)), [data.games, feed])
  const filtered = feed.filter((f) => (!playerId || f.player.id === playerId) && (!gameId || f.game.id === gameId))

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Live Achievement Feed"
        subtitle={`${filtered.length} ${filtered.length === 1 ? 'unlock' : 'unlocks'}`}
        action={
          mode === 'live' &&
          !stale && (
            <span className="chip shrink-0 border-green-500/40 text-xs font-bold text-green-700 dark:text-green-400">
              <span className="h-2 w-2 animate-pulse rounded-full bg-green-500" aria-hidden="true" /> Live
            </span>
          )
        }
      />

      {feed.length > 0 && (
        <div className="mb-5 grid grid-cols-2 gap-2">
          <select
            className="input min-w-0"
            aria-label="Player"
            value={playerId}
            onChange={(e) => {
              setPlayerId(e.target.value)
              setLimit(PAGE)
            }}
          >
            <option value="">Everyone</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select
            className="input min-w-0"
            aria-label="Game"
            value={gameId}
            onChange={(e) => {
              setGameId(e.target.value)
              setLimit(PAGE)
            }}
          >
            <option value="">All games</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </div>
      )}

      {loading && feed.length === 0 ? (
        <div className="muted py-10 text-center">Loading…</div>
      ) : feed.length === 0 ? (
        <EmptyState icon="🏆" title="No achievements yet">Log a game and the first unlocks will show up here.</EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState icon="🔍" title="No unlocks match" />
      ) : (
        <div className="flex flex-col gap-5">
          {groupByDay(filtered.slice(0, limit)).map((g) => (
            <section key={g.date}>
              <h2 className="muted mb-2 text-xs font-bold uppercase tracking-wider">{relativeDay(g.date)}</h2>
              <ul className="card divide-y divide-slate-100 dark:divide-white/5">
                {g.items.map((item) => (
                  <FeedRow key={item.key} item={item} />
                ))}
              </ul>
            </section>
          ))}
          {filtered.length > limit && (
            <button className="btn-secondary mx-auto" onClick={() => setLimit((l) => l + PAGE)}>
              Show more
            </button>
          )}
        </div>
      )}
    </div>
  )
}
