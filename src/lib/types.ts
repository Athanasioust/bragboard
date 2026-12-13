export type ScoringType = 'high_wins' | 'low_wins' | 'win_loss' | 'coop'

export type CustomFieldType = 'boolean' | 'number' | 'text' | 'select'

export interface CustomField {
  key: string
  label: string
  type: CustomFieldType
  options?: string[]
}

export type CustomValue = boolean | number | string | null
export type CustomValues = Record<string, CustomValue>

export interface Player {
  id: string
  name: string
  color: string
  /** Unused by the UI. The column stays in the database; kept optional so old exports still import. */
  emoji?: string
  archived: boolean
  created_at: string
}

export interface Game {
  id: string
  name: string
  scoring_type: ScoringType
  image_url: string | null
  custom_fields: CustomField[]
  created_at: string
}

export interface SessionPlayer {
  session_id: string
  player_id: string
  score: number | null
  is_winner: boolean
  rank: number | null
  custom_values: CustomValues
}

export interface Session {
  id: string
  game_id: string
  played_at: string // YYYY-MM-DD
  notes: string | null
  coop_won: boolean | null
  /** Expansion ids used in this session (Clank! only for now), e.g. ["adventuring_party"]. */
  expansions: string[]
  /** Game-specific options of this session (Root: { map, end }). Empty for other games and old sessions. */
  game_options: Record<string, unknown>
  created_at: string
  players: SessionPlayer[]
}

export interface AppData {
  players: Player[]
  games: Game[]
  sessions: Session[] // sorted chronologically (oldest first)
}

export const SCORING_LABELS: Record<ScoringType, string> = {
  high_wins: 'Highest score wins',
  low_wins: 'Lowest score wins',
  win_loss: 'Win / loss',
  coop: 'Co-op',
}
