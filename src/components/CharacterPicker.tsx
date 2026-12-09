import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { filterCharacters, type CharacterOption } from '../lib/characterSearch'

/**
 * A text field with a suggestions list. Typing filters the list by the start of
 * any word; free text that isn't in the list is allowed too.
 */
export function CharacterPicker({
  value,
  onChange,
  options,
  label,
  placeholder = 'Type a character',
}: {
  value: string
  onChange: (v: string) => void
  options: readonly CharacterOption[]
  /** Accessible name of the field, e.g. "Alex character". */
  label: string
  placeholder?: string
}) {
  const id = useId()
  const listId = `${id}-list`
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const matches = useMemo(() => filterCharacters(options, value), [options, value])
  const showList = open && matches.length > 0

  function choose(name: string) {
    onChange(name)
    setOpen(false)
    setActive(-1)
  }

  function move(delta: number) {
    if (!open) setOpen(true)
    if (matches.length === 0) return
    const next = active < 0 ? (delta > 0 ? 0 : matches.length - 1) : (active + delta + matches.length) % matches.length
    setActive(next)
    listRef.current?.querySelector<HTMLElement>(`[data-index="${next}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      move(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      move(-1)
    } else if (e.key === 'Enter') {
      if (showList && active >= 0 && matches[active]) {
        e.preventDefault()
        choose(matches[active].name)
      } else {
        setOpen(false)
      }
    } else if (e.key === 'Escape') {
      if (open) e.preventDefault()
      setOpen(false)
      setActive(-1)
    }
  }

  return (
    <div className="relative min-w-0 flex-1">
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        autoCapitalize="words"
        spellCheck={false}
        enterKeyHint="done"
        className="input min-h-11 py-2 pr-11"
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => {
          setOpen(false)
          setActive(-1)
          const trimmed = value.trim()
          if (trimmed !== value) onChange(trimmed)
        }}
        onKeyDown={onKeyDown}
      />
      {value && (
        <button
          type="button"
          aria-label={`Clear ${label}`}
          className="muted absolute top-0 right-0 flex h-11 w-11 items-center justify-center"
          // Keep the focus in the field so the list doesn't flicker.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange('')
            inputRef.current?.focus()
          }}
        >
          <X size={16} />
        </button>
      )}
      {showList && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute top-full right-0 left-0 z-30 mt-1 max-h-[22rem] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-white/10 dark:bg-slate-900"
        >
          {matches.map((o, i) => (
            <li
              key={o.name}
              id={`${id}-opt-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === active}
              // mousedown would blur the field before the click lands.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(o.name)}
              onMouseEnter={() => setActive(i)}
              className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm ${
                i === active ? 'bg-brand-500/15' : ''
              }`}
            >
              <span className="min-w-0 truncate font-semibold">{o.name}</span>
              {o.set && <span className="shrink-0 text-[11px] text-slate-400 dark:text-slate-500">{o.set}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
