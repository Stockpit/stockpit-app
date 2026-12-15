import { exitProposal, type CarryRule, type OrderPlan, type Side } from '@/lib/agent-rule'
import type { Guard, Reading, ServerAgent } from '@/lib/agent-run'

// Who closes a position, for /app to say plainly. Our server runs the exits of what was approved in Ask first
// (agent/src/ask-exits.ts) and of everything in the mode where it trades by itself.

const guardOf = (guards: Guard[], market: number, side: Side) => guards.find((g) => g.market === market && g.side === side)

/** Whether our server sends this close within a minute without being asked, decided like its own tick decides it. */
export function serverCloses(order: OrderPlan, reading: Pick<Reading, 'specs' | 'account'>, rule: CarryRule, guards: Guard[]): boolean {
  if (order.kind !== 'close') return false
  const guard = guardOf(guards, order.market, order.side)
  const spec = reading.specs.find((m) => m.id === order.market)
  const position = reading.account.positions.get(order.market)
  return Boolean(guard && spec && position && 'side' in exitProposal(rule, spec, position, guard.by))
}

/** Who closes the open position, and whether that still works with every page closed. */
export type ExitWatch = { closes: 'server' | 'page' | 'nobody'; text: string }

export function exitWatch(agent: Pick<ServerAgent, 'status' | 'stopping' | 'mode' | 'rule' | 'guards'>, held: { market: number; side: Side }): ExitWatch {
  if (agent.stopping) return { closes: 'server', text: 'You pressed Stop and this is not closed yet. Our server tries again every minute, also with every page closed.' }
  if (agent.status === 'stopped') return { closes: 'nobody', text: 'The agent is stopped, so our server does not close this, not even at your stop.' }
  if (agent.mode === 'server') return { closes: 'server', text: 'Our server closes it on your rule, also with every page closed. To close it sooner, press Stop.' }
  const guard = guardOf(agent.guards ?? [], held.market, held.side)
  if (!guard) return { closes: 'page', text: 'Not opened through Stockpit, so our server leaves it alone. This page proposes the close, only while it is open.' }
  const own = guard.by === 'own'
  const exits = ['stop', ...((agent.rule.takeProfitPct ?? 0) > 0 ? ['take profit'] : []), ...(own ? [] : ['close level'])]
  const at = exits.join(', ').replace(/, ([^,]*)$/, ' or $1')
  return { closes: 'server', text: `${own ? 'Your own order. ' : ''}Our server closes it at your ${at}, also with every page closed. To close it sooner, press Stop.` }
}
