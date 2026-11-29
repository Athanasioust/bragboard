import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Archive, ArchiveRestore, ChevronRight, Pencil, Plus } from 'lucide-react'
import { useData } from '../state/DataContext'
import { PLAYER_COLORS, PLAYER_EMOJIS } from '../lib/colors'
import { leaderboard } from '../lib/stats'
import { pct } from '../lib/format'
import type { Player } from '../lib/types'
import { Avatar, EmptyState, ErrorText, Modal, PageHeader, errorMessage } from '../components/ui'

export default function Players() {
  const { data, isAdmin } = useData()
  const [editing, setEditing] = useState<Partial<Player> | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  const rows = useMemo(() => new Map(leaderboard(data).map((r) => [r.player.id, r])), [data])
  const active = data.players.filter((p) => !p.archived)
  const archived = data.players.filter((p) => p.archived)

  const renderPlayer = (p: Player) => {
    const r = rows.get(p.id)
    return (
      <div key={p.id} className="card flex items-center gap-3 p-3">
        <Link to={`/players/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar player={p} size={46} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-bold" style={{ color: p.color }}>{p.name}</div>
            <div className="muted text-xs">
              {r ? `${r.played} played · ${r.wins} wins · ${pct(r.winRate)} · ${Math.round(r.rating)} rating` : 'No games yet'}
            </div>
          </div>
          <ChevronRight size={18} className="muted shrink-0" />
        </Link>
        {isAdmin && (
          <button className="btn-ghost p-2" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
            <Pencil size={18} />
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Players"
        subtitle={`${active.length} active`}
        action={
          isAdmin && (
            <button className="btn-primary" onClick={() => setEditing({ name: '', color: PLAYER_COLORS[data.players.length % PLAYER_COLORS.length], emoji: PLAYER_EMOJIS[data.players.length % PLAYER_EMOJIS.length] })}>
              <Plus size={18} /> Add
            </button>
          )
        }
      />
      {active.length === 0 ? (
        <EmptyState icon="🧑‍🤝‍🧑" title="No players yet">{isAdmin ? 'Add your crew to get started.' : null}</EmptyState>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">{active.map(renderPlayer)}</div>
      )}

      {archived.length > 0 && (
        <div className="mt-6">
          <button className="btn-ghost -ml-3" onClick={() => setShowArchived((v) => !v)}>
            <Archive size={16} /> {showArchived ? 'Hide' : 'Show'} archived ({archived.length})
          </button>
          {showArchived && <div className="mt-2 grid gap-2 opacity-70 sm:grid-cols-2">{archived.map(renderPlayer)}</div>}
        </div>
      )}

      {editing && <PlayerForm player={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

export function PlayerForm({ player, onClose }: { player: Partial<Player>; onClose: () => void }) {
  const { savePlayer } = useData()
  const [name, setName] = useState(player.name ?? '')
  const [color, setColor] = useState(player.color ?? PLAYER_COLORS[0])
  const [emoji, setEmoji] = useState(player.emoji ?? PLAYER_EMOJIS[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const nameRef = useRef<HTMLInputElement>(null)

  async function submit(archived = player.archived ?? false) {
    // Validate what the field actually shows, not just React state: some mobile
    // keyboards (IME composition, autocomplete) can update the field before the state.
    const current = nameRef.current?.value ?? name
    if (current !== name) setName(current)
    if (!current.trim()) return setError('Give them a name.')
    setError(null)
    setBusy(true)
    try {
      await savePlayer({ id: player.id, name: current, color, emoji, archived })
      onClose()
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={player.id ? 'Edit player' : 'New player'}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="flex items-center gap-3">
          <Avatar player={{ color, emoji }} size={56} />
          <input
            ref={nameRef}
            name="name"
            aria-label="Name"
            className="input text-lg font-bold"
            placeholder="Name"
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="done"
            value={name}
            autoFocus
            maxLength={30}
            onChange={(e) => {
              setName(e.target.value)
              if (error) setError(null)
            }}
          />
        </div>
        <div>
          <div className="label">Color</div>
          <div className="flex flex-wrap items-center gap-2">
            {PLAYER_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => setColor(c)}
                className="h-9 w-9 rounded-full transition active:scale-90"
                style={{ background: c, boxShadow: c === color ? `0 0 0 3px var(--color-white, #fff), 0 0 0 5px ${c}` : undefined }}
              />
            ))}
            <label className="relative h-9 w-9 cursor-pointer overflow-hidden rounded-full border-2 border-dashed border-slate-400" title="Custom color">
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
              <span className="flex h-full items-center justify-center text-xs">+</span>
            </label>
          </div>
        </div>
        <div>
          <div className="label">Emoji</div>
          <div className="grid grid-cols-8 gap-1.5">
            {PLAYER_EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => setEmoji(e)}
                className={`flex aspect-square items-center justify-center rounded-xl text-2xl transition active:scale-90 ${
                  e === emoji ? 'bg-brand-500/25 ring-2 ring-brand-500' : 'bg-slate-100 dark:bg-white/5'
                }`}
              >
                {e}
              </button>
            ))}
          </div>
          <input className="input mt-2" placeholder="Or type any emoji" value={emoji} onChange={(e) => setEmoji(e.target.value.slice(0, 8))} />
        </div>
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap justify-between gap-2">
          {player.id ? (
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => submit(!player.archived)}>
              {player.archived ? <><ArchiveRestore size={16} /> Restore</> : <><Archive size={16} /> Archive</>}
            </button>
          ) : (
            <span />
          )}
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
        {player.id && !player.archived && (
          <p className="muted text-xs">Archived players keep their history but are hidden when logging new games.</p>
        )}
      </form>
    </Modal>
  )
}
