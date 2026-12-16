import { hyperliquidCoin, type HyperliquidMarket } from '@/data/hyperliquid-funding'
import type { StockMarket } from '@/data/lighter-markets'

/** A row of the markets table: a Lighter stock perp with the same stock's yearly funding on Hyperliquid, null when it is not there. */
export type BoardRow = StockMarket & { hyperliquidAprPct: number | null }
export type SortKey = 'symbol' | 'price' | 'changePct' | 'volumeUsd' | 'openInterestUsd' | 'fundingAprPct' | 'hyperliquidAprPct'

export const toBoardRows = (markets: StockMarket[], hyperliquid: Map<string, HyperliquidMarket>): BoardRow[] =>
  markets.map((m) => ({ ...m, hyperliquidAprPct: hyperliquid.get(hyperliquidCoin(m.symbol))?.fundingAprPct ?? null }))

/** Rows without a value go last in both directions, so sorting up never opens on a screen of blanks. */
export function sortBoard(rows: BoardRow[], key: SortKey, down: boolean): BoardRow[] {
  const sign = down ? -1 : 1
  return [...rows].sort((a, b) => {
    if (key === 'symbol') return sign * a.symbol.localeCompare(b.symbol)
    const x = a[key]
    const y = b[key]
    if (x === null || y === null) return Number(x === null) - Number(y === null)
    return sign * (x - y)
  })
}
