import type { StockMarket } from '@/data/lighter-markets'
import { marketMisfit, type CarryRule, type Limits } from '@/lib/agent-rule'
import { scanMarkets, type ScanRow } from '@/lib/market-scan'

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
