import { useState } from 'react'
import { guardPosition } from '@/data/agent-server'
import type { SavedAgentKey } from '@/lib/agent-key-store'
import type { CarryRule, MarketSpec, OrderPlan, Side } from '@/lib/agent-rule'
import { readOwnOrder, sendOwnOrder, type OrderPreview, type OwnOrder, type Receipt } from '@/lib/agent-run'
import { loadLimits } from '@/lib/agent-store'
import { browserAgentRuntime } from '@/lib/browser-agent-runtime'
import { usd } from '@/lib/format-number'
import { clock } from '@/lib/us-time'
import { OrderFacts } from '@/sections/agent-order-ticket'

// "Your own order" (owner's decision, 3 Dec 2026, PLAN 14): starts from the agent's proposal, and the user may change
// the market (only those the key is locked to), the side, the size and the leverage. Check reads Lighter and runs the
// same hard limits as the agent; Send reads again and sends only if the plan is still the same or smaller.

type Props = {
  agentKey: SavedAgentKey
  address: string
  markets: MarketSpec[]
  /** The rule whose stop and take profit our server runs on this order too. */
  rule: CarryRule
  start: OwnOrder
  busy: boolean
  run: (job: (say: (line: string) => void) => Promise<void>) => Promise<void>
  onSent: (r: Receipt) => void
  /** Opens Add USDG, offered when the check finds too little free margin. */
  onAddFunds: () => void
}

export function AgentOwnOrder({ agentKey, address, markets, rule, start, busy, run, onSent, onAddFunds }: Props) {
  const [own, setOwn] = useState<OwnOrder>(start)
  const [checked, setChecked] = useState<(OrderPreview & { for: OwnOrder }) | null>(null)
  // A check counts only for the exact order on screen; any edit asks for a new check.
  const current = checked && JSON.stringify(checked.for) === JSON.stringify(own) ? checked : null
  const plan: OrderPlan | null = current && 'side' in current.proposal ? current.proposal : null
  const name = (id: number) => markets.find((m) => m.id === id)?.symbol ?? `#${id}`
  const set = (patch: Partial<OwnOrder>) => setOwn({ ...own, ...patch })

  const check = () =>
    run(async (say) => {
      say('Reading Lighter for your order…')
      const r = await readOwnOrder(agentKey, rule, loadLimits(address), own, browserAgentRuntime(address))
      setChecked({ ...r, for: own })
      say('')
    })

  const send = () =>
    run(async (say) => {
      if (!plan) return
      say('Asking our server to take over the stop…')
      await guardPosition(agentKey, { market: plan.market, side: plan.side, by: 'own' })
      const r = await sendOwnOrder(agentKey, rule, loadLimits(address), own, plan, browserAgentRuntime(address), say)
      setChecked(null)
      const ok = r.sent.every((s) => s.code === 200)
      say(ok ? `Lighter accepted your order. ${r.after ? `Now: ${r.after}.` : ''}` : 'Lighter did not accept all of it. See the receipt below.')
      onSent(r)
    })

  return (
    <div className="agent-own">
      <h3 className="setup-legend">Your own order</h3>
      <p className="setup-small">Starts from the agent's proposal. Change what you like, check it with Lighter, then send.</p>
      <div className="setup-row">
        <label className="setup-field">
          <span>Market</span>
          <select value={own.market} onChange={(e) => set({ market: Number(e.target.value) })}>
            {agentKey.markets.map((id) => (
              <option key={id} value={id}>
                {name(id)}
              </option>
            ))}
          </select>
        </label>
        <label className="setup-field">
          <span>Side</span>
          <select value={own.side} onChange={(e) => set({ side: e.target.value as Side })}>
            <option value="long">Long</option>
            <option value="short">Short</option>
          </select>
        </label>
        <label className="setup-field is-narrow">
          <span>Size, $</span>
          <input type="number" inputMode="decimal" min={10} step={1} value={own.sizeUsd} onChange={(e) => set({ sizeUsd: Number(e.target.value) })} />
        </label>
        <label className="setup-field is-narrow">
          <span>Leverage, x</span>
          <input type="number" inputMode="decimal" min={1} step={1} value={own.leverage} onChange={(e) => set({ leverage: Number(e.target.value) })} />
        </label>
      </div>
      <div className="setup-row">
        <button type="button" className="setup-btn" disabled={busy} onClick={() => void check()}>
          Check with Lighter
        </button>
      </div>
      {current && plan && <OrderFacts plan={plan} rule={rule} reading={current} />}
      {current && (
        <p className={plan ? 'agent-proposal is-order' : `agent-proposal is-${current.proposal.kind}`}>
          {current.proposal.reason}{' '}
          <span className="setup-small">Read at {clock(current.readAt)}.</span>
        </p>
      )}
      {plan && (
        <button type="button" className="setup-btn is-main" disabled={busy} onClick={() => void send()}>
          Send {plan.side} {plan.base} {plan.symbol}
        </button>
      )}
      {current && 'needsUsd' in current.proposal && current.proposal.needsUsd ? (
        <button type="button" className="setup-btn is-main" disabled={busy} onClick={onAddFunds}>
          Add USDG (at least {usd(current.proposal.needsUsd)})
        </button>
      ) : null}
      <p className="setup-small">Same hard limits as the agent: your largest position, today's loss limit, Lighter's minimum, a stop that comes before liquidation, and one position at a time. Once it fills, our server closes it at your stop or take profit, not at the funding close level.</p>
    </div>
  )
}
