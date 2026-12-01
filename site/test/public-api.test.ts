// node --test test/*.test.ts
// The public API shapes, run on real Lighter RH replies saved on 1 Dec 2026 (no hand-made market data).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toStockMarkets } from '../src/data/lighter-markets.ts'
import { summarizeFunding, toFundingHours } from '../src/data/lighter-fundings.ts'
import { toTradingAccount } from '../src/data/lighter-trading.ts'
import {
  accountBody,
  accountReplyKind,
  apiError,
  apiJson,
  findMarket,
  fundingBody,
  marketsBody,
  marksById,
  parseAccountIndex,
  parseHours,
  parseSymbol,
} from '../src/data/public-api.ts'

const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'))
const fx = load('lighter-rh-2026-12-01.json')
const markets = toStockMarkets(fx.orderBookDetails.order_book_details, fx.fundingRates.funding_rates)
const readAt = new Date('2026-12-01T05:20:00Z')

test('markets body keeps every stock perp with the reader numbers', () => {
  const body = marketsBody(markets, readAt)
  assert.equal(body.source, 'api.rh.lighter.xyz')
  assert.equal(body.read_at, '2026-12-01T05:20:00.000Z')
  assert.equal(body.count, markets.length)
  const nvda = body.markets.find((m) => m.symbol === 'NVDA')!
  assert.equal(nvda.market_id, 15)
  assert.equal(nvda.price, 153.49)
  assert.ok(Math.abs(nvda.funding_apr_pct! - 3.504) < 1e-9)
  assert.equal(body.markets[0].symbol, 'SPY')
})

test('symbol and hours parsing', () => {
  assert.equal(parseSymbol('nvda'), 'NVDA')
  assert.equal(parseSymbol('NV-DA'), null)
  assert.equal(parseSymbol(''), null)
  assert.equal(findMarket(markets, 'NVDA')!.id, 15)
  assert.equal(findMarket(markets, 'BTC'), null) // crypto is not a stock perp
  assert.equal(parseHours(null), 168)
  assert.equal(parseHours('24'), 24)
  assert.equal(parseHours('720'), 720)
  for (const bad of ['0', '721', '-1', '1.5', 'abc']) assert.equal(parseHours(bad), null, bad)
})

test('funding body from the real 7 day NVDA read', () => {
  const real = load('lighter-rh-fundings-7d-2026-12-01.json')
  const hours = toFundingHours(real['15'])
  const body = fundingBody(findMarket(markets, 'NVDA')!, 168, hours, summarizeFunding(hours), readAt)
  assert.equal(body.hours.length, 168)
  assert.equal(body.summary!.hours, 168)
  assert.equal(body.hours[0].time, new Date(1795525200 * 1000).toISOString())
  assert.equal(body.hours[0].pct, 0.0004) // longs paid 0.0004 % that hour
  assert.ok(body.summary!.longs_paid_hours <= 168)
  assert.equal(fundingBody(findMarket(markets, 'NVDA')!, 24, [], null, readAt).summary, null)
})

test('account index parsing and how Lighter answers', () => {
  assert.equal(parseAccountIndex('56922'), 56922)
  for (const bad of [undefined, '', 'abc', '1e3', '-1', '99999999999999999']) assert.equal(parseAccountIndex(bad), null, String(bad))
  // Real reply for unknown index 2 on 1 Dec 2026: HTTP 400 { code: 29404, message: "not found" }
  assert.equal(accountReplyKind(400, { code: 29404, message: 'not found' }), 'not_found')
  assert.equal(accountReplyKind(500, null), 'failed')
  assert.equal(accountReplyKind(200, load('lighter-rh-account-1000-2026-12-01.json').account), 'ok')
})

test('account 1000: one short ETH with liquidation distance, BTC long with no liquidation price', () => {
  const fx1000 = load('lighter-rh-account-1000-2026-12-01.json')
  const a = toTradingAccount(fx1000.account.accounts[0])
  const body = accountBody(1000, a, marksById(fx1000.orderBookDetails.order_book_details), readAt)
  assert.equal(body.positions.length, 2)
  const eth = body.positions.find((p) => p.symbol === 'ETH')!
  assert.equal(eth.side, 'short')
  assert.equal(eth.size, 0.0011)
  assert.equal(eth.entry_price, 1863.94)
  assert.equal(eth.mark_price, 1717.24)
  assert.ok(Math.abs(eth.liquidation_distance_pct! - ((50216.75185052101 - 1717.24) / 1717.24) * 100) < 1e-3)
  const btc = body.positions.find((p) => p.symbol === 'BTC')!
  assert.equal(btc.side, 'long')
  assert.equal(btc.liquidation_price, null)
  assert.equal(btc.liquidation_distance_pct, null)
})

test('account 56922 has a zero NVDA row, so no open positions', () => {
  const real = load('lighter-rh-nvda-trading-2026-12-01.json')
  const body = accountBody(56922, toTradingAccount(real.account), new Map([[15, 158.64]]), readAt)
  assert.deepEqual([body.equity_usd, body.free_margin_usd, body.positions.length], [2, 2, 0])
})

test('responses carry cache and CORS headers; errors are JSON', async () => {
  const ok = apiJson(200, { a: 1 })
  assert.equal(ok.headers.get('cache-control'), 'public, max-age=30')
  assert.equal(ok.headers.get('access-control-allow-origin'), '*')
  const err = apiError(404, 'unknown symbol')
  assert.equal(err.status, 404)
  assert.equal(err.headers.get('access-control-allow-origin'), '*')
  assert.deepEqual(await err.json(), { error: 'unknown symbol' })
})
