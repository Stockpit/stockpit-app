import type { Receipt } from '@/lib/agent-run'

type Answer = Receipt['sent'][number]

/**
 * Lighter's answer when a connection shows a country it does not serve ("You are accessing Lighter from a restricted
 * jurisdiction"). What this page sends goes straight from the browser, so a VPN is enough to get it (15 Dec 2026: a
 * close was refused while the browser's connection showed the US).
 */
const RESTRICTED_CODE = 20558

const isRestricted = (s: Answer) => s.code === RESTRICTED_CODE

/** One transaction's answer in plain words, for a receipt. */
export function answerText(s: Answer): string {
  if (s.code === 200) return 'accepted'
  if (s.code === 0) return 'no answer'
  if (isRestricted(s)) return `refused, your connection shows a country Lighter does not serve (${s.code})`
  return `refused ${s.code}`
}

/** What became of an order this page sent, in one line. */
export function outcomeText(r: Receipt): string {
  if (r.sent.every((s) => s.code === 200)) return `Lighter accepted it. ${r.after ? `Now: ${r.after}.` : ''}`
  if (r.sent.some((s) => s.code === 0)) return 'No answer from Lighter for part of it. See the receipt and check the position.'
  if (r.sent.some(isRestricted)) return 'Lighter refused it: your connection shows a country Lighter does not serve. If a VPN is on, turn it off and try again.'
  return 'Lighter refused part of it. See the receipt.'
}
