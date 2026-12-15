import type { OrderPlan } from '@/lib/agent-rule'
import type { Receipt } from '@/lib/agent-run'
import { addReceipt, type AgentRow } from './store.ts'
import { pushReceipt } from './telegram.ts'

/** Sends a line to the agent's linked Telegram chat, if it has one. */
export type Say = (text: string) => Promise<void>

/** The first transaction Lighter did not accept, or undefined when it took them all. */
export const notAccepted = (r: Receipt) => r.sent.find((s) => s.code !== 200)

/**
 * Stores and tells one receipt, and returns its line for the agent's note. An order that fails is tried again every
 * minute, so the same failure (its line is in the note already) is stored and told once.
 */
export async function recordReceipt(db: D1Database, row: AgentRow, receipt: Receipt, failed: string | null, say: Say): Promise<string> {
  if (failed && row.note?.includes(failed)) return failed
  await addReceipt(db, row.account, receipt)
  await say(failed ? `${pushReceipt(receipt)}\n\n${failed}` : pushReceipt(receipt))
  return failed ?? `Sent: ${receipt.action}.`
}

/**
 * One close, in either mode. A refused close never stops the agent: that would leave the position with no stop at all.
 * The next minute tries again, which is harmless because a close can only shrink the position read that minute.
 */
export function recordClose(db: D1Database, row: AgentRow, receipt: Receipt, plan: OrderPlan, say: Say): Promise<string> {
  const bad = notAccepted(receipt)
  const failed = bad ? `Lighter did not accept closing your ${plan.symbol} ${plan.side} (${bad.code || 'no answer'}). Our server tries again every minute.` : null
  return recordReceipt(db, row, receipt, failed, say)
}
