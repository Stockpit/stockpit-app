// Run: npm test. /stats adds the test account's own trades to Lighter's partnerStats, which never counts them.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toFills } from '../src/data/lighter-trading.ts'
import { throughStockpit } from '../src/lib/through-stockpit.ts'

const fx = JSON.parse(readFileSync(new URL('./fixtures/lighter-trades-56922-2026-12-03.json', import.meta.url), 'utf8'))
const fills = toFills(fx.trades, 56922, 0)

test("the test account's real SMCI open and close count as two trades and one account", () => {
  const t = throughStockpit({ volumeUsd: 0, trades: 0, clients: 0 }, fills, false)
  assert.equal(t.trades, 2)
  assert.equal(t.accounts, 1)
  // 0.39 at 25.625, then 0.002 at 25.373 and 0.388 at 25.426.
  assert.ok(Math.abs(t.volumeUsd - (0.39 * 25.625 + 0.002 * 25.373 + 0.388 * 25.426)) < 1e-9)
})

test('other accounts from partnerStats add on top', () => {
  const t = throughStockpit({ volumeUsd: 100, trades: 3, clients: 2 }, fills, true)
  assert.equal(t.trades, 5)
  assert.equal(t.accounts, 3)
  assert.equal(t.atLeast, true)
})

test('no test trades: the partner numbers alone, no extra account', () => {
  const t = throughStockpit({ volumeUsd: 0, trades: 0, clients: 0 }, [], false)
  assert.deepEqual([t.volumeUsd, t.trades, t.accounts], [0, 0, 0])
})
