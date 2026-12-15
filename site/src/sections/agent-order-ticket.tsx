import { useState, type ReactNode } from 'react'
import { liquidationDistancePct } from '@/data/lighter-trading'
import type { CarryRule, OrderPlan } from '@/lib/agent-rule'
import type { Reading } from '@/lib/agent-run'
import { signedUsd, usd } from '@/lib/format-number'
import { clock } from '@/lib/us-time'
import { liquidatesBeforeStop, liquidationAfter, ticketFacts } from '@/lib/order-ticket'

// The order ticket (owner's decision, 3 Dec 2026, PLAN 14.3). Everything about one order before it is sent, then three
// answers: Approve (send exactly this), Your own order (change it, same hard limits), Not now (send nothing, skip this
// market and side for an hour). A close from the position card has only its own confirm.

type Exits = Pick<CarryRule, 'stopLossPct' | 'takeProfitPct'>

type Props = {
  plan: OrderPlan
  /** The agent's proposal, or the user's "Close now" from the position card. */
  source: 'agent' | 'close-now'
  rule: Exits
  /** The read the plan was built from, to set the order against the account. Null until the first read. */
  reading: Pick<Reading, 'specs' | 'account'> | null
  readAt: Date | null
  busy: boolean
  onApprove: () => void
  onNotNow?: () => void
  /** The "Your own order" form, shown in place of the facts when the user asks for it. */
  ownOrder?: ReactNode
}

/** Where Lighter would liquidate, said plainly when that comes before the rule's own stop. */
function Liquidation({ plan, stopPrice, reading }: { plan: OrderPlan; stopPrice: number | null; reading: Props['reading'] }) {
  const spec = reading?.specs.find((m) => m.id === plan.market)
  const price = reading && spec ? liquidationAfter(plan, spec, reading.account) : null
  if (price === null) return 'no data yet'
  if (price === 'none') return 'none: your balance on Lighter covers the whole position'
  const away = liquidationDistancePct(plan.notionalUsd / plan.base, price)
  return (
    <>
      about {usd(price)}
      {away !== null && `, ${away.toFixed(1)}% from the price now`}
      {stopPrice !== null && liquidatesBeforeStop(plan.side, price, stopPrice) && (
        <p className="setup-error">That is before your stop, so your stop would come too late. Use a smaller size or add USDG.</p>
      )}
    </>
  )
}

/** Everything about one order before it is sent: the agent's ticket and "Your own order" show the same rows. */
export function OrderFacts({ plan, rule, reading }: Pick<Props, 'plan' | 'rule' | 'reading'>) {
  const t = ticketFacts(plan, rule)
  const rows: [string, ReactNode][] = [
    ['Market', plan.symbol],
    ['Order', `${plan.kind === 'open' ? 'Open' : 'Close'} ${plan.side}`],
    ['Size', `${plan.base} ${plan.symbol} ≈ ${usd(plan.notionalUsd)}`],
    ['Leverage', plan.kind === 'open' ? `${plan.leverage}x` : 'as opened'],
    ['Worst price', `${usd(plan.worstPrice)} (1% from the price now)`],
    ['Margin', t.marginUsd === null ? 'frees the margin it holds' : `${usd(t.marginUsd)}${reading ? ` of ${usd(reading.account.available)} free on Lighter` : ''}`],
    ['Fees', 'none from Stockpit. Lighter charges 0% on its Standard tier.'],
    ['Stop', t.stop ? `about ${usd(t.stop.price)}, where it is down ${rule.stopLossPct}% (${signedUsd(t.stop.usd)})` : 'not for a close'],
  ]
  if (t.profit) rows.push(['Take profit', `about ${usd(t.profit.price)}, where it is up ${rule.takeProfitPct}% (${signedUsd(t.profit.usd)})`])
  if (plan.kind === 'open') rows.push(['Liquidation', <Liquidation plan={plan} stopPrice={t.stop?.price ?? null} reading={reading} />])
  return (
    <dl className="ticket-facts">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd className="num">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

export function AgentOrderTicket({ plan, source, rule, reading, readAt, busy, onApprove, onNotNow, ownOrder }: Props) {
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
      <OrderFacts plan={plan} rule={rule} reading={reading} />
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
        {plan.kind === 'open' && 'The stop, take profit and liquidation prices are estimates before the fill. '} The receipt shows Lighter's answer.
      </p>
    </div>
  )
}
