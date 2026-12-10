// node --test test/*.test.ts
// The market scan on the real Lighter RH read saved on 1 Dec 2026. Where a case needs a funding rate the read did not
// have, the test changes only that field and says so.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toStockMarkets, type StockMarket } from '../src/data/lighter-markets.ts'
import { DEFAULT_RULE, entrySide } from '../src/lib/agent-rule.ts'
import { scanMarkets, towardOpen } from '../src/lib/market-scan.ts'

const fx = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-2026-12-01.json', import.meta.url), 'utf8'))
const markets = toStockMarkets(fx.orderBookDetails.order_book_details, fx.fundingRates.funding_rates)

test('every stock market gets a row, best pay first, no-data rows last', () => {
  const s = scanMarkets(DEFAULT_RULE, markets)
  assert.equal(s.rows.length, markets.length)
  const withData = s.rows.filter((r) => r.carryPct !== null)
  for (let i = 1; i < withData.length; i++) assert.ok(withData[i - 1].carryPct! >= withData[i].carryPct!)
  assert.equal(s.noData, s.rows.length - withData.length)
  assert.deepEqual(s.rows.slice(withData.length).map((r) => r.carryPct), Array(s.noData).fill(null))
  assert.equal(s.best, withData[0] ?? null)
})

test('opens exactly where the agent would (entrySide), on every market', () => {
  for (const only of [undefined, 'short', 'long'] as const) {
    const rule = { ...DEFAULT_RULE, ...(only ? { only } : {}) }
    const s = scanMarkets(rule, markets)
    for (const r of s.rows) {
      const m = markets.find((x) => x.id === r.id)!
      const agent = m.fundingAprPct === null ? null : entrySide(rule, m.fundingAprPct)
      assert.equal(r.opens, agent !== null, `${r.symbol} only=${only}`)
      if (agent) assert.equal(r.side, agent, r.symbol)
    }
    assert.deepEqual(s.opening, s.rows.filter((r) => r.opens))
  }
})

test('side and distance: positive funding pays shorts, negative pays longs (rates changed for this case)', () => {
  const at = (fundingAprPct: number | null): StockMarket => ({ ...markets[0], fundingAprPct })
  const [paysShort] = scanMarkets(DEFAULT_RULE, [at(12)]).rows
  assert.deepEqual([paysShort.side, paysShort.carryPct, paysShort.toOpenPct, paysShort.opens], ['short', 12, 3, false])
  const [paysLong] = scanMarkets(DEFAULT_RULE, [at(-20)]).rows
  assert.deepEqual([paysLong.side, paysLong.carryPct, paysLong.toOpenPct, paysLong.opens], ['long', 20, 0, true])
  // A short-only rule on a market that pays longs: the short would pay, so it is far from opening.
  const [shortOnly] = scanMarkets({ ...DEFAULT_RULE, only: 'short' }, [at(-20)]).rows
  assert.deepEqual([shortOnly.side, shortOnly.carryPct, shortOnly.toOpenPct, shortOnly.opens], ['short', -20, 35, false])
  const [none] = scanMarkets(DEFAULT_RULE, [at(null)]).rows
  assert.deepEqual([none.side, none.carryPct, none.toOpenPct, none.opens], [null, null, null, false])
})

test('markets without a funding rate keep the board order, after the rest (rates removed for this case)', () => {
  const board = markets.slice(0, 5).map((m, i) => ({ ...m, fundingAprPct: i % 2 ? null : m.fundingAprPct }))
  const rows = scanMarkets(DEFAULT_RULE, board).rows
  assert.deepEqual(
    rows.filter((r) => r.carryPct === null).map((r) => r.id),
    board.filter((m) => m.fundingAprPct === null).map((m) => m.id),
  )
  assert.ok(rows.slice(-2).every((r) => r.carryPct === null))
})

test('bar toward the open level stays between 0 and 1', () => {
  const s = scanMarkets(DEFAULT_RULE, markets)
  for (const r of s.rows) {
    const t = towardOpen(r, DEFAULT_RULE.enterAprPct)
    assert.ok(t >= 0 && t <= 1, r.symbol)
    if (r.opens) assert.equal(t, 1, r.symbol)
  }
})

test('the home "Top funding now" box: the highest pay on the board, either side, on the side Lighter pays', () => {
  const top = scanMarkets({ enterAprPct: 0 }, markets).best
  assert.ok(top && top.side && top.carryPct !== null)
  const highest = Math.max(...markets.filter((m) => m.fundingAprPct !== null).map((m) => Math.abs(m.fundingAprPct!)))
  assert.equal(top.carryPct, highest)
  const m = markets.find((x) => x.id === top.id)!
  assert.equal(top.side, m.fundingAprPct! >= 0 ? 'short' : 'long', 'positive funding pays shorts, negative pays longs')
})
