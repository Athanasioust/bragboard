import type { ReactNode } from 'react'
import type { CharacterRow } from '../lib/characterStats'
import { num, pct } from '../lib/format'

/** Characters: plays, wins, win rate (and average score). Fits a 360px screen. Used by every game with characters. */
export function CharacterTable({ rows, showAvg }: { rows: CharacterRow[]; showAvg?: boolean }) {
  return (
    <table className="w-full table-fixed text-sm">
      <thead className="muted text-left text-[11px] uppercase tracking-wide">
        <tr>
          <th className="pb-2 font-bold">Character</th>
          <th className="w-12 pb-2 text-right font-bold">Played</th>
          <th className="w-10 pb-2 text-right font-bold">Wins</th>
          <th className="w-12 pb-2 text-right font-bold">Win %</th>
          {showAvg && <th className="w-11 pb-2 text-right font-bold">Avg</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.characterId} className="border-t border-slate-100 dark:border-white/5">
            <td className="py-2 pr-1 leading-tight font-semibold break-words">
              {r.icon && <span aria-hidden="true">{r.icon} </span>}
              {r.name}
            </td>
            <td className="py-2 text-right tabular-nums">{r.played}</td>
            <td className="py-2 text-right tabular-nums">{r.wins}</td>
            <td className="py-2 text-right tabular-nums">{pct(r.winRate)}</td>
            {showAvg && <td className="py-2 text-right tabular-nums">{num(r.avgScore)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** A "Characters" card: title, a small subtitle (the game or expansion), optional extras, then the table. */
export function CharacterSection({
  subtitle,
  rows,
  showAvg,
  children,
}: {
  subtitle: string
  rows: CharacterRow[]
  showAvg?: boolean
  children?: ReactNode
}) {
  return (
    <section className="card">
      <h2 className="section-title">Characters</h2>
      <p className="muted -mt-1 mb-2 text-xs">{subtitle}</p>
      {children}
      <CharacterTable rows={rows} showAvg={showAvg} />
    </section>
  )
}
