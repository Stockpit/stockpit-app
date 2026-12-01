// node --test test/*.test.ts  (Node 22 strips the types)
// Runs the market filter over a real Lighter RH read saved on 1 Dec 2026, not over hand-made rows.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fundingAprPct, toAccountRead, toStockMarkets } from '../src/data/lighter-markets.ts'

const fx = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-2026-12-01.json', import.meta.url), 'utf8'))
const markets = toStockMarkets(fx.orderBookDetails.order_book_details, fx.fundingRates.funding_rates)
const symbols = new Set(markets.map((m) => m.symbol))

test('keeps stocks and ETFs', () => {
  for (const s of ['NVDA', 'TSLA', 'AAPL', 'SPY', 'QQQ', 'MSFT', 'META', 'AMZN', 'GOOGL']) assert.ok(symbols.has(s), s)
})

test('drops crypto, commodities and delisted markets', () => {
  for (const s of ['BTC', 'ETH', 'SOL', 'HYPE', 'DOGE', 'XAU', 'XAG', 'WTI', 'BRENTOIL', 'NATGAS', 'SNDK_DELISTED']) {
    assert.ok(!symbols.has(s), s)
  }
})

test('sorted by 24h volume, SPY first on 1 Dec', () => {
  assert.equal(markets[0].symbol, 'SPY')
  for (let i = 1; i < markets.length; i++) assert.ok(markets[i - 1].volumeUsd >= markets[i].volumeUsd)
})

test('NVDA numbers match the raw read', () => {
  const nvda = markets.find((m) => m.symbol === 'NVDA')!
  assert.equal(nvda.id, 15)
  assert.equal(nvda.price, 153.49)
  assert.ok(Math.abs(nvda.openInterestUsd - 38645.985 * 153.48) < 0.01)
  // Lighter hourly rate 0.000032 % -> 0.28 % a year
  assert.ok(Math.abs(nvda.fundingAprPct! - 0.000032 * 8760) < 1e-9)
})

test('funding APR from the hourly percent', () => {
  assert.equal(fundingAprPct(0.0005), 4.38)
})

test('account read of the 1 Dec test account', () => {
  const a = toAccountRead(
    { index: 56922, collateral: '2.000000', total_order_count: 0, positions: [{ symbol: 'NVDA', position: '0.0000', initial_margin_fraction: '10.00' }] },
    new Date(0),
  )
  assert.deepEqual([a.collateralUsdg, a.openOrders, a.openPositions, a.nvdaLeverage], [2, 0, 0, 10])
})

// Lighter closed /candlesticks (empty 403 for everyone, 1 Dec 2026); candles come from /candles via our relay.
test('candles read /lighter/candles and parse a real NVDA reply, oldest first', async () => {
  const { readCandles, CANDLES_PATH } = await import('../src/data/lighter-markets.ts')
  const reply = readFileSync(new URL('./fixtures/lighter-rh-candles-nvda-2026-12-01.json', import.meta.url), 'utf8')
  const seen: string[] = []
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (url: string) => {
    seen.push(url)
    return new Response(reply, { status: 200 })
  }) as typeof fetch
  try {
    const candles = await readCandles(15, 72)
    assert.equal(CANDLES_PATH, '/lighter/candles')
    assert.ok(seen[0].startsWith('/lighter/candles?market_id=15&resolution=1h&'), seen[0])
    assert.ok(candles.length > 24, `only ${candles.length} candles`)
    for (let i = 1; i < candles.length; i++) assert.ok(candles[i - 1].t < candles[i].t)
    for (const k of candles) assert.ok(k.l <= Math.min(k.o, k.c) && k.h >= Math.max(k.o, k.c))
  } finally {
    globalThis.fetch = realFetch
  }
})
