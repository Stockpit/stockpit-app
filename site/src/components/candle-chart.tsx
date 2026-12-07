import { useCallback, useRef, useState } from 'react'
import type { Candle } from '@/data/lighter-markets'
import { hoursPerCandle, mergeCandles } from '@/lib/merge-candles'

// Plain SVG candlesticks from real Lighter hourly candles. Up candles solid gold, down candles hollow, last close as a
// dashed gold line. The SVG stretches to any width, so the price labels sit beside it as HTML and never get squashed.
// On a narrow chart the hours merge into 2h, 4h... candles over the same span (owner, 4 Dec 2026: the chart looked odd
// on a phone), and the corner says which size is drawn.
const W = 1000
const H = 360
const PAD_Y = 18

export function CandleChart({ candles: hourly, label }: { candles: Candle[]; label: string }) {
  const [width, setWidth] = useState(0)
  // A callback ref, so the width is measured on whichever element is mounted: the chart unmounts while a new market loads.
  const observer = useRef<ResizeObserver | null>(null)
  const box = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!el) return
    observer.current = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    observer.current.observe(el)
  }, [])

  const size = hoursPerCandle(hourly.length, width)
  const candles = mergeCandles(hourly, size)
  if (candles.length < 2) {
    return <div className="grid h-[260px] place-items-center font-mono text-xs text-muted sm:h-[360px]">No data yet</div>
  }
  const hi = Math.max(...candles.map((c) => c.h))
  const lo = Math.min(...candles.map((c) => c.l))
  const span = hi - lo || 1
  const y = (p: number) => PAD_Y + ((hi - p) / span) * (H - PAD_Y * 2)
  const pct = (p: number) => `${(y(p) / H) * 100}%`
  const step = W / candles.length
  const body = Math.max(2, step * 0.62)
  const last = candles[candles.length - 1]
  const ticks = [hi, lo + span / 2, lo]
  const fmt = (p: number) => p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  return (
    <div role="img" aria-label={`${label}, ${size}-hour candles`}>
      <p className="mb-1 px-1 font-mono text-[10px] uppercase tracking-[0.16em] text-muted" aria-hidden="true">
        {size}h candles
      </p>
      <div className="flex h-[260px] sm:h-[360px]">
        <div ref={box} className="h-full min-w-0 flex-1">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" preserveAspectRatio="none" aria-hidden="true">
            {ticks.map((t) => (
              <line key={t} x1={0} x2={W} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            {candles.map((c, i) => {
              const x = i * step + step / 2
              const up = c.c >= c.o
              const top = y(Math.max(c.o, c.c))
              const h = Math.max(1, Math.abs(y(c.o) - y(c.c)))
              return (
                <g key={c.t}>
                  <line
                    x1={x}
                    x2={x}
                    y1={y(c.h)}
                    y2={y(c.l)}
                    stroke={up ? 'var(--color-accent)' : 'var(--color-muted)'}
                    strokeWidth={1.2}
                    vectorEffect="non-scaling-stroke"
                  />
                  <rect
                    x={x - body / 2}
                    y={top}
                    width={body}
                    height={h}
                    fill={up ? 'var(--color-accent)' : 'var(--color-paper)'}
                    stroke={up ? 'var(--color-accent)' : 'var(--color-muted)'}
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              )
            })}
            <line
              x1={0}
              x2={W}
              y1={y(last.c)}
              y2={y(last.c)}
              stroke="var(--color-accent)"
              strokeDasharray="4 5"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>
        <div className="relative w-[62px] shrink-0 font-mono text-[11px] sm:w-[72px] sm:text-xs" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className="num absolute left-2 -translate-y-1/2 text-muted" style={{ top: pct(t) }}>
              {fmt(t)}
            </span>
          ))}
          <span className="num absolute inset-x-0 -translate-y-1/2 bg-accent px-2 py-0.5 font-medium text-ink" style={{ top: pct(last.c) }}>
            {fmt(last.c)}
          </span>
        </div>
      </div>
    </div>
  )
}
