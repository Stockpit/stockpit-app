import type { TradingAccount } from '@/data/lighter-trading'
import { runGuards, type AgentKey, type AgentRuntime, type Guard } from '@/lib/agent-run'
import { addReceipt, dropGuards, getGuards, noteIfChanged, type AgentRow } from './store.ts'
import { pushReceipt } from './telegram.ts'

// "Ask first" on the server (owner, 15 Dec 2026): the user approves what opens, our server runs the exits every minute,
// also with every page closed. Apart from index.ts so tests run it without the wasm signer.

/** Every open position in these markets, to keep watching when an agent leaves the mode where our server traded them all. */
export const guardsFor = (account: TradingAccount, markets: number[], now: number): Guard[] =>
  markets.flatMap((market) => {
    const base = account.positions.get(market)?.base ?? 0
    return base === 0 ? [] : [{ market, side: base > 0 ? ('long' as const) : ('short' as const), by: 'rule' as const, at: now }]
  })

/**
 * One minute for an Ask first agent. Unlike a refused order in the other mode, a refused close does not stop the agent:
 * stopping would leave the position with no stop at all. It tries again every minute, which is harmless because a close
 * can only shrink the position read that minute, and the same refusal is stored and told once.
 */
export async function askTick(db: D1Database, row: AgentRow, key: AgentKey, rt: AgentRuntime, say: (text: string) => Promise<void>, now: number) {
  const before = row.note ?? ''
  const lines: string[] = []
  const { gone, watching, outside } = await runGuards(key, JSON.parse(row.rule), await getGuards(db, row.account), rt, async (receipt, plan) => {
    const refused = receipt.sent.find((s) => s.code !== 200)
    const line = refused
      ? `Lighter did not accept closing your ${plan.symbol} ${plan.side} (${refused.code || 'no answer'}). Our server tries again every minute.`
      : `Sent: ${receipt.action}.`
    lines.push(line)
    if (refused && before.includes(line)) return
    await addReceipt(db, row.account, receipt)
    await say(refused ? `${pushReceipt(receipt)}\n\n${line}` : pushReceipt(receipt))
  })
  await dropGuards(db, row.account, gone)
  for (const g of outside) {
    const line = `Your key no longer covers market #${g.market}, so our server cannot close your ${g.side} there. Close it on Lighter, or lock the key to that market again.`
    lines.push(line)
    if (!before.includes(line)) await say(line)
  }
  if (watching.length) lines.push(`Our server watches your ${watching.join(' and ')} and runs the exits every minute.`)
  if (lines.length) await noteIfChanged(db, row, lines.join(' '), now)
}
