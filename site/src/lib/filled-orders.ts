import type { Fill } from '@/data/lighter-trading'
import type { Side } from '@/lib/agent-rule'

// Our fills on Lighter as the orders a person would count: opened this, closed that, with what each close made. One order
// fills in pieces at the same moment (a close of 0.39 came as 0.388 and 0.002), so the pieces are put back together.

export type FilledOrder = {
  /** When Lighter filled it, ms. */
  at: number
  market: number
  action: 'open' | 'close'
  /** The side of the position it opened or closed, not of the order: closing a short buys. */
  side: Side
  /** Size in the market's units, always positive. */
  size: number
  /** Average price over its pieces. */
  price: number
  /** What a close made against the average entry, before funding; null on an open. */
  pnl: number | null
}

const sideOf = (base: number): Side => (base > 0 ? 'long' : 'short')

/** Whether the order sold: opening a short or closing a long. */
export const isSell = (o: Pick<FilledOrder, 'action' | 'side'>) => (o.action === 'open') === (o.side === 'short')

/**
 * Orders from fills, both oldest first. Fills from before the first one given are unknown, so a list that starts in the
 * middle of a position reads its close as an open: give it every fill since the position was flat.
 */
export function filledOrders(fills: Fill[]): FilledOrder[] {
  const book = new Map<number, { base: number; entry: number }>()
  const orders: FilledOrder[] = []
  const add = (o: FilledOrder) => {
    const same = orders.find((x) => x.at === o.at && x.market === o.market && x.action === o.action && x.side === o.side)
    if (!same) return void orders.push(o)
    same.price = (same.size * same.price + o.size * o.price) / (same.size + o.size)
    same.size += o.size
    if (o.pnl !== null) same.pnl = (same.pnl ?? 0) + o.pnl
  }
  for (const f of fills) {
    const p = book.get(f.market) ?? { base: 0, entry: 0 }
    const part = { at: f.at, market: f.market, price: f.price }
    const closing = p.base !== 0 && Math.sign(p.base) !== Math.sign(f.base)
    const closed = closing ? Math.min(Math.abs(f.base), Math.abs(p.base)) : 0
    if (closing) add({ ...part, action: 'close', side: sideOf(p.base), size: closed, pnl: closed * (f.price - p.entry) * Math.sign(p.base) })
    // What is left after closing opens or adds; a fill bigger than the position flips it, so the rest opens at its price.
    const opened = Math.abs(f.base) - closed
    if (opened > 0) add({ ...part, action: 'open', side: sideOf(f.base), size: opened, pnl: null })
    const base = p.base + f.base
    const entry = closing ? (opened > 0 ? f.price : p.entry) : (Math.abs(p.base) * p.entry + opened * f.price) / Math.abs(base)
    book.set(f.market, { base, entry })
  }
  return orders
}
