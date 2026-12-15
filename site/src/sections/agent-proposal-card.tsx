import type { CarryRule, OrderPlan } from '@/lib/agent-rule'
import type { Reading } from '@/lib/agent-run'
import { usd } from '@/lib/format-number'
import { ticketFacts } from '@/lib/order-ticket'
import { Liquidation } from '@/sections/agent-order-ticket'

type Props = {
  plan: OrderPlan
  rule: CarryRule
  reading: Reading | null
  busy: boolean
  onApprove: () => void
  onNotNow?: () => void
  /** Opens the order ticket: every figure, and "Your own order". */
  onDetails: () => void
}

/** An order the agent proposes in Ask first: what it risks, then Approve or Not now. The ticket has the rest. */
export function AgentProposalCard({ plan, rule, reading, busy, onApprove, onNotNow, onDetails }: Props) {
  const t = ticketFacts(plan, rule)
  const side = plan.side === 'short' ? 'Short' : 'Long'
  return (
    <section className="term-ask" aria-label="The agent asks">
      <h2>{plan.kind === 'open' ? `${side} ${plan.symbol}, ${usd(plan.notionalUsd)}` : `Close ${plan.side} ${plan.symbol}, ${usd(plan.notionalUsd)}`}</h2>
      <p>{plan.reason}</p>
      <dl className="num">
        {t.marginUsd !== null && (
          <div>
            <dt>Margin at {plan.leverage}x</dt>
            <dd>
              {usd(t.marginUsd)}
              {reading && ` of ${usd(reading.account.available)}`}
            </dd>
          </div>
        )}
        {t.stop && (
          <div>
            <dt>Loss at the stop</dt>
            <dd className="is-down">about {usd(-t.stop.usd)}</dd>
          </div>
        )}
        {t.profit && (
          <div>
            <dt>Gain at take profit</dt>
            <dd className="is-up">about {usd(t.profit.usd)}</dd>
          </div>
        )}
        {plan.kind === 'open' && (
          <div>
            <dt>Liquidation</dt>
            <dd>
              <Liquidation plan={plan} stopPrice={t.stop?.price ?? null} reading={reading} />
            </dd>
          </div>
        )}
      </dl>
      <div className="term-pair">
        <button type="button" className="term-go" disabled={busy} onClick={onApprove}>
          Approve
        </button>
        {onNotNow && (
          <button type="button" className="term-btn" disabled={busy} onClick={onNotNow}>
            Not now
          </button>
        )}
      </div>
      <button type="button" className="term-link" onClick={onDetails}>
        All figures, or your own order
      </button>
    </section>
  )
}
