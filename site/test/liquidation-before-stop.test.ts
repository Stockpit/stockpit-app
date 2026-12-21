// The engine refuses an open that Lighter would liquidate before its stop (owner, 15 Dec 2026). NVDA and CRCL are real
// Lighter reads (1 and 15 Dec 2026); balances and funding are set by each test, as the names say.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toMarketSpec } from '../src/data/lighter-markets.ts'
import { accountView, toTradingAccount } from '../src/data/lighter-trading.ts'
import { DEFAULT_RULE, missingAtStop, ownOrder, propose, proposeAcross, type AccountView, type MarketSpec, type OrderPlan, type Proposal } from '../src/lib/agent-rule.ts'
import { liquidationAfter, stopPriceFor } from '../src/lib/order-ticket.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'))
const nvdaRead = read('lighter-rh-nvda-trading-2026-12-01.json')
const crclRead = read('lighter-account-56922-crcl-2026-12-15.json')
// That NVDA read was saved without its maintenance margin; Lighter gave 300, so 3%, on 21 Dec 2026.
const nvda = toMarketSpec({ ...nvdaRead.details, maintenance_margin_fraction: 300 }, nvdaRead.fundings)
const crcl: MarketSpec = { ...toMarketSpec(crclRead.details, []), minBase: nvda.minBase, minQuote: nvda.minQuote, fundingAprPct: 20 }
const limits = { maxPositionUsd: 1000, dailyLossPct: 50 }
const none = new Map()
const paying = (m: MarketSpec, apr: number) => ({ ...m, fundingAprPct: apr })
const withBalance = (worth: number, needed = 0): AccountView => ({ equity: worth, available: worth - needed, dayStartEquity: worth, cross: { worth, needed } })

test('real reads: Lighter keeps 3% behind an NVDA position and 6% behind a CRCL one', () => {
  assert.equal(nvda.maintenance, 0.03)
  assert.equal(crcl.maintenance, 0.06)
})

test('the default rule on CRCL with only its margin: refused, with the dollars that are missing', () => {
  const p = propose(DEFAULT_RULE, limits, crcl, null, withBalance(1.05))
  assert.equal(p.kind, 'blocked')
  assert.match(p.reason, /^Lighter would liquidate this short before your 5\.0% stop, so it is not opened\. Add at least \$0\.0\d, or use a smaller size or a closer stop\.$/)
  assert.ok(!('side' in p) && p.needsUsd && p.liquidatesFirst)
  assert.equal(propose(DEFAULT_RULE, limits, crcl, null, withBalance(1.05 + p.needsUsd)).kind, 'open', 'adding what it asks for is enough')
  assert.equal(propose(DEFAULT_RULE, limits, crcl, null, withBalance(1.05 + p.needsUsd - 0.01)).kind, 'blocked', 'a cent less is not')
})

test('a closer stop or a smaller share of the balance passes; what other positions need counts against it', () => {
  assert.equal(propose({ ...DEFAULT_RULE, stopLossPct: 3 }, limits, crcl, null, withBalance(1.05)).kind, 'open')
  assert.equal(propose({ ...DEFAULT_RULE, stopLossPct: 15 }, limits, crcl, null, withBalance(2)).kind, 'blocked')
  assert.equal(propose({ ...DEFAULT_RULE, stopLossPct: 15 }, limits, crcl, null, withBalance(5)).kind, 'open')
  assert.equal(propose({ ...DEFAULT_RULE, stopLossPct: 15 }, limits, crcl, null, withBalance(5, 3)).kind, 'blocked', '$3 stands behind other positions')
})

test('the check agrees with the liquidation price on the ticket, long and short', () => {
  let refused = 0
  for (const side of ['long', 'short'] as const)
    for (const stopLossPct of [1, 2, 5, 10, 20, 50])
      for (const balance of [1.05, 1.2, 2, 4, 9]) {
        const p = ownOrder(side, { sizeUsd: 10, leverage: 10, stopLossPct }, limits, crcl, [crcl], none, withBalance(balance))
        if (!('side' in p)) {
          refused++
          continue
        }
        const mark = p.notionalUsd / p.base
        const liquidation = liquidationAfter(p, crcl, { cross: { worth: balance, needed: 0 } })
        const stop = stopPriceFor(side, mark, stopLossPct)
        assert.ok(liquidation === 'none' || (liquidation !== null && (side === 'long' ? liquidation < stop : liquidation > stop)), `${side} ${stopLossPct}% on $${balance}`)
      }
  assert.ok(refused > 0 && refused < 60)
})

test('missing at the stop is exactly zero where the liquidation price is the stop price', () => {
  for (const side of ['long', 'short'] as const) {
    const order = { side, base: 0.1, notionalUsd: 10 } as OrderPlan
    const worth = missingAtStop(side, 10, 5, 0.06, { worth: 0, needed: 0 })
    const price = liquidationAfter(order, { maintenance: 0.06 }, { cross: { worth, needed: 0 } })
    assert.ok(typeof price === 'number' && Math.abs(price - stopPriceFor(side, 100, 5)) < 1e-9, side)
  }
})

test('without the numbers nothing opens, and a real account read carries them', () => {
  const p = propose(DEFAULT_RULE, limits, crcl, null, { ...withBalance(50), cross: null })
  assert.equal(p.kind, 'blocked')
  assert.match(p.reason, /did not give the numbers for the liquidation price/)
  assert.equal(propose(DEFAULT_RULE, limits, { ...crcl, maintenance: null }, null, withBalance(50)).kind, 'blocked')
  const live = toTradingAccount(crclRead.account)
  assert.ok(live.cross && live.cross.worth > 0)
  assert.deepEqual(accountView(live, 1).cross, live.cross)
})

test('the best paying market would be liquidated first: the next one that fits is used, and the order says why', () => {
  // CRCL pays more but needs 6% behind it; NVDA needs 3%, so $1.05 is enough there.
  const specs = [paying(nvda, 20), paying(crcl, 40)]
  const p = proposeAcross(DEFAULT_RULE, limits, specs, none, withBalance(1.05))
  assert.ok('side' in p, p.reason)
  assert.equal(p.symbol, 'NVDA')
  assert.match(p.reason, /Skipped CRCL \(Lighter would liquidate it before your stop\)\.$/)
})

test('no market fits: the best paying one says what is missing', () => {
  const p: Proposal = proposeAcross({ ...DEFAULT_RULE, stopLossPct: 30 }, limits, [paying(nvda, 20), paying(crcl, 40)], none, withBalance(1.05))
  assert.equal(p.kind, 'blocked')
  assert.match(p.reason, /^CRCL: Lighter would liquidate this short before your 30\.0% stop/)
  assert.ok(!('side' in p) && p.market === crcl.id && (p.needsUsd ?? 0) > 1)
})

test('an open position still closes at its stop, whatever the balance', () => {
  const held = { base: -0.0631, entry: nvda.mark, unrealizedPnl: -0.6, liquidationPrice: 160 }
  assert.equal(propose(DEFAULT_RULE, limits, nvda, held, { ...withBalance(1), cross: null }).kind, 'close')
})
