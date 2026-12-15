import { carryFor, type CarryRule, type MarketSpec, type Side } from '@/lib/agent-rule'
import type { AccountPosition } from '@/data/lighter-trading'
import { profitPriceFor, stopPriceFor } from '@/lib/order-ticket'

// The position card (owner's decision, 3 Dec 2026, PLAN 14.4): one open position held against the rule, from one
// Lighter read. Funding received since open is not here: Lighter's docs do not say which field of /positionFunding holds
// the amount or its sign, so the card shows "no data yet" for it until that is checked on a real position.

export type PositionFacts = {
  market: number
  symbol: string
  side: Side
  /** Size in the market's units, always positive. */
  size: number
  /** Value at the price now, $. */
  valueUsd: number
  leverage: number | null
  entry: number
  mark: number
  pnlUsd: number
  /** P&L as % of the entry value. */
  pnlPct: number
  /** How much of the stop is used: 0 = not down, 1 = at the stop. Never below 0, can pass 1. */
  stopUsed: number
  /** The rule's stop price, before fees. */
  stopPrice: number
  /** The rule's take profit price, before fees, and how much of the way is done (as `stopUsed`). Null when it has none. */
  profit: { price: number; used: number } | null
  /** What this side collects now, % a year, or null without a rate; the rule closes under `closeUnderPct`. */
  carryPct: number | null
  closeUnderPct: number
  liquidationPrice: number | null
}

export function positionFacts(p: AccountPosition, m: MarketSpec, rule: Pick<CarryRule, 'stopLossPct' | 'takeProfitPct' | 'exitAprPct'>): PositionFacts {
  const side: Side = p.base > 0 ? 'long' : 'short'
  const size = Math.abs(p.base)
  const entryValue = size * p.entry
  const pnlPct = entryValue > 0 ? (p.unrealizedPnl / entryValue) * 100 : 0
  const target = rule.takeProfitPct ?? 0
  return {
    market: m.id,
    symbol: m.symbol,
    side,
    size,
    valueUsd: size * m.mark,
    leverage: p.leverage,
    entry: p.entry,
    mark: m.mark,
    pnlUsd: p.unrealizedPnl,
    pnlPct,
    stopUsed: rule.stopLossPct > 0 ? Math.max(0, -pnlPct / rule.stopLossPct) : 0,
    stopPrice: stopPriceFor(side, p.entry, rule.stopLossPct),
    profit: target > 0 ? { price: profitPriceFor(side, p.entry, target), used: Math.max(0, pnlPct / target) } : null,
    carryPct: m.fundingAprPct === null ? null : carryFor(side, m.fundingAprPct),
    closeUnderPct: rule.exitAprPct,
    liquidationPrice: p.liquidationPrice > 0 ? p.liquidationPrice : null,
  }
}
