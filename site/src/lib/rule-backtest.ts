import { carryFor, propose, type CarryRule, type Limits, type MarketSpec, type Side } from '@/lib/agent-rule'
import type { Candle } from '@/data/lighter-markets'
import type { FundingHour } from '@/data/lighter-fundings'
import { usd } from '@/lib/format-number'
import { dayDate, dayTime } from '@/lib/us-time'

// "What would this rule have done over the last 30 days?" (owner, 8 Dec 2026). A simulation on Lighter's real hourly
// funding and prices, run through the same `propose` the agent uses, so the backtest and the agent read the rule alike.
//
// No look-ahead: at the start of each hour the rule sees only what was known then, the previous hour's close and the
// funding Lighter charged for the previous hour. A position opened then earns or pays the funding of the hours it is
// held. Fills are at the hour's close with no slippage and no fees (Lighter's Standard tier charges none). Margin is
// assumed to be there. The agent checks every minute; this checks once an hour, so a stop can fill later than it would.

export type BacktestTrade = {
  side: Side
  openAt: number
  closeAt: number | null
  entry: number
  exit: number | null
  base: number
  /** Price gain or loss, dollars. */
  pricePnl: number
  /** Funding received (+) or paid (-) while held, dollars. */
  fundingPnl: number
  closeReason: string | null
}

export type BacktestResult = {
  from: number
  to: number
  hours: number
  trades: BacktestTrade[]
  pricePnl: number
  fundingPnl: number
  net: number
  hoursHeld: number
  /** Worst point of the running total, dollars (0 or below). */
  worst: number
  /**
   * The best pay the rule's side could collect at any hour it looked, % a year, with that side and the hour (ms). Null
   * when Lighter gave no funding rate at all. Lets a run with no trades say how far the market stayed from the rule.
   */
  peak: { carryPct: number; side: Side; at: number } | null
  /** Hours the rule wanted to open but could not (Lighter's minimum size, the daily loss limit), with the first reason. */
  blocked: { hours: number; reason: string } | null
}

const H = 3600_000

/**
 * One market, hour by hour. `fundings` are Lighter's charged hours (`t` is the hour's end, seconds); `candles` are hourly
 * (`t` is the hour's start, ms). Hours missing either are skipped for decisions; a held position is still marked.
 */
export function backtest(rule: CarryRule, limits: Limits, spec: MarketSpec, candles: Candle[], fundings: FundingHour[]): BacktestResult | null {
  const bars = [...candles].sort((a, b) => a.t - b.t)
  if (bars.length < 2) return null
  // Funding charged for the hour that starts at candle t is stamped at its end.
  const fundingAt = new Map(fundings.map((f) => [f.t * 1000 - H, f.pct]))
  const yearly = (hourlyPct: number) => hourlyPct * 24 * 365

  const trades: BacktestTrade[] = []
  let open: BacktestTrade | null = null
  let realized = 0
  let worst = 0
  let hoursHeld = 0
  let peak = null as BacktestResult['peak']
  let blocked = null as BacktestResult['blocked']
  // Margin is assumed; equity starts at the largest-position limit so the daily loss limit has something to measure.
  const startEquity = limits.maxPositionUsd
  let dayStart = startEquity
  let day = new Date(bars[0].t).getUTCDate()

  const unrealized = (t: BacktestTrade, price: number) => (t.side === 'long' ? 1 : -1) * t.base * (price - t.entry)

  for (let i = 1; i < bars.length; i++) {
    const prev = bars[i - 1]
    const bar = bars[i]
    const prevPct = fundingAt.get(prev.t)
    const equity = startEquity + realized + (open ? unrealized(open, prev.c) + open.fundingPnl : 0)
    const today = new Date(bar.t).getUTCDate()
    if (today !== day) {
      day = today
      dayStart = equity
    }

    // Decide at the start of `bar` with what was known at the end of `prev`.
    const m: MarketSpec = { ...spec, mark: prev.c, fundingAprPct: prevPct === undefined ? null : yearly(prevPct) }
    const position = open ? { base: open.side === 'long' ? open.base : -open.base, entry: open.entry, unrealizedPnl: unrealized(open, prev.c), liquidationPrice: 0 } : null
    const p = propose(rule, limits, m, position, { equity, available: Number.MAX_SAFE_INTEGER, dayStartEquity: dayStart })

    // The side this rule would hold at this rate (its only side, or whichever side Lighter pays) and what that collects.
    if (m.fundingAprPct !== null) {
      const side: Side = rule.only ?? (m.fundingAprPct >= 0 ? 'short' : 'long')
      const carryPct = carryFor(side, m.fundingAprPct)
      if (!peak || carryPct > peak.carryPct) peak = { carryPct, side, at: prev.t + H }
    }
    if (!open && p.kind === 'blocked') blocked = { hours: (blocked?.hours ?? 0) + 1, reason: blocked?.reason ?? p.reason }

    if (open && p.kind === 'close') {
      open.closeAt = prev.t + H
      open.exit = prev.c
      open.pricePnl = unrealized(open, prev.c)
      open.closeReason = p.reason
      realized += open.pricePnl + open.fundingPnl
      open = null
    } else if (!open && p.kind === 'open') {
      open = { side: p.side, openAt: prev.t + H, closeAt: null, entry: prev.c, exit: null, base: p.base, pricePnl: 0, fundingPnl: 0, closeReason: null }
      trades.push(open)
    }

    // Held through `bar`: funding for this hour (positive pct: longs pay shorts), on the position's value at the close.
    if (open) {
      hoursHeld++
      const pct = fundingAt.get(bar.t)
      if (pct !== undefined) open.fundingPnl += (open.side === 'short' ? 1 : -1) * open.base * bar.c * (pct / 100)
      worst = Math.min(worst, realized + unrealized(open, bar.c) + open.fundingPnl)
    } else worst = Math.min(worst, realized)
  }

  const last = bars[bars.length - 1]
  if (open) open.pricePnl = unrealized(open, last.c)
  const pricePnl = trades.reduce((a, t) => a + t.pricePnl, 0)
  const fundingPnl = trades.reduce((a, t) => a + t.fundingPnl, 0)
  return { from: bars[0].t, to: last.t + H, hours: bars.length, trades, pricePnl, fundingPnl, net: pricePnl + fundingPnl, hoursHeld, worst, peak, blocked }
}

const pct = (n: number) => `${n.toFixed(1)}%`

/** What a run is, the money in it, and what it leaves out, said with every result. */
export const simulationText = (symbol: string, r: Pick<BacktestResult, 'from' | 'to'>, { sizeUsd, leverage }: Pick<CarryRule, 'sizeUsd' | 'leverage'>) =>
  `Simulation on Lighter's real hourly funding and prices for ${symbol}, ${dayDate(r.from)} to ${dayDate(r.to)}. ` +
  `Every position is ${usd(sizeUsd)} at ${leverage}x, about ${usd(sizeUsd / leverage)} of margin, one at a time. Gains are not added to the next one. ` +
  `Fills at the hour's close, checked once an hour, with no slippage, no fees and no liquidation. Not a record of real trades and not a promise.`

/**
 * Why a run found no trades, in plain words, from the same hours the run read (owner, 10 Dec 2026: a rule opening at
 * 100% a year gave all zeros and looked broken). Null when it did trade, or when no reason below applies.
 * `reasonShown`: Lighter's reason for the market is already on screen, so a blocked run only adds its hours.
 */
export function zeroTradeReason(r: BacktestResult, rule: Pick<CarryRule, 'enterAprPct'>, symbol: string, reasonShown = false): string | null {
  if (r.trades.length > 0) return null
  if (r.blocked) {
    const hours = `${r.blocked.hours} hour${r.blocked.hours === 1 ? '' : 's'}`
    return reasonShown
      ? `No trades: your rule reached its open level for ${hours} in these 30 days but could not open there.`
      : `No trades: your rule reached its open level for ${hours} but could not open. ${r.blocked.reason}`
  }
  if (!r.peak) return `No trades: Lighter gave no funding rates for ${symbol} in these 30 days.`
  const { carryPct, side, at } = r.peak
  if (carryPct >= rule.enterAprPct) return null
  if (carryPct <= 0)
    return `No trades: on ${symbol} ${side}s paid funding every hour of these 30 days, at least ${pct(-carryPct)} a year. Your rule opens a ${side} only when it collects ${pct(rule.enterAprPct)}.`
  return `No trades: in these 30 days the most ${symbol} paid ${side}s was ${pct(carryPct)} a year (${dayTime(at)}). Your rule opens at ${pct(rule.enterAprPct)}.`
}
