import { Link } from 'react-router-dom'
import { Crown, StickyNote } from 'lucide-react'
import type { Session } from '../lib/types'
import { useLookups } from '../state/DataContext'
import { relativeDay } from '../lib/date'
import { num } from '../lib/format'
import { playerResult } from '../lib/history'
import { Avatar } from './ui'
import { ADVENTURING_PARTY, findExpansion, hasExpansion, isClank } from '../lib/clank'
import { CITIES_KNIGHTS, catanExpansionName, isCatan, isCitiesKnightsSession } from '../lib/games/catan'
import { clankMapName, isClankBoardGame } from '../lib/games/clank'
import { endInfo, factionOf, findFaction, isRoot, rootOptions } from '../lib/games/root'

/** Pass `playerId` to also show how that player did. */
export function SessionCard({ session, playerId }: { session: Session; playerId?: string }) {
  const { players, games } = useLookups()
  const game = games.get(session.game_id)
  const sorted = [...session.players].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
  const winners = sorted.filter((p) => p.is_winner)
  const coop = game?.scoring_type === 'coop'
  const scoreBased = game?.scoring_type === 'high_wins' || game?.scoring_type === 'low_wins'
  const party = !!game && isClank(game) && hasExpansion(session, ADVENTURING_PARTY)
  const clankMap = isClankBoardGame(game) ? clankMapName(session) : null
  const citiesKnights = isCatan(game) && isCitiesKnightsSession(session)
  const rootEnd = isRoot(game) ? rootOptions(session)?.end : undefined
  const winnerFactions = isRoot(game) ? winners.map((w) => findFaction(factionOf(w.custom_values))).filter((f) => !!f) : []

  const entry = playerId ? session.players.find((p) => p.player_id === playerId) : undefined
  const result = game && entry ? playerResult(game, session, entry) : null

  return (
    <Link to={`/session/${session.id}`} className="card block transition hover:border-brand-500/50 active:scale-[0.99]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="min-w-0 shrink">
          <div className="truncate font-bold">{game?.name ?? 'Unknown game'}</div>
          <div className="muted flex min-w-0 items-center gap-1.5 text-xs">
            <span className="shrink-0">{relativeDay(session.played_at)}</span>
            {session.notes && <StickyNote size={12} className="shrink-0" />}
            {clankMap && (
              <span className="truncate rounded-full bg-slate-200 px-1.5 py-px text-[10px] font-bold dark:bg-white/10" title={clankMap}>
                {clankMap}
              </span>
            )}
            {party && (
              <span className="truncate rounded-full bg-brand-500/15 px-1.5 py-px text-[10px] font-bold text-brand-600 dark:text-brand-400">
                {findExpansion(ADVENTURING_PARTY)?.name}
              </span>
            )}
            {citiesKnights && (
              <span className="truncate rounded-full bg-brand-500/15 px-1.5 py-px text-[10px] font-bold text-brand-600 dark:text-brand-400">
                {catanExpansionName(CITIES_KNIGHTS)}
              </span>
            )}
            {rootEnd && (
              <span className="truncate rounded-full bg-amber-400/20 px-1.5 py-px text-[10px] font-bold text-amber-700 dark:text-amber-300">
                {endInfo(rootEnd).icon} {endInfo(rootEnd).label}
              </span>
            )}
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
            <span className="flex min-w-0 max-w-[55%] shrink-0 items-center gap-1 text-sm font-bold">
              <Crown size={16} className="shrink-0 text-amber-400" fill="currentColor" />
              <span
                className="min-w-0 truncate"
                style={{ color: players.get(winners[0].player_id)?.color }}
                title={winners.map((w) => players.get(w.player_id)?.name).join(' & ')}
              >
                {winners.map((w) => players.get(w.player_id)?.name).join(' & ')}
              </span>
              {winnerFactions.length > 0 && (
                <span className="shrink-0" title={winnerFactions.map((f) => f.name).join(' & ')}>
                  {winnerFactions.map((f) => f.icon).join('')}
                </span>
              )}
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
              className={`flex max-w-full min-w-0 items-center gap-1 rounded-full py-0.5 pr-2.5 pl-0.5 text-xs font-semibold ${sp.is_winner ? '' : 'opacity-75'}`}
              title={p?.name}
              style={{ background: `${p?.color ?? '#64748b'}22` }}
            >
              <Avatar player={p} size={22} />
              <span className="min-w-0 truncate">{p?.name}</span>
              {scoreBased && sp.score != null && <span className="shrink-0 tabular-nums opacity-70">· {num(sp.score)}</span>}
            </span>
          )
        })}
        {result && (
          <span
            className={`ml-auto shrink-0 self-center rounded-full px-2.5 py-1 text-xs font-bold ${
              result.won ? 'bg-green-500/15 text-green-600 dark:text-green-400' : 'bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300'
            }`}
            data-testid="player-result"
          >
            {result.label}
          </span>
        )}
      </div>
    </Link>
  )
}
