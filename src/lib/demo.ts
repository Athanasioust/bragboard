import { computeResults } from './scoring'
import { toISODate } from './date'
import type { AppData, CustomValues, Game, Player, Session } from './types'
import { ADVENTURING_PARTY, AP_CHARACTERS, CHARACTER_KEY, isClankOutcomeGame, outcomeFromValues, outcomeToValues, type ClankOutcome } from './clank'
import { FOUR_SOULS_CHARACTERS, FS_CHARACTER_KEY, SOULS_KEY, SOULS_TO_WIN, isFourSouls } from './games/fourSouls'
import { CITIES_KNIGHTS, catanTarget } from './games/catan'
import { ROOT_FACTIONS, ROOT_MAPS, ROOT_VAGABONDS, ROOT_FACTION_KEY, ROOT_VAGABOND_KEY, ROOT_WIN_VP as ROOT_WIN, VAGABOND, rootGameOptions, rootRanks, type RootEnd } from './games/root'
import { sortSessions } from './stats'
import { CLANK_MAPS, clankGameOptions } from './games/clank'

/**
 * Deterministic sample data, shown when Supabase isn't configured yet so the
 * app can be explored (and developed) without a backend.
 */
export function demoData(): AppData {
  let seed = 42
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  // A second generator for the Four Souls and Catan extras, so the main sequence (and the
  // sessions it produces) stays the same as before they were added.
  let seed2 = 7
  const rand2 = () => {
    seed2 = (seed2 * 1664525 + 1013904223) % 4294967296
    return seed2 / 4294967296
  }
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)]
  const shuffle = <T,>(arr: T[]) => {
    const a = [...arr]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  const created = '2025-01-01T00:00:00Z'

  const players: Player[] = [
    { id: 'p1', name: 'Alex', color: '#8b5cf6', archived: false, created_at: created },
    { id: 'p2', name: 'Sam', color: '#22c55e', archived: false, created_at: created },
    { id: 'p3', name: 'Jordan', color: '#f59e0b', archived: false, created_at: created },
    { id: 'p4', name: 'Riley', color: '#06b6d4', archived: false, created_at: created },
    { id: 'p5', name: 'Casey', color: '#ec4899', archived: false, created_at: created },
  ]
  const clankFields: Game['custom_fields'] = [
    { key: 'escaped', label: 'Escaped', type: 'boolean' },
    { key: 'knocked_out_in_depths', label: 'Knocked out in the depths', type: 'boolean' },
    { key: 'mastery_token', label: 'Mastery token', type: 'boolean' },
  ]
  const games: Game[] = [
    { id: 'g1', name: 'Clank!', scoring_type: 'high_wins', image_url: null, custom_fields: clankFields, created_at: created },
    { id: 'g2', name: 'Clank! Catacombs', scoring_type: 'high_wins', image_url: null, custom_fields: clankFields, created_at: created },
    { id: 'g3', name: 'Ticket to Ride', scoring_type: 'high_wins', image_url: null, custom_fields: [], created_at: created },
    { id: 'g4', name: 'Four Souls', scoring_type: 'win_loss', image_url: null, custom_fields: [], created_at: created },
    { id: 'g5', name: 'Pandemic', scoring_type: 'coop', image_url: null, custom_fields: [], created_at: created },
  ]
  // Each player has a hidden skill per game so the stats tell a story.
  const skill: Record<string, number> = { p1: 1.15, p2: 1.0, p3: 1.05, p4: 0.9, p5: 0.95 }

  const sessions: Session[] = []
  const start = new Date()
  start.setMonth(start.getMonth() - 14)
  for (let i = 0; i < 90; i++) {
    const d = new Date(start)
    d.setDate(d.getDate() + Math.floor(i * 4.6 + rand() * 3))
    if (d > new Date()) break
    const game = pick(games)
    const count = 2 + Math.floor(rand() * 3)
    const who = shuffle(players).slice(0, count)
    const id = `s${i + 1}`
    const clank = isClankOutcomeGame(game)
    // About half of the later Clank! games use the Adventuring Party expansion.
    const expansions = clank && i >= 30 && rand() > 0.5 ? [ADVENTURING_PARTY] : []
    const characters = shuffle(AP_CHARACTERS)
    const customs = who.map((_, idx) => {
      const custom: CustomValues = {}
      if (clank) {
        const r = rand()
        const outcome: ClankOutcome = r < 0.6 ? 'escaped' : r < 0.8 ? 'rescued' : 'depths'
        Object.assign(custom, outcomeToValues(outcome))
        // Now and then someone sticks with the standard starting deck.
        if (expansions.length && rand() > 0.15) custom[CHARACTER_KEY] = characters[idx].id
      }
      return custom
    })
    const scores = who.map((p, idx) => {
      const base = game.id === 'g3' ? 90 : 60
      // Knocked out in the depths always scores 0.
      const score = outcomeFromValues(customs[idx]) === 'depths' ? 0 : Math.round(base * skill[p.id] * (0.6 + rand() * 0.7))
      return { player_id: p.id, score: game.scoring_type === 'high_wins' ? score : null }
    })
    const winners = game.scoring_type === 'win_loss' ? [who.reduce((a, b) => (skill[a.id] * rand() > skill[b.id] * rand() ? a : b)).id] : undefined
    const coopWon = game.scoring_type === 'coop' ? rand() > 0.45 : null
    const results = computeResults(game.scoring_type, scores, { winners, coopWon })
    if (isFourSouls(game)) {
      // The winner has 4 souls, everyone else 0 to 3; most players pick a character.
      const fsCharacters = [...FOUR_SOULS_CHARACTERS].sort(() => rand2() - 0.5)
      results.forEach((r, idx) => {
        customs[idx][SOULS_KEY] = r.is_winner ? SOULS_TO_WIN : Math.floor(rand2() * SOULS_TO_WIN)
        if (rand2() > 0.1) customs[idx][FS_CHARACTER_KEY] = fsCharacters[idx % 12].name
      })
    }
    sessions.push({
      id,
      game_id: game.id,
      played_at: toISODate(d),
      notes: rand() > 0.85 ? pick(['Epic comeback!', 'Rematch next week', 'Someone flipped the table', 'Close one']) : null,
      coop_won: coopWon,
      expansions,
      game_options: {},
      created_at: d.toISOString(),
      players: results.map((r, idx) => {
        return {
          session_id: id,
          player_id: r.player_id,
          score: scores[idx].score,
          is_winner: r.is_winner,
          rank: r.rank,
          custom_values: customs[idx],
        }
      }),
    })
  }

  // Clank! (not Catacombs) maps: a fourth generator, so everything else stays exactly the same.
  let seed4 = 1907
  const rand4 = () => {
    seed4 = (seed4 * 1664525 + 1013904223) % 4294967296
    return seed4 / 4294967296
  }
  for (const s of sessions) {
    if (s.game_id === 'g1') s.game_options = clankGameOptions(CLANK_MAPS[Math.floor(rand4() * CLANK_MAPS.length)].id)
  }

  // Catan: one session about every four weeks, some with Cities & Knights.
  const catan: Game = { id: 'g6', name: 'Catan', scoring_type: 'high_wins', image_url: null, custom_fields: [], created_at: created }
  const catanStart = new Date()
  catanStart.setMonth(catanStart.getMonth() - 10)
  for (let i = 0; i < 10; i++) {
    const d = new Date(catanStart)
    d.setDate(d.getDate() + i * 28 + Math.floor(rand2() * 5))
    if (d > new Date()) break
    const id = `c${i + 1}`
    const who = [...players].sort(() => rand2() - 0.5).slice(0, 3 + Math.floor(rand2() * 2))
    const expansions = rand2() > 0.6 ? [CITIES_KNIGHTS] : []
    const target = catanTarget(expansions)
    // Exactly one player reaches the target; the others stay below it.
    const winner = who.reduce((a, b) => (skill[a.id] * rand2() > skill[b.id] * rand2() ? a : b))
    const scores = who.map((p) => ({
      player_id: p.id,
      score: p.id === winner.id ? target + (rand2() > 0.8 ? 1 : 0) : Math.max(2, target - 1 - Math.floor(rand2() * 6)),
    }))
    const results = computeResults('high_wins', scores)
    sessions.push({
      id,
      game_id: catan.id,
      played_at: toISODate(d),
      notes: null,
      coop_won: null,
      expansions,
      game_options: {},
      created_at: d.toISOString(),
      players: results.map((r, idx) => ({
        session_id: id,
        player_id: r.player_id,
        score: scores[idx].score,
        is_winner: r.is_winner,
        rank: r.rank,
        custom_values: {},
      })),
    })
  }

  // Root: about every three weeks, on varied maps. Mostly won by 30 VP, two Dominance wins
  // and one Coalition. A third generator, so everything above stays exactly the same.
  let seed3 = 2026
  const rand3 = () => {
    seed3 = (seed3 * 1664525 + 1013904223) % 4294967296
    return seed3 / 4294967296
  }
  const mix = <T,>(arr: readonly T[]) => [...arr].sort(() => rand3() - 0.5)
  const between = (lo: number, hi: number) => lo + Math.floor(rand3() * (hi - lo + 1))
  const root: Game = { id: 'g7', name: 'Root', scoring_type: 'high_wins', image_url: null, custom_fields: [], created_at: created }
  const rootStart = new Date()
  rootStart.setMonth(rootStart.getMonth() - 9)
  for (let i = 0; i < 12; i++) {
    const d = new Date(rootStart)
    d.setDate(d.getDate() + i * 22 + Math.floor(rand3() * 4))
    if (d > new Date()) break
    const id = `r${i + 1}`
    const who = mix(players).slice(0, between(3, 5))
    const end: RootEnd = i === 3 || i === 9 ? 'dominance' : i === 6 ? 'coalition' : 'points'
    // Mostly base game factions early on, the expansions later.
    const factions = mix(ROOT_FACTIONS.slice(0, i < 4 ? 6 : ROOT_FACTIONS.length).map((f) => f.id)).slice(0, who.length)
    if (end === 'coalition' && !factions.includes(VAGABOND)) factions[factions.length - 1] = VAGABOND
    const characters = mix(ROOT_VAGABONDS)
    const customs = who.map((_, idx): CustomValues => {
      const values: CustomValues = { [ROOT_FACTION_KEY]: factions[idx] }
      if (factions[idx] === VAGABOND) values[ROOT_VAGABOND_KEY] = characters[idx].id
      return values
    })
    const vagabondAt = factions.indexOf(VAGABOND)
    const pool = who.filter((_, idx) => end === 'points' || factions[idx] !== VAGABOND)
    const winner = pool.reduce((a, b) => (skill[a.id] * rand3() > skill[b.id] * rand3() ? a : b))
    const winners = end === 'coalition' ? [winner.id, who[vagabondAt].id] : [winner.id]
    const scores = who.map((p) => {
      let score: number
      if (end === 'points') score = p.id === winner.id ? ROOT_WIN + (rand3() > 0.7 ? between(1, 4) : 0) : between(12, 28)
      else if (end === 'dominance') score = p.id === winner.id ? between(10, 22) : between(8, 27)
      else score = winners.includes(p.id) ? between(12, 24) : between(8, 22)
      return { player_id: p.id, score }
    })
    const results = rootRanks(scores, winners)
    sessions.push({
      id,
      game_id: root.id,
      played_at: toISODate(d),
      notes: end === 'coalition' ? 'The Vagabond picked the right friend' : null,
      coop_won: null,
      expansions: [],
      game_options: rootGameOptions(ROOT_MAPS[i % ROOT_MAPS.length].id, end),
      created_at: d.toISOString(),
      players: results.map((r, idx) => ({
        session_id: id,
        player_id: r.player_id,
        score: scores[idx].score,
        is_winner: r.is_winner,
        rank: r.rank,
        custom_values: customs[idx],
      })),
    })
  }
  return { players, games: [...games, catan, root], sessions: sortSessions(sessions) }
}
