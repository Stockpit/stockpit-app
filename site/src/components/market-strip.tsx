import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { CarryRule } from '@/lib/agent-rule'
import { capitalize } from '@/lib/capitalize'
import type { Scan } from '@/lib/market-scan'

type Props = {
  scan: Scan
  rule: CarryRule
  skipped?: Map<number, string>
  shown: number | null
  onMarket: (id: number) => void
}

/** A press that moves less than this is a click on a market, not a drag. */
const CLICK_PX = 4

/** All markets in one line, best pay first; gold where the rule would open now. Drag it, use a wheel, or the arrows. */
export function MarketStrip({ scan, rule, skipped, shown, onMarket }: Props) {
  const line = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null)
  const [more, setMore] = useState({ left: false, right: false })

  const look = () => {
    const el = line.current
    if (!el) return
    const left = el.scrollLeft > 1
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
    setMore((was) => (was.left === left && was.right === right ? was : { left, right }))
  }
  // The arrows show only where there is more to see, also after the window or the number of markets changes.
  const count = scan.rows.length
  useEffect(() => {
    const el = line.current
    if (!el) return
    const observer = new ResizeObserver(look)
    observer.observe(el)
    look()
    return () => observer.disconnect()
  }, [count])
  // The market on the chart stays in sight, also when it was picked in the list, the table or the log.
  useEffect(() => {
    // In braces: scrollIntoView returns a promise in newer browsers, and React takes a returned value for a clean-up.
    line.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [shown])

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    // A finger already scrolls the line by itself.
    if (e.pointerType === 'mouse' && e.button === 0) drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false }
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const from = drag.current
    if (!from) return
    if (!from.moved) {
      if (Math.abs(e.clientX - from.x) < CLICK_PX) return
      from.moved = true
      // From here the press belongs to the line, so letting go over a market does not open it.
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    e.currentTarget.scrollLeft = from.left - (e.clientX - from.x)
  }
  const letGo = () => (drag.current = null)
  const turn = (way: 1 | -1) => line.current?.scrollBy({ left: way * line.current.clientWidth * 0.7, behavior: 'smooth' })

  return (
    <div className="term-strip num">
      {more.left && (
        <button type="button" className="term-strip-arrow" aria-label="Earlier markets" onClick={() => turn(-1)}>
          ‹
        </button>
      )}
      <div
        ref={line}
        className="term-strip-line"
        role="group"
        aria-label="Markets, best pay first"
        onScroll={look}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onWheel={(e) => {
          if (e.deltaX === 0) e.currentTarget.scrollLeft += e.deltaY
        }}
      >
        <span>{rule.only ? `${capitalize(rule.only)}s collect` : 'Best pay now'}</span>
        {scan.rows.map((r) => (
          <button key={r.id} type="button" aria-pressed={r.id === shown} onClick={() => onMarket(r.id)}>
            <b>{r.symbol}</b>
            {r.carryPct !== null && (
              <span className={r.opens && !skipped?.has(r.id) ? 'is-gold' : 'is-muted'}>
                {!rule.only && `${r.side} `}
                {r.carryPct.toFixed(1)}%
              </span>
            )}
          </button>
        ))}
      </div>
      {more.right && (
        <button type="button" className="term-strip-arrow" aria-label="More markets" onClick={() => turn(1)}>
          ›
        </button>
      )}
    </div>
  )
}
