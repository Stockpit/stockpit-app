import type { StockMarket } from '@/data/lighter-markets'
import { carryFor, entrySide, marketMisfit, type CarryRule, type Limits, type MarketSpec, type Side } from '@/lib/agent-rule'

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

/** What the side on this row collects or pays, in words. Only for rows with a rate. */
export const pays = (r: ScanRow) => (r.carryPct! >= 0 ? `${r.side}s collect ${r.carryPct!.toFixed(1)}% a year` : `${r.side}s pay ${(-r.carryPct!).toFixed(1)}% a year`)

/**
 * When none of the rule's markets would open now: the closest of them, and the best of all stock perps when that is not
 * one of them and pays more. Null when one would open or no market has a rate. Same rows as the preview count.
 */
export function closestHint(rule: ScanRule, mine: Scan, all: Scan): string | null {
  if (mine.opening.length > 0 || !mine.best) return null
  let hint = `Closest now: ${mine.best.symbol}, ${pays(mine.best)}; your rule opens at ${rule.enterAprPct.toFixed(1)}%.`
  const top = all.best
  if (top && top.carryPct! > mine.best.carryPct! && !mine.rows.some((r) => r.id === top.id)) hint += ` Highest of all stock perps now: ${top.symbol}, ${pays(top)}.`
  return hint
}

/**
 * The smallest whole-dollar size Lighter takes on this market at its current price: its smallest size times the price,
 * rounded up, and never under its smallest order. Null without a price.
 */
export const smallestSizeUsd = (m: Pick<MarketSpec, 'mark' | 'minBase' | 'minQuote'>): number | null =>
  m.mark > 0 ? Math.max(m.minQuote, Math.ceil(m.minBase * m.mark - 1e-9)) : null

/**
 * A market the agent skips with this rule (Lighter's leverage cap or smallest order), for the 30-day test: said beside
 * the run so a test on it is not read as what the agent would do there, with the smallest size that fits when size is
 * the reason. Null when the order fits.
 */
export function skipNote(rule: Pick<CarryRule, 'sizeUsd' | 'leverage'>, limits: Limits, m: MarketSpec): string | null {
  const why = marketMisfit(rule, m, limits)
  if (!why) return null
  const fits = sizeThatFits(rule, limits, m)
  return `The agent skips ${m.symbol} with this rule: ${why}.${fits === null ? '' : ` At today's price, $${fits} or more fits.`}`
}

/**
 * The size to suggest for a market this rule skips: the smallest whole-dollar size Lighter takes there, only when the
 * rule's size is under it and that size makes the order fit (a leverage cap or the largest-position limit still ruling
 * it out gets no suggestion). Null otherwise.
 */
export function sizeThatFits(rule: Pick<CarryRule, 'sizeUsd' | 'leverage'>, limits: Limits, m: MarketSpec): number | null {
  const fits = smallestSizeUsd(m)
  if (fits === null || rule.sizeUsd >= fits || fits > limits.maxPositionUsd) return null
  return marketMisfit({ ...rule, sizeUsd: fits }, m, limits) === null ? fits : null
}
