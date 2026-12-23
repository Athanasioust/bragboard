import { useEffect, useMemo, useRef, useState, type Ref } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronDown, History, Skull, Swords } from 'lucide-react'
import { useData, useLookups } from '../state/DataContext'
import {
  customFieldStats,
  leaderboard,
  playerStreaks,
  playerTimeline,
  ratingOverTime,
  rivals,
  type TimelineEntry,
} from '../lib/stats'
import { computeRatings, START_RATING } from '../lib/elo'
import { peakRatings } from '../lib/eloStats'
import {
  ACHIEVEMENTS,
  achievementGroup,
  achievementsFor,
  computeAchievements,
  profileAchievementGroups,
  type AchievementGroupId,
  type EarnedAchievement,
} from '../lib/achievements'
import { num, pct } from '../lib/format'
import { formatDate } from '../lib/date'
import { withAlpha } from '../lib/colors'
import { filterTimeline, groupByMonth, monthHeading, playerResult, type ResultFilter } from '../lib/history'
import { rememberScroll } from '../lib/scrollMemory'
import type { Game } from '../lib/types'
import { Avatar, EmptyState, Segmented, Stat } from '../components/ui'
import { PlayerLineChart } from '../components/charts'
import { SessionCard } from '../components/SessionCard'
import { CustomFieldStats } from './Stats'
import { CharacterSection } from '../components/CharacterTable'
import { playerCharacterStats } from '../lib/clankStats'
import { playerAverageSouls, playerFourSoulsCharacterStats } from '../lib/games/fourSouls'
import { playerRootFactionStats } from '../lib/games/root'

const HISTORY_PAGE = 20

export default function PlayerProfile() {
  const { id = '' } = useParams()
  const { data, loading } = useData()
  const { players, games } = useLookups()
  const navigate = useNavigate()
  const { key: locationKey } = useLocation()
  const historyRef = useRef<HTMLElement>(null)
  const [ratingGame, setRatingGame] = useState('')
  const player = players.get(id)

  const board = useMemo(() => leaderboard(data), [data])
  const row = board.find((r) => r.player.id === id)
  const rank = board.findIndex((r) => r.player.id === id) + 1
  const streaks = useMemo(() => playerStreaks(data, id), [data, id])
  const timeline = useMemo(() => playerTimeline(data, id), [data, id])
  const { nemesis, victim } = useMemo(() => rivals(data, id), [data, id])
  const earned = useMemo(() => achievementsFor(computeAchievements(data), id), [data, id])
  const badgeGroups = useMemo(() => profileAchievementGroups(data, id), [data, id])
  const ratingRows = useMemo(() => (player ? ratingOverTime(data, [id], ratingGame || undefined) : []), [data, id, ratingGame, player])
  const peak = useMemo(() => peakRatings(data, ratingGame || undefined).get(id), [data, id, ratingGame])
  const characters = useMemo(() => playerCharacterStats(data, id), [data, id])
  const fsCharacters = useMemo(() => playerFourSoulsCharacterStats(data, id), [data, id])
  const avgSouls = useMemo(() => playerAverageSouls(data, id), [data, id])
  const rootFactions = useMemo(() => playerRootFactionStats(data, id), [data, id])
  const favorite = rootFactions[0]

  const perGame = useMemo(() => {
    const out = new Map<string, { played: number; wins: number; best: number | null }>()
    for (const t of timeline) {
      const r = out.get(t.game.id) ?? { played: 0, wins: 0, best: null }
      r.played++
      if (t.game.scoring_type === 'coop' ? t.session.coop_won : t.entry.is_winner) r.wins++
      if (t.entry.score != null) {
        const better = t.game.scoring_type === 'low_wins' ? t.entry.score < (r.best ?? Infinity) : t.entry.score > (r.best ?? -Infinity)
        if (better) r.best = t.entry.score
      }
      out.set(t.game.id, r)
    }
    return [...out.entries()]
      .map(([gameId, r]) => ({
        game: games.get(gameId)!,
        ...r,
        rating: computeRatings(data.sessions, games, gameId).ratings.get(id),
      }))
      .sort((a, b) => b.played - a.played)
  }, [timeline, games, data.sessions, id])

  const customGames = useMemo(
    () => [...new Set(timeline.filter((t) => t.game.custom_fields.length > 0).map((t) => t.game.id))],
    [timeline],
  )
  const fieldStats = useMemo(
    () =>
      customFieldStats(data, customGames)
        .map((f) => ({ ...f, perPlayer: f.perPlayer.filter((p) => p.playerId === id) }))
        .filter((f) => f.perPlayer.length > 0),
    [data, customGames, id],
  )

  if (!player) return loading ? null : <EmptyState icon="🔍" title="Player not found" />

  const earnedIds = new Map(earned.map((e) => [e.achievement.id, e]))

  const jumpToHistory = () => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    historyRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }

  return (
    // Any click may open another page: remember the position so Back can restore it.
    <div className="animate-fade-up flex flex-col gap-4" onClickCapture={() => rememberScroll(locationKey)}>
      <button className="btn-ghost -mb-2 -ml-3 self-start" onClick={() => navigate(-1)}>
        <ArrowLeft size={18} /> Back
      </button>

      <div
        className="card relative overflow-hidden"
        style={{ background: `linear-gradient(135deg, ${withAlpha(player.color, 0.35)}, transparent 75%)` }}
      >
        <div className="flex items-center gap-4">
          <Avatar player={player} size={72} />
          <div className="min-w-0">
            <h1 className="truncate text-3xl font-black" style={{ color: player.color }}>{player.name}</h1>
            <div className="muted text-sm">
              {rank > 0 ? `#${rank} overall` : 'Unranked'}
              {player.archived && ' · archived'}
            </div>
            {streaks.current >= 2 && <div className="mt-1 text-sm font-bold text-orange-500">🔥 {streaks.current} wins in a row</div>}
            {streaks.current <= -2 && <div className="mt-1 text-sm font-bold text-sky-400">🧊 {-streaks.current} losses in a row</div>}
          </div>
        </div>
      </div>

      {timeline.length > 0 && (
        <button type="button" className="btn-secondary self-start" onClick={jumpToHistory}>
          <History size={16} /> Game history ({timeline.length})
        </button>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Rating" value={Math.round(row?.rating ?? START_RATING)} />
        <Stat label="Played" value={row?.played ?? 0} />
        <Stat label="Wins" value={row?.wins ?? 0} sub={`${pct(row?.winRate ?? 0)} win rate`} />
        <Stat label="Best streak" value={streaks.longestWin} sub={`worst: ${streaks.longestLoss} losses`} />
      </div>

      {avgSouls && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Avg souls" value={num(avgSouls.avg)} sub={`Four Souls · ${avgSouls.games} ${avgSouls.games === 1 ? 'game' : 'games'}`} />
        </div>
      )}

      {favorite && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Stat
            label="Favorite faction"
            value={
              <span className="block truncate text-xl" style={{ color: favorite.color }} title={favorite.name}>
                <span aria-hidden="true">{favorite.icon}</span> {favorite.name}
              </span>
            }
            sub={`Root · ${favorite.played} ${favorite.played === 1 ? 'game' : 'games'} · ${pct(favorite.winRate)} win rate`}
          />
        </div>
      )}

      {(nemesis || victim) && (
        <div className="grid grid-cols-2 gap-2">
          <RivalCard title="Nemesis" icon={<Skull size={14} />} who={nemesis} verb="beat them" />
          <RivalCard title="Favorite victim" icon={<Swords size={14} />} who={victim} verb="beaten" />
        </div>
      )}

      <section className="card">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="section-title mb-0">Rating</h2>
          <select className="input w-auto py-1.5 text-sm" value={ratingGame} onChange={(e) => setRatingGame(e.target.value)}>
            <option value="">Overall</option>
            {perGame
              .filter((g) => g.game.scoring_type !== 'coop')
              .map((g) => (
                <option key={g.game.id} value={g.game.id}>{g.game.name}</option>
              ))}
          </select>
        </div>
        <PlayerLineChart rows={ratingRows} players={[player]} baseline={START_RATING} height={220} />
        {peak && (
          <p className="muted mt-2 text-center text-xs">
            Peak: <span className="font-bold tabular-nums">{Math.round(peak.rating)}</span> on{' '}
            <Link to={`/session/${peak.sessionId}`} className="font-semibold" style={{ color: player.color }}>
              {formatDate(peak.date)}
            </Link>
          </p>
        )}
      </section>

      <section>
        <h2 className="section-title">Badges</h2>
        <div className="flex flex-col gap-2">
          {badgeGroups.map((g) => (
            <BadgeGroup key={g} group={g} earned={earnedIds} />
          ))}
        </div>
      </section>

      {perGame.length > 0 && (
        <section className="card overflow-x-auto">
          <h2 className="section-title">By game</h2>
          <table className="w-full text-sm">
            <thead className="muted text-left text-[11px] uppercase tracking-wide">
              <tr>
                <th className="pb-2 font-bold">Game</th>
                <th className="pb-2 text-right font-bold">Played</th>
                <th className="pb-2 text-right font-bold">Wins</th>
                <th className="pb-2 text-right font-bold">Rating</th>
                <th className="pb-2 text-right font-bold">Best</th>
              </tr>
            </thead>
            <tbody>
              {perGame.map((g) => (
                <tr key={g.game.id} className="border-t border-slate-100 dark:border-white/5">
                  <td className="py-2 font-semibold">{g.game.name}</td>
                  <td className="py-2 text-right tabular-nums">{g.played}</td>
                  <td className="py-2 text-right tabular-nums">
                    {g.wins} <span className="muted text-xs">({pct(g.wins / g.played)})</span>
                  </td>
                  <td className="py-2 text-right tabular-nums">{g.rating ? Math.round(g.rating) : '–'}</td>
                  <td className="py-2 text-right tabular-nums">{num(g.best)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {fieldStats.length > 0 && <CustomFieldStats stats={fieldStats} single />}

      {characters.length > 0 && <CharacterSection subtitle="Clank! Adventuring Party" rows={characters} />}

      {fsCharacters.length > 0 && <CharacterSection subtitle="Four Souls" rows={fsCharacters} />}

      {rootFactions.length > 0 && (
        <CharacterSection title="Factions" label="Faction" subtitle="Root · Avg = average VP" rows={rootFactions} showAvg />
      )}

      {timeline.length > 0 && (
        <GameHistory ref={historyRef} playerId={id} timeline={timeline} games={perGame.map((g) => g.game)} />
      )}
    </div>
  )
}

/** Read the history filters from the URL. Unknown values fall back to the defaults. */
function readHistoryParams(params: URLSearchParams, games: Game[]) {
  const game = params.get('game')
  const result = params.get('result')
  const show = params.get('show') ?? ''
  const n = /^\d+$/.test(show) ? Number(show) : 0
  return {
    gameId: games.find((g) => g.id === game)?.id ?? '',
    result: (result === 'won' || result === 'lost' ? result : 'all') as ResultFilter,
    limit: n > 0 && n % HISTORY_PAGE === 0 ? n : HISTORY_PAGE,
  }
}

/** Every game of the player, newest first. Filters and list length live in the URL so Back restores them. */
function GameHistory({
  ref,
  playerId,
  timeline,
  games,
}: {
  ref: Ref<HTMLElement>
  playerId: string
  timeline: TimelineEntry[]
  games: Game[]
}) {
  const [params, setParams] = useSearchParams()
  const { key: locationKey } = useLocation()
  const { gameId, result, limit } = readHistoryParams(params, games)

  // The router renders URL changes as transitions, so a quick second click can still see
  // the old params. Build each change on the latest ones instead.
  const latest = useRef(params)
  useEffect(() => {
    latest.current = params
  }, [params, locationKey])

  const update = (next: { gameId?: string; result?: ResultFilter; limit?: number }) => {
    // Any change that doesn't set the length goes back to the first page.
    const v = { ...readHistoryParams(latest.current, games), limit: HISTORY_PAGE, ...next }
    const p = new URLSearchParams(latest.current)
    const put = (key: string, value: string) => (value ? p.set(key, value) : p.delete(key))
    put('game', v.gameId)
    put('result', v.result === 'all' ? '' : v.result)
    put('show', v.limit === HISTORY_PAGE ? '' : String(v.limit))
    latest.current = p
    setParams(p, { replace: true })
  }
  const showMore = () => update({ limit: readHistoryParams(latest.current, games).limit + HISTORY_PAGE })

  const filtered = useMemo(() => filterTimeline(timeline, { gameId, result }).reverse(), [timeline, gameId, result])
  const won = filtered.filter((t) => playerResult(t.game, t.session, t.entry).won)
  const wins = won.length
  // Shown apart because the "Wins" tile leaves co-op games out.
  const coopWins = won.filter((t) => t.game.scoring_type === 'coop').length
  const total = filtered.length

  return (
    // The scroll margin keeps the title clear of the sticky mobile top bar.
    <section ref={ref} aria-label="Game history" className="scroll-mt-[calc(env(safe-area-inset-top)+4.5rem)] md:scroll-mt-8">
      <h2 className="section-title mb-0">Game history</h2>
      <p className="muted mb-3 text-sm tabular-nums" aria-live="polite">
        {total} {total === 1 ? 'game' : 'games'} · {wins} {wins === 1 ? 'win' : 'wins'}
        {coopWins > 0 && ` (${coopWins} co-op)`} · {pct(total ? wins / total : 0)}
      </p>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <select className="input min-w-0 sm:flex-1" aria-label="Game" value={gameId} onChange={(e) => update({ gameId: e.target.value })}>
          <option value="">All games</option>
          {games.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
        <Segmented<ResultFilter>
          className="sm:w-64"
          value={result}
          onChange={(r) => update({ result: r })}
          options={[
            { value: 'all', label: 'All' },
            { value: 'won', label: 'Won' },
            { value: 'lost', label: 'Lost' },
          ]}
        />
      </div>

      {total === 0 ? (
        <EmptyState icon="📜" title="No games match">
          <button type="button" className="btn-secondary" onClick={() => update({ gameId: '', result: 'all' })}>
            Clear filters
          </button>
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          {groupByMonth(filtered.slice(0, limit), (t) => t.session.played_at).map((g) => (
            <section key={g.month}>
              <h3 className="muted mb-2 text-xs font-bold uppercase tracking-wider">{monthHeading(g.month)}</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {g.items.map((t) => (
                  <SessionCard key={t.session.id} session={t.session} playerId={playerId} />
                ))}
              </div>
            </section>
          ))}
          {total > limit && (
            <button type="button" className="btn-secondary mx-auto" onClick={showMore}>
              Show more
            </button>
          )}
        </div>
      )}
    </section>
  )
}

/** One collapsible section of badges (open by default): earned in color, locked greyed out. */
function BadgeGroup({ group, earned }: { group: AchievementGroupId; earned: Map<string, EarnedAchievement> }) {
  const info = achievementGroup(group)
  const list = ACHIEVEMENTS.filter((a) => a.game === group)
  const unlocked = list.filter((a) => earned.has(a.id)).length
  return (
    <details open className="card group">
      <summary className="-my-1 flex min-h-10 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <span className="text-xl leading-none" aria-hidden="true">{info.icon}</span>
        <span className="min-w-0 flex-1 truncate font-bold">
          {info.label} <span className="muted font-semibold">· {unlocked} of {list.length} unlocked</span>
        </span>
        <ChevronDown size={18} className="muted shrink-0 transition group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {list.map((a) => {
          const e = earned.get(a.id)
          return (
            <div
              key={a.id}
              className={`flex min-w-0 items-start gap-2.5 rounded-xl border p-2.5 ${
                e ? 'border-amber-400/40 bg-amber-400/10' : 'border-slate-200 opacity-45 grayscale dark:border-white/10'
              }`}
            >
              <span className="text-2xl leading-none">{a.icon}</span>
              <div className="min-w-0">
                <div className="text-sm font-bold">{a.name}</div>
                <div className="muted text-[11px] leading-tight">{a.description}</div>
                {e && (
                  <Link to={`/session/${e.sessionId}`} className="mt-0.5 block text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    {formatDate(e.date)}
                  </Link>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </details>
  )
}

function RivalCard({
  title,
  icon,
  who,
  verb,
}: {
  title: string
  icon: React.ReactNode
  who: { playerId: string; count: number } | null
  verb: string
}) {
  const { players } = useLookups()
  const p = who ? players.get(who.playerId) : undefined
  return (
    <div className="card p-3">
      <div className="muted flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
        {icon} {title}
      </div>
      {p && who ? (
        <Link to={`/players/${p.id}`} className="mt-2 flex items-center gap-2">
          <Avatar player={p} size={36} />
          <div className="min-w-0">
            <div className="truncate font-bold" style={{ color: p.color }}>{p.name}</div>
            <div className="muted text-xs">
              {verb} {who.count}×
            </div>
          </div>
        </Link>
      ) : (
        <div className="muted mt-2 text-sm">Nobody yet</div>
      )}
    </div>
  )
}
