// Which markets a key may not lose: the ones where something is still open. The market change in setup asks this first.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TradingAccount } from '@/data/lighter-trading'
import { busyMarkets } from '@/lib/agent-run'

const account = (positions: [number, { base: number; openOrders: number }][]) => ({ positions: new Map(positions) }) as unknown as TradingAccount

test('a position, long or short, and an order still waiting are both something open', () => {
  const a = account([
    [1, { base: 0.5, openOrders: 0 }],
    [2, { base: -0.22, openOrders: 0 }],
    [3, { base: 0, openOrders: 1 }],
    [4, { base: 0, openOrders: 0 }],
  ])
  assert.deepEqual(busyMarkets(a, [1, 2, 3, 4, 5]), [1, 2, 3])
})

test('only the markets asked about count, so a position in a market that stays never blocks the change', () => {
  assert.deepEqual(busyMarkets(account([[1, { base: 1, openOrders: 0 }]]), [2, 3]), [])
})
