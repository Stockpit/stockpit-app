// Plain words to a rule, English and Indonesian. The first sentence is the example from PLAN.md section 2.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_RULE, type CarryRule } from '../src/lib/agent-rule.ts'
import { ruleFromWords } from '../src/lib/rule-from-words.ts'

const markets = [
  { id: 15, symbol: 'NVDA' },
  { id: 16, symbol: 'TSLA' },
  { id: 1, symbol: 'SPY' },
]
const current: CarryRule = DEFAULT_RULE

test('PLAN example, Indonesian', () => {
  const r = ruleFromWords('short NVDA kalau carry di atas 15%/tahun, maksimal $500, stop kalau rugi 5%', markets, current)
  assert.deepEqual(r.rule, { ...current, only: 'short', enterAprPct: 15, sizeUsd: 500, stopLossPct: 5 })
  assert.match(r.marketNote ?? '', /naming NVDA does not limit it\. To trade only NVDA, lock only NVDA in the Markets step/)
  assert.deepEqual(r.heard, ['Short only', 'Open at 15% a year', 'Size $500', 'Stop at a loss of 5%'])
  assert.deepEqual(r.assumed, ['Close under 0% a year', 'Leverage 10x'])
})

test('English, every field, negative funding for a long', () => {
  const r = ruleFromWords('Long TSLA when funding is below -20% a year, $50 at 5x, close under 2%, stop loss 8%', markets, current)
  assert.deepEqual(r.rule, { only: 'long', enterAprPct: 20, exitAprPct: 2, sizeUsd: 50, leverage: 5, stopLossPct: 8 })
  assert.deepEqual(r.assumed, [])
})

test('Indonesian words for size and leverage, decimal comma, no side', () => {
  const r = ruleFromWords('buka SPY kalau funding 15,5% setahun, leverage 3, ukuran 100 dolar, tutup kalau di bawah 1%', markets, current)
  assert.equal(r.rule.enterAprPct, 15.5)
  assert.equal(r.rule.leverage, 3)
  assert.equal(r.rule.sizeUsd, 100)
  assert.equal(r.rule.exitAprPct, 1)
  assert.equal(r.rule.only, undefined, 'no side named: either side')
  assert.ok(r.assumed.includes('Either side'))
})

test('thousands, and a market outside the key gives no market note', () => {
  const r = ruleFromWords('AAPL at $1,000 and 2x', markets, current)
  assert.equal(r.rule.sizeUsd, 1000)
  assert.equal(r.rule.leverage, 2)
  assert.equal(r.marketNote, null, 'AAPL is not one of the key markets')
  assert.ok(!('market' in r.rule), 'markets come from the key, never the rule')
})

test('"long" and "short" together name no side', () => {
  const r = ruleFromWords('long or short NVDA at 12%', markets, { ...current, only: 'short' })
  assert.equal(r.rule.only, 'short', 'keeps the current side')
  assert.ok(r.assumed.includes('short only'))
})

test('words that say nothing change nothing', () => {
  const r = ruleFromWords('hello', markets, current)
  assert.deepEqual(r.rule, current)
  assert.deepEqual(r.heard, [])
  assert.equal(r.marketNote, null)
})
