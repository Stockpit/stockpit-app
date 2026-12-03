import type { StockMarket } from '@/data/lighter-markets'
import { carryFor, entrySide, type CarryRule, type Side } from '@/lib/agent-rule'

// Every stock perp held against one rule: which side Lighter pays on each market, how much a year, and how far that is
// from the rule's open level. Pure, so the preview and tests rank markets the same way the agent decides (entrySide).

export type ScanRow = {
  id: number
  symbol: string
  /** The side this rule would hold here: the rule's only side, or whichever side Lighter pays now. Null without data. */
  side: Side | null
  /** What that side collects, % a year. Negative means it pays. Null when Lighter gave no funding rate. */
  carryPct: number | null
  /** Percentage points still missing to the open level; 0 once it is reached. Null without data. */
  toOpenPct: number | null
  /** True when the rule would open here now (same test as the agent: entrySide). */
  opens: boolean
}

export type Scan = {
  rows: ScanRow[]
  /** Markets where the rule would open now, best pay first. */
  opening: ScanRow[]
  /** The market with the best pay for this rule, or null when no market has a funding rate. */
  best: ScanRow | null
  noData: number
}

export type ScanRule = Pick<CarryRule, 'enterAprPct' | 'only'>

export function scanMarkets(rule: ScanRule, markets: StockMarket[]): Scan {
  const rows = markets.map((m): ScanRow => {
    const apr = m.fundingAprPct
    if (apr === null) return { id: m.id, symbol: m.symbol, side: null, carryPct: null, toOpenPct: null, opens: false }
    const side: Side = rule.only ?? (apr >= 0 ? 'short' : 'long')
    const carryPct = carryFor(side, apr)
    const opens = entrySide(rule, apr) !== null
    return { id: m.id, symbol: m.symbol, side, carryPct, toOpenPct: Math.max(0, rule.enterAprPct - carryPct), opens }
  })
  // Best pay first; markets without a funding rate go last, in the board's order.
  rows.sort((a, b) => {
    if (a.carryPct === null || b.carryPct === null) return Number(a.carryPct === null) - Number(b.carryPct === null)
    return b.carryPct - a.carryPct
  })
  const withData = rows.filter((r) => r.carryPct !== null)
  return { rows, opening: rows.filter((r) => r.opens), best: withData[0] ?? null, noData: rows.length - withData.length }
}

/** How full the bar toward the open level is, 0 to 1. A side that pays shows an empty bar. */
export const towardOpen = (r: ScanRow, enterAprPct: number) => (r.carryPct === null || r.carryPct <= 0 ? 0 : Math.min(1, r.carryPct / enterAprPct))
