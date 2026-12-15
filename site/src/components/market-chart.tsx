import { useCallback, useMemo, useRef, useState, type PointerEvent, type ReactNode, type WheelEvent } from 'react'
import { yearly } from '@/data/lighter-fundings'
import type { Candle, StockMarket } from '@/data/lighter-markets'
import { useCandles } from '@/data/use-candles'
import { useFundingHistory } from '@/data/use-funding-history'
import { carryFor, type Side } from '@/lib/agent-rule'
import { isSell, type FilledOrder } from '@/lib/filled-orders'
import { mergeCandles, withLivePrice } from '@/lib/merge-candles'
import { dayHour } from '@/lib/us-time'

// The app's chart, drawn as plain SVG from Lighter's own hourly candles and funding: price with volume, the agent's stop
// and entry, and a mark where it opened and closed; or what one side of the market collected, against the rule's levels.
// Drag it to look back, scroll to zoom.

export type ChartLevel = { at: number; label: string; tone: 'up' | 'down' | 'gold' | 'ink' | 'muted' }

type Props = {
  market: StockMarket
  /** The side whose funding is drawn: the one held, or the one the rule would open. */
  side: Side
  /** Prices that matter for what is open or proposed here. */
  levels: ChartLevel[]
  /** The rule's open and close levels, % a year. */
  rule: { opens: number; closes: number }
  /** The agent's filled orders in this market. */
  orders: FilledOrder[]
  /** The pane's buttons, at the end of the chart's own. */
  controls: ReactNode
}

/** The longest history one read gives (500 is Lighter's limit); the chart draws as much of it as fits. */
const HOURS = 480
const HOUR_MS = 3_600_000
const AXIS = 62
const FLOOR = 20

export function MarketChart({ market, side, levels, rule, orders, controls }: Props) {
  const [view, setView] = useState<'price' | 'funding'>('price')
  const [size, setSize] = useState<1 | 4>(1)
  const tool = (on: boolean, label: string, press: () => void) => (
    <button type="button" aria-pressed={on} onClick={press}>
      {label}
    </button>
  )
  return (
    <section className="term-chart" aria-label={`${market.symbol} chart`}>
      <div className="term-chart-tools">
        {tool(size === 1, '1H', () => setSize(1))}
        {tool(size === 4, '4H', () => setSize(4))}
        <i aria-hidden />
        {tool(view === 'price', 'Price', () => setView('price'))}
        {tool(view === 'funding', 'Funding', () => setView('funding'))}
        <div className="term-pane-buttons">{controls}</div>
      </div>
      {/* Another market starts from its own read, never from the one before. */}
      {view === 'price' ? (
        <PricePlot key={market.id} market={market} size={size} levels={levels} orders={orders} />
      ) : (
        <FundingPlot key={market.id} market={market} size={size} side={side} rule={rule} />
      )}
    </section>
  )
}

const two = (n: number) => n.toFixed(2)

function PricePlot({ market, size, levels, orders }: Pick<Props, 'market' | 'levels' | 'orders'> & { size: 1 | 4 }) {
  const { status, candles } = useCandles(market.id, HOURS)
  const bars = useMemo(() => mergeCandles(withLivePrice(candles, market.price, Date.now()), size), [candles, market.price, size])
  return (
    <Plot
      key={size}
      data={bars}
      room={size === 1 ? 7 : 12}
      range={(c) => [c.l, c.h]}
      levels={levels}
      last={{ at: market.price, tone: (bars.at(-1)?.c ?? 0) >= (bars.at(-1)?.o ?? 0) ? 'up' : 'down' }}
      unit={two}
      label={`${market.symbol} price from Lighter, ${size}-hour candles, now ${two(market.price)}`}
      empty={status === 'error' ? 'Lighter gave no candles. Trying again in a few minutes.' : 'Reading Lighter…'}
      legend={(c) => `O ${two(c.o)}  H ${two(c.h)}  L ${two(c.l)}  C ${two(c.c)}`}
      draw={(shown, g) => <Candles bars={shown} g={g} orders={orders.filter((o) => o.at >= shown[0].t && o.at < shown[shown.length - 1].t + size * HOUR_MS)} />}
    />
  )
}

function FundingPlot({ market, size, side, rule }: Pick<Props, 'market' | 'side' | 'rule'> & { size: 1 | 4 }) {
  const { status, hours } = useFundingHistory(market.id, HOURS)
  // Lighter stamps an hour of funding with the second it ended.
  const points = useMemo(() => hours.map((h) => ({ t: h.t * 1000, pct: carryFor(side, yearly(h.pct)) })), [hours, side])
  const now = market.fundingAprPct === null ? null : carryFor(side, market.fundingAprPct)
  return (
    <Plot
      key={size}
      data={points}
      room={size === 1 ? 7 : 3}
      range={(p) => [p.pct, p.pct]}
      levels={[
        { at: rule.opens, label: 'Opens', tone: 'gold' },
        { at: rule.closes, label: 'Closes', tone: 'muted' },
      ]}
      always
      last={now === null ? null : { at: now, tone: 'gold' }}
      unit={(n) => `${n.toFixed(0).replace('-', '−')}%`}
      label={`What ${side}s collect on ${market.symbol}, % a year, from Lighter's hourly funding`}
      empty={status === 'error' ? 'Lighter gave no funding history. Trying again in a few minutes.' : 'Reading Lighter…'}
      legend={(p) => `${dayHour(p.t)}, ${side}s collected ${p.pct.toFixed(1)}% a year`}
      draw={(shown, { x, y, step, right }) => {
        const line = shown.map((p, i) => `${i ? 'H' : 'M'}${(x(i) - step / 2).toFixed(1)}${i ? 'V' : ' '}${y(p.pct).toFixed(1)}`).join('') + `H${right}`
        return (
          <>
            <path d={`${line}V${y(0)}H0Z`} className="term-funding-area" />
            <path d={line} className="term-funding-line" />
          </>
        )
      }}
    />
  )
}

/** Pixels: `x` is the middle of a slot, `y` a value on the axis, `right` and `floor` the plot's edges. */
type Geometry = { x: (i: number) => number; y: (n: number) => number; step: number; right: number; floor: number }

function Candles({ bars, g: { x, y, step, right, floor }, orders }: { bars: Candle[]; g: Geometry; orders: FilledOrder[] }) {
  const most = Math.max(...bars.map((c) => c.v)) || 1
  const w = Math.max(1, step * 0.66)
  return (
    <>
      {bars.map((c, i) => {
        const volume = (c.v / most) * floor * 0.15
        return (
          <g key={c.t} className={c.c >= c.o ? 'is-up' : 'is-down'}>
            <rect className="term-volume" x={x(i) - w / 2} y={floor - volume} width={w} height={volume} />
            <path d={`M${x(i)} ${y(c.h)}V${y(c.l)}`} />
            <rect x={x(i) - w / 2} y={y(Math.max(c.o, c.c))} width={w} height={Math.max(1, Math.abs(y(c.o) - y(c.c)))} />
          </g>
        )
      })}
      {orders.map((o) => {
        const i = bars.filter((c) => c.t <= o.at).length - 1
        const cx = Math.min(right - 9, x(i))
        const cy = y(o.price) + (o.action === 'open' ? -22 : 22)
        return (
          <g key={`${o.at}${o.action}`} className={`term-mark ${isSell(o) ? 'is-down' : 'is-up'}`}>
            <circle cx={cx} cy={cy} r={8} />
            <text x={cx} y={cy + 3.5} textAnchor="middle">
              {isSell(o) ? 'S' : 'B'}
            </text>
          </g>
        )
      })}
    </>
  )
}

/** Levels further than this many times the candles' own range are left out, or they would flatten the candles. */
const FAR = 4
/** The widest and narrowest a slot can be zoomed, px, and how few are left when zoomed in. */
const ROOM = { min: 2, max: 40, fewest: 24 }
/** Height of a number on the axis; nothing else is written that close to it. */
const CHIP_PX = 18
/** A press that moves less than this is a tap, not a drag. */
const TAP_PX = 4

function Plot<T extends { t: number }>({
  data,
  room,
  range,
  levels,
  always = false,
  last,
  unit,
  label,
  empty,
  legend,
  draw,
}: {
  data: T[]
  /** Width of one slot before zooming, px; as many of the newest as fit are drawn. */
  room: number
  range: (d: T) => [number, number]
  levels: ChartLevel[]
  /** Draw every level, however far. */
  always?: boolean
  /** The value now, as a chip on the axis. */
  last: { at: number; tone: ChartLevel['tone'] } | null
  unit: (n: number) => string
  label: string
  empty: string
  legend: (d: T) => string
  draw: (shown: T[], g: Geometry) => ReactNode
}) {
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [hover, setHover] = useState<number | null>(null)
  // `back`: how many slots the right edge is behind the newest one.
  const [look, setLook] = useState({ room, back: 0 })
  const drag = useRef<{ x: number; back: number } | null>(null)
  const observer = useRef<ResizeObserver | null>(null)
  const measure = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!el) return
    observer.current = new ResizeObserver(([e]) => setBox({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }))
    observer.current.observe(el)
  }, [])

  const right = box.w - AXIS
  const floor = box.h - FLOOR
  const fits = Math.max(ROOM.fewest, Math.floor(right / look.room))
  const furthest = Math.max(0, data.length - fits)
  const back = Math.min(furthest, Math.round(look.back))
  const shown = data.slice(Math.max(0, data.length - back - fits), data.length - back)
  const ready = shown.length > 1 && right > 0 && floor > 0
  const values = shown.flatMap(range)
  const [low, high] = [Math.min(...values), Math.max(...values)]
  const far = (high - low || high * 0.01) * FAR
  const near = levels.filter((l) => always || (l.at >= low - far && l.at <= high + far))
  const lo = Math.min(low, ...near.map((l) => l.at))
  const hi = Math.max(high, ...near.map((l) => l.at))
  const step = right / shown.length
  const g: Geometry = { x: (i) => i * step + step / 2, y: (n) => floor - 14 - ((n - lo) / (hi - lo || 1)) * (floor - 30), step, right, floor }
  const every = Math.max(1, Math.ceil(90 / step))
  const at = hover === null ? null : Math.min(shown.length - 1, Math.max(0, Math.floor(hover / step)))
  // The names and numbers on the axis keep clear of each other; their lines stay exactly where the values are.
  const marks = [...near, ...(last && last.at >= lo && last.at <= hi ? [{ ...last, label: '' }] : [])].sort((a, b) => b.at - a.at)
  const chipY = spread(
    marks.map((l) => g.y(l.at)),
    CHIP_PX,
  )

  const xOf = (e: PointerEvent<HTMLDivElement>) => e.clientX - e.currentTarget.getBoundingClientRect().left
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: xOf(e), back }
    setHover(xOf(e))
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const from = drag.current
    if (!from) return setHover(xOf(e))
    const moved = xOf(e) - from.x
    if (Math.abs(moved) < TAP_PX) return
    setHover(null)
    setLook((l) => ({ ...l, back: Math.min(furthest, Math.max(0, from.back + moved / step)) }))
  }
  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    setHover(null)
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) setLook((l) => ({ ...l, back: Math.min(furthest, Math.max(0, Math.min(furthest, l.back) - e.deltaX / step)) }))
    else setLook((l) => ({ ...l, room: Math.min(ROOM.max, Math.max(ROOM.min, l.room * Math.exp(-e.deltaY * 0.002))) }))
  }
  const letGo = () => (drag.current = null)
  return (
    <>
      <p className="term-legend num">{ready && legend(shown[at ?? shown.length - 1])}</p>
      <div
        className="term-plot num"
        ref={measure}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onPointerLeave={() => setHover(null)}
        onWheel={onWheel}
      >
        {!ready ? (
          <p className="term-plot-empty">{empty}</p>
        ) : (
          <svg viewBox={`0 0 ${box.w} ${box.h}`} role="img" aria-label={label}>
            {[0, 1, 2, 3, 4].map((i) => {
              const n = lo + ((hi - lo) * i) / 4
              return (
                <g key={i}>
                  <path d={`M0 ${g.y(n)}H${right}`} className="term-grid" />
                  {chipY.every((y) => Math.abs(y - g.y(n)) > CHIP_PX) && (
                    <text x={right + 8} y={g.y(n) + 4}>
                      {unit(n)}
                    </text>
                  )}
                </g>
              )
            })}
            {shown.map(
              (d, i) =>
                i % every === Math.floor(every / 2) && (
                  <text key={d.t} x={g.x(i)} y={box.h - 5} textAnchor="middle">
                    {dayHour(d.t)}
                  </text>
                ),
            )}
            {draw(shown, g)}
            {marks.map((l, i) => (
              <AxisChip key={l.label} level={l} text={unit(l.at)} g={g} y={chipY[i]} />
            ))}
            {at !== null && <path d={`M${g.x(at)} 0V${floor}`} className="term-crosshair" />}
          </svg>
        )}
      </div>
      {(back > 0 || look.room !== room) && (
        <button type="button" className="term-latest" onClick={() => setLook({ room, back: 0 })}>
          Back to now
        </button>
      )}
    </>
  )
}

/** Positions from top to bottom, each moved down just enough to sit `gap` below the one before. */
function spread(ys: number[], gap: number): number[] {
  const out: number[] = []
  for (const y of ys) out.push(Math.max(y, (out.at(-1) ?? -Infinity) + gap))
  return out
}

/** One value as a dotted line across the plot, its name at the left and its number on the axis at `y`. */
function AxisChip({ level, text, y, g }: { level: ChartLevel; text: string; y: number; g: Geometry }) {
  return (
    <g className={`term-level is-${level.tone}`}>
      <path d={`M0 ${g.y(level.at)}H${g.right}`} />
      {level.label && (
        <text className="term-level-name" x={6} y={y - 6}>
          {level.label}
        </text>
      )}
      <rect x={g.right + 2} y={y - CHIP_PX / 2} width={60} height={CHIP_PX} />
      <text className="term-level-value" x={g.right + 8} y={y + 4}>
        {text}
      </text>
    </g>
  )
}
