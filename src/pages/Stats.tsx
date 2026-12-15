import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Crown, Flame, Ghost, Mountain, Snowflake, Sparkles, Target, TrendingUp, Trophy, Zap } from 'lucide-react'
import { useData, useLookups } from '../state/DataContext'
import {
  activityByMonth,
  customFieldStats,
  gameStats,
  headToHead,
  leaderboard,
  mostPlayedGames,
  ratingOverTime,
  records,
  winsOverTime,
} from '../lib/stats'
import { START_RATING } from '../lib/elo'
import { biggestUpset, eloPredictionAccuracy, highestRatingEver } from '../lib/eloStats'
import { characterStats, escapeValue, knockoutsByTableSize, riskProfile, usesAdventuringParty } from '../lib/clankStats'
import { clankMapStats, isClankBoardGame } from '../lib/games/clank'
import { SOULS_TO_WIN, closestCall, fourSoulsCharacterStats, isFourSouls } from '../lib/games/fourSouls'
import { averageWinningScore, catanVariantWinRates, hasBothVariants, isCatan, isCitiesKnightsSession, type VariantRecord } from '../lib/games/catan'
import {
  avgWinningVpByPlayerCount,
  endInfo,
  isRoot,
  rootEndings,
  rootFactionStats,
  rootMapStats,
  rootVagabondStats,
} from '../lib/games/root'
import { CharacterSection, CharacterTable } from '../components/CharacterTable'
import { isClank } from '../lib/achievements'
import { num, pct } from '../lib/format'
import { formatDate, formatMonth } from '../lib/date'
import { withAlpha } from '../lib/colors'
import type { AppData, Player } from '../lib/types'
import { Avatar, EmptyState, PageHeader, PlayerTag, Segmented, Stat } from '../components/ui'
import { PlayerLineChart, PlayerScatterChart, SimpleBarChart } from '../components/charts'

type Tab = 'leaderboard' | 'trends' | 'h2h' | 'games' | 'activity' | 'records'

const TABS: { value: Tab; label: string }[] = [
  { value: 'leaderboard', label: 'Leaderboard' },
  { value: 'trends', label: 'Trends' },
  { value: 'h2h', label: 'Head-to-head' },
  { value: 'games', label: 'Games' },
  { value: 'activity', label: 'Activity' },
  { value: 'records', label: 'Records' },
]

export default function Stats() {
  const { data } = useData()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'leaderboard'
  const gameId = params.get('game') ?? ''
  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }

  if (data.sessions.length === 0) {
    return (
      <>
        <PageHeader title="Stats" />
        <EmptyState icon="📊" title="No stats yet">Log a few games and the numbers will show up here.</EmptyState>
      </>
    )
  }

  const usesScope = tab === 'leaderboard' || tab === 'trends' || tab === 'h2h'
  const scopeGames = tab === 'games' ? data.games : data.games.filter((g) => g.scoring_type !== 'coop' || tab === 'leaderboard')

  return (
    <div className="animate-fade-up">
      <PageHeader title="Stats" />
      <Segmented value={tab} onChange={(v) => set({ tab: v })} options={TABS} className="mb-3" />

      {(usesScope || tab === 'games') && (
        <select
          className="input mb-4"
          value={tab === 'games' ? gameId || mostPlayedGames(data)[0]?.gameId || '' : gameId}
          onChange={(e) => set({ game: e.target.value })}
          aria-label="Game"
        >
          {usesScope && <option value="">All games (overall)</option>}
          {scopeGames.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
      )}

      {tab === 'leaderboard' && <Leaderboard data={data} gameId={gameId} />}
      {tab === 'trends' && <Trends data={data} gameId={gameId} />}
      {tab === 'h2h' && <HeadToHead data={data} gameId={gameId} />}
      {tab === 'games' && <GameTab data={data} gameId={gameId || mostPlayedGames(data)[0]?.gameId || ''} />}
      {tab === 'activity' && <Activity data={data} />}
      {tab === 'records' && <RecordsTab data={data} />}
    </div>
  )
}

function Leaderboard({ data, gameId }: { data: AppData; gameId: string }) {
  const rows = useMemo(() => leaderboard(data, gameId || undefined), [data, gameId])
  const game = data.games.find((g) => g.id === gameId)
  const coop = game?.scoring_type === 'coop'
  if (rows.length === 0) return <EmptyState icon="🏆" title="Nobody has played this yet" />

  if (coop) {
    const sorted = [...rows].sort((a, b) => b.coopPlayed - a.coopPlayed)
    const won = data.sessions.filter((s) => s.game_id === gameId && s.coop_won).length
    const total = data.sessions.filter((s) => s.game_id === gameId).length
    return (
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Team win rate" value={pct(total ? won / total : 0)} sub={`${won} of ${total} games`} />
          <Stat label="Games" value={total} />
        </div>
        <div className="card divide-y divide-slate-200 p-0 dark:divide-white/10">
          {sorted.map((r) => (
            <Link key={r.player.id} to={`/players/${r.player.id}`} className="flex items-center gap-3 px-4 py-3">
              <PlayerTag player={r.player} className="flex-1" />
              <span className="muted text-sm tabular-nums">
                {r.coopWins}/{r.coopPlayed} won · {pct(r.coopPlayed ? r.coopWins / r.coopPlayed : 0)}
              </span>
            </Link>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="card overflow-hidden p-0">
      <div className="muted grid grid-cols-[2rem_1fr_3.5rem_3rem_3.5rem] items-center gap-2 border-b border-slate-200 px-3 py-2 text-[11px] font-bold uppercase tracking-wide sm:grid-cols-[2rem_1fr_4rem_4rem_4rem_4rem] dark:border-white/10">
        <span>#</span>
        <span>Player</span>
        <span className="text-right">Rating</span>
        <span className="text-right">Wins</span>
        <span className="hidden text-right sm:block">Played</span>
        <span className="text-right">Win %</span>
      </div>
      {rows.map((r, i) => (
        <Link
          key={r.player.id}
          to={`/players/${r.player.id}`}
          className="grid grid-cols-[2rem_1fr_3.5rem_3rem_3.5rem] items-center gap-2 border-b border-slate-100 px-3 py-2.5 transition last:border-0 hover:bg-slate-50 sm:grid-cols-[2rem_1fr_4rem_4rem_4rem_4rem] dark:border-white/5 dark:hover:bg-white/5"
          style={i === 0 ? { background: withAlpha(r.player.color, 0.12) } : undefined}
        >
          <span className="text-center font-black">{i === 0 ? <Crown size={18} className="mx-auto text-amber-400" fill="currentColor" /> : i + 1}</span>
          <span className="min-w-0">
            <PlayerTag player={r.player} />
            <span className="muted block pl-9 text-[11px] sm:hidden">{r.played} played</span>
          </span>
          <span className="text-right font-extrabold tabular-nums">{Math.round(r.rating)}</span>
          <span className="text-right tabular-nums">{r.wins}</span>
          <span className="hidden text-right tabular-nums sm:block">{r.played}</span>
          <span className="text-right tabular-nums">{pct(r.winRate)}</span>
        </Link>
      ))}
    </div>
  )
}

function playersIn(data: AppData, gameId?: string): Player[] {
  const ids = new Set<string>()
  for (const s of data.sessions) if (!gameId || s.game_id === gameId) for (const p of s.players) ids.add(p.player_id)
  return data.players.filter((p) => ids.has(p.id))
}

function Trends({ data, gameId }: { data: AppData; gameId: string }) {
  const players = useMemo(() => playersIn(data, gameId || undefined), [data, gameId])
  const wins = useMemo(() => winsOverTime(data, players.map((p) => p.id), gameId || undefined), [data, gameId, players])
  const rating = useMemo(() => ratingOverTime(data, players.map((p) => p.id), gameId || undefined), [data, gameId, players])
  const accuracy = useMemo(() => eloPredictionAccuracy(data, gameId || undefined), [data, gameId])
  return (
    <div className="flex flex-col gap-4">
      <section className="card">
        <h2 className="section-title">Wins over time</h2>
        <PlayerLineChart rows={wins} players={players} stepped />
      </section>
      <section className="card">
        <h2 className="section-title">Rating over time</h2>
        <PlayerLineChart rows={rating} players={players} baseline={START_RATING} />
        {accuracy.rate !== null && (
          <p className="muted mt-3 text-center text-xs">
            Elo picked the winner in <span className="font-bold tabular-nums">{accuracy.correct}</span> of{' '}
            <span className="font-bold tabular-nums">{accuracy.total}</span> games ({pct(accuracy.rate)})
          </p>
        )}
      </section>
    </div>
  )
}

function HeadToHead({ data, gameId }: { data: AppData; gameId: string }) {
  const matrix = useMemo(() => headToHead(data, gameId || undefined), [data, gameId])
  const players = playersIn(data, gameId || undefined).filter((p) => matrix.has(p.id))
  if (players.length < 2) return <EmptyState icon="🤝" title="Need at least two players" />
  return (
    <div className="card overflow-x-auto p-3">
      <p className="muted mb-3 text-xs">How often the row player finished above the column player, when both played.</p>
      <table className="w-full border-separate border-spacing-1 text-center text-sm">
        <thead>
          <tr>
            <th />
            {players.map((p) => (
              <th key={p.id} className="font-normal">
                <Link to={`/players/${p.id}`} className="inline-block" title={p.name}>
                  <Avatar player={p} size={30} />
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {players.map((a) => (
            <tr key={a.id}>
              <th className="pr-1 text-left">
                <Link to={`/players/${a.id}`} className="flex items-center gap-1.5">
                  <Avatar player={a} size={30} />
                  <span className="hidden max-w-[9rem] truncate text-sm font-semibold sm:inline" style={{ color: a.color }} title={a.name}>{a.name}</span>
                </Link>
              </th>
              {players.map((b) => {
                if (a.id === b.id) return <td key={b.id} className="rounded-lg bg-slate-100 dark:bg-white/[0.03]" />
                const c = matrix.get(a.id)?.get(b.id)
                if (!c || c.together === 0) return <td key={b.id} className="muted rounded-lg text-xs">–</td>
                const rate = c.above / c.together
                return (
                  <td
                    key={b.id}
                    className="min-w-12 rounded-lg px-1 py-1.5"
                    style={{ background: withAlpha(rate >= 0.5 ? a.color : b.color, 0.08 + Math.abs(rate - 0.5) * 0.7) }}
                    title={`${a.name} above ${b.name} in ${c.above} of ${c.together}`}
                  >
                    <div className="font-extrabold tabular-nums">{pct(rate)}</div>
                    <div className="muted text-[10px] tabular-nums">
                      {c.above}/{c.together}
                    </div>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function GameTab({ data, gameId }: { data: AppData; gameId: string }) {
  const { players } = useLookups()
  const stats = useMemo(() => gameStats(data, gameId), [data, gameId])
  const fieldStats = useMemo(() => customFieldStats(data, [gameId]), [data, gameId])
  if (!stats) return <EmptyState icon="🎲" title="Pick a game" />
  if (stats.sessions === 0) return <EmptyState icon="🎲" title={`No ${stats.game.name} games yet`} />
  const scoreBased = stats.game.scoring_type === 'high_wins' || stats.game.scoring_type === 'low_wins'

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Games" value={stats.sessions} />
        {scoreBased && <Stat label="Average score" value={num(stats.avgScore)} />}
        {scoreBased && stats.best && (
          <Stat label="Best" value={num(stats.best.score)} sub={<PlayerName id={stats.best.playerId} />} />
        )}
        {scoreBased && stats.worst && (
          <Stat label="Worst" value={num(stats.worst.score)} sub={<PlayerName id={stats.worst.playerId} />} />
        )}
        {stats.coopWinRate !== null && <Stat label="Team win rate" value={pct(stats.coopWinRate)} />}
      </div>

      {stats.game.scoring_type !== 'coop' && (
        <section className="card">
          <h2 className="section-title">Most wins</h2>
          <div className="flex flex-col gap-2">
            {stats.winsByPlayer.map((w, i) => {
              const p = players.get(w.playerId)
              const max = stats.winsByPlayer[0].wins || 1
              return (
                <Link to={`/players/${w.playerId}`} key={w.playerId} className="flex items-center gap-3">
                  <span className="muted w-4 text-sm font-bold">{i + 1}</span>
                  <Avatar player={p} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between text-sm">
                      <span className="truncate font-semibold">{p?.name}</span>
                      <span className="muted tabular-nums">
                        {w.wins} / {w.played} · {pct(w.wins / w.played)}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/5">
                      <div className="h-full rounded-full transition-all" style={{ width: `${(w.wins / max) * 100}%`, background: p?.color }} />
                    </div>
                  </div>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      {scoreBased && stats.distribution.length > 0 && (
        <section className="card">
          <h2 className="section-title">Score distribution</h2>
          <SimpleBarChart data={stats.distribution} xKey="bucket" yKey="count" />
        </section>
      )}

      {isClank(stats.game) && <ClankStats data={data} gameId={gameId} maps={isClankBoardGame(stats.game)} />}
      {isFourSouls(stats.game) && <FourSoulsStats data={data} gameId={gameId} />}
      {isCatan(stats.game) && <CatanStats data={data} gameId={gameId} />}
      {isRoot(stats.game) && <RootStats data={data} gameId={gameId} />}

      {fieldStats.length > 0 && <CustomFieldStats stats={fieldStats} />}
    </div>
  )
}

function ClankStats({ data, gameId, maps }: { data: AppData; gameId: string; maps: boolean }) {
  const { players } = useLookups()
  const mapRows = useMemo(() => (maps ? clankMapStats(data, gameId) : []), [data, gameId, maps])
  const value = useMemo(() => escapeValue(data, gameId), [data, gameId])
  const risk = useMemo(() => riskProfile(data, gameId), [data, gameId])
  const sizes = useMemo(() => knockoutsByTableSize(data, gameId), [data, gameId])
  const characters = useMemo(() => (usesAdventuringParty(data, gameId) ? characterStats(data, gameId) : []), [data, gameId])
  const points = risk.flatMap((r) => {
    const player = players.get(r.playerId)
    return player ? [{ player, x: r.knockoutRate, y: r.winRate }] : []
  })
  const tiles = [
    { label: 'Escaped avg', group: value.escaped },
    { label: 'Rescued avg', group: value.stayedAlive },
    { label: 'Knocked out', group: value.knockedOut },
  ].filter((t) => t.group.count > 0)
  const maxRate = Math.max(0, ...sizes.map((s) => s.knockoutRate)) || 1

  return (
    <>
      {tiles.length > 0 && (
        <div>
          <h2 className="section-title">Escape value</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {tiles.map((t) => (
              <Stat key={t.label} label={t.label} value={num(t.group.avg)} sub={`${t.group.count} ${t.group.count === 1 ? 'time' : 'times'}`} />
            ))}
          </div>
        </div>
      )}

      {points.length > 0 && (
        <section className="card">
          <h2 className="section-title">Risk profile</h2>
          <p className="muted -mt-1 mb-3 text-xs">Right = dies more often, up = wins more often</p>
          <PlayerScatterChart points={points} xLabel="Knocked out" yLabel="Wins" />
        </section>
      )}

      {sizes.length > 0 && (
        <section className="card">
          <h2 className="section-title">Deadliest table size</h2>
          <div className="flex flex-col gap-2">
            {sizes.map((s) => (
              <div key={s.size} className="flex items-center gap-3">
                <span className="w-20 shrink-0 text-sm font-semibold">{s.size} players</span>
                <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-white/5">
                  <div className="h-full rounded-full bg-rose-500 transition-all" style={{ width: `${(s.knockoutRate / maxRate) * 100}%` }} />
                </div>
                <span className="muted w-28 shrink-0 text-right text-xs tabular-nums">
                  {pct(s.knockoutRate)} · {s.games} {s.games === 1 ? 'game' : 'games'}
                </span>
              </div>
            ))}
          </div>
          <p className="muted mt-3 text-xs">Share of players knocked out in the depths, by number of players.</p>
        </section>
      )}

      {mapRows.length > 0 && (
        <section className="card">
          <h2 className="section-title">By map</h2>
          <table className="w-full table-fixed text-sm">
            <thead className="muted text-left text-[11px] uppercase tracking-wide">
              <tr>
                <th className="pb-2 font-bold">Map</th>
                <th className="w-12 pb-2 text-right font-bold">Games</th>
                <th className="w-12 pb-2 text-right font-bold">Win avg</th>
                <th className="w-14 pb-2 text-right font-bold">Escaped</th>
                <th className="w-12 pb-2 text-right font-bold">Depths</th>
              </tr>
            </thead>
            <tbody>
              {mapRows.map((m) => (
                <tr key={m.map?.id ?? 'unknown'} className="border-t border-slate-100 dark:border-white/5">
                  <td className={`py-2 pr-1 leading-tight font-semibold break-words ${m.map ? '' : 'muted'}`}>{m.name}</td>
                  <td className="py-2 text-right tabular-nums">{m.games}</td>
                  <td className="py-2 text-right tabular-nums">{m.avgWinningScore === null ? '–' : num(m.avgWinningScore, 0)}</td>
                  <td className="py-2 text-right tabular-nums">{m.escapeRate === null ? '–' : pct(m.escapeRate)}</td>
                  <td className="py-2 text-right tabular-nums">{m.depthsRate === null ? '–' : pct(m.depthsRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted mt-3 text-xs">Average winning score, and the share of players who escaped or died in the Depths.</p>
        </section>
      )}

      {characters.length > 0 && <CharacterSection subtitle="Adventuring Party" rows={characters} showAvg />}
    </>
  )
}

function FourSoulsStats({ data, gameId }: { data: AppData; gameId: string }) {
  const characters = useMemo(() => fourSoulsCharacterStats(data, gameId), [data, gameId])
  const close = useMemo(() => closestCall(data, gameId), [data, gameId])
  const away = close ? SOULS_TO_WIN - close.souls : 0
  return (
    <>
      {close && (
        <Link to={`/session/${close.session.id}`} className="card flex items-center gap-3 transition hover:border-brand-500/50">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-white/5">
            <Ghost className="text-violet-400" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="muted text-xs font-bold uppercase tracking-wide">Closest call</div>
            <div className="flex min-w-0 items-baseline gap-2">
              <span className="shrink-0 text-xl font-black tabular-nums">
                {close.souls}/{SOULS_TO_WIN} souls
              </span>
              <PlayerName id={close.playerId} />
            </div>
            <div className="muted truncate text-xs">
              {away <= 1 ? 'One soul away from winning' : `${away} souls away from winning`} · {formatDate(close.session.played_at)}
            </div>
          </div>
        </Link>
      )}
      {characters.length > 0 && <CharacterSection subtitle="Four Souls" rows={characters} />}
    </>
  )
}

function CatanStats({ data, gameId }: { data: AppData; gameId: string }) {
  const { players } = useLookups()
  const both = useMemo(() => hasBothVariants(data, gameId), [data, gameId])
  const all = useMemo(() => averageWinningScore(data, gameId), [data, gameId])
  const base = useMemo(() => (both ? averageWinningScore(data, gameId, (s) => !isCitiesKnightsSession(s)) : null), [data, gameId, both])
  const ck = useMemo(() => (both ? averageWinningScore(data, gameId, isCitiesKnightsSession) : null), [data, gameId, both])
  const rows = useMemo(() => (both ? catanVariantWinRates(data, gameId) : []), [data, gameId, both])
  const cell = (v: VariantRecord) =>
    v.played ? (
      <>
        {pct(v.wins / v.played)} <span className="muted text-[11px]">{v.wins}/{v.played}</span>
      </>
    ) : (
      <span className="muted">–</span>
    )
  const sub = (x: { games: number }) => `${x.games} ${x.games === 1 ? 'win' : 'wins'}`

  return (
    <>
      {all && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label="Avg winning score" value={num(all.avg)} sub={sub(all)} />
          {base && <Stat label="Base game" value={num(base.avg)} sub={`avg winning score · ${sub(base)}`} />}
          {ck && <Stat label="Cities & Knights" value={num(ck.avg)} sub={`avg winning score · ${sub(ck)}`} />}
        </div>
      )}
      {rows.length > 0 && (
        <section className="card">
          <h2 className="section-title">Base vs Cities &amp; Knights</h2>
          <table className="w-full table-fixed text-sm">
            <thead className="muted text-left text-[11px] uppercase tracking-wide">
              <tr>
                <th className="pb-2 font-bold">Player</th>
                <th className="w-24 pb-2 text-right font-bold">Base</th>
                <th className="w-24 pb-2 text-right font-bold">C&amp;K</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const p = players.get(r.playerId)
                return (
                  <tr key={r.playerId} className="border-t border-slate-100 dark:border-white/5">
                    <td className="py-2 pr-1">
                      <Link to={`/players/${r.playerId}`} className="flex min-w-0 items-center gap-2">
                        <Avatar player={p} size={24} />
                        <span className="min-w-0 truncate font-semibold" title={p?.name}>{p?.name}</span>
                      </Link>
                    </td>
                    <td className="py-2 text-right tabular-nums">{cell(r.base)}</td>
                    <td className="py-2 text-right tabular-nums">{cell(r.citiesKnights)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="muted mt-3 text-xs">Win rate (wins / games) in each version.</p>
        </section>
      )}
    </>
  )
}

function RootStats({ data, gameId }: { data: AppData; gameId: string }) {
  const factions = useMemo(() => rootFactionStats(data, gameId), [data, gameId])
  const vagabonds = useMemo(() => rootVagabondStats(data, gameId), [data, gameId])
  const endings = useMemo(() => rootEndings(data, gameId), [data, gameId])
  const maps = useMemo(() => rootMapStats(data, gameId), [data, gameId])
  const bySize = useMemo(() => avgWinningVpByPlayerCount(data, gameId), [data, gameId])

  return (
    <>
      {factions.length > 0 && (
        <CharacterSection title="Factions" label="Faction" subtitle="Root · Avg = average VP" rows={factions} showAvg />
      )}

      {vagabonds.length > 0 && (
        <CharacterSection title="Vagabond characters" label="Vagabond" subtitle="Games played as each Vagabond" rows={vagabonds} />
      )}

      {endings.total > 0 && (
        <section className="card">
          <h2 className="section-title">How games ended</h2>
          <div className="flex flex-col gap-2">
            {endings.rows.map((r) => {
              const info = endInfo(r.end)
              return (
                <div key={r.end} className="flex items-center gap-3">
                  <span className="w-28 shrink-0 text-sm font-semibold">
                    <span aria-hidden="true">{info.icon}</span> {info.label}
                  </span>
                  <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-white/5">
                    <div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${r.share * 100}%` }} />
                  </div>
                  <span className="muted w-20 shrink-0 text-right text-xs tabular-nums">
                    {r.count} · {pct(r.share)}
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {maps.length > 0 && (
        <section className="card">
          <h2 className="section-title">Win rate by map</h2>
          <table className="w-full table-fixed text-sm">
            <thead className="muted text-left text-[11px] uppercase tracking-wide">
              <tr>
                <th className="w-20 pb-2 font-bold">Map</th>
                <th className="w-14 pb-2 text-right font-bold">Games</th>
                <th className="pb-2 pl-3 font-bold">Best faction</th>
              </tr>
            </thead>
            <tbody>
              {maps.map((m) => (
                <tr key={m.map} className="border-t border-slate-100 dark:border-white/5">
                  <td className="py-2 font-semibold">{m.name}</td>
                  <td className="py-2 text-right tabular-nums">{m.games}</td>
                  <td className="py-2 pl-3">
                    {m.best ? (
                      <span className="block min-w-0 leading-tight">
                        <span className="block font-semibold break-words" style={{ color: m.best.faction.color }}>
                          <span aria-hidden="true">{m.best.faction.icon}</span> {m.best.faction.name}
                        </span>
                        <span className="muted text-xs tabular-nums">
                          {pct(m.best.winRate)} {m.best.wins}/{m.best.played}
                        </span>
                      </span>
                    ) : (
                      <span className="muted">–</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted mt-3 text-xs">The faction that wins most often on each map (win rate, wins / games).</p>
        </section>
      )}

      {bySize.length > 0 && (
        <section className="card">
          <h2 className="section-title">Average winning VP</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {bySize.map((r) => (
              <Stat
                key={r.players}
                label={`${r.players} players`}
                value={num(r.avg)}
                sub={`${r.games} ${r.games === 1 ? 'game' : 'games'}`}
              />
            ))}
          </div>
        </section>
      )}
    </>
  )
}

// The character table is shared by every game with characters; re-exported for older imports.
export { CharacterTable }

export function CustomFieldStats({ stats, single }: { stats: ReturnType<typeof customFieldStats>; single?: boolean }) {
  const { players } = useLookups()
  return (
    <section className="card">
      <h2 className="section-title">Custom stats</h2>
      <div className="flex flex-col gap-5">
        {stats.map(({ field, perPlayer }) => (
          <div key={field.key}>
            <div className="mb-2 text-sm font-bold">
              {field.label}
              <span className="muted ml-1.5 text-xs font-normal">
                {field.type === 'boolean' ? 'rate (times)' : field.type === 'number' ? 'average (total)' : 'most common'}
              </span>
            </div>
            {perPlayer.length === 0 ? (
              <div className="muted text-sm">No data yet.</div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {[...perPlayer]
                  .sort((a, b) => (b.rate ?? b.avg ?? 0) - (a.rate ?? a.avg ?? 0))
                  .map((r) => {
                    const p = players.get(r.playerId)
                    let value = ''
                    let fill = 0
                    if (field.type === 'boolean') {
                      value = `${pct(r.rate ?? 0)} (${r.trueCount})`
                      fill = r.rate ?? 0
                    } else if (field.type === 'number') {
                      value = `${num(r.avg)} (${num(r.total)})`
                      const maxAvg = Math.max(...perPlayer.map((x) => x.avg ?? 0)) || 1
                      fill = (r.avg ?? 0) / maxAvg
                    } else {
                      const top = Object.entries(r.counts ?? {}).sort((a, b) => b[1] - a[1])[0]
                      value = top ? `${top[0]} ×${top[1]}` : '–'
                      fill = top ? top[1] / r.entries : 0
                    }
                    return (
                      <div key={r.playerId} className="flex items-center gap-2">
                        {!single && <Avatar player={p} size={24} />}
                        <div className="h-6 flex-1 overflow-hidden rounded-lg bg-slate-200 dark:bg-white/5">
                          <div
                            className="flex h-full items-center rounded-lg px-2 text-xs font-bold whitespace-nowrap text-white transition-all"
                            style={{ width: `${Math.max(fill * 100, 2)}%`, background: p?.color }}
                          />
                        </div>
                        <span className="w-24 text-right text-xs font-semibold tabular-nums">{value}</span>
                      </div>
                    )
                  })}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

function Activity({ data }: { data: AppData }) {
  const { games } = useLookups()
  const months = useMemo(() => activityByMonth(data), [data])
  const top = useMemo(
    () => mostPlayedGames(data).slice(0, 8).map((g) => ({ name: games.get(g.gameId)?.name ?? '?', count: g.count })),
    [data, games],
  )
  const busiest = months.reduce((a, b) => (b.count > (a?.count ?? -1) ? b : a), months[0])
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Stat label="Total games" value={data.sessions.length} />
        <Stat label="Different games" value={new Set(data.sessions.map((s) => s.game_id)).size} />
        {busiest && <Stat label="Busiest month" value={busiest.count} sub={formatMonth(busiest.month)} />}
      </div>
      <section className="card">
        <h2 className="section-title">Games per month</h2>
        <SimpleBarChart data={months} xKey="month" yKey="count" xFormatter={formatMonth} />
      </section>
      <section className="card">
        <h2 className="section-title">Most played</h2>
        <SimpleBarChart
          data={top}
          xKey="name"
          yKey="count"
          horizontal
          height={Math.max(120, top.length * 36)}
          colors={['#8b5cf6', '#a855f7', '#c026d3', '#db2777', '#e11d48', '#f97316', '#f59e0b', '#84cc16']}
        />
      </section>
    </div>
  )
}

function RecordsTab({ data }: { data: AppData }) {
  const r = useMemo(() => records(data), [data])
  const upset = useMemo(() => biggestUpset(data), [data])
  const peak = useMemo(() => highestRatingEver(data), [data])
  const items = [
    r.highestScore && {
      icon: <Trophy className="text-amber-400" />,
      title: 'Highest score ever',
      value: num(r.highestScore.score),
      playerId: r.highestScore.playerId,
      detail: `${r.highestScore.game.name} · ${formatDate(r.highestScore.session.played_at)}`,
      link: `/session/${r.highestScore.session.id}`,
    },
    r.biggestMargin && {
      icon: <Zap className="text-yellow-400" />,
      title: 'Biggest winning margin',
      value: `+${num(r.biggestMargin.margin)}`,
      playerId: r.biggestMargin.playerId,
      detail: `${r.biggestMargin.game.name} · ${formatDate(r.biggestMargin.session.played_at)}`,
      link: `/session/${r.biggestMargin.session.id}`,
    },
    r.closestWin && {
      icon: <Target className="text-sky-400" />,
      title: 'Closest win',
      value: `+${num(r.closestWin.margin)}`,
      playerId: r.closestWin.playerId,
      detail: `${r.closestWin.game.name} · ${formatDate(r.closestWin.session.played_at)}`,
      link: `/session/${r.closestWin.session.id}`,
    },
    upset && {
      icon: <Sparkles className="text-fuchsia-400" />,
      title: 'Biggest upset',
      value: chance(upset.chance),
      playerId: upset.playerId,
      detail: `won ${upset.game.name} on ${formatDate(upset.session.played_at)} with a ${chance(upset.chance)} chance`,
      link: `/session/${upset.session.id}`,
    },
    peak && {
      icon: <Mountain className="text-emerald-400" />,
      title: 'Highest rating ever',
      value: String(Math.round(peak.rating)),
      playerId: peak.playerId,
      detail: `Reached on ${formatDate(peak.date)}`,
      link: `/session/${peak.sessionId}`,
    },
    r.longestWinStreak && {
      icon: <Flame className="text-orange-500" />,
      title: 'Longest win streak',
      value: `${r.longestWinStreak.length} wins`,
      playerId: r.longestWinStreak.playerId,
      link: `/players/${r.longestWinStreak.playerId}`,
    },
    r.longestLossStreak && {
      icon: <Snowflake className="text-cyan-400" />,
      title: 'Longest losing streak',
      value: `${r.longestLossStreak.length} losses`,
      playerId: r.longestLossStreak.playerId,
      link: `/players/${r.longestLossStreak.playerId}`,
    },
  ].filter(Boolean) as { icon: React.ReactNode; title: string; value: string; playerId: string; detail?: string; link: string }[]

  if (items.length === 0) return <EmptyState icon={<TrendingUp className="mx-auto" />} title="No records yet" />
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {items.map((it) => (
        <Link key={it.title} to={it.link} className="card flex items-center gap-3 transition hover:border-brand-500/50">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-white/5">{it.icon}</div>
          <div className="min-w-0 flex-1">
            <div className="muted text-xs font-bold uppercase tracking-wide">{it.title}</div>
            <div className="flex min-w-0 items-baseline gap-2">
              <span className="shrink-0 text-xl font-black tabular-nums">{it.value}</span>
              <PlayerName id={it.playerId} />
            </div>
            {it.detail && <div className="muted truncate text-xs">{it.detail}</div>}
          </div>
        </Link>
      ))}
    </div>
  )
}

/** A win probability as a percentage; never rounds a real chance down to 0%. */
function chance(p: number) {
  return p > 0 && p < 0.01 ? '<1%' : pct(p)
}

function PlayerName({ id }: { id: string }) {
  const { players } = useLookups()
  const p = players.get(id)
  return (
    <span className="inline-block max-w-full min-w-0 truncate align-bottom font-semibold" style={{ color: p?.color }} title={p?.name}>
      {p?.name}
    </span>
  )
}
