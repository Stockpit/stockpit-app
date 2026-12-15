// Fills from Lighter put back together as the orders a person would count, for the app's log, orders tab and chart marks.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toFills, type Fill } from '@/data/lighter-trading'
import { filledOrders, isSell } from '@/lib/filled-orders'

const fx = JSON.parse(readFileSync(new URL('./fixtures/lighter-trades-56922-2026-12-03.json', import.meta.url), 'utf8'))
const f = (at: number, base: number, price: number, market = 1): Fill => ({ at, market, base, price })

test('the real SMCI short of 3 Dec is one open and one close, and the close made what Lighter paid out', () => {
  const orders = filledOrders(toFills(fx.trades, 56922, 0))
  assert.deepEqual(
    orders.map((o) => [o.action, o.side, Number(o.size.toFixed(3))]),
    [
      ['open', 'short', 0.39],
      ['close', 'short', 0.39],
    ],
  )
  assert.equal(orders[0].pnl, null)
  assert.equal(orders[1].pnl?.toFixed(6), '0.077716')
})

test('adding to a position moves its entry, and a smaller fill closes part of it', () => {
  const orders = filledOrders([f(1, 1, 10), f(2, 1, 20), f(3, -1, 18)])
  assert.deepEqual(orders.map((o) => o.action), ['open', 'open', 'close'])
  assert.equal(orders[2].pnl, 3, 'entry is 15 on average')
})

test('a fill bigger than the position closes it and opens the other side', () => {
  const orders = filledOrders([f(1, 1, 10), f(2, -3, 12), f(3, 2, 11)])
  assert.deepEqual(
    orders.map((o) => [o.at, o.action, o.side, o.size, o.pnl]),
    [
      [1, 'open', 'long', 1, null],
      [2, 'close', 'long', 1, 2],
      [2, 'open', 'short', 2, null],
      [3, 'close', 'short', 2, 2],
    ],
  )
})

test('markets keep their own positions, and the price of an order in pieces is the average', () => {
  const orders = filledOrders([f(1, -1, 10, 1), f(1, -1, 50, 2), f(1, -3, 14, 1)])
  assert.equal(orders.length, 2)
  assert.equal(orders[0].price, 13)
  assert.equal(orders[0].size, 4)
})

test('opening a short and closing a long sell; the other two buy', () => {
  assert.equal(isSell({ action: 'open', side: 'short' }), true)
  assert.equal(isSell({ action: 'close', side: 'long' }), true)
  assert.equal(isSell({ action: 'open', side: 'long' }), false)
  assert.equal(isSell({ action: 'close', side: 'short' }), false)
})
