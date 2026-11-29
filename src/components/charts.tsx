import { useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Player } from '../lib/types'
import type { SeriesRow } from '../lib/stats'
import { formatDate, formatShortDate } from '../lib/date'
import { useIsDark } from './theme'

function useChartTheme() {
  const dark = useIsDark()
  return {
    grid: dark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.08)',
    axis: dark ? '#94a3b8' : '#64748b',
    tooltipBg: dark ? '#141a2a' : '#ffffff',
    tooltipBorder: dark ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
    text: dark ? '#f1f5f9' : '#0f172a',
  }
}

/** One line per player, colored with the player's color. Tap a legend chip to hide/show. */
export function PlayerLineChart({
  rows,
  players,
  height = 260,
  baseline,
  stepped,
}: {
  rows: SeriesRow[]
  players: Player[]
  height?: number
  baseline?: number
  stepped?: boolean
}) {
  const t = useChartTheme()
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  if (rows.length === 0) return <div className="muted py-10 text-center text-sm">Not enough games yet.</div>
  const toggle = (id: string) =>
    setHidden((h) => {
      const n = new Set(h)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  return (
    <div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid stroke={t.grid} vertical={false} />
            <XAxis
              dataKey="label"
              tickFormatter={formatShortDate}
              stroke={t.axis}
              fontSize={11}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
            />
            <YAxis stroke={t.axis} fontSize={11} tickLine={false} axisLine={false} domain={['auto', 'auto']} allowDecimals={false} />
            {baseline !== undefined && <ReferenceLine y={baseline} stroke={t.axis} strokeDasharray="4 4" strokeOpacity={0.5} />}
            <Tooltip
              contentStyle={{ background: t.tooltipBg, border: `1px solid ${t.tooltipBorder}`, borderRadius: 12, fontSize: 12 }}
              labelStyle={{ color: t.text, fontWeight: 700, marginBottom: 4 }}
              labelFormatter={(l) => formatDate(String(l))}
              itemSorter={(item) => -Number(item.value ?? 0)}
            />
            {players
              .filter((p) => !hidden.has(p.id))
              .map((p) => (
                <Line
                  key={p.id}
                  type={stepped ? 'stepAfter' : 'monotone'}
                  dataKey={p.id}
                  name={p.name}
                  stroke={p.color}
                  strokeWidth={2.5}
                  dot={false}
                  activeDot={{ r: 5 }}
                  connectNulls
                  isAnimationActive={false}
                />
              ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-1.5">
        {players.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => toggle(p.id)}
            className={`flex max-w-[11rem] min-w-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition ${hidden.has(p.id) ? 'opacity-35' : ''}`}
            title={p.name}
            style={{ background: `${p.color}22`, color: p.color }}
          >
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />
            <span className="min-w-0 truncate">{p.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function SimpleBarChart({
  data,
  xKey,
  yKey,
  height = 220,
  color = '#8b5cf6',
  colors,
  xFormatter,
  horizontal,
}: {
  data: Record<string, string | number>[]
  xKey: string
  yKey: string
  height?: number
  color?: string
  colors?: string[]
  xFormatter?: (v: string) => string
  horizontal?: boolean
}) {
  const t = useChartTheme()
  if (data.length === 0) return <div className="muted py-10 text-center text-sm">No data yet.</div>
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout={horizontal ? 'vertical' : 'horizontal'}
          margin={{ top: 8, right: 8, bottom: 0, left: horizontal ? 8 : -20 }}
        >
          <CartesianGrid stroke={t.grid} vertical={!!horizontal} horizontal={!horizontal} />
          {horizontal ? (
            <>
              <XAxis type="number" stroke={t.axis} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
              <YAxis type="category" dataKey={xKey} stroke={t.axis} fontSize={11} tickLine={false} axisLine={false} width={110} />
            </>
          ) : (
            <>
              <XAxis
                dataKey={xKey}
                stroke={t.axis}
                fontSize={11}
                tickLine={false}
                axisLine={false}
                tickFormatter={xFormatter}
                minTickGap={8}
              />
              <YAxis stroke={t.axis} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
            </>
          )}
          <Tooltip
            cursor={{ fill: t.grid }}
            contentStyle={{ background: t.tooltipBg, border: `1px solid ${t.tooltipBorder}`, borderRadius: 12, fontSize: 12 }}
            labelStyle={{ color: t.text, fontWeight: 700 }}
            labelFormatter={(l) => (xFormatter ? xFormatter(String(l)) : String(l))}
          />
          <Bar dataKey={yKey} radius={horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]} fill={color}>
            {colors && data.map((_, i) => <Cell key={i} fill={colors[i % colors.length]} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
