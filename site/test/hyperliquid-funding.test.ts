// Funding on Hyperliquid next to Lighter, run on real replies from both venues saved on 16 Dec 2026.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  compareBody,
  historyWindows,
  hyperliquidCoin,
  readHyperliquidMarkets,
  toHyperliquidHours,
  toHyperliquidMarkets,
} from '../src/data/hyperliquid-funding.ts'
import { toStockMarkets } from '../src/data/lighter-markets.ts'

const fx = JSON.parse(readFileSync(new URL('./fixtures/lighter-hyperliquid-2026-12-16.json', import.meta.url), 'utf8'))
const markets = toStockMarkets(fx.orderBookDetails, fx.fundingRates)
const hyperliquid = toHyperliquidMarkets(fx.hyperliquid)
const body = compareBody(markets, hyperliquid, 'api.rh.lighter.xyz', new Date('2026-12-16T13:00:00Z'))

test('compares only stocks on both venues and names the ones only Lighter has', () => {
  assert.deepEqual(body.markets.map((m) => m.symbol).sort(), ['META', 'NVDA', 'SAMSUNGUSD', 'SKHYNIXUSD', 'WULF'])
  assert.deepEqual([...body.only_on_lighter].sort(), ['SLV', 'SPY'], 'an index or a metal is not the ETF')
  assert.equal(body.count, 5)
})

test('matched rows are the same share: prices within 2% of each other', () => {
  for (const m of body.markets) assert.ok(Math.abs(m.hyperliquid_price / m.lighter_price - 1) < 0.02, m.symbol)
})

test('SK hynix and Samsung are matched under their Hyperliquid names', () => {
  assert.equal(hyperliquidCoin('SKHYNIXUSD'), 'xyz:SKHX')
  assert.equal(hyperliquidCoin('SAMSUNGUSD'), 'xyz:SMSN')
  assert.equal(hyperliquidCoin('NVDA'), 'xyz:NVDA')
})

test('yearly funding comes from a fraction per hour, and the difference is Hyperliquid minus Lighter', () => {
  const [{ universe }, contexts] = fx.hyperliquid
  const raw = Number(contexts[universe.findIndex((u: { name: string }) => u.name === 'xyz:NVDA')].funding)
  const nvda = body.markets.find((m) => m.symbol === 'NVDA')!
  assert.ok(Math.abs(nvda.hyperliquid_funding_apr_pct - raw * 100 * 24 * 365) < 1e-6)
  assert.ok(Math.abs(nvda.difference_apr_pct! - (nvda.hyperliquid_funding_apr_pct - nvda.lighter_funding_apr_pct!)) < 2e-6)
})

test('a market Hyperliquid closed is not offered', () => {
  assert.ok(fx.hyperliquid[0].universe.some((u: { name: string }) => u.name === 'xyz:SNAP'))
  assert.equal(hyperliquid.has('xyz:SNAP'), false)
})

test('history: percent per hour, stamped on the hour', () => {
  const hours = toHyperliquidHours(fx.hyperliquidNvdaHistory)
  assert.equal(hours.length, 4)
  assert.ok(Math.abs(hours[0].pct - 0.00183899) < 1e-12)
  for (const h of hours) assert.equal(h.t % 3600, 0)
})

test('a 30 day window is read in pieces of 500 hours with no gap and no overlap', () => {
  const hour = 3_600_000
  const now = 1000 * hour
  assert.deepEqual(historyWindows(now, 24), [[976 * hour, now - 1]])
  assert.deepEqual(historyWindows(now, 500).length, 1)
  const [a, b] = historyWindows(now, 720)
  assert.deepEqual([a, b], [[280 * hour, 780 * hour - 1], [780 * hour, now - 1]])
})

test('a refused read is tried again, at most twice, and only when refused for too many requests', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const answer = async (statuses: number[]) => {
    const fetched = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(fx.hyperliquid), { status: statuses.shift() }))
    const read = readHyperliquidMarkets().then((m) => `${m.size} markets`, (e: Error) => e.message)
    for (let i = 0; i < 3; i++) {
      await new Promise((done) => setImmediate(done))
      t.mock.timers.tick(1200)
    }
    const result = [await read, fetched.mock.callCount()]
    fetched.mock.restore()
    return result
  }
  assert.deepEqual(await answer([429, 200]), [`${hyperliquid.size} markets`, 2])
  assert.deepEqual(await answer([429, 429, 429]), ['Hyperliquid metaAndAssetCtxs: HTTP 429', 3])
  assert.deepEqual(await answer([500]), ['Hyperliquid metaAndAssetCtxs: HTTP 500', 1])
})
