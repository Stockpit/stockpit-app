// Run: npm test. A 30-day test with no trades says why (owner, 10 Dec 2026: a rule opening at 100% a year on NVDA and
// META showed all zeros and looked broken). Real data: 30 days of Lighter NVDA funding and prices (read 8 Dec 2026) and
// the funding the owner saw on 10 Dec 2026, 08:38 UTC (NVDA 11.388%, META 3.504%, CLSK 132.3% a year, META at
// $644.72). Made-up series are marked as such.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toFundingHours } from '../src/data/lighter-fundings.ts'
import { toMarketSpec, type Candle, type StockMarket } from '../src/data/lighter-markets.ts'
import { DEFAULT_RULE, marketMisfit, type CarryRule } from '../src/lib/agent-rule.ts'
import { DEFAULT_LIMITS } from '../src/lib/agent-store.ts'
import { closestHint, scanMarkets, sizeThatFits, skipNote, smallestSizeUsd } from '../src/lib/market-scan.ts'
import { backtest, zeroTradeReason } from '../src/lib/rule-backtest.ts'

const nvda = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-nvda-trading-2026-12-01.json', import.meta.url), 'utf8'))
const spec = toMarketSpec(nvda.details, nvda.fundings)
const month = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-nvda-30d-2026-12-08.json', import.meta.url), 'utf8'))
const candles: Candle[] = month.candles
const fundings = toFundingHours(month.fundings)
const H = 3600_000

// The owner's rule from the screenshot: short only, open at 100% a year, close under 5%, $10 at 2x, stop at 3%.
const owners: CarryRule = { enterAprPct: 100, exitAprPct: 5, sizeUsd: 10, leverage: 2, stopLossPct: 3, only: 'short' }
const limits = { maxPositionUsd: 100, dailyLossPct: 5 }

// The rule decides at the start of each hour with the hour before's rate: the best of those, as a yearly rate.
const decided = new Set(candles.slice(0, -1).map((c) => c.t))
const best = Math.max(...fundings.filter((f) => decided.has(f.t * 1000 - H)).map((f) => f.pct * 24 * 365))

test('real NVDA month: the owner\'s 100% rule does trade there, since hourly funding passed 100% a year', () => {
  assert.ok(best >= 100)
  const r = backtest(owners, limits, spec, candles, fundings)!
  assert.ok(r.trades.length > 0)
  assert.equal(zeroTradeReason(r, owners, 'NVDA'), null)
})

test('real NVDA month, an open level above its best hour: no trades, and the reason names the most shorts were paid', () => {
  const high: CarryRule = { ...owners, enterAprPct: Math.ceil(best) + 1 }
  const r = backtest(high, limits, spec, candles, fundings)!
  assert.equal(r.trades.length, 0)
  assert.equal(r.blocked, null)
  assert.ok(r.peak && r.peak.side === 'short')
  assert.ok(Math.abs(r.peak.carryPct - best) < 1e-9)
  const why = zeroTradeReason(r, high, 'NVDA')!
  assert.match(why, new RegExp(`^No trades: in these 30 days the most NVDA paid shorts was ${best.toFixed(1)}% a year \\(\\w{3} \\d+, \\d+:\\d{2} [AP]M E[SD]T\\)\\. Your rule opens at ${high.enterAprPct}\\.0%\\.$`))
})

test('a run that trades has no zero-trade reason', () => {
  const r = backtest(DEFAULT_RULE, DEFAULT_LIMITS, spec, candles, fundings)!
  assert.ok(r.trades.length > 0)
  assert.equal(zeroTradeReason(r, DEFAULT_RULE, 'NVDA'), null)
})

test('the rule fires but Lighter\'s smallest size stops every open: the reason says so, with the hours', () => {
  const tiny: CarryRule = { ...owners, enterAprPct: 1, exitAprPct: 0 }
  const r = backtest(tiny, limits, { ...spec, minBase: 1000 }, candles, fundings)!
  assert.equal(r.trades.length, 0)
  assert.ok(r.blocked && r.blocked.hours > 0)
  assert.match(zeroTradeReason(r, tiny, 'NVDA')!, /^No trades: your rule reached its open level for \d+ hours but could not open\. \$10 buys [\d.]+ NVDA, under Lighter's minimum order\./)
  // With the skip note on screen, only the hours are added.
  assert.equal(zeroTradeReason(r, tiny, 'NVDA', true), `No trades: your rule reached its open level for ${r.blocked!.hours} hours in these 30 days but could not open there.`)
})

test('no funding rates in the month: the reason says Lighter gave none', () => {
  const r = backtest(owners, limits, spec, candles, [])!
  assert.equal(r.peak, null)
  assert.equal(zeroTradeReason(r, owners, 'NVDA'), 'No trades: Lighter gave no funding rates for NVDA in these 30 days.')
})

test('made-up: long only while longs pay every hour, the reason says longs paid, at least how much', () => {
  const paying = fundings.map((f) => ({ ...f, pct: 0.001 }))
  const rule: CarryRule = { ...owners, enterAprPct: 10, only: 'long' }
  const r = backtest(rule, limits, spec, candles, paying)!
  assert.equal(r.trades.length, 0)
  assert.equal(zeroTradeReason(r, rule, 'NVDA'), 'No trades: on NVDA longs paid funding every hour of these 30 days, at least 8.8% a year. Your rule opens a long only when it collects 10.0%.')
})

// META on 10 Dec: Lighter's smallest size 0.02 (the owner's screen said so), four size decimals ("$10 buys 0.0156").
const meta = { ...spec, id: 8, symbol: 'META', mark: 644.72, minBase: 0.02, minQuote: 10, sizeDecimals: 4 }

test('META at $644.72: $10 is under its smallest size, $13 is the smallest whole-dollar size that fits', () => {
  assert.equal(marketMisfit(owners, meta, limits), '$10 buys 0.0156, under its smallest size of 0.02')
  assert.equal(smallestSizeUsd(meta), 13)
  assert.equal(marketMisfit({ ...owners, sizeUsd: 13 }, meta, limits), null)
  assert.equal(marketMisfit({ ...owners, sizeUsd: 12 }, meta, limits)?.startsWith('$12 buys'), true)
})

test('smallest size: never under the smallest order, a round price stays round, no price gives null', () => {
  assert.equal(smallestSizeUsd({ mark: 100, minBase: 0.01, minQuote: 10 }), 10)
  assert.equal(smallestSizeUsd({ mark: 650, minBase: 0.02, minQuote: 10 }), 13)
  assert.equal(smallestSizeUsd({ mark: 0, minBase: 0.02, minQuote: 10 }), null)
})

const board = (rows: [number, string, number | null][]) =>
  rows.map(([id, symbol, fundingAprPct]) => ({ id, symbol, fundingAprPct }) as StockMarket)
const tenDec = board([
  [15, 'NVDA', 11.388],
  [8, 'META', 3.504],
  [120, 'CLSK', 132.3],
])

test('10 Dec, the owner\'s rule on NVDA and META: closest of theirs, and the highest of all when it is elsewhere', () => {
  const mine = scanMarkets(owners, tenDec.slice(0, 2))
  const all = scanMarkets(owners, tenDec)
  assert.equal(mine.opening.length, 0)
  assert.equal(
    closestHint(owners, mine, all),
    'Closest now: NVDA, shorts collect 11.4% a year; your rule opens at 100.0%. Highest of all stock perps now: CLSK, shorts collect 132.3% a year.',
  )
})

test('no hint once one of the rule\'s markets would open, and none without any funding rate', () => {
  const rule = { ...owners, enterAprPct: 10 }
  assert.equal(closestHint(rule, scanMarkets(rule, tenDec.slice(0, 2)), scanMarkets(rule, tenDec)), null)
  const empty = board([[15, 'NVDA', null]])
  assert.equal(closestHint(owners, scanMarkets(owners, empty), scanMarkets(owners, empty)), null)
})

test('the best of all is one of the rule\'s markets: only the closest is named', () => {
  const rule = { ...owners, enterAprPct: 200 }
  const mine = scanMarkets(rule, tenDec)
  assert.equal(closestHint(rule, mine, mine), 'Closest now: CLSK, shorts collect 132.3% a year; your rule opens at 200.0%.')
})

test('long only while Lighter pays shorts: the hint says longs pay', () => {
  const rule: CarryRule = { ...owners, only: 'long', enterAprPct: 5 }
  const mine = scanMarkets(rule, tenDec.slice(0, 1))
  assert.equal(closestHint(rule, mine, mine), 'Closest now: NVDA, longs pay 11.4% a year; your rule opens at 5.0%.')
})

test('skip note beside the run: size names what fits, the leverage cap does not, a fitting order has none', () => {
  assert.equal(skipNote(owners, limits, meta), "The agent skips META with this rule: $10 buys 0.0156, under its smallest size of 0.02. At today's price, $13 or more fits.")
  assert.equal(skipNote({ ...owners, leverage: 50 }, limits, { ...meta, maxLeverage: 20 }), 'The agent skips META with this rule: allows up to 20x, your rule uses 50x.')
  assert.equal(skipNote({ ...owners, sizeUsd: 13 }, limits, meta), null)
  // Under the smallest order in dollars: the size that fits is that order.
  assert.equal(skipNote({ ...owners, sizeUsd: 5 }, limits, { ...meta, mark: 100, minBase: 0.01 }), "The agent skips META with this rule: its smallest order is $10. At today's price, $10 or more fits.")
})

test('a suggested size is only one that makes the order fit', () => {
  assert.equal(sizeThatFits(owners, limits, meta), 13)
  assert.equal(sizeThatFits({ ...owners, sizeUsd: 13 }, limits, meta), null, 'already fits')
  assert.equal(sizeThatFits({ ...owners, leverage: 50 }, limits, { ...meta, maxLeverage: 20 }), null, 'the leverage cap still rules it out')
  assert.equal(sizeThatFits(owners, { ...limits, maxPositionUsd: 12 }, meta), null, 'over the largest-position limit')
})

