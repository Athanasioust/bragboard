import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Check, Crown, Lock, Plus, SlidersHorizontal, Trophy, X } from 'lucide-react'
import { useData } from '../state/DataContext'
import { computeResults, isKnockedOut, type ComputedResult } from '../lib/scoring'
import { todayISO } from '../lib/date'
import { ordinal } from '../lib/format'
import { withAlpha, contrastText } from '../lib/colors'
import type { CustomField, CustomValue, CustomValues, Game } from '../lib/types'
import {
  ADVENTURING_PARTY,
  AP_CHARACTERS,
  CHARACTER_KEY,
  CLANK_OUTCOMES,
  OUTCOME_FIELD_KEYS,
  OUTCOME_KEY,
  characterOf,
  findExpansion,
  isClank,
  isClankOutcomeGame,
  outcomeFromValues,
  outcomeToValues,
  type ClankOutcome,
} from '../lib/clank'
import { Avatar, EmptyState, ErrorText, PageHeader, errorMessage } from '../components/ui'
import { celebrate } from '../components/confetti'

export default function LogGame() {
  const { id: editId } = useParams()
  const { data, isAdmin, saveSession, mode, loading } = useData()
  const navigate = useNavigate()
  const editing = editId ? data.sessions.find((s) => s.id === editId) : undefined

  // Games sorted by most recently played, so the usual ones are first.
  const games = useMemo(() => {
    const last = new Map<string, string>()
    for (const s of data.sessions) last.set(s.game_id, s.played_at)
    return [...data.games].sort(
      (a, b) => (last.get(b.id) ?? '').localeCompare(last.get(a.id) ?? '') || a.name.localeCompare(b.name),
    )
  }, [data])

  const [gameId, setGameId] = useState<string>('')
  const [date, setDate] = useState(todayISO())
  const [selected, setSelected] = useState<string[]>([])
  const [scores, setScores] = useState<Record<string, string>>({})
  const [winners, setWinners] = useState<string[]>([])
  const [coopWon, setCoopWon] = useState<boolean | null>(null)
  const [custom, setCustom] = useState<Record<string, CustomValues>>({})
  const [expansions, setExpansions] = useState<string[]>([])
  const [notes, setNotes] = useState('')
  const [override, setOverride] = useState(false)
  const [manual, setManual] = useState<Record<string, { rank: number; is_winner: boolean }>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [initialized, setInitialized] = useState(false)

  const game: Game | undefined = data.games.find((g) => g.id === gameId)

  // Initialise: editing loads the session, otherwise default to the last played game.
  useEffect(() => {
    if (initialized || data.games.length === 0) return
    if (editId) {
      if (!editing) return
      setGameId(editing.game_id)
      setDate(editing.played_at)
      setSelected(editing.players.map((p) => p.player_id))
      setScores(Object.fromEntries(editing.players.map((p) => [p.player_id, p.score == null ? '' : String(p.score)])))
      setWinners(editing.players.filter((p) => p.is_winner).map((p) => p.player_id))
      setCoopWon(editing.coop_won)
      const g = data.games.find((x) => x.id === editing.game_id)
      setCustom(
        Object.fromEntries(
          editing.players.map((p) => {
            const values = p.custom_values ?? {}
            // Old Clank! sessions only have the booleans: preselect the outcome they stand for.
            const outcome = isClankOutcomeGame(g) ? outcomeFromValues(values) : null
            return [p.player_id, outcome ? { ...values, ...outcomeToValues(outcome) } : values]
          }),
        ),
      )
      setExpansions(g && isClank(g) && Array.isArray(editing.expansions) ? editing.expansions : [])
      setNotes(editing.notes ?? '')
      if (g) {
        const auto = computeResults(
          g.scoring_type,
          editing.players.map((p) => ({ player_id: p.player_id, score: p.score })),
          { winners: editing.players.filter((p) => p.is_winner).map((p) => p.player_id), coopWon: editing.coop_won },
        )
        const differs = auto.some((r) => {
          const p = editing.players.find((x) => x.player_id === r.player_id)!
          return p.rank !== r.rank || p.is_winner !== r.is_winner
        })
        if (differs) {
          setOverride(true)
          setManual(Object.fromEntries(editing.players.map((p) => [p.player_id, { rank: p.rank ?? 1, is_winner: p.is_winner }])))
        }
      }
    } else if (games[0]) {
      pickGame(games[0].id)
    }
    setInitialized(true)
  }, [data.games.length, editing, initialized])

  function pickGame(id: string) {
    if (id !== gameId) {
      // Expansions and their characters belong to the game that was picked.
      setExpansions([])
      setCustom((c) => Object.fromEntries(Object.entries(c).map(([pid, v]) => [pid, withoutCharacter(v)])))
    }
    setGameId(id)
    setOverride(false)
    setWinners([])
    setCoopWon(null)
    if (!editId) {
      // Preselect whoever played this game last time.
      const last = [...data.sessions].reverse().find((s) => s.game_id === id)
      const active = new Set(data.players.filter((p) => !p.archived).map((p) => p.id))
      if (last) setSelected(last.players.map((p) => p.player_id).filter((pid) => active.has(pid)))
    }
  }

  function togglePlayer(pid: string) {
    setSelected((cur) => (cur.includes(pid) ? cur.filter((x) => x !== pid) : [...cur, pid]))
    setWinners((w) => w.filter((x) => x !== pid))
    // A player who leaves the table frees their character.
    setCustom((c) => (c[pid] ? { ...c, [pid]: withoutCharacter(c[pid]) } : c))
  }

  const clank = !!game && isClank(game)
  const outcomeGame = isClankOutcomeGame(game)
  const party = clank && expansions.includes(ADVENTURING_PARTY)

  function toggleParty() {
    if (party) {
      setExpansions((e) => e.filter((x) => x !== ADVENTURING_PARTY))
      setCustom((c) => Object.fromEntries(Object.entries(c).map(([pid, v]) => [pid, withoutCharacter(v)])))
    } else {
      setExpansions((e) => [...e, ADVENTURING_PARTY])
    }
  }

  function setOutcome(pid: string, outcome: ClankOutcome) {
    setCustom((c) => ({ ...c, [pid]: { ...(c[pid] ?? {}), ...outcomeToValues(outcome) } }))
  }

  function setCharacter(pid: string, characterId: string) {
    setCustom((c) => {
      const rest = withoutCharacter(c[pid] ?? {})
      return { ...c, [pid]: characterId ? { ...rest, [CHARACTER_KEY]: characterId } : rest }
    })
  }

  /** Characters picked by the selected players, character id -> player id. */
  const takenBy = new Map<string, string>()
  if (party) {
    for (const pid of selected) {
      const ch = characterOf({ custom_values: custom[pid] ?? {} })
      if (ch && !takenBy.has(ch)) takenBy.set(ch, pid)
    }
  }

  // A player knocked out in the depths (Clank!) always scores 0, whatever was typed.
  const knockedOut = (pid: string) => isKnockedOut(game, custom[pid])
  const scoreFor = (pid: string, raw: string | undefined) => (knockedOut(pid) ? 0 : parseScore(raw))
  const parsed = (pid: string) => scoreFor(pid, scores[pid])
  const rootRef = useRef<HTMLDivElement>(null)

  const auto: ComputedResult[] = useMemo(
    () =>
      game
        ? computeResults(
            game.scoring_type,
            selected.map((pid) => ({ player_id: pid, score: parsed(pid) })),
            { winners, coopWon },
          )
        : [],
    [game, selected, scores, winners, coopWon, custom],
  )

  const results: ComputedResult[] = override
    ? selected.map((pid) => ({
        player_id: pid,
        rank: manual[pid]?.rank ?? auto.find((r) => r.player_id === pid)?.rank ?? 1,
        is_winner: manual[pid]?.is_winner ?? false,
      }))
    : auto

  function enableOverride() {
    setManual(Object.fromEntries(auto.map((r) => [r.player_id, { rank: r.rank, is_winner: r.is_winner }])))
    setOverride(true)
  }

  // The visible players in a stable order: by rank once scores are entered.
  const orderedPlayers = selected
  const activePlayers = data.players.filter((p) => !p.archived || selected.includes(p.id))

  async function save() {
    if (!game) return setError('Pick a game first.')
    if (selected.length === 0) return setError('Pick at least one player.')
    if (game.scoring_type === 'coop' && coopWon === null) return setError('Did you win or lose?')
    if (game.scoring_type === 'win_loss' && !override && winners.length === 0) return setError('Tap who won.')
    if (outcomeGame) {
      const missing = selected.find((pid) => outcomeFromValues(custom[pid]) === null)
      if (missing) return setError(`Pick how ${data.players.find((p) => p.id === missing)?.name ?? 'every player'} ended the game`)
    }
    if (party) {
      const chars = selected.map((pid) => characterOf({ custom_values: custom[pid] ?? {} })).filter(Boolean)
      if (new Set(chars).size !== chars.length) return setError('Each character can only be played by one player.')
    }
    const saveExpansions = clank ? expansions.filter((e) => findExpansion(e)) : []
    setError(null)
    // Read typed values from the fields themselves: some mobile keyboards can leave
    // React state behind what the field shows (IME composition, autofill).
    const root = rootRef.current
    const liveScores: Record<string, string> = { ...scores }
    for (const pid of selected) {
      const el = root?.querySelector<HTMLInputElement>(`input[data-score-for="${pid}"]`)
      if (el) liveScores[pid] = el.value
    }
    const liveNotes = root?.querySelector<HTMLTextAreaElement>('#notes')?.value ?? notes
    const finalResults = override
      ? results
      : computeResults(game.scoring_type, selected.map((pid) => ({ player_id: pid, score: scoreFor(pid, liveScores[pid]) })), { winners, coopWon })
    setScores(liveScores)
    setNotes(liveNotes)
    setSaving(true)
    try {
      const id = await saveSession(
        {
          id: editId,
          game_id: game.id,
          played_at: date,
          notes: liveNotes.trim() || null,
          coop_won: game.scoring_type === 'coop' ? coopWon : null,
          expansions: saveExpansions,
        },
        finalResults.map((r) => ({
          player_id: r.player_id,
          score: game.scoring_type === 'high_wins' || game.scoring_type === 'low_wins' ? scoreFor(r.player_id, liveScores[r.player_id]) : null,
          rank: r.rank,
          is_winner: r.is_winner,
          custom_values: cleanCustom(custom[r.player_id] ?? {}, game, saveExpansions),
        })),
      )
      const winnerColors = finalResults
        .filter((r) => r.is_winner)
        .map((r) => data.players.find((p) => p.id === r.player_id)?.color)
        .filter(Boolean) as string[]
      celebrate(winnerColors)
      navigate(`/session/${id}`, { replace: true })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Log a game" />
        <EmptyState icon={<Lock className="mx-auto" />} title="Admin only">
          {mode === 'demo' ? 'Connect Supabase to start logging games.' : 'Log in as admin in '}
          {mode !== 'demo' && <Link className="font-semibold text-brand-500" to="/settings">Settings</Link>}
        </EmptyState>
      </>
    )
  }
  if (editId && !editing && !loading) {
    return <EmptyState icon="🔍" title="Session not found" />
  }
  if (data.games.length === 0) {
    return (
      <EmptyState icon="🎲" title="No games yet">
        <Link to="/games" className="font-semibold text-brand-500">Add a game</Link> first.
      </EmptyState>
    )
  }

  const scoreBased = game?.scoring_type === 'high_wins' || game?.scoring_type === 'low_wins'
  // The outcome picker replaces the separate escaped / knocked out / mastery chips.
  const otherFields = (game?.custom_fields ?? []).filter(
    (f) => !(outcomeGame && (OUTCOME_FIELD_KEYS as readonly string[]).includes(f.key)) && f.key !== OUTCOME_KEY,
  )

  return (
    <div className="animate-fade-up" ref={rootRef}>
      <PageHeader title={editId ? 'Edit game' : 'Log a game'} />

      {/* Game */}
      <section className="mb-5">
        <div className="label">Game</div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {games.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => pickGame(g.id)}
              className={`flex min-h-14 items-center gap-2 rounded-2xl border px-3 py-2 text-left text-sm font-bold transition active:scale-[0.97] ${
                g.id === gameId
                  ? 'border-brand-500 bg-brand-500/15 text-brand-700 ring-2 ring-brand-500/40 dark:text-white'
                  : 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/5'
              }`}
            >
              {g.image_url ? (
                <img src={g.image_url} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
              ) : (
                <span className="text-xl">🎲</span>
              )}
              <span className="line-clamp-2">{g.name}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Date */}
      <section className="mb-5">
        <label className="label" htmlFor="date">Date</label>
        <input id="date" type="date" className="input" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
      </section>

      {/* Expansions (Clank! only) */}
      {clank && (
        <section className="mb-5">
          <div className="label">Expansions</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={party}
              onClick={toggleParty}
              className={`chip min-h-11 px-4 text-sm font-bold ${
                party ? 'border-brand-500 bg-brand-500/15 text-brand-600 dark:text-white' : 'border-slate-300 dark:border-white/15'
              }`}
            >
              {party ? <Check size={16} /> : <Plus size={16} />}
              {findExpansion(ADVENTURING_PARTY)?.name}
            </button>
          </div>
          {party && <p className="muted mt-1.5 text-xs">Pick a character for each player, or keep the standard deck.</p>}
        </section>
      )}

      {/* Players */}
      <section className="mb-5">
        <div className="label">Who played?</div>
        <div className="flex flex-wrap gap-2">
          {activePlayers.map((p) => {
            const on = selected.includes(p.id)
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => togglePlayer(p.id)}
                className="flex min-h-12 max-w-full min-w-0 items-center gap-2 rounded-full border-2 py-1.5 pr-4 pl-1.5 text-base font-bold transition active:scale-95"
                title={p.name}
                style={{
                  borderColor: on ? p.color : 'transparent',
                  background: on ? withAlpha(p.color, 0.18) : undefined,
                }}
              >
                <Avatar player={p} size={34} />
                <span className={`min-w-0 truncate ${on ? '' : 'muted'}`}>{p.name}</span>
                {on && <Check size={16} className="shrink-0" style={{ color: p.color }} />}
              </button>
            )
          })}
          {activePlayers.length === 0 && (
            <Link to="/players" className="btn-secondary">Add players first</Link>
          )}
        </div>
      </section>

      {/* Coop result */}
      {game?.scoring_type === 'coop' && selected.length > 0 && (
        <section className="mb-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setCoopWon(true)}
            className={`flex h-16 items-center justify-center gap-2 rounded-2xl text-lg font-extrabold transition active:scale-95 ${
              coopWon === true ? 'bg-green-500 text-white shadow-lg shadow-green-500/30' : 'bg-slate-200 dark:bg-white/5'
            }`}
          >
            <Trophy size={22} /> We won
          </button>
          <button
            type="button"
            onClick={() => setCoopWon(false)}
            className={`flex h-16 items-center justify-center gap-2 rounded-2xl text-lg font-extrabold transition active:scale-95 ${
              coopWon === false ? 'bg-red-500 text-white shadow-lg shadow-red-500/30' : 'bg-slate-200 dark:bg-white/5'
            }`}
          >
            <X size={22} /> We lost
          </button>
        </section>
      )}

      {/* Per player */}
      {game && selected.length > 0 && (
        <section className="mb-5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="label mb-0">
              {scoreBased ? 'Scores' : game.scoring_type === 'win_loss' ? 'Tap the winner(s)' : 'Players'}
            </span>
            {game.scoring_type !== 'coop' && (
              <button
                type="button"
                className="flex items-center gap-1 text-xs font-semibold text-brand-500"
                onClick={() => (override ? setOverride(false) : enableOverride())}
              >
                <SlidersHorizontal size={14} />
                {override ? 'Back to automatic' : 'Adjust results'}
              </button>
            )}
          </div>
          <div className="flex flex-col gap-2">
            {orderedPlayers.map((pid) => {
              const p = data.players.find((x) => x.id === pid)
              if (!p) return null
              const r = results.find((x) => x.player_id === pid)
              const isWinner = r?.is_winner ?? false
              return (
                <div
                  key={pid}
                  className="card p-3 transition"
                  style={{ borderColor: isWinner ? p.color : undefined, background: isWinner ? withAlpha(p.color, 0.1) : undefined }}
                >
                  <div className="flex items-center gap-3">
                    <Avatar player={p} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5 font-bold" title={p.name}>
                        <span className="min-w-0 truncate">{p.name}</span>
                        {isWinner && <Crown size={16} className="shrink-0 text-amber-400" fill="currentColor" />}
                      </div>
                      {r && game.scoring_type !== 'coop' && (game.scoring_type !== 'win_loss' || winners.length > 0 || override) && (
                        <div className="muted text-xs">{ordinal(r.rank)}</div>
                      )}
                    </div>

                    {scoreBased && (
                      <input
                        type="text"
                        inputMode="decimal"
                        enterKeyHint="next"
                        aria-label={`${p.name} score`}
                        data-score-for={pid}
                        placeholder="0"
                        className="input w-24 text-center text-xl font-extrabold tabular-nums disabled:opacity-60"
                        disabled={knockedOut(pid)}
                        title={knockedOut(pid) ? 'Knocked out in the depths: score is 0' : undefined}
                        value={knockedOut(pid) ? '0' : (scores[pid] ?? '')}
                        onChange={(e) => setScores((s) => ({ ...s, [pid]: e.target.value.replace(/[^0-9.,-]/g, '') }))}
                      />
                    )}

                    {game.scoring_type === 'win_loss' && !override && (
                      <button
                        type="button"
                        onClick={() => setWinners((w) => (w.includes(pid) ? w.filter((x) => x !== pid) : [...w, pid]))}
                        className="flex h-12 items-center gap-1.5 rounded-xl px-4 font-bold transition active:scale-95"
                        style={
                          isWinner
                            ? { background: p.color, color: contrastText(p.color) }
                            : { background: 'rgba(148,163,184,.15)' }
                        }
                      >
                        <Trophy size={18} /> {isWinner ? 'Won' : 'Won?'}
                      </button>
                    )}
                  </div>

                  {override && (
                    <div className="mt-3 flex items-center gap-3 border-t border-slate-200 pt-3 dark:border-white/10">
                      <label className="flex items-center gap-2 text-sm font-semibold">
                        Rank
                        <input
                          type="number"
                          min={1}
                          inputMode="numeric"
                          className="input w-20 py-1.5 text-center"
                          value={manual[pid]?.rank ?? r?.rank ?? 1}
                          onChange={(e) =>
                            setManual((m) => ({ ...m, [pid]: { rank: Math.max(1, Number(e.target.value) || 1), is_winner: m[pid]?.is_winner ?? false } }))
                          }
                        />
                      </label>
                      <button
                        type="button"
                        className={`chip ${isWinner ? 'border-amber-400 bg-amber-400/20' : 'border-slate-300 dark:border-white/15'}`}
                        onClick={() =>
                          setManual((m) => ({ ...m, [pid]: { rank: m[pid]?.rank ?? r?.rank ?? 1, is_winner: !(m[pid]?.is_winner ?? false) } }))
                        }
                      >
                        <Crown size={14} /> Winner
                      </button>
                    </div>
                  )}

                  {(outcomeGame || party) && (
                    <div className="mt-3 flex flex-col gap-2 border-t border-slate-200 pt-3 dark:border-white/10">
                      {outcomeGame && (
                        <OutcomePicker
                          playerName={p.name}
                          color={p.color}
                          value={outcomeFromValues(custom[pid])}
                          onChange={(o) => setOutcome(pid, o)}
                        />
                      )}
                      {party && (
                        <label className="flex min-w-0 items-center gap-2 text-sm">
                          <span className="muted shrink-0">Character</span>
                          <select
                            aria-label={`${p.name} character`}
                            className="input min-h-11 w-auto min-w-0 flex-1 py-2"
                            value={characterOf({ custom_values: custom[pid] ?? {} }) ?? ''}
                            onChange={(e) => setCharacter(pid, e.target.value)}
                          >
                            <option value="">Standard deck</option>
                            {AP_CHARACTERS.map((c) => {
                              const owner = takenBy.get(c.id)
                              const taken = !!owner && owner !== pid
                              const ownerName = taken ? data.players.find((x) => x.id === owner)?.name : undefined
                              return (
                                <option key={c.id} value={c.id} disabled={taken}>
                                  {c.icon} {c.name}
                                  {taken ? ` (${ownerName ?? 'taken'})` : ''}
                                </option>
                              )
                            })}
                          </select>
                        </label>
                      )}
                    </div>
                  )}

                  {otherFields.length > 0 && (
                    <CustomFieldInputs
                      fields={otherFields}
                      values={custom[pid] ?? {}}
                      color={p.color}
                      onChange={(key, v) => setCustom((c) => ({ ...c, [pid]: { ...(c[pid] ?? {}), [key]: v } }))}
                    />
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Notes */}
      <section className="mb-5">
        <label className="label" htmlFor="notes">Notes (optional)</label>
        <textarea id="notes" rows={2} className="input" placeholder="Epic comeback, house rules…" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </section>

      <ErrorText>{error}</ErrorText>

      <div className="sticky bottom-20 z-20 mt-4 md:bottom-4">
        <button type="button" className="btn-primary h-14 w-full text-lg" disabled={saving} onClick={save}>
          <Trophy size={20} />
          {saving ? 'Saving…' : editId ? 'Save changes' : 'Save game'}
        </button>
      </div>
    </div>
  )
}

/** One segmented control per Clank! player: how they ended the game. */
function OutcomePicker({
  playerName,
  color,
  value,
  onChange,
}: {
  playerName: string
  color: string
  value: ClankOutcome | null
  onChange: (o: ClankOutcome) => void
}) {
  return (
    <div role="group" aria-label={`How ${playerName} ended the game`} className="grid grid-cols-3 gap-1.5">
      {CLANK_OUTCOMES.map((o) => {
        const on = value === o.value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className="flex min-h-11 min-w-0 flex-col items-center justify-center rounded-xl border-2 px-1 py-1.5 text-center leading-tight transition active:scale-95"
            style={
              on
                ? { background: color, borderColor: color, color: contrastText(color) }
                : { borderColor: 'rgba(148,163,184,.35)' }
            }
          >
            <span className="text-lg leading-none" aria-hidden="true">{o.icon}</span>
            <span className="mt-0.5 text-sm font-extrabold whitespace-nowrap">{o.label}</span>
            <span className={`text-[11px] whitespace-nowrap ${on ? 'opacity-90' : 'muted'}`}>{o.sub}</span>
          </button>
        )
      })}
    </div>
  )
}

function CustomFieldInputs({
  fields,
  values,
  color,
  onChange,
}: {
  fields: CustomField[]
  values: CustomValues
  color: string
  onChange: (key: string, v: CustomValue) => void
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 dark:border-white/10">
      {fields.map((f) => {
        const v = values[f.key]
        if (f.type === 'boolean') {
          const on = v === true
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => onChange(f.key, !on)}
              className="chip min-h-9"
              style={on ? { borderColor: color, background: withAlpha(color, 0.2) } : { borderColor: 'rgba(148,163,184,.35)' }}
            >
              {on ? <Check size={14} /> : <span className="inline-block h-3.5 w-3.5 rounded-full border border-current opacity-40" />}
              {f.label}
            </button>
          )
        }
        if (f.type === 'number') {
          return (
            <label key={f.key} className="flex items-center gap-2 text-sm">
              <span className="muted">{f.label}</span>
              <input
                type="text"
                inputMode="decimal"
                className="input w-20 py-1.5 text-center"
                value={v == null ? '' : String(v)}
                onChange={(e) => {
                  const raw = e.target.value.replace(',', '.')
                  const n = Number(raw)
                  onChange(f.key, raw.trim() === '' ? null : Number.isFinite(n) ? n : (v ?? null))
                }}
              />
            </label>
          )
        }
        if (f.type === 'select') {
          return (
            <label key={f.key} className="flex items-center gap-2 text-sm">
              <span className="muted">{f.label}</span>
              <select className="input w-auto py-1.5" value={v == null ? '' : String(v)} onChange={(e) => onChange(f.key, e.target.value || null)}>
                <option value="">–</option>
                {(f.options ?? []).map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </label>
          )
        }
        return (
          <label key={f.key} className="flex w-full items-center gap-2 text-sm">
            <span className="muted shrink-0">{f.label}</span>
            <input className="input py-1.5" value={v == null ? '' : String(v)} onChange={(e) => onChange(f.key, e.target.value)} />
          </label>
        )
      })}
    </div>
  )
}

function parseScore(v: string | undefined) {
  if (v === undefined || v.trim() === '') return null
  const n = Number(v.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

/**
 * Keep only values for the game's fields; booleans default to false.
 * Clank! outcome games also keep `outcome` (and the booleans it implies), and
 * games played with Adventuring Party keep the player's character.
 */
function cleanCustom(values: CustomValues, game: Pick<Game, 'name' | 'custom_fields'>, expansions: string[] = []): CustomValues {
  const out: CustomValues = {}
  for (const f of game.custom_fields) {
    const v = values[f.key]
    if (f.type === 'boolean') out[f.key] = v === true
    else if (v !== undefined && v !== null && v !== '') out[f.key] = v
  }
  if (isClankOutcomeGame(game)) {
    const outcome = outcomeFromValues(values)
    if (outcome) Object.assign(out, outcomeToValues(outcome))
  }
  if (isClank(game) && expansions.includes(ADVENTURING_PARTY)) {
    const character = characterOf({ custom_values: values })
    if (character) out[CHARACTER_KEY] = character
  }
  return out
}

function withoutCharacter(values: CustomValues): CustomValues {
  if (!(CHARACTER_KEY in values)) return values
  const { [CHARACTER_KEY]: _drop, ...rest } = values
  return rest
}
