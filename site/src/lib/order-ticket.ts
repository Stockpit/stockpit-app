import type { OrderPlan, Side } from '@/lib/agent-rule'

// The order ticket's numbers (owner's decision, 3 Dec 2026, PLAN 14.3): margin and the stop price, from the plan, which
// was built from Lighter's read. The stop is an estimate before the fill, and the ticket says so; the receipt afterwards
// carries Lighter's answer. There is no fee line to compute: Stockpit is free (owner, 4 Dec 2026).

export type TicketFacts = {
  /** Margin the order needs at its leverage, at the mark. Null for a close, which frees margin. */
  marginUsd: number | null
  /** Where the rule's stop would close an open position, at the price now. Null for a close. */
  stopPrice: number | null
  /** Where the rule's take profit would close it, at the price now. Null for a close, or when the rule has none. */
  profitPrice: number | null
}

/** The price where a position opened at `entry` is down `stopLossPct`, before fees. */
export const stopPriceFor = (side: Side, entry: number, stopLossPct: number) => entry * (side === 'long' ? 1 - stopLossPct / 100 : 1 + stopLossPct / 100)

/** The price where a position opened at `entry` is up `takeProfitPct`, before fees. */
export const profitPriceFor = (side: Side, entry: number, takeProfitPct: number) => entry * (side === 'long' ? 1 + takeProfitPct / 100 : 1 - takeProfitPct / 100)

export function ticketFacts(plan: OrderPlan, stopLossPct: number, takeProfitPct?: number): TicketFacts {
  const mark = plan.base > 0 ? plan.notionalUsd / plan.base : 0
  const open = plan.kind === 'open' && mark > 0
  return {
    marginUsd: plan.kind === 'open' ? Math.ceil((plan.notionalUsd / plan.leverage) * 100) / 100 : null,
    stopPrice: open ? stopPriceFor(plan.side, mark, stopLossPct) : null,
    profitPrice: open && takeProfitPct && takeProfitPct > 0 ? profitPriceFor(plan.side, mark, takeProfitPct) : null,
  }
}
