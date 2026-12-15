import { stopAll, type AgentKey, type AgentRuntime, type Receipt } from '@/lib/agent-run'
import type { Say } from './record-receipt.ts'
import { addReceipt, noteIfChanged, setStatus, type AgentRow } from './store.ts'

// Stop on the server. Apart from index.ts so tests run it without the wasm signer.

export const STOPPED_NOTE = 'Stopped by you.'
const NOT_CLOSED = 'Stopped by you, but not everything is closed yet'

/**
 * One try at closing everything after Stop: when the user presses it, then every minute until nothing is open. What went
 * wrong is told once. Only a later minute that finds nothing open ends it, because an order that was on its way to
 * Lighter when Stop was pressed can still fill after the first try.
 */
export async function stopTick(db: D1Database, row: AgentRow, key: AgentKey, rt: AgentRuntime, say: Say, now: number, pressed = false) {
  let receipt: Receipt | null = null
  let left: string | null
  try {
    ;({ receipt, left } = await stopAll(key, rt))
  } catch (e) {
    left = e instanceof Error ? e.message : String(e)
  }
  const wasTold = row.note?.startsWith(NOT_CLOSED) ?? false
  if (left) {
    const line = `${NOT_CLOSED} (${left}). Our server tries again every minute.`
    if (row.note === line) return
    if (receipt) await addReceipt(db, row.account, receipt)
    if (!wasTold) await say(line)
    return await noteIfChanged(db, row, line, now)
  }
  const sent = Boolean(receipt?.sent.length)
  if (receipt && (pressed || sent)) await addReceipt(db, row.account, receipt)
  if (!pressed && (wasTold || sent)) await say(`Stop is done: ${receipt?.after ?? 'nothing is open any more'}.`)
  if (pressed || sent) await noteIfChanged(db, row, STOPPED_NOTE, now)
  else await setStatus(db, row.account, 'stopped', STOPPED_NOTE, now)
}
