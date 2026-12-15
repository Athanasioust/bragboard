import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ChevronDown, Skull, Swords } from 'lucide-react'
import { useData, useLookups } from '../state/DataContext'
import {
  customFieldStats,
  leaderboard,
  playerStreaks,
  playerTimeline,
  ratingOverTime,
  rivals,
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
import { Avatar, EmptyState, Stat } from '../components/ui'
import { PlayerLineChart } from '../components/charts'
import { SessionCard } from '../components/SessionCard'
import { CustomFieldStats } from './Stats'
import { CharacterSection } from '../components/CharacterTable'
import { playerCharacterStats } from '../lib/clankStats'
import { playerAverageSouls, playerFourSoulsCharacterStats } from '../lib/games/fourSouls'
import { playerRootFactionStats } from '../lib/games/root'

export default function PlayerProfile() {
  const { id = '' } = useParams()
  const { data, loading } = useData()
  const { players, games } = useLookups()
  const navigate = useNavigate()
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

  return (
    <div className="animate-fade-up flex flex-col gap-4">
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
        <section>
          <h2 className="section-title">Recent games</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {[...timeline]
              .reverse()
              .slice(0, 6)
              .map((t) => (
                <SessionCard key={t.session.id} session={t.session} />
              ))}
          </div>
        </section>
      )}
    </div>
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
