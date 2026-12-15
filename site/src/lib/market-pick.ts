import type { StockMarket } from '@/data/lighter-markets'
import { marketMisfit, type CarryRule, type Limits } from '@/lib/agent-rule'
import { pays, scanMarkets, type ScanRow } from '@/lib/market-scan'

/** One market card in the Markets step: what the rule would collect there now, and whether Lighter's limits rule it out. */
export type MarketPick = ScanRow & {
  market: StockMarket
  /** Why the agent would pass this market over with the rule as it is (Lighter's leverage cap, smallest order), or null. */
  skip: string | null
}

/**
 * The Markets step's cards (owner's request, 3 Dec 2026: pick with the numbers the agent decides on, not only the price).
 * The same scan as the agent's preview, best pay first, each with the same skip test the agent uses (marketMisfit).
 */
export function marketPicks(rule: CarryRule, limits: Limits, markets: StockMarket[]): MarketPick[] {
  const byId = new Map(markets.map((m) => [m.id, m]))
  return scanMarkets(rule, markets).rows.flatMap((row) => {
    const market = byId.get(row.id)
    return market ? [{ ...row, market, skip: marketMisfit(rule, market.spec, limits) }] : []
  })
}

/**
 * What the rule would do right now on the markets picked in setup, in one sentence (found 15 Dec 2026: with only NVDA
 * picked it named the best of all stock perps). Passes over the markets the agent would skip, and says why when it would
 * skip them all.
 */
export function previewText(rule: CarryRule, limits: Limits, markets: StockMarket[], picked: number[]): string {
  if (markets.length === 0) return 'Reading Lighter…'
  const picks = marketPicks(rule, limits, markets.filter((m) => picked.includes(m.id)))
  if (picks.length === 0) return 'Pick a market to see what your rule would do there.'

  const fits = picks.filter((p) => !p.skip)
  if (fits.length === 0) {
    const [first] = picks
    if (picks.length === 1) return `Right now your rule would skip ${first.symbol}: ${first.skip}.`
    return `Right now your rule would skip all ${picks.length} of your markets. ${first.symbol}: ${first.skip}.`
  }

  const best = fits[0]
  if (best.carryPct === null) return `Lighter gave no funding rate for ${fits.length > 1 ? 'your markets' : best.symbol} yet.`
  if (best.opens) return `Right now your rule would ${best.side} ${best.symbol}, $${rule.sizeUsd} at ${rule.leverage}x: ${pays(best)}.`
  const where = fits.length > 1 ? `Closest is ${best.symbol}, where` : `On ${best.symbol},`
  return `Right now your rule would wait. ${where} ${pays(best)}; it opens at ${rule.enterAprPct}%.`
}
