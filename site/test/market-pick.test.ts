// Run: npm test. Real Lighter RH board, read 3 Dec 2026 (fixtures/lighter-rh-board-2026-12-03.json).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toStockMarkets } from '../src/data/lighter-markets.ts'
import { DEFAULT_RULE } from '../src/lib/agent-rule.ts'
import { DEFAULT_LIMITS } from '../src/lib/agent-store.ts'
import { marketPicks, previewText } from '../src/lib/market-pick.ts'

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

// The sentence beside the setup steps. It named the best of all stock perps while only NVDA was picked (15 Dec 2026).
const idOf = (symbol: string) => board.find((m) => m.symbol === symbol)!.id
const say = (symbols: string[], rule = DEFAULT_RULE, markets = board) => previewText(rule, DEFAULT_LIMITS, markets, symbols.map(idOf))
/** The real board with one market's funding rate changed for the case. */
const withRate = (symbol: string, fundingAprPct: number | null, from = board) => from.map((m) => (m.symbol === symbol ? { ...m, fundingAprPct } : m))

test('the preview names only the picked market, on every market of the board', () => {
  const symbols = board.map((m) => m.symbol)
  for (const symbol of symbols) {
    const words = say([symbol]).split(/[^A-Za-z0-9]+/)
    assert.deepEqual(
      symbols.filter((s) => words.includes(s)),
      [symbol],
      say([symbol]),
    )
  }
})

test('the preview says open or wait the way the agent decides (rates changed for this case)', () => {
  assert.equal(say(['NVDA'], DEFAULT_RULE, withRate('NVDA', 28.9)), 'Right now your rule would short NVDA, $10 at 10x: shorts collect 28.9% a year.')
  assert.equal(say(['NVDA'], DEFAULT_RULE, withRate('NVDA', 3.5)), 'Right now your rule would wait. On NVDA, shorts collect 3.5% a year; it opens at 15%.')
  assert.equal(say(['NVDA'], { ...DEFAULT_RULE, only: 'long' }, withRate('NVDA', 3.5)), 'Right now your rule would wait. On NVDA, longs pay 3.5% a year; it opens at 15%.')
  assert.equal(say(['NVDA'], DEFAULT_RULE, withRate('NVDA', null)), 'Lighter gave no funding rate for NVDA yet.')
})

test('a picked market Lighter rules out is passed over, and named with the reason when nothing else is picked', () => {
  const high = withRate('SHEIN', 200, withRate('NVDA', 3.5))
  assert.equal(say(['SHEIN'], DEFAULT_RULE, high), 'Right now your rule would skip SHEIN: allows up to 5x, your rule uses 10x.')
  assert.equal(say(['SHEIN', 'NVDA'], DEFAULT_RULE, high), 'Right now your rule would wait. On NVDA, shorts collect 3.5% a year; it opens at 15%.')
  // 60x is over every market's cap on this board.
  assert.equal(say(['SHEIN', 'NVDA'], { ...DEFAULT_RULE, leverage: 60 }, high), 'Right now your rule would skip all 2 of your markets. SHEIN: allows up to 5x, your rule uses 60x.')
})

test('nothing picked and nothing read yet each say so', () => {
  assert.equal(say([]), 'Pick a market to see what your rule would do there.')
  assert.equal(previewText(DEFAULT_RULE, DEFAULT_LIMITS, [], [idOf('NVDA')]), 'Reading Lighter…')
})
