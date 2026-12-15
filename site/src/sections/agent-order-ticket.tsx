import { useState, type ReactNode } from 'react'
import type { OrderPlan } from '@/lib/agent-rule'
import { usd } from '@/lib/format-number'
import { clock } from '@/lib/us-time'
import { ticketFacts } from '@/lib/order-ticket'

// The order ticket (owner's decision, 3 Dec 2026, PLAN 14.3). Everything about one order before it is sent, then three
// answers: Approve (send exactly this), Your own order (change it, same hard limits), Not now (send nothing, skip this
// market and side for an hour). A close from the position card has only its own confirm.

type Props = {
  plan: OrderPlan
  /** The agent's proposal, or the user's "Close now" from the position card. */
  source: 'agent' | 'close-now'
  stopLossPct: number
  takeProfitPct?: number
  /** Free margin on Lighter at the same read, to set the order's margin against. */
  freeUsd: number | null
  readAt: Date | null
  busy: boolean
  onApprove: () => void
  onNotNow?: () => void
  /** The "Your own order" form, shown in place of the facts when the user asks for it. */
  ownOrder?: ReactNode
}

const ROWS = (plan: OrderPlan, stopLossPct: number, takeProfitPct: number | undefined, freeUsd: number | null): [string, ReactNode][] => {
  const t = ticketFacts(plan, stopLossPct, takeProfitPct)
  return [
    ['Market', plan.symbol],
    ['Order', `${plan.kind === 'open' ? 'Open' : 'Close'} ${plan.side}`],
    ['Size', `${plan.base} ${plan.symbol} ≈ ${usd(plan.notionalUsd)}`],
    ['Leverage', plan.kind === 'open' ? `${plan.leverage}x` : 'as opened'],
    ['Worst price', `${usd(plan.worstPrice)} (1% from the price now)`],
    ['Margin', t.marginUsd === null ? 'frees the margin it holds' : `${usd(t.marginUsd)}${freeUsd === null ? '' : ` of ${usd(freeUsd)} free on Lighter`}`],
    ['Fees', 'none from Stockpit. Lighter charges 0% on its Standard tier.'],
    ['Stop', t.stopPrice === null ? 'not for a close' : `about ${usd(t.stopPrice)}, where it is down ${stopLossPct}%`],
    ...(t.profitPrice === null ? [] : ([['Take profit', `about ${usd(t.profitPrice)}, where it is up ${takeProfitPct}%`]] as [string, ReactNode][])),
  ]
}

export function AgentOrderTicket({ plan, source, stopLossPct, takeProfitPct, freeUsd, readAt, busy, onApprove, onNotNow, ownOrder }: Props) {
  const [own, setOwn] = useState(false)
  if (own && ownOrder)
    return (
      <div className="ticket">
        {ownOrder}
        <button type="button" className="setup-link" onClick={() => setOwn(false)}>
          Back to the agent's order
        </button>
      </div>
    )

  return (
    <div className="ticket">
      <p className={`ticket-head is-${plan.side}`}>
        {plan.kind === 'open' ? 'Open' : 'Close'} {plan.side} <span className="num">{plan.base}</span> {plan.symbol}
      </p>
      <dl className="ticket-facts">
        {ROWS(plan, stopLossPct, takeProfitPct, freeUsd).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="num">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="ticket-why">
        <span className="ticket-why-label">Why</span> {plan.reason}
      </p>
      <div className="ticket-actions">
        <button type="button" className="setup-btn is-main" disabled={busy} onClick={onApprove}>
          {source === 'close-now' ? `Close ${plan.symbol} now` : 'Approve'}
        </button>
        {ownOrder && source === 'agent' && (
          <button type="button" className="setup-btn" disabled={busy} onClick={() => setOwn(true)}>
            Your own order
          </button>
        )}
        {onNotNow && (
          <button type="button" className="setup-btn" disabled={busy} onClick={onNotNow}>
            Not now
          </button>
        )}
      </div>
      <p className="setup-small">
        {readAt && `Read from Lighter at ${clock(readAt)}. `}
        {source === 'close-now' ? 'Sends' : 'Approve sends'} only after a second read. If the numbers changed, nothing is sent.
        {onNotNow &&
          ' Not now sends nothing and skips this market and side for an hour, or until its pay dips under your open level. Stop is different: it closes everything.'}{' '}
        {plan.kind === 'open' && 'Once it fills, our server runs the stop and your other exits, also with every page closed. '}
        Fees and the stop are estimates before the fill. The receipt shows Lighter's answer.
      </p>
    </div>
  )
}
