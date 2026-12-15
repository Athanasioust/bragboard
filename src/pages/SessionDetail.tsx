import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Crown, Ghost, Pencil, Trash2 } from 'lucide-react'
import { useData, useLookups } from '../state/DataContext'
import { formatDate } from '../lib/date'
import { num, ordinal } from '../lib/format'
import { withAlpha } from '../lib/colors'
import { winningMargin } from '../lib/stats'
import { SCORING_LABELS } from '../lib/types'
import {
  ADVENTURING_PARTY,
  OUTCOME_FIELD_KEYS,
  OUTCOME_KEY,
  findCharacter,
  findExpansion,
  hasExpansion,
  isClank,
  isClankOutcomeGame,
  outcomeFromValues,
  outcomeInfo,
  sessionCharacter,
} from '../lib/clank'
import { clankMapName, isClankBoardGame } from '../lib/games/clank'
import { SOULS_TO_WIN, fourSoulsCharacterOf, isFourSouls, soulsOf } from '../lib/games/fourSouls'
import { CITIES_KNIGHTS, catanExpansionName, catanTarget, isCatan, isCitiesKnightsSession } from '../lib/games/catan'
import { endInfo, factionOf, findFaction, findMap, findVagabond, isRoot, rootOptions, vagabondOf } from '../lib/games/root'
import { Avatar, ConfirmDialog, EmptyState, ErrorText, errorMessage } from '../components/ui'

export default function SessionDetail() {
  const { id } = useParams()
  const { data, isAdmin, deleteSession, loading } = useData()
  const { players, games } = useLookups()
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const session = data.sessions.find((s) => s.id === id)
  if (!session) return loading ? null : <EmptyState icon="🔍" title="Game not found" />
  const game = games.get(session.game_id)
  const sorted = [...session.players].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
  const scoreBased = game?.scoring_type === 'high_wins' || game?.scoring_type === 'low_wins'
  const margin = game ? winningMargin(session, game) : null
  const outcomeGame = isClankOutcomeGame(game)
  const party = !!game && isClank(game) && hasExpansion(session, ADVENTURING_PARTY)
  const clankBoard = isClankBoardGame(game)
  const fourSouls = isFourSouls(game)
  const catan = isCatan(game)
  const citiesKnights = catan && isCitiesKnightsSession(session)
  const root = isRoot(game)
  const rootOpts = root ? rootOptions(session) : null
  // Outcome games show one outcome label instead of three separate yes/no values.
  const fields = (game?.custom_fields ?? []).filter(
    (f) => !(outcomeGame && (OUTCOME_FIELD_KEYS as readonly string[]).includes(f.key)) && f.key !== OUTCOME_KEY,
  )

  async function remove() {
    setBusy(true)
    try {
      await deleteSession(session!.id)
      navigate('/history', { replace: true })
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <div className="animate-fade-up">
      <button className="btn-ghost -ml-3 mb-2" onClick={() => navigate(-1)}>
        <ArrowLeft size={18} /> Back
      </button>

      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">{game?.name}</h1>
          <div className="muted text-sm">
            {formatDate(session.played_at, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </div>
          {game && <div className="muted text-xs">{SCORING_LABELS[game.scoring_type]}</div>}
          {(clankBoard || party) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {clankBoard && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold dark:bg-white/10">
                  🗺️ {clankMapName(session)}
                </span>
              )}
              {party && (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-500/15 px-2.5 py-0.5 text-xs font-bold text-brand-600 dark:text-brand-400">
                  🧭 {findExpansion(ADVENTURING_PARTY)?.name}
                </span>
              )}
            </div>
          )}
          {catan && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {citiesKnights && (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-500/15 px-2.5 py-0.5 text-xs font-bold text-brand-600 dark:text-brand-400">
                  🏰 {catanExpansionName(CITIES_KNIGHTS)}
                </span>
              )}
              <span className="inline-flex items-center rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold dark:bg-white/10">
                Target {catanTarget(session.expansions)} VP
              </span>
            </div>
          )}
          {root && rootOpts && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                {endInfo(rootOpts.end).icon} {endInfo(rootOpts.end).badge}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold dark:bg-white/10">
                🗺️ {findMap(rootOpts.map)?.name} map
              </span>
            </div>
          )}
        </div>
        {isAdmin && (
          <div className="flex gap-1">
            <Link to={`/log/${session.id}`} className="btn-secondary p-2.5" aria-label="Edit">
              <Pencil size={18} />
            </Link>
            <button className="btn-secondary p-2.5 text-red-500" onClick={() => setConfirm(true)} aria-label="Delete">
              <Trash2 size={18} />
            </button>
          </div>
        )}
      </div>

      {game?.scoring_type === 'coop' && (
        <div
          className={`mb-4 rounded-2xl p-4 text-center text-xl font-extrabold ${
            session.coop_won ? 'bg-green-500/15 text-green-600 dark:text-green-400' : 'bg-red-500/15 text-red-600 dark:text-red-400'
          }`}
        >
          {session.coop_won ? '🎉 The team won!' : '💀 The game won this time'}
        </div>
      )}

      <div className="flex flex-col gap-2">
        {sorted.map((sp) => {
          const p = players.get(sp.player_id)
          const outcome = outcomeGame ? outcomeFromValues(sp.custom_values) : null
          const character = party ? findCharacter(sessionCharacter(session, sp)) : undefined
          const fsCharacter = fourSouls ? fourSoulsCharacterOf(sp.custom_values) : null
          const souls = fourSouls ? soulsOf(sp.custom_values) : null
          const faction = root ? findFaction(factionOf(sp.custom_values)) : undefined
          const vagabond = root ? findVagabond(vagabondOf(sp.custom_values)) : undefined
          const chips = fields.filter((f) => {
            const v = sp.custom_values?.[f.key]
            return !(v === undefined || v === null || v === '' || v === false)
          })
          return (
            <div
              key={sp.player_id}
              className="card flex flex-col gap-2"
              style={sp.is_winner && game?.scoring_type !== 'coop' ? { borderColor: p?.color, background: withAlpha(p?.color ?? '#888', 0.1) } : undefined}
            >
              <div className="flex items-center gap-3">
                {game?.scoring_type !== 'coop' && (
                  <div className="w-8 text-center text-sm font-extrabold muted">{sp.rank ? ordinal(sp.rank) : ''}</div>
                )}
                <Avatar player={p} size={42} />
                <Link to={`/players/${sp.player_id}`} className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5 text-lg font-bold" style={{ color: p?.color }} title={p?.name}>
                    <span className="min-w-0 truncate">{p?.name}</span>
                    {sp.is_winner && game?.scoring_type !== 'coop' && <Crown size={18} className="shrink-0 text-amber-400" fill="currentColor" />}
                  </div>
                  {character && (
                    <div className="muted truncate text-xs font-semibold" title={character.name}>
                      {character.icon} {character.name}
                    </div>
                  )}
                  {faction && (
                    <div className="truncate text-xs font-bold" style={{ color: faction.color }} title={faction.name}>
                      <span aria-hidden="true">{faction.icon}</span> {faction.name}
                      {vagabond && <span className="muted font-semibold"> · {vagabond.name}</span>}
                    </div>
                  )}
                  {fsCharacter && (
                    <div className="muted truncate text-xs font-semibold" title={fsCharacter}>
                      {fsCharacter}
                    </div>
                  )}
                </Link>
                {scoreBased && <div className="text-2xl font-black tabular-nums">{num(sp.score)}</div>}
                {souls !== null && (
                  <div
                    className={`flex shrink-0 items-center gap-1 text-sm font-extrabold tabular-nums ${souls >= SOULS_TO_WIN ? 'text-amber-500' : ''}`}
                    aria-label={`${souls} of ${SOULS_TO_WIN} souls`}
                  >
                    <Ghost size={16} aria-hidden="true" />
                    {souls}/{SOULS_TO_WIN} souls
                  </div>
                )}
              </div>
              {(outcome || chips.length > 0) && (
                <div className="flex flex-wrap gap-1.5 pl-11">
                  {outcome && (
                    <span className="chip border-slate-300 py-0.5 text-xs font-bold dark:border-white/15">
                      {outcomeInfo(outcome).icon} {outcomeInfo(outcome).label}
                    </span>
                  )}
                  {chips.map((f) => {
                    const v = sp.custom_values?.[f.key]
                    return (
                      <span key={f.key} className="chip border-slate-300 py-0.5 text-xs dark:border-white/15">
                        {f.type === 'boolean' ? `✓ ${f.label}` : `${f.label}: ${v}`}
                      </span>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {margin && margin.margin > 0 && (!root || !rootOpts || rootOpts.end === 'points') && (
        <div className="muted mt-3 text-center text-sm">Won by {num(margin.margin)} point{margin.margin === 1 ? '' : 's'}</div>
      )}

      {session.notes && (
        <div className="card mt-4">
          <div className="label">Notes</div>
          <p className="whitespace-pre-wrap">{session.notes}</p>
        </div>
      )}

      <ErrorText>{error}</ErrorText>

      <ConfirmDialog
        open={confirm}
        title="Delete this game?"
        message={`This removes the ${game?.name} game from ${formatDate(session.played_at)} and all its scores. This can't be undone.`}
        busy={busy}
        onConfirm={remove}
        onCancel={() => setConfirm(false)}
      />
    </div>
  )
}
