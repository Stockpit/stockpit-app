import type { RawMarket, StockMarket } from '@/data/lighter-markets'
import type { FundingHour, FundingSummary } from '@/data/lighter-fundings'
import { freeForEveryone, holderTiers } from '@/data/holder-tiers'
import { liquidationDistancePct, type TradingAccount } from '@/data/lighter-trading'
import { TOKEN_ADDRESS, TOKEN_TICKER } from '@/data/stockpit-token'
import { ROBINHOOD_CHAIN } from '@/lib/lighter-chain'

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

/** GET /api/v1/holders: what holding $STOCKPIT adds, the list /token shows. Fixed facts, so there is no read time. */
export const holdersBody = () => ({
  token: { symbol: TOKEN_TICKER, address: TOKEN_ADDRESS, chain_id: ROBINHOOD_CHAIN.id },
  steps: holderTiers.map(({ tokens, live, planned }) => ({ tokens, live, planned })),
  no_token_needed: freeForEveryone,
  how_it_is_read:
    'balanceOf on Robinhood Chain, for the wallet that owns the Lighter account: when Autopilot is turned on, and once a day. Under the amount, Autopilot opens nothing new and the exits keep running. For the vote: the wallet that signs it, when it votes and again when the vote closes. For the daily summary: when it is sent.',
  terms: 'Each step keeps what is below it. Steps and extras can change. Holding gives no claim on Stockpit or on any income. Not financial advice.',
})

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

/**
 * `?sort=` and `?limit=` on /api/v1/markets (7 Dec 2026). An AI agent reading the web gets a cut-off page from the full
 * 47-market reply and then ranks only the markets it saw, so it can ask for the few it needs, ranked here instead.
 */
export const MARKET_SORTS = {
  volume: 'volume_24h_usd',
  funding: 'funding_apr_pct',
  change: 'change_24h_pct',
  open_interest: 'open_interest_usd',
} as const satisfies Record<string, keyof PublicMarket>
export type MarketSort = keyof typeof MARKET_SORTS
/** `symbols`: only these tickers (null = all). */
export type MarketsQuery = { sort: MarketSort; order: 'desc' | 'asc'; limit: number | null; symbols: string[] | null }
export const MARKETS_QUERY_DEFAULT: MarketsQuery = { sort: 'volume', order: 'desc', limit: null, symbols: null }
export const MARKETS_LIMIT_MAX = 100
export const MARKETS_SYMBOLS_MAX = 20

/** The markets query from the URL, or the error message for a 400. Missing values keep the default: all, by volume. */
export function parseMarketsQuery(q: URLSearchParams): MarketsQuery | string {
  const sort = q.get('sort') ?? 'volume'
  if (!(sort in MARKET_SORTS)) return `bad sort: one of ${Object.keys(MARKET_SORTS).join(', ')}`
  const order = q.get('order') ?? 'desc'
  if (order !== 'desc' && order !== 'asc') return 'bad order: desc or asc'
  const rawLimit = q.get('limit')
  let limit: number | null = null
  if (rawLimit !== null && rawLimit !== '') {
    if (!/^\d{1,3}$/.test(rawLimit) || Number(rawLimit) < 1 || Number(rawLimit) > MARKETS_LIMIT_MAX)
      return `bad limit: a whole number from 1 to ${MARKETS_LIMIT_MAX}`
    limit = Number(rawLimit)
  }
  const rawSymbols = q.get('symbols')
  let symbols: string[] | null = null
  if (rawSymbols !== null && rawSymbols !== '') {
    const list = rawSymbols.split(',').map((x) => parseSymbol(x))
    if (list.length > MARKETS_SYMBOLS_MAX || list.some((x) => x === null)) return `bad symbols: up to ${MARKETS_SYMBOLS_MAX} tickers like NVDA,TSLA`
    symbols = [...new Set(list as string[])]
  }
  return { sort: sort as MarketSort, order, limit, symbols }
}

/** Keeps the asked tickers, ranks by the asked field (markets Lighter gave no value for go last, in either order), then keeps the first `limit`. */
export function selectMarkets(rows: PublicMarket[], q: MarketsQuery): PublicMarket[] {
  const key = MARKET_SORTS[q.sort]
  const sign = q.order === 'desc' ? -1 : 1
  const picked = q.symbols === null ? rows : rows.filter((m) => q.symbols!.includes(m.symbol))
  const ranked = [...picked].sort((a, b) => {
    const x = a[key] as number | null
    const y = b[key] as number | null
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
    return sign * (x - y)
  })
  return q.limit === null ? ranked : ranked.slice(0, q.limit)
}

export const marketsBody = (markets: StockMarket[], readAt: Date, q: MarketsQuery = MARKETS_QUERY_DEFAULT) => {
  const rows = selectMarkets(markets.map(toPublicMarket), q)
  return {
    read_at: iso(readAt),
    source: API_SOURCE,
    sorted_by: `${MARKET_SORTS[q.sort]} ${q.order}`,
    total: markets.length,
    count: rows.length,
    markets: rows,
  }
}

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

/** A trade as Lighter's public `/trades` lists it (only the fields the trades endpoint uses). */
export type RawAccountTrade = {
  trade_id: number
  timestamp: number
  market_id: number
  market_symbol?: string
  size: string
  price: string
  usd_amount: string
  bid_account_id: number
  ask_account_id: number
  is_maker_ask: boolean
  tx_hash: string
  block_height: number
}

export const TRADES_LIMIT_MAX = 100

/** Lighter's own public read of one account's trades: the independent source for every row the endpoint returns. */
export const lighterTradesUrl = (index: number, limit: number) =>
  `https://${API_SOURCE}/api/v1/trades?account_index=${index}&market_type=perp&sort_by=timestamp&sort_dir=desc&limit=${limit}`

/**
 * One account's latest perp trades, newest first, each from that account's side: bought or sold, and whether it was the
 * resting order (maker) or the one that hit it (taker). `lighter_url` is the same read straight from Lighter.
 */
export function tradesBody(index: number, raw: RawAccountTrade[], limit: number, readAt: Date) {
  const trades = raw
    .filter((t) => t.bid_account_id === index || t.ask_account_id === index)
    .map((t) => {
      const sold = t.ask_account_id === index
      return {
        trade_id: t.trade_id,
        time: iso(new Date(t.timestamp)),
        symbol: t.market_symbol ?? null,
        market_id: t.market_id,
        side: sold ? 'sell' : 'buy',
        role: sold === t.is_maker_ask ? 'maker' : 'taker',
        size: Number(t.size),
        price: Number(t.price),
        usd: Number(t.usd_amount),
        lighter_tx_hash: t.tx_hash,
        lighter_block_height: t.block_height,
      }
    })
  return {
    read_at: iso(readAt),
    source: API_SOURCE,
    lighter_url: lighterTradesUrl(index, limit),
    account_index: index,
    count: trades.length,
    more: raw.length === limit,
    trades,
  }
}
