import type { Candle } from '@/data/lighter-markets'

// A phone fits about 260px of chart. 72 hourly candles there are under 4px each: a hollow body turns into two lines and
// the hours with no trades (common on thin markets) turn into rows of flat dashes. So on a narrow chart, hours are
// merged into 2h, 3h, 4h... candles over the same span, until each candle is at least MIN_CANDLE_PX wide. 6px keeps the
// 7-day chart hourly on a laptop.

export const MIN_CANDLE_PX = 6

/** Candle sizes that divide a day, so merged candles start on whole hours. */
const SIZES = [1, 2, 3, 4, 6, 8, 12, 24]

/** How many hourly candles go into one drawn candle, for `count` hourly candles across `widthPx`. */
export function hoursPerCandle(count: number, widthPx: number, minPx = MIN_CANDLE_PX): number {
  if (count <= 0 || widthPx <= 0) return 1
  const need = (count * minPx) / widthPx
  return SIZES.find((s) => s >= need) ?? SIZES[SIZES.length - 1]
}

/**
 * Merges hourly candles (oldest first) into `hours`-hour candles. Groups are counted back from the newest, so the last
 * candle always ends at the latest hour; the oldest group may hold fewer hours.
 */
export function mergeCandles(candles: Candle[], hours: number): Candle[] {
  if (hours <= 1) return candles
  const out: Candle[] = []
  for (let end = candles.length; end > 0; end -= hours) {
    const group = candles.slice(Math.max(0, end - hours), end)
    out.unshift({
      t: group[0].t,
      o: group[0].o,
      h: Math.max(...group.map((c) => c.h)),
      l: Math.min(...group.map((c) => c.l)),
      c: group[group.length - 1].c,
      v: group.reduce((sum, c) => sum + c.v, 0),
    })
  }
  return out
}

const HOUR_MS = 3_600_000

/**
 * The hourly candles with the price the board read just now. Candles are read again every few minutes and the board every
 * 30 seconds, so without this the chart would trail the price beside it. An hour with no candle yet starts at this price.
 */
export function withLivePrice(candles: Candle[], price: number, now: number): Candle[] {
  const last = candles.at(-1)
  if (!last || !(price > 0)) return candles
  const hour = Math.floor(now / HOUR_MS) * HOUR_MS
  if (hour > last.t) return [...candles, { t: hour, o: price, h: price, l: price, c: price, v: 0 }]
  return [...candles.slice(0, -1), { ...last, c: price, h: Math.max(last.h, price), l: Math.min(last.l, price) }]
}
