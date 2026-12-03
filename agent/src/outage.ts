// "Run on its own" cannot trade or use the stop while it cannot run (3 Dec 2026, 19:00 WIB: Lighter Robinhood answered
// 404 for 15 minutes and nobody was told). After 5 failed minutes in a row the linked Telegram chat hears it once, and
// once more when the agent runs again. Pure, so tests cover it without D1, Lighter or Telegram.

export const OUTAGE_TELL_MS = 5 * 60_000

export type Outage = { since: number | null; told: boolean }

/** What one tick's outcome does to the outage, and what, if anything, the chat should hear. */
export function outageStep(o: Outage, ok: boolean, now: number): { next: Outage; tell: 'down' | 'back' | null } {
  if (o.since === null) return ok ? { next: o, tell: null } : { next: { since: now, told: false }, tell: null }
  // Failing before this tick.
  if (ok) return { next: { since: null, told: false }, tell: o.told ? 'back' : null }
  if (!o.told && now - o.since >= OUTAGE_TELL_MS) return { next: { since: o.since, told: true }, tell: 'down' }
  return { next: o, tell: null }
}

const minutes = (ms: number) => Math.max(1, Math.round(ms / 60_000))

export const pushDown = (since: number, now: number, why: string) =>
  `Your agent could not run for ${minutes(now - since)} minutes, so it cannot trade or close at your stop right now.\n` +
  `Last error: ${why}\nIt keeps trying every minute and tells you here when it runs again.`

export const pushBack = (since: number, now: number) => `Your agent runs again, after ${minutes(now - since)} minutes. Your rule and stop apply as before.`
