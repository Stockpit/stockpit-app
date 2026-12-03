import type { OrderPlan, Side } from '@/lib/agent-rule'
import { integratorFor, LIGHTER_PLUS_FEE } from '@/lib/integrator'

// The order ticket's numbers (owner's decision, 3 Dec 2026, PLAN 14.3): margin, fees in dollars, and the stop price.
// All from the plan, which was built from Lighter's read. Fees and the stop are estimates before the fill, and the ticket
// says so; the receipt afterwards carries Lighter's answer.

export type TicketFacts = {
  /** Margin the order needs at its leverage, at the mark. Null for a close, which frees margin. */
  marginUsd: number | null
  /** Stockpit's integrator fee on this order, or 0 when the account pays none (our own account). */
  stockpitFeeUsd: number
  /** Lighter's own Plus-tier fee; Plus is required for any integrator fee, so 0 when there is none. */
  lighterFeeUsd: number
  /** Where the rule's stop would close an open position, at the price now. Null for a close. */
  stopPrice: number | null
}

/** The price where a position opened at `entry` is down `stopLossPct`, before fees. */
export const stopPriceFor = (side: Side, entry: number, stopLossPct: number) => entry * (side === 'long' ? 1 - stopLossPct / 100 : 1 + stopLossPct / 100)

export function ticketFacts(plan: OrderPlan, account: number, stopLossPct: number): TicketFacts {
  const fee = integratorFor(account)
  const mark = plan.base > 0 ? plan.notionalUsd / plan.base : 0
  return {
    marginUsd: plan.kind === 'open' ? Math.ceil((plan.notionalUsd / plan.leverage) * 100) / 100 : null,
    stockpitFeeUsd: fee ? (plan.notionalUsd * fee.takerFee) / 1_000_000 : 0,
    lighterFeeUsd: fee ? (plan.notionalUsd * LIGHTER_PLUS_FEE) / 1_000_000 : 0,
    stopPrice: plan.kind === 'open' && mark > 0 ? stopPriceFor(plan.side, mark, stopLossPct) : null,
  }
}
