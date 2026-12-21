import { AUTOPILOT_TOKENS, tokenAmount } from '@/data/holder-tiers'
import { readTokenBalance } from '@/data/token-balance'
import { setHolderDay, type AgentRow } from './store.ts'

// Autopilot opens positions only for wallets holding 1,000,000 $STOCKPIT (owner, 15 Dec 2026). The balance decides what
// opens and nothing else: exits, Stop, Ask first and removing the agent never look at it.

/** Autopilot cannot be turned on: 403 the wallet holds too little, 503 the chain did not answer. */
export class HolderError extends Error {
  readonly status: 403 | 503
  constructor(message: string, status: 403 | 503) {
    super(message)
    this.status = status
  }
}

export const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10)

/** When the user turns Autopilot on. */
export async function requireHolder(wallet: string) {
  const held = await readTokenBalance(wallet).catch(() => {
    throw new HolderError('Could not read your $STOCKPIT balance from Robinhood Chain. Nothing changed. Try again in a minute.', 503)
  })
  if (held < AUTOPILOT_TOKENS)
    throw new HolderError(`Autopilot needs ${tokenAmount(AUTOPILOT_TOKENS)} $STOCKPIT in your wallet. It holds ${tokenAmount(held)}. Ask first works without any.`, 403)
}

/**
 * Why an agent on Autopilot opens nothing this minute, or null when it may. The balance is read once a UTC day while it
 * is enough, and every minute while it is not, so the agent opens again soon after tokens arrive. When the chain does not
 * answer, the last answer stands.
 */
export async function autopilotPause(db: D1Database, row: AgentRow, now: number): Promise<string | null> {
  const today = utcDay(now)
  if (row.holder_day === today) return null
  let held: number
  try {
    held = await readTokenBalance(row.wallet)
  } catch {
    return row.holder_day ? null : 'Autopilot opens nothing until our server can read your $STOCKPIT balance on Robinhood Chain. Your exits keep running.'
  }
  const enough = held >= AUTOPILOT_TOKENS
  await setHolderDay(db, row, enough ? today : null)
  return enough ? null : `Autopilot opens nothing: your wallet holds ${tokenAmount(held)} $STOCKPIT and it needs ${tokenAmount(AUTOPILOT_TOKENS)}. Your exits keep running.`
}
