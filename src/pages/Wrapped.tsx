import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Pause, Play, Sparkles } from 'lucide-react'
import { useData } from '../state/DataContext'
import { computeWrapped, wrappedYears, type WrappedData } from '../lib/wrapped'
import { pct } from '../lib/format'
import { formatDate } from '../lib/date'
import { Avatar, EmptyState, PageHeader } from '../components/ui'
import { celebrate } from '../components/confetti'

const CARD_MS = 6500

export default function Wrapped() {
  const { data } = useData()
  const years = useMemo(() => wrappedYears(data), [data])
  const [year, setYear] = useState<number | null>(null)
  const activeYear = year ?? years[0]
  const wrapped = useMemo(() => (activeYear ? computeWrapped(data, activeYear) : null), [data, activeYear])

  if (!wrapped) {
    return (
      <>
        <PageHeader title="Wrapped" />
        <EmptyState icon="🎁" title="Nothing to wrap yet">Play some games and come back.</EmptyState>
      </>
    )
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Wrapped"
        subtitle="Your year in board games"
        action={
          <select className="input w-auto" value={activeYear} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        }
      />
      <Story key={activeYear} wrapped={wrapped} />
    </div>
  )
}

interface Card {
  bg: string
  content: ReactNode
}

function buildCards(w: WrappedData): Card[] {
  const cards: Card[] = [
    {
      bg: 'from-violet-600 via-fuchsia-600 to-pink-500',
      content: (
        <>
          <Kicker>Bragboard Wrapped</Kicker>
          <Big className="text-7xl">{w.year}</Big>
          <Line delay={2}>The dice have been rolled.</Line>
          <Line delay={3}>Let&apos;s see who has bragging rights.</Line>
        </>
      ),
    },
    {
      bg: 'from-indigo-600 via-blue-600 to-cyan-500',
      content: (
        <>
          <Kicker>This year you played</Kicker>
          <Big className="text-8xl"><CountUp to={w.totalGames} /></Big>
          <Line delay={2}>games</Line>
          <Line delay={3}>across {w.distinctGames} different title{w.distinctGames === 1 ? '' : 's'}</Line>
        </>
      ),
    },
  ]
  if (w.mostPlayed) {
    cards.push({
      bg: 'from-emerald-600 via-teal-600 to-cyan-600',
      content: (
        <>
          <Kicker>Your most played game</Kicker>
          {w.mostPlayed.game.image_url ? (
            <img src={w.mostPlayed.game.image_url} alt="" className="animate-pop mx-auto my-3 h-28 w-28 rounded-3xl object-cover shadow-2xl" />
          ) : (
            <div className="animate-pop my-3 text-7xl">🎲</div>
          )}
          <Big className="text-4xl">{w.mostPlayed.game.name}</Big>
          <Line delay={3}>
            hit the table <b><CountUp to={w.mostPlayed.count} /></b> times
          </Line>
        </>
      ),
    })
  }
  if (w.mvp) {
    cards.push({
      bg: 'from-amber-500 via-orange-500 to-red-500',
      content: (
        <>
          <Kicker>Most valuable player</Kicker>
          <div className="animate-pop mt-12 mb-4 flex justify-center">
            <div className="relative">
              <Avatar player={w.mvp.player} size={120} />
              <span className="absolute -top-11 left-1/2 -translate-x-1/2 text-5xl">👑</span>
            </div>
          </div>
          <Big className="text-5xl">{w.mvp.player.name}</Big>
          <Line delay={3}>
            <b><CountUp to={w.mvp.wins} /></b> wins out of {w.mvp.played} games ({pct(w.mvp.wins / Math.max(1, w.mvp.played))})
          </Line>
        </>
      ),
    })
  }
  if (w.rivalry) {
    const r = w.rivalry
    cards.push({
      bg: 'from-rose-600 via-red-600 to-orange-600',
      content: (
        <>
          <Kicker>Biggest rivalry</Kicker>
          <div className="my-5 flex items-center justify-center gap-4">
            <div className="animate-pop"><Avatar player={r.a} size={84} /></div>
            <span className="text-4xl font-black">⚔️</span>
            <div className="animate-pop"><Avatar player={r.b} size={84} /></div>
          </div>
          <Big className="text-3xl">{r.a.name} vs {r.b.name}</Big>
          <Line delay={2}>{r.together} games at the same table</Line>
          <Line delay={3}>
            <span className="text-3xl font-black">{r.aAbove} – {r.bAbove}</span>
          </Line>
        </>
      ),
    })
  }
  if (w.mostImproved) {
    const m = w.mostImproved
    cards.push({
      bg: 'from-lime-500 via-green-600 to-emerald-700',
      content: (
        <>
          <Kicker>Most improved</Kicker>
          <div className="animate-pop my-4 flex justify-center"><Avatar player={m.player} size={110} /></div>
          <Big className="text-5xl">{m.player.name}</Big>
          <Line delay={2}>
            {Math.round(m.from)} → <b>{Math.round(m.to)}</b>
          </Line>
          <Line delay={3}>
            <span className="text-4xl font-black">+<CountUp to={Math.round(m.change)} /></span> rating 📈
          </Line>
        </>
      ),
    })
  }
  if (w.bestGames.length > 0) {
    cards.push({
      bg: 'from-sky-600 via-indigo-600 to-violet-700',
      content: (
        <>
          <Kicker>Everyone&apos;s best game</Kicker>
          <div className="mt-4 flex w-full flex-col gap-2">
            {w.bestGames.slice(0, 6).map((b, i) => (
              <div
                key={b.player.id}
                className="animate-fade-up flex items-center gap-3 rounded-2xl bg-black/20 px-3 py-2 text-left backdrop-blur"
                style={{ animationDelay: `${0.25 + i * 0.15}s` }}
              >
                <Avatar player={b.player} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{b.player.name}</div>
                  <div className="truncate text-sm opacity-80">{b.game.name}</div>
                </div>
                <div className="text-right text-sm font-bold">
                  {b.wins}/{b.played}
                  <div className="text-xs font-normal opacity-80">{pct(b.wins / b.played)}</div>
                </div>
              </div>
            ))}
          </div>
        </>
      ),
    })
  }
  cards.push({
    bg: 'from-yellow-500 via-amber-600 to-orange-700',
    content:
      w.badges.length > 0 ? (
        <>
          <Kicker>Badges earned</Kicker>
          <Big className="text-6xl"><CountUp to={w.badges.length} /></Big>
          <div className="mt-4 flex max-h-[45%] w-full flex-col gap-1.5 overflow-y-auto">
            {w.badges.slice(0, 12).map((b, i) => (
              <div
                key={`${b.playerId}-${b.achievement.id}`}
                className="animate-fade-up flex items-center gap-2 rounded-xl bg-black/20 px-3 py-1.5 text-left text-sm"
                style={{ animationDelay: `${0.3 + i * 0.1}s` }}
              >
                <span className="text-xl">{b.achievement.icon}</span>
                <span className="shrink-0 font-bold">{b.achievement.name}</span>
                <BadgeOwner id={b.playerId} />
                <span className="ml-auto shrink-0 text-xs opacity-75">{formatDate(b.date, { day: 'numeric', month: 'short' })}</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <Kicker>Badges earned</Kicker>
          <Big className="text-6xl">0</Big>
          <Line delay={2}>Next year, go hunting for some 🏅</Line>
        </>
      ),
  })
  cards.push({
    bg: 'from-fuchsia-600 via-purple-700 to-indigo-800',
    content: (
      <>
        <div className="animate-pop text-7xl">🎉</div>
        <Big className="text-4xl">That&apos;s a wrap on {w.year}!</Big>
        <Line delay={2}>Same table next year?</Line>
      </>
    ),
  })
  return cards
}

function BadgeOwner({ id }: { id: string }) {
  const { data } = useData()
  const p = data.players.find((x) => x.id === id)
  return <span className="min-w-0 truncate opacity-85" title={p?.name}>{p?.name}</span>
}

function Story({ wrapped }: { wrapped: WrappedData }) {
  const cards = useMemo(() => buildCards(wrapped), [wrapped])
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [progress, setProgress] = useState(0)
  const touch = useRef<{ x: number; y: number; t: number } | null>(null)

  const go = (delta: number) => {
    setIndex((i) => Math.min(cards.length - 1, Math.max(0, i + delta)))
    setProgress(0)
  }

  // Auto-advance like a story.
  useEffect(() => {
    if (paused) return
    const start = performance.now() - progress * CARD_MS
    let raf = 0
    const tick = (now: number) => {
      const p = (now - start) / CARD_MS
      if (p >= 1) {
        if (index < cards.length - 1) go(1)
        else setPaused(true)
        return
      }
      setProgress(p)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [index, paused, cards.length])

  useEffect(() => {
    if (index === cards.length - 1) celebrate()
  }, [index, cards.length])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === ' ') setPaused((p) => !p)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cards.length])

  const card = cards[index]

  return (
    <div className="mx-auto max-w-md">
      <div
        className={`relative mx-auto aspect-[9/16] h-[calc(100dvh-17rem)] max-h-[760px] min-h-[420px] max-w-full touch-pan-y overflow-hidden rounded-3xl bg-gradient-to-br text-white shadow-2xl select-none ${card.bg} transition-colors duration-500`}
        onPointerDown={(e) => {
          touch.current = { x: e.clientX, y: e.clientY, t: Date.now() }
          setPaused(true)
        }}
        onPointerUp={(e) => {
          const t = touch.current
          touch.current = null
          setPaused(false)
          if (!t) return
          const dx = e.clientX - t.x
          const dy = e.clientY - t.y
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) return go(dx < 0 ? 1 : -1)
          if (Date.now() - t.t < 300 && Math.abs(dx) < 10) {
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
            go(e.clientX - rect.left < rect.width / 3 ? -1 : 1)
          }
        }}
        onPointerCancel={() => {
          touch.current = null
          setPaused(false)
        }}
      >
        {/* progress bars */}
        <div className="absolute inset-x-3 top-3 z-10 flex gap-1">
          {cards.map((_, i) => (
            <div key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
              <div
                className="h-full rounded-full bg-white"
                style={{ width: i < index ? '100%' : i === index ? `${progress * 100}%` : '0%' }}
              />
            </div>
          ))}
        </div>

        {/* decorative blobs */}
        <div className="pointer-events-none absolute -top-16 -right-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-10 h-64 w-64 rounded-full bg-black/15 blur-2xl" />

        <div key={index} className="relative flex h-full flex-col items-center justify-center px-7 pt-8 pb-16 text-center">
          {card.content}
        </div>

        {/* controls: inside the card so they never hide behind the bottom nav */}
        <div
          className="absolute inset-x-0 bottom-3 z-10 flex items-center justify-center gap-2"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          {[
            { label: 'Previous', icon: <ChevronLeft size={20} />, onClick: () => go(-1), disabled: index === 0 },
            { label: paused ? 'Play' : 'Pause', icon: paused ? <Play size={18} /> : <Pause size={18} />, onClick: () => setPaused((p) => !p), disabled: false },
            { label: 'Next', icon: <ChevronRight size={20} />, onClick: () => go(1), disabled: index === cards.length - 1 },
          ].map((b) => (
            <button
              key={b.label}
              type="button"
              aria-label={b.label}
              onClick={b.onClick}
              disabled={b.disabled}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-black/25 text-white backdrop-blur transition active:scale-90 disabled:opacity-30"
            >
              {b.icon}
            </button>
          ))}
        </div>
      </div>

      <p className="muted mt-3 text-center text-xs">
        Tap or swipe to move through the story. <Link to="/stats" className="font-semibold text-brand-500"><Sparkles className="inline" size={12} /> Full stats</Link>
      </p>
    </div>
  )
}

function Kicker({ children }: { children: ReactNode }) {
  return <div className="animate-fade-up text-sm font-bold tracking-[0.2em] uppercase opacity-85">{children}</div>
}

function Big({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`animate-pop my-2 max-w-full font-black leading-none tracking-tight [overflow-wrap:anywhere] drop-shadow-lg ${className}`} style={{ animationDelay: '0.15s' }}>
      {children}
    </div>
  )
}

function Line({ children, delay = 1 }: { children: ReactNode; delay?: number }) {
  return (
    <div className="animate-fade-up mt-2 text-lg font-medium" style={{ animationDelay: `${delay * 0.25}s` }}>
      {children}
    </div>
  )
}

function CountUp({ to, ms = 1200 }: { to: number; ms?: number }) {
  const [v, setV] = useState(0)
  useEffect(() => {
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms)
      setV(Math.round(to * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, ms])
  return <>{v}</>
}
