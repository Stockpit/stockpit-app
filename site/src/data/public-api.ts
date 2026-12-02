import type { RawMarket, StockMarket } from '@/data/lighter-markets'
import type { FundingHour, FundingSummary } from '@/data/lighter-fundings'
import { liquidationDistancePct, type TradingAccount } from '@/data/lighter-trading'

// Shapes for the public read-only API (functions/api/v1). Pure, so tests run them on saved real Lighter replies. The
// handlers only parse input, call the shared readers and pass the result through here. Nothing is invented: a value
// Lighter did not give stays null.

export const API_SOURCE = 'api.rh.lighter.xyz'
export const FUNDING_HOURS_DEFAULT = 168
export const FUNDING_HOURS_MAX = 720

const HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'public, max-age=30',
  'access-control-allow-origin': '*',
}

export const apiJson = (status: number, body: unknown) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: HEADERS })

export const apiError = (status: 400 | 404 | 502, error: string) =>
  new Response(JSON.stringify({ error }), { status, headers: { ...HEADERS, 'cache-control': 'no-store' } })

const iso = (d: Date) => d.toISOString()

export type PublicMarket = {
  symbol: string
  market_id: number
  price: number
  change_24h_pct: number
  volume_24h_usd: number
  open_interest_usd: number
  funding_apr_pct: number | null
}

export const toPublicMarket = (m: StockMarket): PublicMarket => ({
  symbol: m.symbol,
  market_id: m.id,
  price: m.price,
  change_24h_pct: m.changePct,
  volume_24h_usd: m.volumeUsd,
  open_interest_usd: m.openInterestUsd,
  funding_apr_pct: m.fundingAprPct,
})

export const marketsBody = (markets: StockMarket[], readAt: Date) => ({
  read_at: iso(readAt),
  source: API_SOURCE,
  count: markets.length,
  markets: markets.map(toPublicMarket),
})

/** Ticker from the URL: letters and digits only, matched without case. Null when it cannot be a Lighter symbol. */
export const parseSymbol = (raw: string | undefined): string | null => {
  const v = (raw ?? '').trim().toUpperCase()
  return /^[A-Z0-9]{1,16}$/.test(v) ? v : null
}

export const findMarket = (markets: StockMarket[], symbol: string) => markets.find((m) => m.symbol === symbol) ?? null

/** `?hours=` as a whole number 1..720. Missing means 168 (7 days). Null when it is anything else. */
export function parseHours(raw: string | null): number | null {
  if (raw === null || raw === '') return FUNDING_HOURS_DEFAULT
  if (!/^\d{1,4}$/.test(raw)) return null
  const n = Number(raw)
  return n >= 1 && n <= FUNDING_HOURS_MAX ? n : null
}

const round = (v: number, places: number) => Number(v.toFixed(places))

export const fundingBody = (
  market: StockMarket,
  hoursAsked: number,
  hours: FundingHour[],
  summary: FundingSummary | null,
  readAt: Date,
) => ({
  read_at: iso(readAt),
  source: API_SOURCE,
  symbol: market.symbol,
  market_id: market.id,
  hours_asked: hoursAsked,
  unit: 'percent per hour, positive when longs paid shorts',
  summary: summary && {
    hours: summary.hours,
    avg_apr_pct: round(summary.avgAprPct, 6),
    min_apr_pct: round(summary.minAprPct, 6),
    max_apr_pct: round(summary.maxAprPct, 6),
    longs_paid_hours: summary.longsPaidHours,
  },
  hours: hours.map((h) => ({ time: iso(new Date(h.t * 1000)), pct: h.pct })),
})

/** Lighter account index from the URL. Null when it is not a whole number. */
export const parseAccountIndex = (raw: string | undefined): number | null =>
  raw !== undefined && /^\d{1,16}$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null

/**
 * How Lighter answered `/account?by=index`. An unknown index comes back as HTTP 400 with `{ code: 29404 }` (checked
 * 1 Dec 2026 with index 2), so that one is "not found"; any other failure is Lighter's problem, not the caller's.
 */
export function accountReplyKind(status: number, body: unknown): 'ok' | 'not_found' | 'failed' {
  const b = body as { code?: number; accounts?: unknown[] } | null
  if (b?.code === 29404) return 'not_found'
  if (status < 200 || status >= 300 || !b) return 'failed'
  return Array.isArray(b.accounts) && b.accounts.length > 0 ? 'ok' : 'not_found'
}

/** Mark price per market id, from `/orderBookDetails`. Falls back to the last trade the way toStockMarkets does. */
export const marksById = (details: RawMarket[]) =>
  new Map(details.map((m) => [m.market_id, Number(m.mark_price) || m.last_trade_price]))

export function accountBody(index: number, a: TradingAccount, marks: Map<number, number>, readAt: Date) {
  const positions = [...a.positions.entries()]
    .filter(([, p]) => p.base !== 0)
    .map(([marketId, p]) => {
      const mark = marks.get(marketId) ?? null
      const liq = p.liquidationPrice > 0 ? p.liquidationPrice : null
      return {
        symbol: p.symbol,
        market_id: marketId,
        side: p.base > 0 ? 'long' : 'short',
        size: Math.abs(p.base),
        entry_price: p.entry,
        mark_price: mark,
        unrealized_pnl_usd: p.unrealizedPnl,
        liquidation_price: liq,
        liquidation_distance_pct: mark === null || liq === null ? null : round(liquidationDistancePct(mark, liq)!, 4),
        open_orders: p.openOrders,
      }
    })
  return {
    read_at: iso(readAt),
    source: API_SOURCE,
    account_index: index,
    wallet: a.wallet || null,
    equity_usd: a.equity,
    free_margin_usd: a.available,
    positions,
  }
}
