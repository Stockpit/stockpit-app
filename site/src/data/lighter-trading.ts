import type { AccountView, MarketSpec, PositionView } from '@/lib/agent-rule'
import { fundingAprPct, LIGHTER_API, type RawFunding } from '@/data/lighter-markets'

// Fresh Lighter reads the agent decides on. Read again right before each order is signed (PLAN section 3).

type RawDetails = {
  market_id: number
  symbol: string
  mark_price: string
  last_trade_price: number
  size_decimals: number
  price_decimals: number
  min_base_amount: string
  min_quote_amount: string
  min_initial_margin_fraction: number
}

type RawPosition = {
  market_id: number
  symbol?: string
  sign: number
  position: string
  avg_entry_price: string
  unrealized_pnl: string
  liquidation_price: string
  open_order_count: number
}

export type RawTradingAccount = {
  index: number
  l1_address?: string
  collateral: string
  available_balance: string
  total_asset_value: string
  positions?: RawPosition[]
}

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(LIGHTER_API + path)
  if (!r.ok) throw new Error(`Lighter answered ${r.status} for ${path.split('?')[0]}`)
  return (await r.json()) as T
}

export function toMarketSpec(d: RawDetails, fundings: RawFunding[]): MarketSpec {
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
  }
}

/** Several markets in two reads (all details, all funding rates), in the order asked. */
export async function readMarketSpecs(markets: number[]): Promise<MarketSpec[]> {
  const [d, f] = await Promise.all([
    getJson<{ order_book_details?: RawDetails[] }>('/orderBookDetails'),
    getJson<{ funding_rates: RawFunding[] }>('/funding-rates'),
  ])
  const byId = new Map((d.order_book_details ?? []).map((x) => [x.market_id, x]))
  return markets.map((id) => {
    const details = byId.get(id)
    if (!details) throw new Error(`Lighter has no market #${id}`)
    return toMarketSpec(details, f.funding_rates)
  })
}

export type AccountPosition = PositionView & { symbol: string; openOrders: number }

export type TradingAccount = {
  /** The wallet that owns the account. */
  wallet: string
  equity: number
  available: number
  positions: Map<number, AccountPosition>
}

export function toTradingAccount(a: RawTradingAccount): TradingAccount {
  const positions = new Map<number, AccountPosition>()
  for (const p of a.positions ?? []) {
    positions.set(p.market_id, {
      symbol: p.symbol ?? `#${p.market_id}`,
      base: Number(p.position) * (p.sign < 0 ? -1 : 1),
      entry: Number(p.avg_entry_price),
      unrealizedPnl: Number(p.unrealized_pnl),
      liquidationPrice: Number(p.liquidation_price),
      openOrders: p.open_order_count,
    })
  }
  return { wallet: a.l1_address ?? '', equity: Number(a.total_asset_value), available: Number(a.available_balance), positions }
}

export async function readMarketSpec(market: number): Promise<MarketSpec> {
  const [d, f] = await Promise.all([
    getJson<{ order_book_details?: RawDetails[] }>(`/orderBookDetails?market_id=${market}`),
    getJson<{ funding_rates: RawFunding[] }>('/funding-rates'),
  ])
  const details = d.order_book_details?.[0]
  if (!details) throw new Error(`Lighter has no market #${market}`)
  return toMarketSpec(details, f.funding_rates)
}

export async function readTradingAccount(account: number): Promise<TradingAccount> {
  const j = await getJson<{ accounts?: RawTradingAccount[] }>(`/account?by=index&value=${account}`)
  if (!j.accounts?.[0]) throw new Error(`Lighter has no account #${account}`)
  return toTradingAccount(j.accounts[0])
}

/** How far the price can move before Lighter liquidates, as a percent of the current price. Null when there is none. */
export const liquidationDistancePct = (mark: number, liquidation: number) =>
  mark > 0 && liquidation > 0 ? (Math.abs(mark - liquidation) / mark) * 100 : null

export const accountView = (a: TradingAccount, dayStartEquity: number): AccountView => ({
  equity: a.equity,
  available: a.available,
  dayStartEquity,
})
