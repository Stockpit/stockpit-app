import type { StockMarket } from '@/data/lighter-markets'
import { yearly, type FundingHour } from '@/data/lighter-fundings'

// Stock perp funding on Hyperliquid, next to Lighter's. Its stocks trade on "xyz", a separate exchange hosted on
// Hyperliquid, so every ticker there carries an `xyz:` prefix. Public reads, no key (checked 16 Dec 2026).

export const HYPERLIQUID_SOURCE = 'api.hyperliquid.xyz'
const HYPERLIQUID_INFO = `https://${HYPERLIQUID_SOURCE}/info`
const DEX = 'xyz'

/**
 * Same share, other ticker (read from Hyperliquid's own notes on each market, prices within 1%, 16 Dec 2026). Index
 * and commodity markets are not listed: SP500 is not the SPY ETF, SILVER is not SLV.
 */
const OTHER_NAME: Record<string, string> = { SKHYNIXUSD: 'SKHX', SAMSUNGUSD: 'SMSN' }

export const hyperliquidCoin = (symbol: string) => `${DEX}:${OTHER_NAME[symbol] ?? symbol}`

type RawUniverse = { universe: { name: string; isDelisted?: boolean }[] }
/** `funding` is a fraction per hour, the rate building up for the hour under way. */
type RawContext = { funding: string; markPx: string }
export type RawHyperliquidMarkets = [RawUniverse, RawContext[]]

export type HyperliquidMarket = { price: number; fundingAprPct: number }

const HOUR_MS = 3_600_000
const hourlyPct = (fraction: string) => Number(fraction) * 100

/** Markets open now, by coin. Delisted ones stay in Hyperliquid's list with old numbers, so they are dropped. */
export function toHyperliquidMarkets([{ universe }, contexts]: RawHyperliquidMarkets): Map<string, HyperliquidMarket> {
  const open = new Map<string, HyperliquidMarket>()
  universe.forEach((u, i) => {
    if (u.isDelisted) return
    open.set(u.name, { price: Number(contexts[i].markPx), fundingAprPct: yearly(hourlyPct(contexts[i].funding)) })
  })
  return open
}

export type RawHyperliquidFunding = { fundingRate: string; time: number }

/** Hyperliquid stamps each payment a few ms after the hour; Lighter stamps the hour itself. Both end up on the hour. */
export const toHyperliquidHours = (raw: RawHyperliquidFunding[]): FundingHour[] =>
  raw.map((h) => ({ t: Math.floor(h.time / HOUR_MS) * 3600, pct: hourlyPct(h.fundingRate) })).sort((a, b) => a.t - b.t)

/**
 * Hyperliquid counts reads per IP address, and our server shares its addresses with other Cloudflare sites. After the
 * 16 Dec 2026 deploy about 1 call in 35 came back "too many requests" (429) while the next one was fine, so a refused
 * read is tried again after each of these waits.
 */
const RETRY_AFTER_MS = [400, 1200]

async function info<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const ask = () =>
    fetch(HYPERLIQUID_INFO, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
  let r = await ask()
  for (const wait of RETRY_AFTER_MS) {
    if (r.status !== 429) break
    await new Promise((done) => setTimeout(done, wait))
    r = await ask()
  }
  if (!r.ok) throw new Error(`Hyperliquid ${body.type}: HTTP ${r.status}`)
  return (await r.json()) as T
}

export const readHyperliquidMarkets = async (signal?: AbortSignal) =>
  toHyperliquidMarkets(await info<RawHyperliquidMarkets>({ type: 'metaAndAssetCtxs', dex: DEX }, signal))

/** Hyperliquid gives at most 500 hours per read, oldest first, so a longer window is read in pieces. */
const HOURS_PER_READ = 500

/** [startTime, endTime] in ms for each read; endTime is inclusive there, so pieces stop 1 ms before the next one. */
export function historyWindows(now: number, hours: number): [number, number][] {
  const windows: [number, number][] = []
  for (let left = hours; left > 0; left -= HOURS_PER_READ) {
    const size = Math.min(left, HOURS_PER_READ)
    windows.push([now - left * HOUR_MS, now - (left - size) * HOUR_MS - 1])
  }
  return windows
}

export async function readHyperliquidHistory(coin: string, hours: number): Promise<FundingHour[]> {
  const pieces = await Promise.all(
    historyWindows(Date.now(), hours).map(([startTime, endTime]) =>
      info<RawHyperliquidFunding[]>({ type: 'fundingHistory', coin, startTime, endTime }),
    ),
  )
  return toHyperliquidHours(pieces.flat())
}

const round = (v: number) => Number(v.toFixed(6))

/** Current funding for each stock on both venues, in Lighter's volume order, and the stocks only Lighter has. */
export function compareBody(markets: StockMarket[], hyperliquid: Map<string, HyperliquidMarket>, lighterSource: string, readAt: Date) {
  const rows = []
  const onlyOnLighter: string[] = []
  for (const m of markets) {
    const coin = hyperliquidCoin(m.symbol)
    const h = hyperliquid.get(coin)
    if (!h) {
      onlyOnLighter.push(m.symbol)
      continue
    }
    rows.push({
      symbol: m.symbol,
      hyperliquid_coin: coin,
      lighter_price: m.price,
      hyperliquid_price: h.price,
      lighter_funding_apr_pct: m.fundingAprPct === null ? null : round(m.fundingAprPct),
      hyperliquid_funding_apr_pct: round(h.fundingAprPct),
      difference_apr_pct: m.fundingAprPct === null ? null : round(h.fundingAprPct - m.fundingAprPct),
    })
  }
  return {
    read_at: readAt.toISOString(),
    sources: { lighter: lighterSource, hyperliquid: HYPERLIQUID_SOURCE },
    unit: 'percent per year at the current hourly rate, positive when longs pay shorts; difference is Hyperliquid minus Lighter',
    count: rows.length,
    markets: rows,
    only_on_lighter: onlyOnLighter,
  }
}
