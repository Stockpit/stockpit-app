import { CANDLES_PATH, LIGHTER_API, toCandle, type Candle, type RawCandle } from '@/data/lighter-markets'

// What Lighter actually charged each hour (`/fundings`): `rate` is a percent per hour and `direction` says which side
// paid ("long": longs paid shorts). Read 1 Dec 2026 for NVDA, TSLA and BTC; it matches /funding-rates (per 8 h).

export type RawFundingHour = { timestamp: number; value: string; rate: string; direction: 'long' | 'short' }

/** One hour of funding. `pct` is signed: positive when longs paid shorts. */
export type FundingHour = { t: number; pct: number }

export const toFundingHours = (raw: RawFundingHour[]): FundingHour[] =>
  raw.map((h) => ({ t: h.timestamp, pct: Number(h.rate) * (h.direction === 'short' ? -1 : 1) })).sort((a, b) => a.t - b.t)

export type FundingSummary = { hours: number; avgAprPct: number; minAprPct: number; maxAprPct: number; longsPaidHours: number }

/** An hourly rate kept up for a year, in the same percent. */
export const yearly = (hourlyPct: number) => hourlyPct * 24 * 365

export function summarizeFunding(hours: FundingHour[]): FundingSummary | null {
  if (hours.length === 0) return null
  const pcts = hours.map((h) => h.pct)
  return {
    hours: hours.length,
    avgAprPct: yearly(pcts.reduce((a, b) => a + b, 0) / pcts.length),
    minAprPct: yearly(Math.min(...pcts)),
    maxAprPct: yearly(Math.max(...pcts)),
    longsPaidHours: pcts.filter((p) => p > 0).length,
  }
}

export async function readFundingHistory(market: number, hours: number, signal?: AbortSignal): Promise<FundingHour[]> {
  const end = Math.floor(Date.now() / 1000)
  const q = `market_id=${market}&resolution=1h&start_timestamp=${end - hours * 3600}&end_timestamp=${end}&count_back=${hours}`
  const r = await fetch(`${LIGHTER_API}/fundings?${q}`, { signal })
  if (!r.ok) throw new Error(`Lighter /fundings: HTTP ${r.status}`)
  const j = (await r.json()) as { fundings?: RawFundingHour[] }
  return toFundingHours(j.fundings ?? [])
}

/** 30 days of hourly funding and prices for one market, for the backtest. Hours are whole, so the relay's cache hits. */
export const BACKTEST_HOURS = 720

export async function readBacktestData(market: number, signal?: AbortSignal): Promise<{ candles: Candle[]; fundings: FundingHour[] }> {
  const end = Math.floor(Date.now() / 3_600_000) * 3600
  const start = end - BACKTEST_HOURS * 3600
  const mid = start + (BACKTEST_HOURS / 2) * 3600
  // Lighter gives at most 500 candles per read, so the month comes in two halves.
  const half = async (from: number, to: number) => {
    const r = await fetch(`${CANDLES_PATH}?market_id=${market}&resolution=1h&start_timestamp=${from}&end_timestamp=${to}&count_back=${BACKTEST_HOURS / 2}`, { signal })
    if (!r.ok) throw new Error(`Lighter candles: HTTP ${r.status}`)
    return (((await r.json()) as { c?: RawCandle[] }).c ?? []).map(toCandle)
  }
  const [a, b, fundings] = await Promise.all([half(start, mid), half(mid, end), readFundingHistory(market, BACKTEST_HOURS, signal)])
  const byHour = new Map([...a, ...b].map((c) => [c.t, c]))
  return { candles: [...byHour.values()].sort((x, y) => x.t - y.t), fundings }
}
