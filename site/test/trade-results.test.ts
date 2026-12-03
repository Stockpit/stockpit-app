// Run: npm test. Real fills from Lighter (fixtures/lighter-trades-56922-2026-12-03.json): a short of 0.39 SMCI opened at
// $25.625 and closed in two fills. Lighter's account moved 2.000000 -> 2.077755, of which 0.000039 was funding, so the
// trade itself made 0.077716.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toFills, tradeResults, type Fill } from '../src/data/lighter-trading.ts'

const fx = JSON.parse(readFileSync(new URL('./fixtures/lighter-trades-56922-2026-12-03.json', import.meta.url), 'utf8'))
const fills = toFills(fx.trades, 56922, 0)

test('our side of each fill: the open sold, the close bought', () => {
  assert.deepEqual(
    fills.map((f) => f.base),
    [-0.39, 0.002, 0.388],
  )
})

test('two fills at one moment are one trade, and the profit matches what Lighter paid out', () => {
  const r = tradeResults(fills)
  assert.equal(r.trades, 2)
  assert.equal(Math.round(r.realizedPnl * 1e6) / 1e6, 0.077716)
})

test('fills before the key was made are left out', () => {
  assert.equal(toFills(fx.trades, 56922, 1796300369693).length, 2)
})

test('a fill bigger than the position flips it at that price', () => {
  const f = (at: number, base: number, price: number): Fill => ({ at, market: 1, base, price })
  const r = tradeResults([f(1, 1, 10), f(2, -3, 12), f(3, 2, 11)])
  // +1 at 10, sell 3 at 12: +2 realized, short 2 from 12; buy 2 at 11: +2 realized.
  assert.equal(r.realizedPnl, 4)
  assert.equal(r.trades, 3)
})
