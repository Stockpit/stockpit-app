import { readTradingAccount } from '@/data/lighter-trading'
import { guardsFor, runOnce, type AgentKey, type AgentRuntime } from '@/lib/agent-run'
import { autopilotPause } from './holder.ts'
import { notAccepted, recordClose, recordReceipt, type Say } from './record-receipt.ts'
import { noteIfChanged, setStatus, type AgentRow } from './store.ts'
import { pushStopped } from './telegram.ts'

// Autopilot on the server: our server opens and closes on the user's rule every minute. Apart from index.ts so tests run
// it without the wasm signer.

/**
 * One minute for an agent on Autopilot. What Lighter does not accept is handled by what it can leave behind:
 * - a close is tried again every minute (recordClose);
 * - an open with no answer may have filled, so the agent keeps running: the next minute reads the account first, and
 *   either runs the exits on what filled or lets the rule decide again. It opens only when that read shows no position;
 * - an open Lighter refused would be refused again ("not enough margin"), so the agent stops until the user looks and
 *   presses Start. Not while something is open, though: an earlier open with no answer can fill late, and a stopped
 *   agent would leave it with no stop.
 * A wallet that holds too little $STOCKPIT opens nothing, and its exits run as always.
 */
export async function autopilotTick(db: D1Database, row: AgentRow, key: AgentKey, rt: AgentRuntime, say: Say, now: number) {
  const lines: string[] = []
  let stop: string | null = null
  const couldOpen = row.holder_day !== null
  const paused = await autopilotPause(db, row, now)
  if (paused && couldOpen) await say(`${paused} In Ask first you can still approve new positions.`)
  const reading = await runOnce(key, JSON.parse(row.rule), JSON.parse(row.limits), rt, async (receipt, plan) => {
    if (plan.kind === 'close') {
      lines.push(await recordClose(db, row, receipt, plan, say))
      return
    }
    const bad = notAccepted(receipt)
    const what = `opening your ${plan.symbol} ${plan.side}`
    if (!bad) {
      lines.push(await recordReceipt(db, row, receipt, null, say))
    } else if (bad.code === 0) {
      const unknown = `No answer from Lighter for ${what}. Our server reads your account again every minute: if it filled, your exits run on it.`
      lines.push(await recordReceipt(db, row, receipt, unknown, say))
    } else {
      lines.push(await recordReceipt(db, row, receipt, `Lighter did not accept ${what} (${bad.code}).`, say))
      const open = guardsFor(await readTradingAccount(key.account), key.markets, now)
      if (!open.length) stop = `Stopped: Lighter did not accept "${receipt.action}". See the receipt, then press Start again.`
    }
  }, !paused)
  if (stop) {
    await setStatus(db, row.account, 'stopped', stop, now)
    await say(pushStopped(stop))
    return
  }
  const did = lines.join(' ') || reading.proposal.reason
  if (!paused) return noteIfChanged(db, row, did, now)
  const holding = guardsFor(reading.account, key.markets, now).length > 0
  await noteIfChanged(db, row, holding ? `${paused} ${did}` : paused, now)
}
