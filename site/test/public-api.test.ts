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
  parseMarketsQuery,
  marksById,
  parseAccountIndex,
  parseHours,
  parseSymbol,
  tradesBody,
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

test('markets sorted and cut by query, so an agent reads only the rows it needs (7 Dec 2026)', () => {
  const all = marketsBody(markets, readAt)
  assert.equal(all.count, markets.length, 'no query: every market')
  assert.equal(all.total, markets.length)
  assert.equal(all.sorted_by, 'volume_24h_usd desc')

  const top = marketsBody(markets, readAt, { sort: 'funding', order: 'desc', limit: 3, symbols: null })
  assert.equal(top.count, 3)
  assert.equal(top.total, markets.length)
  const withFunding = all.markets.filter((m) => m.funding_apr_pct !== null).map((m) => m.funding_apr_pct!)
  assert.equal(top.markets[0].funding_apr_pct, Math.max(...withFunding), 'the highest funding of all, not of the first rows')
  assert.ok(top.markets[0].funding_apr_pct! >= top.markets[1].funding_apr_pct! && top.markets[1].funding_apr_pct! >= top.markets[2].funding_apr_pct!)

  const low = marketsBody(markets, readAt, { sort: 'funding', order: 'asc', limit: 1, symbols: null })
  assert.equal(low.markets[0].funding_apr_pct, Math.min(...withFunding))
  const moves = marketsBody(markets, readAt, { sort: 'change', order: 'desc', limit: 1, symbols: null })
  assert.equal(moves.markets[0].change_24h_pct, Math.max(...all.markets.map((m) => m.change_24h_pct)))

  const two = marketsBody(markets, readAt, { sort: 'volume', order: 'desc', limit: null, symbols: ['NVDA', 'NOPE'] })
  assert.deepEqual(
    two.markets.map((m) => m.symbol),
    ['NVDA'],
    'only asked tickers; an unknown one is just absent',
  )
})

test('markets query parsing', () => {
  const q = (s: string) => parseMarketsQuery(new URLSearchParams(s))
  assert.deepEqual(q(''), { sort: 'volume', order: 'desc', limit: null, symbols: null })
  assert.deepEqual(q('sort=funding&limit=5'), { sort: 'funding', order: 'desc', limit: 5, symbols: null })
  assert.deepEqual(q('sort=open_interest&order=asc&limit=100'), { sort: 'open_interest', order: 'asc', limit: 100, symbols: null })
  assert.deepEqual(q('symbols=nvda,TSLA,nvda'), { sort: 'volume', order: 'desc', limit: null, symbols: ['NVDA', 'TSLA'] })
  for (const bad of ['sort=price', 'order=up', 'limit=0', 'limit=101', 'limit=2.5', 'limit=abc', 'symbols=NV-DA', 'symbols=A,,B'])
    assert.equal(typeof q(bad), 'string', bad)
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

// Account #56922's real trades on Lighter RH, saved from the public /trades on 9 Dec 2026.
test('trades body keeps the account side of each real trade and links Lighter', () => {
  const raw = load('lighter-trades-56922-2026-12-09.json').trades
  const body = tradesBody(56922, raw, 100, new Date('2026-12-09T08:30:00Z'))
  assert.equal(body.count, 9)
  assert.equal(body.more, false)
  assert.equal(body.lighter_url, 'https://api.rh.lighter.xyz/api/v1/trades?account_index=56922&market_type=perp&sort_by=timestamp&sort_dir=desc&limit=100')
  const first = body.trades[0]
  // We were the bid and the ask was the resting order, so we bought as taker.
  assert.deepEqual(
    { symbol: first.symbol, side: first.side, role: first.role, size: first.size, price: first.price, usd: first.usd, block: first.lighter_block_height },
    { symbol: 'USAR', side: 'buy', role: 'taker', size: 1.305, price: 7.662, usd: 9.99891, block: 84904235 },
  )
  assert.equal(body.trades[1].side, 'sell')
  assert.match(first.lighter_tx_hash, /^[0-9a-f]{80}$/)
  assert.deepEqual([...new Set(body.trades.map((t) => t.symbol))], ['USAR', 'CRCL', 'SMCI'])
})

test('trades body drops rows of other accounts and flags a full page', () => {
  const raw = load('lighter-trades-56922-2026-12-09.json').trades
  assert.equal(tradesBody(1, raw, 100, new Date()).count, 0)
  assert.equal(tradesBody(56922, raw, 9, new Date()).more, true)
})
