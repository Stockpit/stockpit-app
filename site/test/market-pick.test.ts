// Run: npm test. Real Lighter RH board, read 3 Dec 2026 (fixtures/lighter-rh-board-2026-12-03.json).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toStockMarkets } from '../src/data/lighter-markets.ts'
import { DEFAULT_RULE } from '../src/lib/agent-rule.ts'
import { DEFAULT_LIMITS } from '../src/lib/agent-store.ts'
import { marketPicks } from '../src/lib/market-pick.ts'

const fx = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-board-2026-12-03.json', import.meta.url), 'utf8'))
const board = toStockMarkets(fx.order_book_details, fx.funding_rates)
const picks = marketPicks(DEFAULT_RULE, DEFAULT_LIMITS, board)
const pick = (symbol: string) => picks.find((p) => p.symbol === symbol)

test('the board carries each market as the agent sees it, with Lighter leverage cap', () => {
  assert.equal(board.find((m) => m.symbol === 'SHEIN')?.spec.maxLeverage, 5)
  assert.equal(board.find((m) => m.symbol === 'NVDA')?.spec.minQuote, 10)
})

test('a market capped under the rule leverage is marked skipped, with the reason the agent gives', () => {
  assert.equal(pick('SHEIN')?.skip, 'allows up to 5x, your rule uses 10x')
  assert.equal(pick('NVDA')?.skip, null)
})

test('cards come best pay first, like the agent ranks them', () => {
  const pays = picks.filter((p) => p.carryPct !== null).map((p) => p.carryPct as number)
  assert.deepEqual(
    pays,
    [...pays].sort((a, b) => b - a),
  )
})

test('at 5x the same market is no longer skipped', () => {
  const at5 = marketPicks({ ...DEFAULT_RULE, leverage: 5 }, DEFAULT_LIMITS, board)
  assert.equal(at5.find((p) => p.symbol === 'SHEIN')?.skip, null)
})
