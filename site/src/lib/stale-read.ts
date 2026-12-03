import { clock } from '@/lib/format-number'

/**
 * When the latest read failed but an older one is still on screen, the words that say so with its time, so the old
 * numbers are never passed off as fresh (3 Dec 2026, 19:00 WIB: Lighter Robinhood stopped answering and the bar kept
 * saying "Holding" as if live). Null when the latest read worked or there is no older read to show.
 */
export function staleNote(readError: string | null, lastGoodReadAt: Date | undefined): string | null {
  if (!readError || !lastGoodReadAt) return null
  return `Lighter is not answering. Everything below is from the last good read, at ${clock(lastGoodReadAt)}.`
}
