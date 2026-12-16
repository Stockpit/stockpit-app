// The markets table with Hyperliquid beside Lighter, on replies saved from both venues on 16 Dec 2026.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toHyperliquidMarkets } from '../src/data/hyperliquid-funding.ts'
import { toStockMarkets } from '../src/data/lighter-markets.ts'
import { sortBoard, toBoardRows } from '../src/lib/board-rows.ts'

const fx = JSON.parse(readFileSync(new URL('./fixtures/lighter-hyperliquid-2026-12-16.json', import.meta.url), 'utf8'))
const markets = toStockMarkets(fx.orderBookDetails, fx.fundingRates)
const hyperliquid = toHyperliquidMarkets(fx.hyperliquid)
const rows = toBoardRows(markets, hyperliquid)
const missing = ['SLV', 'SPY']

test('every Lighter stock keeps its row; the ones not on Hyperliquid have no rate', () => {
  assert.equal(rows.length, markets.length)
  assert.deepEqual(rows.filter((r) => r.hyperliquidAprPct === null).map((r) => r.symbol).sort(), missing)
  assert.equal(rows.find((r) => r.symbol === 'SKHYNIXUSD')!.hyperliquidAprPct, hyperliquid.get('xyz:SKHX')!.fundingAprPct)
})

test('rows without a rate stay last whichever way the column is sorted', () => {
  for (const down of [true, false]) {
    const sorted = sortBoard(rows, 'hyperliquidAprPct', down)
    assert.deepEqual(sorted.slice(-2).map((r) => r.symbol).sort(), missing)
    const rates = sorted.slice(0, -2).map((r) => r.hyperliquidAprPct!)
    assert.deepEqual(rates, [...rates].sort((a, b) => (down ? b - a : a - b)))
  }
  assert.equal(sortBoard(rows, 'symbol', false)[0].symbol, 'META')
})

test('before Hyperliquid answers the Lighter board is complete', () => {
  assert.ok(toBoardRows(markets, new Map()).every((r) => r.hyperliquidAprPct === null))
})
