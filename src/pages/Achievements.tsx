import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity } from 'lucide-react'
import { useData, useLookups } from '../state/DataContext'
import {
  ACHIEVEMENT_GROUPS,
  RARITY_LABELS,
  achievementStats,
  type AchievementGroupId,
  type AchievementStat,
  type Rarity,
} from '../lib/achievements'
import { formatDate } from '../lib/date'
import { Avatar, EmptyState, PageHeader, Segmented } from '../components/ui'

type Sort = 'rarest' | 'common'
type Filter = 'all' | AchievementGroupId

const RARITY_STYLES: Record<Rarity, string> = {
  common: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
  uncommon: 'bg-green-500/15 text-green-700 dark:text-green-400',
  rare: 'bg-sky-500/15 text-sky-700 dark:text-sky-400',
  epic: 'bg-purple-500/15 text-purple-700 dark:text-purple-400',
  legendary: 'bg-amber-400/20 text-amber-700 dark:text-amber-300',
}

/** Share of eligible players who have it (0 when nobody could have it yet), for sorting. */
const share = (s: AchievementStat) => s.percent ?? 0

export default function Achievements() {
  const { data } = useData()
  const [sort, setSort] = useState<Sort>('rarest')
  const [filter, setFilter] = useState<Filter>('all')
  const stats = useMemo(() => achievementStats(data.sessions, data.games, data.players), [data])

  const groups = ACHIEVEMENT_GROUPS.filter((g) => filter === 'all' || g.id === filter).map((g) => {
    const list = stats.filter((s) => s.achievement.game === g.id)
    const sorted = [...list].sort((a, b) => {
      const d = sort === 'rarest' ? share(a) - share(b) || a.holders.length - b.holders.length : share(b) - share(a) || b.holders.length - a.holders.length
      return d || list.indexOf(a) - list.indexOf(b)
    })
    return { ...g, list: sorted }
  })

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="🏆 Achievements"
        subtitle={`${stats.length} badges to unlock`}
        action={
          <Link to="/feed" className="btn-secondary shrink-0" aria-label="Live Achievement Feed">
            <Activity size={16} /> Feed
          </Link>
        }
      />

      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by game">
        {[{ id: 'all' as Filter, label: 'All', icon: '' }, ...ACHIEVEMENT_GROUPS].map((g) => {
          const on = filter === g.id
          return (
            <button
              key={g.id}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter(g.id)}
              className={`chip min-h-9 font-semibold ${
                on ? 'border-brand-500 bg-brand-500/15 text-brand-700 dark:text-white' : 'border-slate-300 dark:border-white/15'
              }`}
            >
              {g.icon && <span aria-hidden="true">{g.icon}</span>}
              {g.label}
            </button>
          )
        })}
      </div>

      <Segmented
        value={sort}
        onChange={setSort}
        options={[
          { value: 'rarest', label: 'Rarest first' },
          { value: 'common', label: 'Most common first' },
        ]}
        className="mb-5"
      />

      {data.sessions.length === 0 && (
        <div className="mb-5">
          <EmptyState icon="🏆" title="No games yet">Log a game and the first badges will show up here.</EmptyState>
        </div>
      )}

      <div className="flex flex-col gap-6">
        {groups.map((g) => (
          <section key={g.id} aria-label={g.label}>
            <h2 className="section-title flex items-center gap-2">
              <span aria-hidden="true">{g.icon}</span> {g.label}
            </h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {g.list.map((s) => (
                <AchievementCard key={s.achievement.id} stat={s} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

function AchievementCard({ stat }: { stat: AchievementStat }) {
  const { players } = useLookups()
  const { achievement: a, holders, denominator, percent, rarity, firstUnlock } = stat
  const first = firstUnlock ? players.get(firstUnlock.playerId) : undefined
  return (
    <div className="card flex min-w-0 gap-3 p-3" data-testid={`achievement-${a.id}`}>
      <span className={`text-3xl leading-none ${holders.length ? '' : 'opacity-50 grayscale'}`} aria-hidden="true">
        {a.icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-bold break-words">{a.name}</span>
          <span className={`rounded-full px-2 py-px text-[11px] font-bold ${RARITY_STYLES[rarity]}`}>{RARITY_LABELS[rarity]}</span>
        </div>
        <p className="muted text-xs leading-snug">{a.description}</p>
        <p className="mt-1 text-xs font-semibold tabular-nums">
          {denominator === 0
            ? 'Nobody has played this yet'
            : `${holders.length} of ${denominator} ${denominator === 1 ? 'player' : 'players'} · ${Math.round(percent ?? 0)}%`}
        </p>
        {holders.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {holders.map((h) => {
              const p = players.get(h.playerId)
              return (
                <Link
                  key={h.playerId}
                  to={`/players/${h.playerId}`}
                  className="flex max-w-full min-w-0 items-center gap-1 rounded-full py-0.5 pr-2 pl-0.5 text-xs font-semibold"
                  style={{ background: `${p?.color ?? '#64748b'}22` }}
                  title={p?.name}
                >
                  <Avatar player={p} size={20} />
                  <span className="min-w-0 truncate">{p?.name ?? 'Unknown'}</span>
                </Link>
              )
            })}
          </div>
        )}
        {firstUnlock && (
          <p className="muted mt-1.5 text-[11px]">
            First unlocked by <span className="font-semibold" style={{ color: first?.color }}>{first?.name ?? 'Unknown'}</span> on{' '}
            <Link to={`/session/${firstUnlock.sessionId}`} className="font-semibold underline-offset-2 hover:underline">
              {formatDate(firstUnlock.date)}
            </Link>
          </p>
        )}
      </div>
    </div>
  )
}
