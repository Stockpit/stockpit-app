import type { AgentTrades } from '@/data/use-agent-trades'
import type { Receipt } from '@/lib/agent-run'
import { capitalize } from '@/lib/capitalize'
import type { FilledOrder } from '@/lib/filled-orders'
import { signedUsd, usd } from '@/lib/format-number'
import { answerText } from '@/lib/lighter-answer'

// The trades beside the chart: one line for each order, newest first, with the reason behind a click. Orders come from
// Lighter's own fills, their reasons from the receipts our server keeps; nothing here is made up.

export type TradeTone = 'up' | 'down' | 'gold' | 'muted' | 'plain'

export type TradeRow = {
  key: string
  /** When it happened, ms. */
  at: number
  /** Opened, Closed, Refused, No answer, Sent. */
  kind: string
  tone: TradeTone
  text: string
  /** A money figure at the end of the line: what an order is worth, or what a close made. */
  end?: { text: string; tone: TradeTone }
  /** The reason and Lighter's answer, shown when the line is opened. */
  more: string[]
  /** The market to show when the line is opened. */
  market?: number
}

/** A receipt is written a few seconds after its fills; our server tries at most once a minute, so two minutes is enough. */
const SAME_ORDER_MS = 120_000

const plainTone = (n: number): TradeTone => (n > 0 ? 'up' : n < 0 ? 'down' : 'muted')

/** Whether this receipt sent this order: the same open or close, side and market, at about the same time. */
function sentBy(r: Receipt, o: FilledOrder, symbol: string): boolean {
  const verb = `${capitalize(o.action)} ${o.side} `
  return Math.abs(r.at - o.at) <= SAME_ORDER_MS && r.sent.some((s) => s.code === 200 && s.what.startsWith(verb) && s.what.includes(` ${symbol},`))
}

const receiptLines = (r: Receipt) => [r.reason, ...(r.sent.length ? [r.sent.map((s) => `${s.what}: ${answerText(s)}`).join(', ')] : []), ...(r.after ? [`After: ${r.after}.`] : [])]

/** An order no fill answers to: Lighter refused it, did not answer, or has not filled it yet. */
function unfilledRow(r: Receipt): TradeRow {
  const base = { key: `r${r.at}`, at: r.at, text: r.action, more: receiptLines(r) }
  if (r.sent.some((s) => s.code === 0)) return { ...base, kind: 'No answer', tone: 'gold' }
  return r.sent.every((s) => s.code === 200) ? { ...base, kind: 'Sent', tone: 'plain' } : { ...base, kind: 'Refused', tone: 'down' }
}

/**
 * Every order once, newest first. A receipt that sent nothing (a changed rule or mode) is not a trade. `name` gives a
 * market's symbol; `unexplained` is said of an order with no receipt.
 */
export function tradeRows(orders: FilledOrder[], receipts: Receipt[], name: (market: number) => string, unexplained = 'Filled on Lighter. No receipt from Stockpit for it.'): TradeRow[] {
  const used = new Set<Receipt>()
  const filled = orders.map((o): TradeRow => {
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
    }
  })
  return [...filled, ...receipts.filter((r) => r.sent.length > 0 && !used.has(r)).map(unfilledRow)].sort((a, b) => b.at - a.at)
}

/** What an empty list means: only a finished read may say there are no trades. */
export function noTradesText(trades: AgentTrades['trades']): string {
  if (trades === null) return 'Reading Lighter…'
  if (trades === 'error') return 'Lighter did not answer, so the trades cannot be shown now.'
  return trades.more ? 'Too many trades to show here. Lighter has them all.' : 'No trades yet.'
}

/** "now", "5m", "3h", "2d". */
export function ageText(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) return 'now'
  if (minutes < 60) return `${minutes}m`
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`
}
