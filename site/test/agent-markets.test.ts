// The multi-market brain (owner's decisions, 3 Dec 2026, PLAN 13 and 14): watch every market the key is locked to, open
// on the one that pays most, one position at a time, no switching, "Not now" for an hour, and "Your own order".
// Prices and funding rates are the real Lighter read of 1 Dec 2026 (all markets board + NVDA trading read). The board
// read has no tick sizes, so IREN, SOXL and ANT borrow NVDA's (size/price decimals, $10 minimum, 20x); that is the only
// changed field, and positions are made up where a case needs one, as the names say.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toMarketSpec } from '../src/data/lighter-markets.ts'
import { toTradingAccount } from '../src/data/lighter-trading.ts'
import {
  activeNotNow,
  DEFAULT_RULE,
  NOT_NOW_MS,
  ownOrder,
  proposeAcross,
  ruleProblemAcross,
  skippedMarkets,
  stillValid,
  type MarketSpec,
  type OrderPlan,
  type PositionView,
  type Proposal,
} from '../src/lib/agent-rule.ts'

const nvdaRead = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-nvda-trading-2026-12-01.json', import.meta.url), 'utf8'))
const board = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-2026-12-01.json', import.meta.url), 'utf8'))
const nvda = toMarketSpec(nvdaRead.details, nvdaRead.fundings)
const acct = toTradingAccount(nvdaRead.account)
const view = { equity: acct.equity, available: acct.available, dayStartEquity: acct.equity }
const limits = { maxPositionUsd: 100, dailyLossPct: 5 }
const rule = DEFAULT_RULE

const fromBoard = (id: number): MarketSpec => {
  const b = toMarketSpec(
    board.orderBookDetails.order_book_details.find((d: { market_id: number }) => d.market_id === id),
    board.fundingRates.funding_rates,
  )
  return { ...nvda, id: b.id, symbol: b.symbol, mark: b.mark, fundingAprPct: b.fundingAprPct }
}
const iren = fromBoard(49)
const soxl = fromBoard(35)
const ant = fromBoard(4108)
const specs = [nvda, iren, soxl, ant]
const none = new Map<number, PositionView>()
const short = (m: MarketSpec, pnl: number): PositionView => ({ base: -Math.ceil((10 / m.mark) * 1e4) / 1e4, entry: m.mark, unrealizedPnl: pnl, liquidationPrice: m.mark * 1.2 })
const asPlan = (p: Proposal) => {
  assert.ok('side' in p, `expected an order, got ${p.kind}: ${p.reason}`)
  return p as OrderPlan
}

test('real board read: IREN shorts collect most, SOXL shorts and ANT longs next, NVDA under the open level', () => {
  assert.equal(iren.symbol, 'IREN')
  assert.ok(Math.abs((iren.fundingAprPct ?? 0) - 27.16) < 0.01)
  assert.ok((soxl.fundingAprPct ?? 0) > 15 && (ant.fundingAprPct ?? 0) < -15)
  assert.ok(Math.abs(nvda.fundingAprPct ?? 0) < 15)
})

test('no position: open on the market that pays most (IREN short)', () => {
  const p = asPlan(proposeAcross(rule, limits, specs, none, view))
  assert.equal(p.kind, 'open')
  assert.equal(p.market, 49)
  assert.equal(p.side, 'short')
  assert.ok(p.notionalUsd >= 10)
})

test('a shorts-only rule skips ANT, a longs-only rule picks it', () => {
  assert.equal(asPlan(proposeAcross({ ...rule, only: 'short' }, limits, specs, none, view)).market, 49)
  const p = asPlan(proposeAcross({ ...rule, only: 'long' }, limits, specs, none, view))
  assert.equal(p.market, 4108)
  assert.equal(p.side, 'long')
})

test('Not now on IREN: the next best market is proposed, IREN is not', () => {
  const p = asPlan(proposeAcross(rule, limits, specs, none, view, [{ market: 49, side: 'short', at: 0 }]))
  assert.notEqual(p.market, 49)
  assert.ok([35, 4108].includes(p.market))
})

test('everything past the open level on Not now: hold, name the closest market and say why', () => {
  const all = [
    { market: 49, side: 'short' as const, at: 0 },
    { market: 35, side: 'short' as const, at: 0 },
    { market: 4108, side: 'long' as const, at: 0 },
  ]
  const p = proposeAcross(rule, limits, specs, none, view, all)
  assert.equal(p.kind, 'hold')
  assert.equal(p.market, 15)
  assert.match(p.reason, /^No market pays past your 15\.0% open level\. Closest: NVDA, where shorts collect 3\.5% a year\. 3 markets past it are on Not now\.$/)
})

test('open NVDA short (made up), small loss: hold it, do not switch to IREN', () => {
  const p = proposeAcross(rule, limits, specs, new Map([[15, short(nvda, -0.01)]]), view)
  assert.equal(p.kind, 'hold')
  assert.equal(p.market, 15)
  assert.match(p.reason, /IREN pays shorts 27\.2% a year, but it is one position at a time, so the agent keeps NVDA until your close rule\./)
})

test('open IREN short (made up) down 6%: close IREN, reduce-only', () => {
  const p = asPlan(proposeAcross(rule, limits, specs, new Map([[49, short(iren, -0.61)]]), view))
  assert.equal(p.kind, 'close')
  assert.equal(p.market, 49)
  assert.equal(p.reduceOnly, true)
})

test('two open positions (made up, e.g. opened by hand): both watched, the note says so', () => {
  const p = proposeAcross(rule, limits, specs, new Map([[49, short(iren, 0)], [35, short(soxl, 0)]]), view)
  assert.equal(p.kind, 'hold')
  assert.match(p.reason, /1 more open position in your markets is watched the same way\./)
})

test('Not now ends after an hour, or once the pay dips under the open level', () => {
  const now = 10 * NOT_NOW_MS
  const list = [
    { market: 49, side: 'short' as const, at: now - 1000 },
    { market: 35, side: 'short' as const, at: now - NOT_NOW_MS },
    { market: 4108, side: 'long' as const, at: now - 1000 },
    { market: 999, side: 'long' as const, at: now - 1000 },
  ]
  const antDipped = { ...ant, fundingAprPct: -10 }
  const kept = activeNotNow(list, rule, [nvda, iren, soxl, antDipped], now)
  assert.deepEqual(
    kept.map((n) => n.market),
    [49, 999],
    'IREN still pays, SOXL hit the hour, ANT longs now collect only 10%, #999 has no fresh read so it stays',
  )
})

test('your own order: refused outside the key, with a position open, or past the hard limits', () => {
  const tsla = { ...nvda, id: 16, symbol: 'TSLA' }
  assert.match(ownOrder('long', rule, limits, tsla, specs, none, view).reason ?? '', /TSLA is not one of the markets your agent key is locked to/)
  const withPos = ownOrder('long', rule, limits, nvda, specs, new Map([[49, short(iren, 0)]]), view)
  assert.equal(withPos.kind, 'blocked')
  assert.match('reason' in withPos ? withPos.reason : '', /close the IREN position first/)
  assert.match(ownOrder('long', { ...rule, leverage: 25 }, limits, nvda, specs, none, view).reason ?? '', /between 1x and 20x/)
  assert.match(ownOrder('long', { ...rule, sizeUsd: 500 }, limits, nvda, specs, none, view).reason ?? '', /largest position limit of \$100/)
})

test('your own order: a $10 NVDA long at 10x on the real read, even though the rule would wait', () => {
  const p = asPlan(ownOrder('long', rule, limits, nvda, specs, none, view))
  assert.equal(p.kind, 'open')
  assert.equal(p.market, 15)
  assert.equal(p.side, 'long')
  assert.equal(p.isAsk, false)
  assert.match(p.reason, /^Your own order\. On NVDA longs pay 3\.5% a year\./)
})

test('second check before signing also needs the same market', () => {
  const approved = asPlan(proposeAcross(rule, limits, specs, none, view))
  assert.equal(stillValid(approved, proposeAcross(rule, limits, specs, none, view)), true)
  const moved = proposeAcross(rule, limits, [nvda, { ...iren, fundingAprPct: 5 }, soxl, ant], none, view)
  assert.equal(stillValid(approved, moved), false, 'IREN pay fell, best is now another market')
})

test('regression: the second read must use the same Not now list, or an approved SOXL/ANT order is refused', () => {
  const passed = [{ market: 49, side: 'short' as const, at: 0 }]
  const approved = asPlan(proposeAcross(rule, limits, specs, none, view, passed))
  assert.equal(stillValid(approved, proposeAcross(rule, limits, specs, none, view, passed)), true, 'same list: sent')
  assert.equal(stillValid(approved, proposeAcross(rule, limits, specs, none, view)), false, 'list dropped: IREN comes back and nothing is sent')
})

// Real 3 Dec cases on /app: SKHYNIXUSD (best pay) allows only 5x and the rule asks 10x; ANT needs more than $10 of size.
// Owner's decision, 3 Dec 2026: skip such a market, take the next best, and say which were skipped and why.
const capped = { ...iren, maxLeverage: 5 } // changed: IREN given SKHYNIXUSD's 5x cap
const bigMin = { ...soxl, minBase: 1 } // changed: SOXL given a smallest size $10 cannot buy, like ANT

test('a leverage cap skips the best market: the next best opens, and the reason names the skip', () => {
  const p = asPlan(proposeAcross(rule, limits, [nvda, capped, soxl, ant], none, view))
  assert.equal(p.kind, 'open')
  assert.ok([35, 4108].includes(p.market), 'SOXL or ANT, the next best')
  assert.match(p.reason, /Skipped IREN \(allows up to 5x, your rule uses 10x\)\.$/)
})

test('a smallest size $10 cannot buy skips that market too: ANT longs open, both skips named', () => {
  const p = asPlan(proposeAcross({ ...rule, only: undefined }, limits, [nvda, capped, bigMin, ant], none, view))
  assert.equal(p.market, 4108)
  assert.equal(p.side, 'long')
  assert.match(p.reason, /Skipped IREN \(allows up to 5x, your rule uses 10x\), SOXL \(\$10 buys 0\.\d+, under its smallest size of 1\)\.$/)
})

test('every market past the open level skipped: hold, list them, no order', () => {
  const p = proposeAcross({ ...rule, only: 'short' }, limits, [nvda, capped, bigMin], none, view)
  assert.equal(p.kind, 'hold')
  assert.match(p.reason, /Skipped by Lighter's limits: IREN \(allows up to 5x, your rule uses 10x\), SOXL \(\$10 buys 0\.\d+, under its smallest size of 1\)\.$/)
})

test('hand-over refuses a rule only when no locked market can take it', () => {
  assert.equal(ruleProblemAcross(rule, [nvda, capped], limits), null, 'NVDA still fits, IREN is skipped')
  assert.deepEqual(skippedMarkets(rule, [nvda, capped], limits), [{ id: 49, symbol: 'IREN', why: 'allows up to 5x, your rule uses 10x' }])
  assert.match(ruleProblemAcross(rule, [capped], limits) ?? '', /^No market your key is locked to can take this order: IREN allows up to 5x/)
  assert.match(ruleProblemAcross({ ...rule, exitAprPct: 20 }, [nvda], limits) ?? '', /under the open level/, 'rule-wide problems still refuse')
  assert.match(ruleProblemAcross({ ...rule, sizeUsd: 500 }, [nvda], limits) ?? '', /largest position limit of \$100/)
})
