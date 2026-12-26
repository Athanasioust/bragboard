import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Crown, Flame, PlusCircle, Snowflake, Sparkles } from 'lucide-react'
import { useData } from '../state/DataContext'
import { SessionCard } from '../components/SessionCard'
import { FeedRow } from '../components/FeedRow'
import { Avatar, EmptyState } from '../components/ui'
import { achievementFeed } from '../lib/achievementFeed'
import { leaderboard, playerStreaks } from '../lib/stats'
import { pct } from '../lib/format'
import { withAlpha } from '../lib/colors'
import type { Player } from '../lib/types'

export default function Home() {
  const { data, isAdmin, loading, error } = useData()
  const recent = useMemo(() => [...data.sessions].reverse().slice(0, 5), [data.sessions])
  const board = useMemo(() => leaderboard(data), [data])
  const leader = board[0]
  const unlocks = useMemo(() => achievementFeed(data).slice(0, 4), [data])

  // The most notable active streak: the longest current win streak, else the longest losing streak.
  const streak = useMemo(() => {
    let win: { player: Player; current: number } | null = null
    let loss: { player: Player; current: number } | null = null
    for (const p of data.players.filter((x) => !x.archived)) {
      const { current } = playerStreaks(data, p.id)
      if (current >= 2 && (!win || current > win.current)) win = { player: p, current }
      if (current <= -2 && (!loss || current < loss.current)) loss = { player: p, current }
    }
    return win ?? loss
  }, [data])

  if (error && data.sessions.length === 0) {
    return <EmptyState icon="⚠️" title="Couldn't load data">{error}</EmptyState>
  }

  return (
    <div className="animate-fade-up flex flex-col gap-5">
      {isAdmin && (
        <Link to="/log" className="btn-primary h-16 w-full rounded-2xl text-lg">
          <PlusCircle size={24} /> Log a game
        </Link>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {leader ? (
          <Link
            to={`/players/${leader.player.id}`}
            className="card relative overflow-hidden"
            style={{ background: `linear-gradient(135deg, ${withAlpha(leader.player.color, 0.3)}, transparent 70%)` }}
          >
            <div className="muted flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
              <Crown size={14} className="text-amber-400" fill="currentColor" /> Current leader
            </div>
            <div className="mt-3 flex items-center gap-3">
              <Avatar player={leader.player} size={56} />
              <div>
                <div className="truncate text-2xl font-black" style={{ color: leader.player.color }} title={leader.player.name}>{leader.player.name}</div>
                <div className="muted text-sm">
                  {Math.round(leader.rating)} rating · {leader.wins} wins · {pct(leader.winRate)}
                </div>
              </div>
            </div>
          </Link>
        ) : (
          !loading && <EmptyState icon="👑" title="No leader yet">Log a game to crown someone.</EmptyState>
        )}

        {streak && (
          <Link to={`/players/${streak.player.id}`} className="card relative overflow-hidden">
            <div className="muted flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
              {streak.current > 0 ? <Flame size={14} className="text-orange-500" /> : <Snowflake size={14} className="text-sky-400" />}
              {streak.current > 0 ? 'On fire' : 'Ice cold'}
            </div>
            <div className="mt-3 flex items-center gap-3">
              <Avatar player={streak.player} size={56} />
              <div>
                <div className="text-lg font-bold">
                  <span style={{ color: streak.player.color }}>{streak.player.name}</span>{' '}
                  {streak.current > 0 ? `has won ${streak.current} in a row` : `has lost ${-streak.current} in a row`}
                </div>
                <div className="muted text-sm">{streak.current > 0 ? 'Someone stop them! 🔥' : 'Their luck has to turn soon 🍀'}</div>
              </div>
            </div>
            <div aria-hidden="true" data-overflow-ok className="pointer-events-none absolute -right-2 -bottom-6 text-8xl opacity-15">{streak.current > 0 ? '🔥' : '🧊'}</div>
          </Link>
        )}
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="section-title mb-0">Recent games</h2>
          <Link to="/history" className="text-sm font-semibold text-brand-500">See all</Link>
        </div>
        {loading && recent.length === 0 ? (
          <div className="muted py-6 text-center">Loading…</div>
        ) : recent.length === 0 ? (
          <EmptyState icon="🎲" title="No games yet">The scoreboard is waiting.</EmptyState>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {recent.map((s) => (
              <SessionCard key={s.id} session={s} />
            ))}
          </div>
        )}
      </section>

      {unlocks.length > 0 && (
        <section aria-label="Live Achievement Feed">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="section-title mb-0">Live Achievement Feed</h2>
            <Link to="/feed" className="shrink-0 text-sm font-semibold text-brand-500">See all</Link>
          </div>
          <ul className="card divide-y divide-slate-100 dark:divide-white/5">
            {unlocks.map((item) => (
              <FeedRow key={item.key} item={item} showDay />
            ))}
          </ul>
        </section>
      )}

      <Link to="/wrapped" className="card flex items-center gap-3 bg-gradient-to-r from-brand-500/20 to-accent-500/20">
        <Sparkles className="text-accent-500" />
        <div>
          <div className="font-bold">Your year in games</div>
          <div className="muted text-sm">See your Bragboard Wrapped</div>
        </div>
      </Link>
    </div>
  )
}
