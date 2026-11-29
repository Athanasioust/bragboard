import { Link } from 'react-router-dom'
import { Crown, StickyNote } from 'lucide-react'
import type { Session } from '../lib/types'
import { useLookups } from '../state/DataContext'
import { relativeDay } from '../lib/date'
import { num } from '../lib/format'
import { Avatar } from './ui'

export function SessionCard({ session }: { session: Session }) {
  const { players, games } = useLookups()
  const game = games.get(session.game_id)
  const sorted = [...session.players].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
  const winners = sorted.filter((p) => p.is_winner)
  const coop = game?.scoring_type === 'coop'
  const scoreBased = game?.scoring_type === 'high_wins' || game?.scoring_type === 'low_wins'

  return (
    <Link to={`/session/${session.id}`} className="card block transition hover:border-brand-500/50 active:scale-[0.99]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-bold">{game?.name ?? 'Unknown game'}</div>
          <div className="muted flex items-center gap-1.5 text-xs">
            {relativeDay(session.played_at)}
            {session.notes && <StickyNote size={12} />}
          </div>
        </div>
        {coop ? (
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
              session.coop_won ? 'bg-green-500/15 text-green-600 dark:text-green-400' : 'bg-red-500/15 text-red-600 dark:text-red-400'
            }`}
          >
            {session.coop_won ? 'Team won' : 'Team lost'}
          </span>
        ) : (
          winners.length > 0 && (
            <span className="flex items-center gap-1 text-sm font-bold">
              <Crown size={16} className="text-amber-400" fill="currentColor" />
              <span className="truncate" style={{ color: players.get(winners[0].player_id)?.color }}>
                {winners.map((w) => players.get(w.player_id)?.name).join(' & ')}
              </span>
            </span>
          )
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {sorted.map((sp) => {
          const p = players.get(sp.player_id)
          return (
            <span
              key={sp.player_id}
              className={`flex items-center gap-1 rounded-full py-0.5 pr-2.5 pl-0.5 text-xs font-semibold ${sp.is_winner ? '' : 'opacity-75'}`}
              style={{ background: `${p?.color ?? '#64748b'}22` }}
            >
              <Avatar player={p} size={22} />
              {p?.name}
              {scoreBased && sp.score != null && <span className="tabular-nums opacity-70">· {num(sp.score)}</span>}
            </span>
          )
        })}
      </div>
    </Link>
  )
}
