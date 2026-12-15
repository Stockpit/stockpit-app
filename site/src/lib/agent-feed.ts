import type { Reading, Receipt } from '@/lib/agent-run'
import { capitalize } from '@/lib/capitalize'
import type { FilledOrder } from '@/lib/filled-orders'
import { signedUsd, usd } from '@/lib/format-number'
import { answerText } from '@/lib/lighter-answer'

// The log beside the chart: one line for each thing that happened, newest first, with the reason behind a click. Orders
// come from Lighter's own fills, their reasons from the receipts our server keeps; nothing here is made up.

export type FeedTone = 'up' | 'down' | 'gold' | 'muted' | 'plain'

export type FeedRow = {
  key: string
  /** When it happened, ms. */
  at: number
  /** One word: Opened, Closed, Refused... */
  kind: string
  tone: FeedTone
  text: string
  /** A money figure at the end of the line: what an order is worth, or what a close made. */
  end?: { text: string; tone: FeedTone }
  /** The reason and Lighter's answer, shown when the line is opened. */
  more: string[]
  /** The market to show when the line is opened. */
  market?: number
  /** An order, filled or not: the lines of the Trades tab. */
  order?: true
}

/** A receipt is written a few seconds after its fills; our server tries at most once a minute, so two minutes is enough. */
const SAME_ORDER_MS = 120_000

const plainTone = (n: number): FeedTone => (n > 0 ? 'up' : n < 0 ? 'down' : 'muted')

/** Whether this receipt sent this order: the same open or close, side and market, at about the same time. */
function sentBy(r: Receipt, o: FilledOrder, symbol: string): boolean {
  const verb = `${capitalize(o.action)} ${o.side} `
  return Math.abs(r.at - o.at) <= SAME_ORDER_MS && r.sent.some((s) => s.code === 200 && s.what.startsWith(verb) && s.what.includes(` ${symbol},`))
}

const receiptLines = (r: Receipt) => [r.reason, ...(r.sent.length ? [r.sent.map((s) => `${s.what}: ${answerText(s)}`).join(', ')] : []), ...(r.after ? [`After: ${r.after}.`] : [])]

/** A receipt no fill answers to: an order Lighter refused or did not answer, or something the owner changed. */
function receiptRow(r: Receipt): FeedRow {
  const base = { key: `r${r.at}`, at: r.at, text: r.action, more: receiptLines(r) }
  if (r.sent.length === 0) return { ...base, kind: 'You', tone: 'muted' }
  if (r.sent.some((s) => s.code === 0)) return { ...base, order: true, kind: 'No answer', tone: 'gold' }
  return r.sent.every((s) => s.code === 200) ? { ...base, order: true, kind: 'Sent', tone: 'plain' } : { ...base, order: true, kind: 'Refused', tone: 'down' }
}

/** One look at Lighter, once a minute: what is open and what it makes, or how many markets were read, with the reason behind it. */
export function checkedRow(r: Pick<Reading, 'specs' | 'account' | 'proposal' | 'readAt'>): FeedRow {
  const base = { key: `c${r.readAt.getTime()}`, at: r.readAt.getTime(), kind: 'Checked', tone: 'muted' as const, more: [r.proposal.reason] }
  const held = r.specs.flatMap((m) => {
    const p = r.account.positions.get(m.id)
    return p && p.base !== 0 ? [{ m, p }] : []
  })
  if (held.length === 0) return { ...base, text: `${r.specs.length} market${r.specs.length === 1 ? '' : 's'}, nothing open` }
  const made = held.reduce((sum, { p }) => sum + p.unrealizedPnl, 0)
  return {
    ...base,
    text: held.map(({ m, p }) => `${m.symbol} ${p.base > 0 ? 'long' : 'short'}`).join(', '),
    end: { text: signedUsd(made), tone: plainTone(made) },
    market: held[0].m.id,
  }
}

/** Orders and receipts in one list, newest first. `name` gives a market's symbol; `unexplained` is said of an order with no receipt. */
export function orderRows(orders: FilledOrder[], receipts: Receipt[], name: (market: number) => string, unexplained = 'Filled on Lighter. No receipt from Stockpit for it.'): FeedRow[] {
  const used = new Set<Receipt>()
  const filled = orders.map((o): FeedRow => {
    const symbol = name(o.market)
    const r = receipts.find((x) => sentBy(x, o, symbol))
    if (r) used.add(r)
    return {
      key: `o${o.at}${o.market}${o.action}${o.side}`,
      at: o.at,
      kind: o.action === 'open' ? 'Opened' : 'Closed',
      tone: 'plain',
      text: `${symbol} ${o.side} at ${usd(o.price)}`,
      end: o.pnl === null ? { text: usd(o.size * o.price), tone: 'muted' } : { text: signedUsd(o.pnl), tone: plainTone(o.pnl) },
      more: r ? receiptLines(r) : [unexplained],
      market: o.market,
      order: true,
    }
  })
  return [...filled, ...receipts.filter((r) => !used.has(r)).map(receiptRow)].sort((a, b) => b.at - a.at)
}

/** "now", "5m", "3h", "2d". */
export function ageText(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) return 'now'
  if (minutes < 60) return `${minutes}m`
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`
}
