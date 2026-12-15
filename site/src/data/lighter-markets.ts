// Live stock perp data from Lighter Robinhood mainnet, read straight from the visitor's browser (Lighter's REST API
// answers CORS for every origin, checked 1 Dec 2026). Pure functions first so tests can run them on saved real data.

export const LIGHTER_API = 'https://api.rh.lighter.xyz/api/v1'

import type { MarketSpec } from '@/lib/agent-rule'

export type RawMarket = {
  symbol: string
  market_id: number
  market_type: string
  status: string
  is_frozen: boolean
  base_interest_rate: string
  last_trade_price: number
  mark_price: string
  daily_price_change: number
  daily_quote_token_volume: number
  open_interest: number
  market_config?: { hidden?: boolean }
  size_decimals: number
  price_decimals: number
  min_base_amount: string
  min_quote_amount: string
  min_initial_margin_fraction: number
  /** In the same 1e4 units. Not in the reads we saved before 15 Dec 2026. */
  maintenance_margin_fraction?: number
}

export type RawFunding = { market_id: number; exchange: string; symbol: string; rate: number }

export type StockMarket = {
  id: number
  symbol: string
  price: number
  changePct: number
  volumeUsd: number
  openInterestUsd: number
  /** Lighter funding for one year at the current hourly rate, in percent. Positive: longs pay shorts. */
  fundingAprPct: number | null
  /** The same market as the agent sees it, with Lighter's limits there (leverage cap, smallest order). */
  spec: MarketSpec
}

// On 1 Dec 2026 every real-world-asset perp on Lighter RH carried base_interest_rate 0.0032 and every crypto perp
// 0.0100. Commodities share the RWA rate, so they are named here and left out; ETFs (SPY, QQQ, SLV, USO) stay in.
const RWA_BASE_INTEREST = 0.0032
const COMMODITIES = new Set(['XAU', 'XAG', 'WTI', 'BRENTOIL', 'NATGAS'])

export function isStockMarket(m: RawMarket): boolean {
  return (
    m.market_type === 'perp' &&
    m.status === 'active' &&
    !m.is_frozen &&
    !m.market_config?.hidden &&
    !m.symbol.includes('_DELISTED') &&
    !COMMODITIES.has(m.symbol) &&
    Math.abs(Number(m.base_interest_rate) - RWA_BASE_INTEREST) < 1e-9
  )
}

/**
 * `/funding-rates` compares Lighter with Binance, Bybit and Hyperliquid, so every `rate` there is in Binance's unit: a
 * fraction per 8 hours. Checked 1 Dec 2026 against what Lighter actually charged (`/fundings`, a percent per hour):
 * NVDA and TSLA 0.000032 -> 0.0004 %/h, BTC 0.000096 -> 0.0012 %/h, all equal to the last hourly payment.
 * (Before 1 Dec the site read it as a percent per hour and showed funding 12.5x too small.)
 */
export const hourlyPctFromRate8h = (rate8h: number): number => (rate8h / 8) * 100

/** Yearly funding in percent from a `/funding-rates` rate. */
export const fundingAprPct = (rate8h: number): number => hourlyPctFromRate8h(rate8h) * 24 * 365

export function toMarketSpec(d: RawMarket, fundings: RawFunding[]): MarketSpec {
  const rate = fundings.find((f) => f.exchange === 'lighter' && f.market_id === d.market_id)?.rate
  return {
    id: d.market_id,
    symbol: d.symbol,
    mark: Number(d.mark_price) || d.last_trade_price,
    fundingAprPct: rate === undefined ? null : fundingAprPct(rate),
    sizeDecimals: d.size_decimals,
    priceDecimals: d.price_decimals,
    minBase: Number(d.min_base_amount),
    minQuote: Number(d.min_quote_amount),
    // Lighter keeps margin fractions in 1e4 units: 500 is 5%, which is 20x.
    maxLeverage: Math.floor(10000 / d.min_initial_margin_fraction),
    maintenance: d.maintenance_margin_fraction ? d.maintenance_margin_fraction / 10000 : null,
  }
}

export function toStockMarkets(details: RawMarket[], fundings: RawFunding[]): StockMarket[] {
  const lighterRate = new Map(fundings.filter((f) => f.exchange === 'lighter').map((f) => [f.market_id, f.rate]))
  return details
    .filter(isStockMarket)
    .map((m) => {
      const mark = Number(m.mark_price) || m.last_trade_price
      const rate = lighterRate.get(m.market_id)
      return {
        id: m.market_id,
        symbol: m.symbol,
        price: m.last_trade_price,
        changePct: m.daily_price_change,
        volumeUsd: m.daily_quote_token_volume,
        openInterestUsd: m.open_interest * mark,
        fundingAprPct: rate === undefined ? null : fundingAprPct(rate),
        spec: toMarketSpec(m, fundings),
      }
    })
    .sort((a, b) => b.volumeUsd - a.volumeUsd)
}

export type MarketsRead = { markets: StockMarket[]; readAt: Date }

export async function readStockMarkets(signal?: AbortSignal): Promise<MarketsRead> {
  const [d, f] = await Promise.all([
    getJson<{ order_book_details: RawMarket[] }>('/orderBookDetails', signal),
    getJson<{ funding_rates: RawFunding[] }>('/funding-rates', signal),
  ])
  return { markets: toStockMarkets(d.order_book_details, f.funding_rates), readAt: new Date() }
}

export type AccountRead = {
  index: number
  collateralUsdg: number
  openOrders: number
  openPositions: number
  nvdaLeverage: number | null
  readAt: Date
}

type RawAccount = {
  index: number
  collateral: string
  total_order_count: number
  positions: { symbol: string; position: string; initial_margin_fraction: string }[]
}

export function toAccountRead(a: RawAccount, readAt: Date): AccountRead {
  const nvda = a.positions.find((p) => p.symbol === 'NVDA')
  const imf = nvda ? Number(nvda.initial_margin_fraction) : 0
  return {
    index: a.index,
    collateralUsdg: Number(a.collateral),
    openOrders: a.total_order_count,
    openPositions: a.positions.filter((p) => Number(p.position) !== 0).length,
    nvdaLeverage: imf > 0 ? Math.round(100 / imf) : null,
    readAt,
  }
}

export async function readAccount(index: number, signal?: AbortSignal): Promise<AccountRead> {
  const r = await getJson<{ accounts: RawAccount[] }>(`/account?by=index&value=${index}`, signal)
  if (!r.accounts?.[0]) throw new Error(`Lighter has no account #${index}`)
  return toAccountRead(r.accounts[0], new Date())
}

/** One candle: `t` is ms, `v` the dollars traded in it. */
export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number }

/** A candle as Lighter sends it: `V` is the volume in dollars (its `v` counts shares). */
export type RawCandle = Omit<Candle, 'v'> & { V: number }

export const toCandle = ({ t, o, h, l, c, V }: RawCandle): Candle => ({ t, o, h, l, c, v: V })

/**
 * Same-origin relay for Lighter `/candles` (the old `/candlesticks` answers an empty 403 to everyone since 1 Dec 2026).
 * Our relay asks once a minute per market for all visitors. Lighter returns `{ r, c: [{ t (ms), o, h, l, c, v, V, i }] }`.
 */
export const CANDLES_PATH = '/lighter/candles'

/** Hourly candles for one market, oldest first. */
export async function readCandles(marketId: number, hours: number, signal?: AbortSignal): Promise<Candle[]> {
  const end = Math.floor(Date.now() / 1000)
  const q = `market_id=${marketId}&resolution=1h&start_timestamp=${end - hours * 3600}&end_timestamp=${end}&count_back=${hours}`
  const r = await getJson<{ c?: RawCandle[] }>(`${CANDLES_PATH}?${q}`, signal, '')
  return (r.c ?? []).map(toCandle).sort((a, b) => a.t - b.t)
}

async function getJson<T>(path: string, signal?: AbortSignal, base = LIGHTER_API): Promise<T> {
  const r = await fetch(base + path, { signal })
  if (!r.ok) throw new Error(`Lighter ${path}: HTTP ${r.status}`)
  return (await r.json()) as T
}
