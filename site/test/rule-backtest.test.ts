// Run: npm test. The backtest on 30 days of Lighter's real NVDA funding and hourly prices (read 8 Dec 2026), plus
// small made-up series where the arithmetic has to come out exactly. The made-up ones are marked as such.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toFundingHours } from '../src/data/lighter-fundings.ts'
import { toMarketSpec, type Candle } from '../src/data/lighter-markets.ts'
import { DEFAULT_RULE, type CarryRule } from '../src/lib/agent-rule.ts'
import { DEFAULT_LIMITS } from '../src/lib/agent-store.ts'
import { backtest, simulationText } from '../src/lib/rule-backtest.ts'

const nvda = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-nvda-trading-2026-12-01.json', import.meta.url), 'utf8'))
const spec = toMarketSpec(nvda.details, nvda.fundings)
const month = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-nvda-30d-2026-12-08.json', import.meta.url), 'utf8'))
const candles: Candle[] = month.candles
const fundings = toFundingHours(month.fundings)
const H = 3600_000

test('30 real days of NVDA: the totals add up from the trades', () => {
  const r = backtest(DEFAULT_RULE, DEFAULT_LIMITS, spec, candles, fundings)
  assert.ok(r)
  assert.equal(r.hours, 720)
  const sum = (f: (t: (typeof r.trades)[number]) => number) => r.trades.reduce((a, t) => a + f(t), 0)
  assert.ok(Math.abs(r.net - (sum((t) => t.pricePnl) + sum((t) => t.fundingPnl))) < 1e-9)
  assert.ok(r.worst <= 0)
  for (const t of r.trades) {
    assert.ok(t.entry > 0 && t.base > 0)
    if (t.closeAt !== null) assert.ok(t.closeAt > t.openAt && t.closeReason)
  }
})

test('the result says how much money was in it, and every position had that size', () => {
  const r = backtest(DEFAULT_RULE, DEFAULT_LIMITS, spec, candles, fundings)
  assert.ok(r)
  assert.match(simulationText('NVDA', r, DEFAULT_RULE), /Every position is \$10\.00 at 10x, about \$1\.00 of margin/)
  // Rounded up to Lighter's size step, so a little over $10, and never grown by earlier gains.
  for (const t of r.trades) assert.ok(t.base * t.entry >= 10 && t.base * t.entry < 10.1)
})

test('no look-ahead: changing what happens later never changes an earlier trade', () => {
  const cut = candles[400].t
  const before = backtest(DEFAULT_RULE, DEFAULT_LIMITS, spec, candles, fundings)!
  // Scramble every hour from `cut` on: wild funding and prices.
  const laterCandles = candles.map((c) => (c.t >= cut ? { ...c, o: c.o * 2, h: c.h * 2, l: c.l * 2, c: c.c * 2 } : c))
  const laterFundings = fundings.map((f) => (f.t * 1000 >= cut ? { ...f, pct: 0.05 } : f))
  const after = backtest(DEFAULT_RULE, DEFAULT_LIMITS, spec, laterCandles, laterFundings)!
  const earlyOpen = (r: typeof before) => r.trades.filter((t) => t.openAt <= cut).map((t) => [t.side, t.openAt, t.entry])
  assert.deepEqual(earlyOpen(after), earlyOpen(before))
  const earlyClosed = (r: typeof before) => r.trades.filter((t) => t.closeAt !== null && t.closeAt <= cut).map((t) => [t.closeAt, t.exit])
  assert.deepEqual(earlyClosed(after), earlyClosed(before))
})

/** Made-up series: flat price 100, the same hourly funding every hour. */
function flat(hours: number, pct: number, price = (i: number) => 100) {
  const t0 = Date.UTC(2026, 10, 1)
  const cs: Candle[] = Array.from({ length: hours }, (_, i) => ({ t: t0 + i * H, o: price(i), h: price(i), l: price(i), c: price(i) }))
  const fs = cs.map((c) => ({ t: (c.t + H) / 1000, pct }))
  return { cs, fs }
}

test('made-up: steady funding longs pay, a short opens after the first hour and collects every later hour', () => {
  // 0.002% an hour is 17.5% a year, past the default 15% open level.
  const { cs, fs } = flat(11, 0.002)
  const r = backtest(DEFAULT_RULE, DEFAULT_LIMITS, { ...spec, mark: 100 }, cs, fs)!
  assert.equal(r.trades.length, 1)
  const [t] = r.trades
  assert.equal(t.side, 'short')
  assert.equal(t.openAt, cs[1].t)
  assert.equal(t.closeAt, null, 'still open at the end')
  assert.equal(r.hoursHeld, 10)
  assert.ok(Math.abs(t.fundingPnl - 10 * t.base * 100 * 0.00002) < 1e-12)
  assert.ok(Math.abs(t.pricePnl) < 1e-12, 'flat price')
})

test('made-up: the stop closes the short when the price climbs past it', () => {
  const rule: CarryRule = { ...DEFAULT_RULE, stopLossPct: 5 }
  // Price 100 for two hours, then 106: a short from 100 is down 6%.
  const { cs, fs } = flat(5, 0.002, (i) => (i < 2 ? 100 : 106))
  const r = backtest(rule, DEFAULT_LIMITS, { ...spec, mark: 100 }, cs, fs)!
  const [t] = r.trades
  assert.equal(t.side, 'short')
  assert.equal(t.exit, 106)
  assert.match(t.closeReason ?? '', /Your stop is 5\.0%/)
  assert.ok(t.pricePnl < 0)
})
