// The order ticket and the position card, on the real NVDA read of 1 Dec 2026. The open position is made up (the real
// account #56922 had none), as each name says.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toMarketSpec } from '../src/data/lighter-markets.ts'
import { toTradingAccount, type AccountPosition } from '../src/data/lighter-trading.ts'
import { closeOrder, DEFAULT_RULE, propose, type OrderPlan } from '../src/lib/agent-rule.ts'
import { ticketFacts } from '../src/lib/order-ticket.ts'
import { positionFacts } from '../src/lib/position-facts.ts'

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

test('ticket for a $10 NVDA short at 10x (funding changed to +20%): margin, both fees, stop above the price', () => {
  const t = ticketFacts(short, 1000, 5)
  assert.equal(t.marginUsd, 1.01, '0.0631 x $158.64 = $10.01, / 10, rounded up to the cent')
  assert.ok(Math.abs(t.stockpitFeeUsd - short.notionalUsd * 0.0001) < 1e-12, 'Stockpit 0.01%')
  assert.ok(Math.abs(t.lighterFeeUsd - short.notionalUsd * 0.00015) < 1e-12, 'Lighter Plus 0.015%')
  assert.ok(Math.abs((t.stopPrice ?? 0) - 158.64 * 1.05) < 1e-9, 'a short stops when the price is 5% up')
})

test('our own account pays no integrator fee, so no Plus fee either', () => {
  const t = ticketFacts(short, 56922, 5)
  assert.equal(t.stockpitFeeUsd, 0)
  assert.equal(t.lighterFeeUsd, 0)
})

test('a close frees margin and has no stop', () => {
  const t = ticketFacts(closeOrder(spec, -0.0631, 10, 'Closed by you.'), 1000, 5)
  assert.equal(t.marginUsd, null)
  assert.equal(t.stopPrice, null)
})

const pos = (base: number, pnl: number): AccountPosition => ({ base, entry: 160, unrealizedPnl: pnl, liquidationPrice: 190, symbol: 'NVDA', openOrders: 0, leverage: 10, realizedPnl: 0 })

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
