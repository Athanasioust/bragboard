import { useMemo, useRef, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useData } from '../state/DataContext'
import { SCORING_LABELS, type CustomField, type CustomFieldType, type Game, type ScoringType } from '../lib/types'
import { ConfirmDialog, EmptyState, ErrorText, Modal, PageHeader, errorMessage } from '../components/ui'
import { Link } from 'react-router-dom'
import { MASTERY_KEY, isClankOutcomeGame } from '../lib/clank'

export default function Games() {
  const { data, isAdmin } = useData()
  const [editing, setEditing] = useState<Partial<Game> | null>(null)
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of data.sessions) m.set(s.game_id, (m.get(s.game_id) ?? 0) + 1)
    return m
  }, [data.sessions])

  const games = [...data.games].sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name))

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Games"
        subtitle={`${data.games.length} in the collection`}
        action={
          isAdmin && (
            <button className="btn-primary" onClick={() => setEditing({ name: '', scoring_type: 'high_wins', custom_fields: [] })}>
              <Plus size={18} /> Add
            </button>
          )
        }
      />
      {games.length === 0 ? (
        <EmptyState icon="🎲" title="No games yet" />
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {games.map((g) => (
            <div key={g.id} className="card flex items-center gap-3 p-3">
              <Link to={`/stats?tab=games&game=${g.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                {g.image_url ? (
                  <img src={g.image_url} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-500/15 text-2xl">🎲</div>
                )}
                <div className="min-w-0">
                  <div className="truncate font-bold">{g.name}</div>
                  <div className="muted text-xs">
                    {SCORING_LABELS[g.scoring_type]} · {counts.get(g.id) ?? 0} played
                    {g.custom_fields.length > 0 && ` · ${g.custom_fields.length} custom field${g.custom_fields.length > 1 ? 's' : ''}`}
                  </div>
                </div>
              </Link>
              {isAdmin && (
                <button className="btn-ghost p-2" aria-label={`Edit ${g.name}`} onClick={() => setEditing(g)}>
                  <Pencil size={18} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {editing && <GameForm game={editing} played={counts.get(editing.id ?? '') ?? 0} onClose={() => setEditing(null)} />}
    </div>
  )
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')

export function GameForm({ game, played, onClose }: { game: Partial<Game>; played: number; onClose: () => void }) {
  const { saveGame, deleteGame } = useData()
  const [name, setName] = useState(game.name ?? '')
  const [scoring, setScoring] = useState<ScoringType>(game.scoring_type ?? 'high_wins')
  const [imageUrl, setImageUrl] = useState(game.image_url ?? '')
  const [fields, setFields] = useState<(CustomField & { optionsText?: string; locked?: boolean })[]>(
    (game.custom_fields ?? []).map((f) => ({ ...f, optionsText: f.options?.join(', '), locked: true })),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const update = (i: number, patch: Partial<CustomField & { optionsText?: string }>) =>
    setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)))

  const nameRef = useRef<HTMLInputElement>(null)
  const outcomeGame = isClankOutcomeGame({ custom_fields: fields })

  async function submit() {
    // Read the field itself (see PlayerForm): mobile keyboards can run ahead of React state.
    const current = nameRef.current?.value ?? name
    if (current !== name) setName(current)
    if (!current.trim()) return setError('Name the game.')
    setError(null)
    const cleaned: CustomField[] = []
    const keys = new Set<string>()
    for (const f of fields) {
      if (!f.label.trim()) continue
      const key = f.key || slug(f.label)
      if (!key || keys.has(key)) return setError(`Duplicate or invalid field: ${f.label}`)
      keys.add(key)
      const field: CustomField = { key, label: f.label.trim(), type: f.type }
      if (f.type === 'select') {
        field.options = (f.optionsText ?? '').split(',').map((o) => o.trim()).filter(Boolean)
        if (field.options.length === 0) return setError(`Add options for ${f.label}`)
      }
      cleaned.push(field)
    }
    setBusy(true)
    try {
      await saveGame({ id: game.id, name: current, scoring_type: scoring, image_url: imageUrl.trim() || null, custom_fields: cleaned })
      onClose()
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  async function remove() {
    setBusy(true)
    try {
      await deleteGame(game.id!)
      onClose()
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
      setConfirmDelete(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={game.id ? 'Edit game' : 'New game'}>
      <div className="flex flex-col gap-4">
        <label>
          <span className="label">Name</span>
          <input
            ref={nameRef}
            name="name"
            className="input text-lg font-bold"
            autoComplete="off"
            value={name}
            autoFocus={!game.id}
            onChange={(e) => {
              setName(e.target.value)
              if (error) setError(null)
            }}
          />
        </label>
        <div>
          <span className="label">Scoring</span>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(SCORING_LABELS) as ScoringType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setScoring(t)}
                className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                  scoring === t ? 'border-brand-500 bg-brand-500/15 ring-2 ring-brand-500/30' : 'border-slate-200 dark:border-white/10'
                }`}
              >
                {SCORING_LABELS[t]}
              </button>
            ))}
          </div>
          {game.id && played > 0 && scoring !== game.scoring_type && (
            <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
              Existing games keep their saved winners and ranks.
            </p>
          )}
        </div>
        <label>
          <span className="label">Image URL (optional)</span>
          <input className="input" type="url" placeholder="https://…" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
        </label>

        <div>
          <span className="label">Custom fields (tracked per player)</span>
          {outcomeGame && (
            <p className="muted mb-2 text-xs">
              Clank!: when logging, Escaped, Knocked out in the depths and Mastery token are filled in by one picker per
              player (Escaped, Rescued or Depths).
            </p>
          )}
          <div className="flex flex-col gap-2">
            {fields.map((f, i) => (
              <div key={i} className="rounded-xl border border-slate-200 p-2.5 dark:border-white/10">
                <div className="flex gap-2">
                  <input
                    className="input py-2"
                    placeholder="Label, e.g. Escaped"
                    value={f.label}
                    onChange={(e) => update(i, { label: e.target.value, key: f.locked ? f.key : slug(e.target.value) })}
                  />
                  <select className="input w-32 py-2" value={f.type} onChange={(e) => update(i, { type: e.target.value as CustomFieldType })}>
                    <option value="boolean">Yes / no</option>
                    <option value="number">Number</option>
                    <option value="select">Choice</option>
                    <option value="text">Text</option>
                  </select>
                  <button type="button" className="btn-ghost p-2 text-red-500" aria-label="Remove field" onClick={() => setFields((fs) => fs.filter((_, j) => j !== i))}>
                    <Trash2 size={16} />
                  </button>
                </div>
                {f.type === 'select' && (
                  <input
                    className="input mt-2 py-2"
                    placeholder="Options, comma separated"
                    value={f.optionsText ?? ''}
                    onChange={(e) => update(i, { optionsText: e.target.value })}
                  />
                )}
                {f.key && <div className="muted mt-1 text-[11px]">key: {f.key}</div>}
                {outcomeGame && f.key === MASTERY_KEY && (
                  <div className="mt-1 text-[11px] font-semibold text-brand-600 dark:text-brand-400">
                    Set automatically: every player who escapes gets the Mastery token.
                  </div>
                )}
              </div>
            ))}
            <button type="button" className="btn-secondary" onClick={() => setFields((fs) => [...fs, { key: '', label: '', type: 'boolean' }])}>
              <Plus size={16} /> Add field
            </button>
          </div>
        </div>

        <ErrorText>{error}</ErrorText>
        <div className="flex justify-between gap-2">
          {game.id ? (
            <button
              type="button"
              className="btn-ghost text-red-500"
              disabled={busy || played > 0}
              title={played > 0 ? 'Games with logged plays cannot be deleted' : undefined}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={16} /> Delete
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="btn-primary" disabled={busy} onClick={submit}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${game.name}?`}
        message="This game has no logged plays. It will be removed from your collection."
        busy={busy}
        onConfirm={remove}
        onCancel={() => setConfirmDelete(false)}
      />
    </Modal>
  )
}
