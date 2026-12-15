import type { AccountView, MarketSpec, PositionView } from '@/lib/agent-rule'
import { LIGHTER_API, toMarketSpec, type RawFunding, type RawMarket } from '@/data/lighter-markets'

// Fresh Lighter reads the agent decides on. Read again right before each order is signed (PLAN section 3).

type RawPosition = {
  market_id: number
  symbol?: string
  sign: number
  position: string
  avg_entry_price: string
  unrealized_pnl: string
  liquidation_price: string
  open_order_count: number
  /** Margin fraction in percent, "10.00" is 10%, so 10x. */
  initial_margin_fraction?: string
  realized_pnl?: string
  /** Funding on this position since it opened, positive when the account received it (despite the name). */
  total_funding_paid_out?: string
}

export type RawTradingAccount = {
  index: number
  l1_address?: string
  collateral: string
  available_balance: string
  total_asset_value: string
  /** What stands behind every cross-margin position together, and how much of it they need at least. */
  cross_asset_value?: string
  cross_maintenance_margin_requirement?: string
  positions?: RawPosition[]
}

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(LIGHTER_API + path)
  if (!r.ok) throw new Error(`Lighter answered ${r.status} for ${path.split('?')[0]}`)
  return (await r.json()) as T
}

/**
 * Funding rates, or none when Lighter does not give them: the market then reads "no funding rate", and prices,
 * positions, the stop and Stop itself still work (3 Dec 2026, 19:16 WIB: /funding-rates answered 500 for a while after
 * an outage and took every read, Stop included, down with it).
 */
const readFundingRates = () =>
  getJson<{ funding_rates?: RawFunding[] }>('/funding-rates')
    .then((f) => f.funding_rates ?? [])
    .catch((): RawFunding[] => [])

/** Several markets in two reads (all details, all funding rates), in the order asked. */
export async function readMarketSpecs(markets: number[]): Promise<MarketSpec[]> {
  const [d, rates] = await Promise.all([getJson<{ order_book_details?: RawMarket[] }>('/orderBookDetails'), readFundingRates()])
  const byId = new Map((d.order_book_details ?? []).map((x) => [x.market_id, x]))
  return markets.map((id) => {
    const details = byId.get(id)
    if (!details) throw new Error(`Lighter has no market #${id}`)
    return toMarketSpec(details, rates)
  })
}

/** `leverage` from the position's margin fraction (null when Lighter gave none); `realizedPnl` is Lighter's own count. */
export type AccountPosition = PositionView & {
  symbol: string
  openOrders: number
  leverage: number | null
  realizedPnl: number
  /**
   * Funding received since the position opened, $, negative when it paid. Null when Lighter gave none. Checked 15 Dec 2026
   * on #56922: 0.002388, the exact sum of its payments since the open; and the sign on eight other accounts' payments.
   */
  funding: number | null
}

export type TradingAccount = {
  /** The wallet that owns the account. */
  wallet: string
  equity: number
  available: number
  /** The cross-margin side of the account, $: what it is worth, and the least its open positions need. Null when Lighter gave none. */
  cross: { worth: number; needed: number } | null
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
      leverage: Number(p.initial_margin_fraction) > 0 ? Math.round(100 / Number(p.initial_margin_fraction)) : null,
      realizedPnl: Number(p.realized_pnl ?? 0) || 0,
      funding: p.total_funding_paid_out === undefined ? null : Number(p.total_funding_paid_out),
    })
  }
  const [worth, needed] = [Number(a.cross_asset_value), Number(a.cross_maintenance_margin_requirement)]
  const cross = Number.isFinite(worth) && Number.isFinite(needed) ? { worth, needed } : null
  return { wallet: a.l1_address ?? '', equity: Number(a.total_asset_value), available: Number(a.available_balance), cross, positions }
}

export async function readTradingAccount(account: number): Promise<TradingAccount> {
  const j = await getJson<{ accounts?: RawTradingAccount[] }>(`/account?by=index&value=${account}`)
  if (!j.accounts?.[0]) throw new Error(`Lighter has no account #${account}`)
  return toTradingAccount(j.accounts[0])
}

/** How far the price can move before Lighter liquidates, as a percent of the current price. Null when there is none. */
export const liquidationDistancePct = (mark: number, liquidation: number) => (mark > 0 && liquidation > 0 ? (Math.abs(mark - liquidation) / mark) * 100 : null)

export const accountView = (a: TradingAccount, dayStartEquity: number): AccountView => ({
  equity: a.equity,
  available: a.available,
  dayStartEquity,
})

/** A fill on Lighter, only the fields we read. `timestamp` is ms; the account is the buyer when it is `bid_account_id`. */
export type RawTrade = { trade_id: number; timestamp: number; type: string; market_id: number; size: string; price: string; ask_account_id: number; bid_account_id: number }

/**
 * One funding payment of an account, as Lighter's public /positionFunding lists it (only the fields we read). `change` is the
 * amount in USDG, positive when the account received it. Matched on 12 Dec 2026 against real trades of account #56922:
 * 0.222 CRCL long at a rate of -0.0044% an hour is 0.000441, 1.305 USAR short at 0.0053% is 0.000530, and the 3 Dec SMCI
 * short's 0.00004 is the 0.000039 the account balance moved by. `timestamp` is in seconds, the other reads here use ms.
 */
export type RawFundingPayment = { timestamp: number; market_id: number; change: string }

/** One fill of ours: `base` is positive when we bought, negative when we sold. */
export type Fill = { at: number; market: number; base: number; price: number }

/** Our fills since `sinceMs`, oldest first. */
export function toFills(raw: RawTrade[], account: number, sinceMs: number): Fill[] {
  return raw
    .filter((t) => t.timestamp >= sinceMs && (t.bid_account_id === account || t.ask_account_id === account))
    .sort((a, b) => a.timestamp - b.timestamp || a.trade_id - b.trade_id)
    .map((t) => ({ at: t.timestamp, market: t.market_id, base: (t.bid_account_id === account ? 1 : -1) * Number(t.size), price: Number(t.price) }))
}

/**
 * Orders and realized profit from our fills. One order fills in pieces at the same moment (a close of 0.39 came as 0.388
 * and 0.002), so fills of one market, side and time count as one trade. Profit is realized when a fill shrinks a
 * position, against the average entry of what it shrinks. Lighter's own `realized_pnl` cannot be used: it is cleared when
 * the position closes (3 Dec 2026: the SMCI close made +$0.0777 and the page said $0.00). Fills before `sinceMs` are not
 * read, so a position opened before the key was made has no entry here and its close is not counted.
 */
export function tradeResults(fills: Fill[]): { trades: number; realizedPnl: number } {
  const orders = new Set(fills.map((f) => `${f.market}|${f.at}|${Math.sign(f.base)}`))
  const book = new Map<number, { base: number; entry: number }>()
  let realizedPnl = 0
  for (const f of fills) {
    const p = book.get(f.market) ?? { base: 0, entry: 0 }
    if (p.base === 0 || Math.sign(p.base) === Math.sign(f.base)) {
      const base = p.base + f.base
      book.set(f.market, { base, entry: (Math.abs(p.base) * p.entry + Math.abs(f.base) * f.price) / Math.abs(base) })
      continue
    }
    const closed = Math.min(Math.abs(f.base), Math.abs(p.base))
    realizedPnl += closed * (f.price - p.entry) * Math.sign(p.base)
    const base = p.base + f.base
    // A fill bigger than the position flips it: the rest opens at this fill's price.
    book.set(f.market, { base, entry: Math.sign(base) === Math.sign(p.base) || base === 0 ? p.entry : f.price })
  }
  return { trades: orders.size, realizedPnl }
}

/**
 * Our fills since `sinceMs` from Lighter's public /trades (no login needed). Reads one page of 100; `more` says the page
 * was full, so older fills since then may be missing.
 */
export async function readAccountTrades(account: number, sinceMs: number): Promise<{ fills: Fill[]; more: boolean; readAt: Date }> {
  const j = await getJson<{ trades?: RawTrade[] }>(`/trades?account_index=${account}&market_type=perp&sort_by=timestamp&sort_dir=desc&limit=100`)
  const list = j.trades ?? []
  return { fills: toFills(list, account, sinceMs), more: list.length === 100 && list[99].timestamp >= sinceMs, readAt: new Date() }
}

/** USDG received as funding on `markets` since `sinceMs` (negative when the account paid more than it received). */
export const fundingReceived = (raw: RawFundingPayment[], sinceMs: number, markets: number[]): number =>
  raw.filter((p) => p.timestamp * 1000 >= sinceMs && markets.includes(p.market_id)).reduce((sum, p) => sum + Number(p.change), 0)

/**
 * Funding payments since `sinceMs` from Lighter's public /positionFunding (no login needed). Reads one page of 100, newest
 * first; `more` says the page was full and still reached back past `sinceMs`, so older payments may be missing.
 */
export async function readAccountFunding(account: number, sinceMs: number, markets: number[]): Promise<{ received: number; more: boolean; readAt: Date }> {
  const j = await getJson<{ position_fundings?: RawFundingPayment[] }>(`/positionFunding?account_index=${account}&limit=100`)
  const list = j.position_fundings ?? []
  const oldest = list.length ? Math.min(...list.map((p) => p.timestamp)) : Infinity
  return { received: fundingReceived(list, sinceMs, markets), more: list.length === 100 && oldest * 1000 >= sinceMs, readAt: new Date() }
}

/** The fee rates a market lists on Lighter, as fractions ("0.0000" is none). */
export type FeeRates = Map<number, { taker: number; maker: number }>

/** Every market's listed taker and maker fee, from the same /orderBookDetails the markets are read from. */
export async function readFeeRates(): Promise<FeeRates> {
  const d = await getJson<{ order_book_details?: { market_id: number; taker_fee?: string; maker_fee?: string }[] }>('/orderBookDetails')
  return new Map((d.order_book_details ?? []).map((m) => [m.market_id, { taker: Number(m.taker_fee), maker: Number(m.maker_fee) }]))
}

/**
 * Fees paid, only when Lighter lists no fee at all on every market we traded: then it is $0 and the page says so with the
 * read time. A trade row carries no fee field, and an account's tier can differ from the listed rate, so when any traded
 * market lists a fee, or none is listed, this answers null ("no data yet") instead of a number worked out from a rate.
 */
export function feesPaid(fills: Fill[], rates: FeeRates): number | null {
  for (const m of new Set(fills.map((f) => f.market))) {
    const r = rates.get(m)
    if (!r || !(r.taker === 0 && r.maker === 0)) return null
  }
  return 0
}

/** What the account kept: the price result plus funding received, minus fees. Null while any of the three is unknown. */
export const netResult = (realizedPnl: number | null, funding: number | null, fees: number | null): number | null =>
  realizedPnl === null || funding === null || fees === null ? null : realizedPnl + funding - fees
