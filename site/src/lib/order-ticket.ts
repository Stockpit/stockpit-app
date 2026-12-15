import type { TradingAccount } from '@/data/lighter-trading'
import type { CarryRule, MarketSpec, OrderPlan, Side } from '@/lib/agent-rule'

// The order ticket's numbers (owner's decision, 3 Dec 2026, PLAN 14.3): margin, the exits and the liquidation price, from
// the plan, which was built from Lighter's read. They are estimates before the fill, and the ticket says so; the receipt
// afterwards carries Lighter's answer. There is no fee line to compute: Stockpit is free (owner, 4 Dec 2026).

/** A price that closes the position, and what that is in dollars: negative at the stop, positive at the take profit. */
export type Exit = { price: number; usd: number }

export type TicketFacts = {
  /** Margin the order needs at its leverage, at the mark. Null for a close, which frees margin. */
  marginUsd: number | null
  /** Where the rule's stop would close an open position, at the price now. Null for a close. */
  stop: Exit | null
  /** Where the rule's take profit would close it, at the price now. Null for a close, or when the rule has none. */
  profit: Exit | null
}

/** The price where a position opened at `entry` is down `stopLossPct`, before fees. */
export const stopPriceFor = (side: Side, entry: number, stopLossPct: number) => entry * (side === 'long' ? 1 - stopLossPct / 100 : 1 + stopLossPct / 100)

/** The price where a position opened at `entry` is up `takeProfitPct`, before fees. */
export const profitPriceFor = (side: Side, entry: number, takeProfitPct: number) => entry * (side === 'long' ? 1 + takeProfitPct / 100 : 1 - takeProfitPct / 100)

const markOf = (plan: OrderPlan) => (plan.base > 0 ? plan.notionalUsd / plan.base : 0)

export function ticketFacts(plan: OrderPlan, { stopLossPct, takeProfitPct }: Pick<CarryRule, 'stopLossPct' | 'takeProfitPct'>): TicketFacts {
  const mark = markOf(plan)
  const open = plan.kind === 'open' && mark > 0
  return {
    marginUsd: plan.kind === 'open' ? Math.ceil((plan.notionalUsd / plan.leverage) * 100) / 100 : null,
    stop: open ? { price: stopPriceFor(plan.side, mark, stopLossPct), usd: (-plan.notionalUsd * stopLossPct) / 100 } : null,
    profit: open && takeProfitPct && takeProfitPct > 0 ? { price: profitPriceFor(plan.side, mark, takeProfitPct), usd: (plan.notionalUsd * takeProfitPct) / 100 } : null,
  }
}

/**
 * The price where Lighter would liquidate once this order fills at the price now. The agent trades on cross margin, so
 * the whole account stands behind the position: Lighter steps in when what the account is worth falls to the least its
 * positions need. 'none' when no price gets there; null when Lighter did not give the numbers.
 *
 * Checked 15 Dec 2026 against the liquidation price Lighter itself shows: the same to the last digit on our #56922, and
 * a median 0.02% off on 76 public accounts with one cross position (at most 0.3%, from prices moving between two reads).
 */
export function liquidationAfter(plan: OrderPlan, spec: Pick<MarketSpec, 'maintenance'>, account: Pick<TradingAccount, 'cross'>): number | 'none' | null {
  const mark = markOf(plan)
  if (spec.maintenance === null || !account.cross || !(mark > 0)) return null
  const side = plan.side === 'long' ? 1 : -1
  // worth + side * base * (price - mark) = needed + maintenance * base * price, solved for the price.
  const price = (account.cross.worth - account.cross.needed - side * plan.notionalUsd) / (plan.base * (spec.maintenance - side))
  return price > 0 ? price : 'none'
}

/** Whether Lighter would liquidate before the price reaches the stop. */
export const liquidatesBeforeStop = (side: Side, liquidation: number, stopPrice: number) => (side === 'long' ? liquidation >= stopPrice : liquidation <= stopPrice)
