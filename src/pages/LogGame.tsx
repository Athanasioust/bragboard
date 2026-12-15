import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AlertTriangle, Check, Crown, Ghost, Lock, Minus, Plus, SlidersHorizontal, Trophy, X } from 'lucide-react'
import { useData } from '../state/DataContext'
import { computeResults, isKnockedOut, ranksFromWinners, type ComputedResult } from '../lib/scoring'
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
import { CLANK_MAPS, PICK_MAP_MESSAGE, clankGameOptions, clankMapOf, isClankBoardGame } from '../lib/games/clank'
import {
  FOUR_SOULS_CHARACTERS,
  FS_CHARACTER_KEY,
  MAX_SOULS,
  SOULS_KEY,
  SOULS_TO_WIN,
  autoFourSoulsWinner,
  clampSouls,
  fourSoulsValues,
  isFourSouls,
  someoneHasFourSouls,
  soulsOf,
} from '../lib/games/fourSouls'
import {
  CATAN_EXPANSIONS,
  CITIES_KNIGHTS,
  MAX_CATAN_VP,
  catanResultProblem,
  catanTarget,
  catanTopTie,
  isCatan,
  isValidCatanScore,
  nobodyReachedTarget,
} from '../lib/games/catan'
import {
  DEFAULT_ROOT_MAP,
  ROOT_ENDS,
  ROOT_FACTIONS,
  ROOT_FACTION_KEY,
  ROOT_MAPS,
  ROOT_ONE_WINNER_MESSAGE,
  ROOT_VAGABONDS,
  ROOT_VAGABOND_KEY,
  MAX_ROOT_VP,
  VAGABOND,
  byBox,
  factionHolders,
  factionOf,
  findFaction,
  isRoot,
  isValidRootVP,
  isVagabond,
  rootGameOptions,
  rootOptions,
  rootRanks,
  rootSetupProblem,
  rootTopTie,
  rootValues,
  rootWarning,
  rootWinners,
  vagabondHolder,
  withoutRoot,
  type RootEnd,
  type RootMap,
  type RootPick,
} from '../lib/games/root'
import { Avatar, EmptyState, ErrorText, PageHeader, errorMessage } from '../components/ui'
import { CharacterPicker } from '../components/CharacterPicker'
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
  // Root: map, how the game ended, and the winners picked by hand (Dominance / Coalition).
  const [rootMap, setRootMap] = useState<RootMap>(DEFAULT_ROOT_MAP)
  const [rootEnd, setRootEnd] = useState<RootEnd>('points')
  const [rootWinner, setRootWinner] = useState<string | null>(null)
  const [rootPartner, setRootPartner] = useState<string | null>(null)
  // Clank! (not Catacombs): the map, no default ('' until picked).
  const [clankMap, setClankMap] = useState('')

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
      setExpansions(g && (isClank(g) || isCatan(g)) && Array.isArray(editing.expansions) ? editing.expansions : [])
      setNotes(editing.notes ?? '')
      setClankMap(isClankBoardGame(g) ? (clankMapOf(editing)?.id ?? '') : '')
      if (g && isRoot(g)) {
        const options = rootOptions(editing)
        const end = options?.end ?? 'points'
        setRootMap(options?.map ?? DEFAULT_ROOT_MAP)
        setRootEnd(end)
        const won = editing.players.filter((p) => p.is_winner)
        if (end === 'coalition') {
          setRootWinner(won.find((p) => !isVagabond(p.custom_values))?.player_id ?? null)
          setRootPartner(won.find((p) => isVagabond(p.custom_values))?.player_id ?? null)
        } else if (end === 'dominance') {
          setRootWinner(won[0]?.player_id ?? null)
        } else {
          // A winner who isn't the single top scorer was picked by hand (a tie for first).
          const auto = rootWinners(
            editing.players.map((p) => ({ player_id: p.player_id, score: p.score, faction: factionOf(p.custom_values) })),
            'points',
          ).winners
          if (won.length > 0 && !(won.length === 1 && auto[0] === won[0].player_id)) {
            setOverride(true)
            setManual(Object.fromEntries(editing.players.map((p) => [p.player_id, { rank: p.rank ?? 1, is_winner: p.is_winner }])))
          }
        }
      } else if (g) {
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
      setCustom((c) => Object.fromEntries(Object.entries(c).map(([pid, v]) => [pid, withoutRoot(withoutCharacter(v))])))
      // So do Root's map, ending, factions and winners.
      setRootMap(DEFAULT_ROOT_MAP)
      setRootEnd('points')
      setRootWinner(null)
      setRootPartner(null)
      setClankMap('')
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
    // A player who leaves the table frees their character (and Root faction).
    setCustom((c) => (c[pid] ? { ...c, [pid]: withoutRoot(withoutCharacter(c[pid])) } : c))
    setRootWinner((w) => (w === pid ? null : w))
    setRootPartner((w) => (w === pid ? null : w))
  }

  const clank = !!game && isClank(game)
  const clankBoard = isClankBoardGame(game)
  const outcomeGame = isClankOutcomeGame(game)
  const party = clank && expansions.includes(ADVENTURING_PARTY)
  const fourSouls = isFourSouls(game)
  const catan = isCatan(game)
  const citiesKnights = catan && expansions.includes(CITIES_KNIGHTS)
  const target = catanTarget(citiesKnights ? [CITIES_KNIGHTS] : [])
  const root = isRoot(game)
  /** Winner the souls picked automatically, so it can be undone when the souls change again. */
  const autoPicked = useRef<string | null>(null)

  function toggleCitiesKnights() {
    setExpansions((e) => (e.includes(CITIES_KNIGHTS) ? e.filter((x) => x !== CITIES_KNIGHTS) : [...e, CITIES_KNIGHTS]))
  }

  function setFourSoulsCharacter(pid: string, name: string) {
    setCustom((c) => ({ ...c, [pid]: { ...(c[pid] ?? {}), [FS_CHARACTER_KEY]: name } }))
  }

  /** Four Souls: set a player's souls and pre-select the winner when exactly one player leads with 4 or more. */
  function setSouls(pid: string, souls: number) {
    const next = { ...custom, [pid]: { ...(custom[pid] ?? {}), [SOULS_KEY]: clampSouls(souls) ?? 0 } }
    setCustom(next)
    const winner = autoFourSoulsWinner(selected.map((id) => ({ player_id: id, souls: soulsOf(next[id]) })))
    if (winner) {
      autoPicked.current = winner
      setWinners([winner])
    } else if (autoPicked.current && winners.length === 1 && winners[0] === autoPicked.current) {
      // The automatic pick no longer holds (tie or under 4 souls): undo it.
      autoPicked.current = null
      setWinners([])
    }
  }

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

  /** Root: a player's faction. Leaving the Vagabond drops the character, and a winner pick that no longer fits. */
  function setFaction(pid: string, faction: string) {
    setCustom((c) => {
      const rest = withoutRoot(c[pid] ?? {})
      if (!faction) return { ...c, [pid]: rest }
      const next: CustomValues = { ...rest, [ROOT_FACTION_KEY]: faction }
      const character = c[pid]?.[ROOT_VAGABOND_KEY]
      if (faction === VAGABOND && character) next[ROOT_VAGABOND_KEY] = character
      return { ...c, [pid]: next }
    })
    if (faction === VAGABOND) setRootWinner((w) => (w === pid ? null : w))
    else setRootPartner((w) => (w === pid ? null : w))
  }

  function setVagabondCharacter(pid: string, id: string) {
    setCustom((c) => {
      const { [ROOT_VAGABOND_KEY]: _drop, ...rest } = c[pid] ?? {}
      return { ...c, [pid]: id ? { ...rest, [ROOT_VAGABOND_KEY]: id } : rest }
    })
  }

  function pickEnd(end: RootEnd) {
    setRootEnd(end)
    setRootWinner(null)
    setRootPartner(null)
    // Picking the winner by hand ("Adjust results") is only for a tie in a 30 VP game.
    if (end !== 'points') setOverride(false)
  }

  const nameOf = (pid: string) => data.players.find((p) => p.id === pid)?.name ?? 'a player'
  const rootPicks: RootPick[] = selected.map((pid) => {
    const v = custom[pid]?.[ROOT_VAGABOND_KEY]
    return { player_id: pid, faction: factionOf(custom[pid]), vagabond: typeof v === 'string' ? v : null }
  })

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

  // Root: winners from the ending (or picked by hand for a tie), everyone else ranked by VP.
  const rootEntries = selected.map((pid) => ({ player_id: pid, score: parsed(pid), faction: factionOf(custom[pid]) }))
  const rootSelection = rootEnd === 'points' ? {} : { winner: rootWinner, partner: rootPartner }
  const rootAuto = root ? rootWinners(rootEntries, rootEnd, rootSelection) : null
  const rootPicked = root && override ? selected.filter((pid) => manual[pid]?.is_winner) : (rootAuto?.winners ?? [])

  const results: ComputedResult[] = root
    ? rootRanks(rootEntries, rootPicked)
    : override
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
    if (clankBoard && !clankMap) return setError(PICK_MAP_MESSAGE)
    if (outcomeGame) {
      const missing = selected.find((pid) => outcomeFromValues(custom[pid]) === null)
      if (missing) return setError(`Pick how ${data.players.find((p) => p.id === missing)?.name ?? 'every player'} ended the game`)
    }
    if (party) {
      const chars = selected.map((pid) => characterOf({ custom_values: custom[pid] ?? {} })).filter(Boolean)
      if (new Set(chars).size !== chars.length) return setError('Each character can only be played by one player.')
    }
    const saveExpansions = clank
      ? expansions.filter((e) => findExpansion(e))
      : catan
        ? expansions.filter((e) => CATAN_EXPANSIONS.some((x) => x.id === e))
        : []
    // Read typed values from the fields themselves: some mobile keyboards can leave
    // React state behind what the field shows (IME composition, autofill).
    const rootEl = rootRef.current
    const liveScores: Record<string, string> = { ...scores }
    for (const pid of selected) {
      const el = rootEl?.querySelector<HTMLInputElement>(`input[data-score-for="${pid}"]`)
      if (el) liveScores[pid] = el.value
    }
    const liveNotes = rootEl?.querySelector<HTMLTextAreaElement>('#notes')?.value ?? notes
    if (catan) {
      const bad = selected.find((pid) => !isValidCatanScore(scoreFor(pid, liveScores[pid])))
      if (bad) return setError(`Catan scores are whole numbers from 0 to ${MAX_CATAN_VP} VP (check ${data.players.find((p) => p.id === bad)?.name ?? 'the scores'}).`)
    }
    let finalResults: ComputedResult[]
    if (root) {
      const setup = rootSetupProblem(rootPicks, nameOf)
      if (setup) return setError(setup)
      const bad = selected.find((pid) => !isValidRootVP(scoreFor(pid, liveScores[pid])))
      if (bad) return setError(`Enter ${nameOf(bad)}'s VP: a whole number from 0 to ${MAX_ROOT_VP}.`)
      const entries = selected.map((pid) => ({ player_id: pid, score: scoreFor(pid, liveScores[pid]), faction: factionOf(custom[pid]) }))
      let rootWon: string[]
      if (rootEnd === 'points' && override) {
        rootWon = selected.filter((pid) => manual[pid]?.is_winner)
        if (rootWon.length !== 1) return setError(ROOT_ONE_WINNER_MESSAGE)
      } else {
        const outcome = rootWinners(entries, rootEnd, rootSelection)
        if (outcome.problem) return setError(outcome.problem)
        rootWon = outcome.winners
      }
      finalResults = rootRanks(entries, rootWon)
    } else {
      const computed = override
        ? results
        : computeResults(game.scoring_type, selected.map((pid) => ({ player_id: pid, score: scoreFor(pid, liveScores[pid]) })), { winners, coopWon })
      if (catan) {
        const problem = catanResultProblem(computed, override)
        if (problem) return setError(problem)
      }
      // Catan has one winner: a player who tied for first but didn't win is ranked below them.
      finalResults = catan && override ? ranksFromWinners(computed) : computed
    }
    setError(null)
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
          game_options: root ? rootGameOptions(rootMap, rootEnd) : clankBoard && clankMap ? clankGameOptions(clankMap) : {},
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

      {/* Map (Root) */}
      {root && (
        <section className="mb-5">
          <label className="label" htmlFor="root-map">Map</label>
          <select id="root-map" className="input min-h-11" value={rootMap} onChange={(e) => setRootMap(e.target.value as RootMap)}>
            {ROOT_MAPS.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
          <p className="muted mt-1.5 text-xs">2 to 6 players, first to 30 VP wins</p>
        </section>
      )}

      {/* Map (Clank!, not Catacombs) */}
      {clankBoard && (
        <section className="mb-5">
          <label className="label" htmlFor="clank-map">Map</label>
          <select
            id="clank-map"
            className="input min-h-11"
            value={clankMap}
            onChange={(e) => setClankMap(e.target.value)}
          >
            <option value="">Pick the map</option>
            {byBox(CLANK_MAPS).map((group) => (
              <optgroup key={group.box} label={group.box}>
                {group.items.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </section>
      )}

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

      {/* Expansions (Catan) */}
      {catan && (
        <section className="mb-5">
          <div className="label">Expansions</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={citiesKnights}
              onClick={toggleCitiesKnights}
              className={`chip min-h-11 px-4 text-sm font-bold ${
                citiesKnights ? 'border-brand-500 bg-brand-500/15 text-brand-600 dark:text-white' : 'border-slate-300 dark:border-white/15'
              }`}
            >
              {citiesKnights ? <Check size={16} /> : <Plus size={16} />}
              Cities &amp; Knights
            </button>
          </div>
          <p className="mt-1.5 text-sm font-bold">First to {target} VP wins</p>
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
              {root ? 'Factions and VP' : scoreBased ? 'Scores' : game.scoring_type === 'win_loss' ? (fourSouls ? 'Tap the winner' : 'Tap the winner(s)') : 'Players'}
            </span>
            {game.scoring_type !== 'coop' && (!root || rootEnd === 'points') && (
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
          {fourSouls && !someoneHasFourSouls(selected.map((pid) => soulsOf(custom[pid]))) && (
            <p className="muted mb-2 flex items-center gap-1.5 text-xs">
              <Ghost size={14} className="shrink-0" /> Nobody has {SOULS_TO_WIN} souls yet
            </p>
          )}
          {catan && !override && catanTopTie(selected.map((pid) => ({ player_id: pid, score: parsed(pid) }))).length > 0 && (
            <Warning>Tied for first. Only one player can win in Catan: tap "Adjust results" and mark the winner.</Warning>
          )}
          {catan && nobodyReachedTarget(selected.map(parsed), target) && <Warning>Nobody reached {target} VP</Warning>}
          {root && rootEnd === 'points' && !override && rootTopTie(rootEntries).length > 0 && (
            <Warning>Tied for first. Only one player can win: tap "Adjust results" and mark the player taking the current turn.</Warning>
          )}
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
                        inputMode={catan || root ? 'numeric' : 'decimal'}
                        enterKeyHint="next"
                        aria-label={`${p.name} score`}
                        data-score-for={pid}
                        placeholder="0"
                        className="input w-24 text-center text-xl font-extrabold tabular-nums disabled:opacity-60"
                        disabled={knockedOut(pid)}
                        title={knockedOut(pid) ? 'Knocked out in the depths: score is 0' : undefined}
                        value={knockedOut(pid) ? '0' : (scores[pid] ?? '')}
                        onChange={(e) =>
                          setScores((s) => ({
                            ...s,
                            [pid]: catan || root ? e.target.value.replace(/[^0-9]/g, '').slice(0, 2) : e.target.value.replace(/[^0-9.,-]/g, ''),
                          }))
                        }
                      />
                    )}

                    {game.scoring_type === 'win_loss' && !override && (
                      <button
                        type="button"
                        onClick={() =>
                          setWinners((w) =>
                            w.includes(pid) ? w.filter((x) => x !== pid) : fourSouls ? [pid] : [...w, pid],
                          )
                        }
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
                      {/* Root ranks everyone but the winner by VP, so only the winner is picked. */}
                      {!root && <label className="flex items-center gap-2 text-sm font-semibold">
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
                      </label>}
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

                  {root && (
                    <RootFactionFields
                      playerId={pid}
                      playerName={p.name}
                      picks={rootPicks}
                      nameOf={nameOf}
                      onFaction={(f) => setFaction(pid, f)}
                      onVagabond={(v) => setVagabondCharacter(pid, v)}
                    />
                  )}

                  {fourSouls && (
                    <div className="mt-3 flex flex-col gap-2 border-t border-slate-200 pt-3 dark:border-white/10">
                      <div className="flex min-w-0 items-center gap-2 text-sm">
                        <span className="muted w-16 shrink-0">Character</span>
                        <CharacterPicker
                          label={`${p.name} character`}
                          options={FOUR_SOULS_CHARACTERS}
                          value={typeof custom[pid]?.[FS_CHARACTER_KEY] === 'string' ? (custom[pid][FS_CHARACTER_KEY] as string) : ''}
                          onChange={(v) => setFourSoulsCharacter(pid, v)}
                        />
                      </div>
                      <div className="flex items-center gap-2 text-sm">
                        <span className="muted w-16 shrink-0">Souls</span>
                        <SoulsStepper playerName={p.name} value={soulsOf(custom[pid])} onChange={(n) => setSouls(pid, n)} />
                      </div>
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

      {/* How a Root game ended */}
      {root && selected.length > 0 && (
        <section className="mb-5">
          <div className="label" id="root-end-label">How did it end?</div>
          <div role="group" aria-labelledby="root-end-label" className="grid grid-cols-3 gap-1.5">
            {ROOT_ENDS.map((e) => {
              const on = rootEnd === e.value
              return (
                <button
                  key={e.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => pickEnd(e.value)}
                  className={`flex min-h-14 min-w-0 flex-col items-center justify-center rounded-xl border-2 px-1 py-1.5 text-center leading-tight transition active:scale-95 ${
                    on ? 'border-brand-500 bg-brand-500/15 text-brand-700 dark:text-white' : 'border-slate-300 dark:border-white/15'
                  }`}
                >
                  <span className="text-lg leading-none" aria-hidden="true">{e.icon}</span>
                  <span className="mt-0.5 text-sm font-extrabold whitespace-nowrap">{e.label}</span>
                </button>
              )
            })}
          </div>
          {rootEnd === 'dominance' && (
            <WinnerPicker
              label="Dominance winner"
              hint="Who won by Dominance? A Vagabond can't."
              candidates={selected.filter((pid) => factionOf(custom[pid]) !== VAGABOND)}
              value={rootWinner}
              onChange={setRootWinner}
              custom={custom}
            />
          )}
          {rootEnd === 'coalition' && (
            <>
              <WinnerPicker
                label="Coalition winner"
                hint="The player who won (not a Vagabond)"
                candidates={selected.filter((pid) => factionOf(custom[pid]) !== VAGABOND)}
                value={rootWinner}
                onChange={setRootWinner}
                custom={custom}
              />
              <WinnerPicker
                label="Vagabond partner"
                hint="The Vagabond in the Coalition, who wins too"
                empty="Nobody plays the Vagabond yet: pick it as a faction first."
                candidates={selected.filter((pid) => factionOf(custom[pid]) === VAGABOND)}
                value={rootPartner}
                onChange={setRootPartner}
                custom={custom}
              />
            </>
          )}
          {(() => {
            const warning = rootWarning(rootEntries, rootEnd, rootPicked)
            return warning ? <div className="mt-2"><Warning>{warning}</Warning></div> : null
          })()}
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

/** Root: faction picker, plus the Vagabond character when the faction is the Vagabond. */
function RootFactionFields({
  playerId,
  playerName,
  picks,
  nameOf,
  onFaction,
  onVagabond,
}: {
  playerId: string
  playerName: string
  picks: RootPick[]
  nameOf: (id: string) => string
  onFaction: (id: string) => void
  onVagabond: (id: string) => void
}) {
  const mine = picks.find((p) => p.player_id === playerId)
  const faction = findFaction(mine?.faction)
  return (
    <div className="mt-3 flex flex-col gap-2 border-t border-slate-200 pt-3 dark:border-white/10">
      <label className="flex min-w-0 items-center gap-2 text-sm">
        <span className="muted w-16 shrink-0">Faction</span>
        <select
          aria-label={`${playerName} faction`}
          className="input min-h-11 w-auto min-w-0 flex-1 py-2 font-semibold"
          style={faction ? { borderLeft: `6px solid ${faction.color}`, color: faction.color } : undefined}
          value={faction?.id ?? ''}
          onChange={(e) => onFaction(e.target.value)}
        >
          <option value="">Pick a faction</option>
          {byBox(ROOT_FACTIONS).map((group) => (
            <optgroup key={group.box} label={group.box}>
              {group.items.map((f) => {
                const holders = factionHolders(picks, playerId, f.id)
                return (
                  <option key={f.id} value={f.id} disabled={holders.length > 0}>
                    {f.icon} {f.name}
                    {holders.length > 0 ? ` (${holders.map(nameOf).join(' & ')})` : ''}
                  </option>
                )
              })}
            </optgroup>
          ))}
        </select>
      </label>
      {faction?.id === VAGABOND && (
        <label className="flex min-w-0 items-center gap-2 text-sm">
          <span className="muted w-16 shrink-0">Vagabond</span>
          <select
            aria-label={`${playerName} Vagabond`}
            className="input min-h-11 w-auto min-w-0 flex-1 py-2"
            value={mine?.vagabond ?? ''}
            onChange={(e) => onVagabond(e.target.value)}
          >
            <option value="">Pick a character</option>
            {byBox(ROOT_VAGABONDS).map((group) => (
              <optgroup key={group.box} label={group.box}>
                {group.items.map((v) => {
                  const holder = vagabondHolder(picks, playerId, v.id)
                  return (
                    <option key={v.id} value={v.id} disabled={!!holder}>
                      {v.name}
                      {holder ? ` (${nameOf(holder)})` : ''}
                    </option>
                  )
                })}
              </optgroup>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}

/** Root: pick one player among the candidates (Dominance winner, Coalition winner or partner). */
function WinnerPicker({
  label,
  hint,
  empty = 'No player can be picked here.',
  candidates,
  value,
  onChange,
  custom,
}: {
  label: string
  hint: string
  empty?: string
  candidates: string[]
  value: string | null
  onChange: (pid: string | null) => void
  custom: Record<string, CustomValues>
}) {
  const { data } = useData()
  return (
    <div className="mt-3">
      <div className="text-sm font-bold">{label}</div>
      <p className="muted mb-1.5 text-xs">{hint}</p>
      {candidates.length === 0 ? (
        <p className="muted text-sm">{empty}</p>
      ) : (
        <div role="group" aria-label={label} className="flex flex-wrap gap-2">
          {candidates.map((pid) => {
            const p = data.players.find((x) => x.id === pid)
            if (!p) return null
            const on = value === pid
            const f = findFaction(factionOf(custom[pid]))
            return (
              <button
                key={pid}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? null : pid)}
                className="flex min-h-11 max-w-full min-w-0 items-center gap-1.5 rounded-full border-2 py-1 pr-3 pl-1 text-sm font-bold transition active:scale-95"
                style={on ? { borderColor: p.color, background: withAlpha(p.color, 0.18) } : { borderColor: 'rgba(148,163,184,.35)' }}
              >
                <Avatar player={p} size={28} />
                <span className="min-w-0 truncate">{p.name}</span>
                {f && <span aria-hidden="true">{f.icon}</span>}
                {on && <Crown size={14} className="shrink-0 text-amber-400" fill="currentColor" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="mb-2 flex items-start gap-1.5 rounded-xl bg-amber-400/15 px-3 py-2 text-sm font-semibold text-amber-700 dark:text-amber-300">
      <AlertTriangle size={16} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  )
}

/** Four Souls: minus / souls / plus, 0 to 10. */
function SoulsStepper({ playerName, value, onChange }: { playerName: string; value: number | null; onChange: (n: number) => void }) {
  const n = value ?? 0
  const btn =
    'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-200 font-bold transition active:scale-95 disabled:opacity-40 dark:bg-white/10'
  return (
    <div role="group" aria-label={`${playerName} souls`} className="flex items-center gap-2">
      <button type="button" className={btn} aria-label={`${playerName} one soul less`} disabled={n <= 0} onClick={() => onChange(n - 1)}>
        <Minus size={18} />
      </button>
      <output aria-live="polite" aria-label={`${playerName} souls count`} className="w-10 text-center text-xl font-extrabold tabular-nums">
        {n}
      </output>
      <button type="button" className={btn} aria-label={`${playerName} one soul more`} disabled={n >= MAX_SOULS} onClick={() => onChange(n + 1)}>
        <Plus size={18} />
      </button>
      {n >= SOULS_TO_WIN && <Ghost size={18} className="text-amber-400" aria-hidden="true" />}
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
 * games played with Adventuring Party keep the player's character, and
 * Four Souls games keep `character` and `souls`, and Root games keep
 * `root_faction` (plus `root_vagabond` for a Vagabond).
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
  // Four Souls: the character (trimmed) and souls (0 to 10).
  if (isFourSouls(game)) Object.assign(out, fourSoulsValues(values))
  // Root: the faction, and the character of a Vagabond.
  if (isRoot(game)) Object.assign(out, rootValues(values))
  return out
}

function withoutCharacter(values: CustomValues): CustomValues {
  if (!(CHARACTER_KEY in values)) return values
  const { [CHARACTER_KEY]: _drop, ...rest } = values
  return rest
}
