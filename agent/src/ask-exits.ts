import { runGuards, type AgentKey, type AgentRuntime } from '@/lib/agent-run'
import { recordClose, type Say } from './record-receipt.ts'
import { dropGuards, getGuards, noteIfChanged, type AgentRow } from './store.ts'

// "Ask first" on the server (owner, 15 Dec 2026): the user approves what opens, our server runs the exits every minute,
// also with every page closed. Apart from index.ts so tests run it without the wasm signer.

/** One minute for an Ask first agent. */
export async function askTick(db: D1Database, row: AgentRow, key: AgentKey, rt: AgentRuntime, say: Say, now: number) {
  const lines: string[] = []
  const { gone, watching, outside } = await runGuards(key, JSON.parse(row.rule), await getGuards(db, row.account), rt, async (receipt, plan) => {
    lines.push(await recordClose(db, row, receipt, plan, say))
  })
  await dropGuards(db, row.account, gone)
  for (const g of outside) {
    const line = `Your key no longer covers market #${g.market}, so our server cannot close your ${g.side} there. Close it on Lighter, or lock the key to that market again.`
    lines.push(line)
    if (!row.note?.includes(line)) await say(line)
  }
  if (watching.length) lines.push(`Our server watches your ${watching.join(' and ')} and runs the exits every minute.`)
  if (lines.length) await noteIfChanged(db, row, lines.join(' '), now)
}
