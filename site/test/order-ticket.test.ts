// The order ticket and the position card, on the real NVDA read of 1 Dec 2026. The open position is made up (the real
// account #56922 had none), as each name says.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toMarketSpec } from '../src/data/lighter-markets.ts'
import { toTradingAccount, type AccountPosition } from '../src/data/lighter-trading.ts'
import { closeOrder, DEFAULT_RULE, propose, type OrderPlan } from '../src/lib/agent-rule.ts'
import { liquidatesBeforeStop, liquidationAfter, ticketFacts } from '../src/lib/order-ticket.ts'
import { positionFacts } from '../src/lib/position-facts.ts'
import { ruleInDollars } from '../src/lib/rule-in-dollars.ts'

const real = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-nvda-trading-2026-12-01.json', import.meta.url), 'utf8'))
const spec = toMarketSpec(real.details, real.fundings)
const acct = toTradingAccount(real.account)
const view = { equity: acct.equity, available: acct.available, dayStartEquity: acct.equity }
const limits = { maxPositionUsd: 100, dailyLossPct: 5 }
const short = propose(DEFAULT_RULE, limits, { ...spec, fundingAprPct: 20 }, null, view) as OrderPlan

test('real account reads leverage only when Lighter gives a margin fraction', () => {
  const p = acct.positions.get(15)
  assert.equal(p?.realizedPnl, 0)
  assert.equal(p?.leverage, null, 'the 1 Dec fixture was saved without initial_margin_fraction')
  // The 3 Dec live read of #56922 gives "initial_margin_fraction": "10.00" and "realized_pnl": "0.000000".
  const live = toTradingAccount({ ...real.account, positions: [{ ...real.account.positions[0], initial_margin_fraction: '10.00', realized_pnl: '0.000000' }] })
  assert.equal(live.positions.get(15)?.leverage, 10)
})

test('ticket for a $10 NVDA short at 10x (funding changed to +20%): margin, stop above the price', () => {
  const t = ticketFacts(short, DEFAULT_RULE)
  assert.equal(t.marginUsd, 1.01, '0.0631 x $158.64 = $10.01, / 10, rounded up to the cent')
  assert.ok(Math.abs((t.stop?.price ?? 0) - 158.64 * 1.05) < 1e-9, 'a short stops when the price is 5% up')
  assert.equal(t.stop?.usd.toFixed(2), '-0.50')
})

test('a close frees margin and has no stop', () => {
  const t = ticketFacts(closeOrder(spec, -0.0631, 10, 'Closed by you.'), DEFAULT_RULE)
  assert.equal(t.marginUsd, null)
  assert.equal(t.stop, null)
})

const pos = (base: number, pnl: number): AccountPosition => ({ base, entry: 160, unrealizedPnl: pnl, liquidationPrice: 190, symbol: 'NVDA', openOrders: 0, leverage: 10, realizedPnl: 0, funding: null })

test('position card, short 0.0631 from $160 (made up), up $0.08 at the real $158.64', () => {
  const f = positionFacts(pos(-0.0631, 0.0858), spec, DEFAULT_RULE)
  assert.equal(f.side, 'short')
  assert.equal(f.size, 0.0631)
  assert.ok(Math.abs(f.pnlPct - (0.0858 / (0.0631 * 160)) * 100) < 1e-9)
  assert.equal(f.stopUsed, 0, 'not down, so none of the stop is used')
  assert.ok(Math.abs(f.stopPrice - 168) < 1e-9, '$160 + 5%')
  assert.ok(Math.abs((f.carryPct ?? 0) - 3.504) < 1e-9, 'shorts collect the real 3.5% a year')
  assert.equal(f.liquidationPrice, 190)
})

test('position card, long down 2.5% of a 5% stop (made up): half the stop used', () => {
  const f = positionFacts(pos(0.0631, -0.0631 * 160 * 0.025), spec, DEFAULT_RULE)
  assert.ok(Math.abs(f.stopUsed - 0.5) < 1e-9)
  assert.ok(Math.abs((f.carryPct ?? 0) + 3.504) < 1e-9, 'longs pay the real 3.5% a year')
  assert.equal(positionFacts({ ...pos(0.0631, 0), liquidationPrice: 0 }, spec, DEFAULT_RULE).liquidationPrice, null, 'Lighter gives 0 when there is none')
})

test('position card: the take profit price and how far along it is, or none', () => {
  const rule = { ...DEFAULT_RULE, takeProfitPct: 10 }
  const f = positionFacts(pos(-0.0631, 0.0631 * 160 * 0.04), spec, rule)
  assert.ok(f.profit && Math.abs(f.profit.price - 144) < 1e-9, '$160 - 10% for a short')
  assert.ok(Math.abs((f.profit?.used ?? 0) - 0.4) < 1e-9, 'up 4% of the 10%')
  assert.equal(positionFacts(pos(-0.0631, -0.5), spec, rule).profit?.used, 0, 'down: none of the way')
  assert.equal(positionFacts(pos(-0.0631, 0), spec, DEFAULT_RULE).profit, null, 'the default rule has none')
})

// The team's open CRCL short as Lighter showed it on 15 Dec 2026, with Lighter's own liquidation price.
const crcl = JSON.parse(readFileSync(new URL('./fixtures/lighter-account-56922-crcl-2026-12-15.json', import.meta.url), 'utf8'))
const crclSpec = toMarketSpec(crcl.details, [])
const crclAccount = toTradingAccount(crcl.account)
/** An order the size of that short at the price of the read: filling it gives the position Lighter judged. */
const openAt = (side: 'long' | 'short', base: number, mark: number): OrderPlan => ({ ...short, side, base, notionalUsd: base * mark })

test("liquidation price before the order: the same as Lighter's own for the real CRCL short", () => {
  assert.equal(crclSpec.maintenance, 0.06, 'Lighter lists 600 in 1e4 units')
  // Lighter's account read already counts this short, so its own share of the minimum is taken out first.
  const before = { cross: { worth: crclAccount.cross!.worth, needed: 0 } }
  const mark = Number(crcl.account.positions[0].position_value) / 0.22
  const price = liquidationAfter(openAt('short', 0.22, mark), crclSpec, before)
  assert.ok(typeof price === 'number' && Math.abs(price - Number(crcl.account.positions[0].liquidation_price)) < 1e-4, String(price))
})

test('position card on the real CRCL short: P&L on its margin, as perps apps show it, and funding since it opened', () => {
  const f = positionFacts(crclAccount.positions.get(24)!, crclSpec, DEFAULT_RULE)
  assert.equal(f.pnlUsd, 0.57266)
  assert.equal(f.margin?.usd.toFixed(2), '1.00', '$10.02 at 10x')
  assert.equal(f.margin?.pnlPct.toFixed(1), '57.1')
  assert.equal(f.pnlPct.toFixed(1), '5.7', 'from entry, the measure the stop uses')
  assert.equal(f.funding, 0.002388)
  assert.equal(positionFacts({ ...crclAccount.positions.get(24)!, leverage: null }, crclSpec, DEFAULT_RULE).margin, null)
})

test('liquidation: what other positions need comes off first, a covered long has none, missing numbers say so', () => {
  const at = (side: 'long' | 'short', cross: { worth: number; needed: number } | null) => liquidationAfter(openAt(side, 0.1, 100), { maintenance: 0.06 }, { cross })
  // $10 of position on $1: a short is out at (1 + 10) / (0.1 x 1.06), a long at (10 - 1) / (0.1 x 0.94).
  assert.ok(Math.abs((at('short', { worth: 1, needed: 0 }) as number) - 11 / 0.106) < 1e-9)
  assert.ok(Math.abs((at('long', { worth: 1, needed: 0 }) as number) - 9 / 0.094) < 1e-9)
  assert.deepEqual(at('short', { worth: 2, needed: 1 }), at('short', { worth: 1, needed: 0 }))
  assert.equal(at('long', { worth: 10, needed: 0 }), 'none')
  assert.equal(at('short', null), null)
  assert.equal(liquidationAfter(openAt('short', 0.1, 100), { maintenance: null }, { cross: { worth: 1, needed: 0 } }), null)
  // With only its margin on the account, a 10x order is liquidated under 4% away, before a 5% stop.
  assert.equal(liquidatesBeforeStop('short', 11 / 0.106, 105), true)
  assert.equal(liquidatesBeforeStop('long', 9 / 0.094, 95), true)
  assert.equal(liquidatesBeforeStop('short', 12 / 0.106, 105), false)
})

test('the rule in dollars: a 5% stop at 10x is half the margin', () => {
  assert.match(ruleInDollars(DEFAULT_RULE), /^\$10\.00 at 10x uses \$1\.00 of margin\. Your stop closes at a loss of about \$0\.50, 50% of that margin\. Our server/)
  assert.match(ruleInDollars({ ...DEFAULT_RULE, takeProfitPct: 10 }), /Your take profit closes at a gain of about \$1\.00\./)
  assert.match(ruleInDollars({ ...DEFAULT_RULE, stopLossPct: 15 }), /loss of about \$1\.50, more than that margin, so the rest comes from your free balance on Lighter\./)
})
