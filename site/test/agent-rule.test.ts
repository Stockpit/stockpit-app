// node --test test/*.test.ts
// The "Ask first" brain on a real Lighter read (NVDA + account #56922, 1 Dec 2026 12:03 UTC). Where a case needs a
// different funding rate or an open position than the real read had, the test changes only that one field and says so.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toMarketSpec } from '../src/data/lighter-markets.ts'
import { toTradingAccount } from '../src/data/lighter-trading.ts'
import { DEFAULT_RULE, describeRule, entrySide, propose, waitReason, ruleProblem, stillValid, type CarryRule, type OrderPlan } from '../src/lib/agent-rule.ts'
import { LIGHTER_CHAIN_ID } from '../src/lib/lighter-chain.ts'

const real = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-nvda-trading-2026-12-01.json', import.meta.url), 'utf8'))
const spec = toMarketSpec(real.details, real.fundings)
const acct = toTradingAccount(real.account)
const view = { equity: acct.equity, available: acct.available, dayStartEquity: acct.equity }
const rule: CarryRule = DEFAULT_RULE
const limits = { maxPositionUsd: 100, dailyLossPct: 5 }
const withFunding = (apr: number) => ({ ...spec, fundingAprPct: apr })
const asPlan = (p: ReturnType<typeof propose>) => {
  assert.ok('side' in p, `expected an order, got ${p.kind}: ${p.reason}`)
  return p as OrderPlan
}

test('real read: NVDA spec and account #56922', () => {
  assert.equal(spec.symbol, 'NVDA')
  assert.equal(spec.mark, 158.64)
  assert.equal(spec.maxLeverage, 20, 'min_initial_margin_fraction 500 is 5%, so 20x')
  assert.equal(spec.minQuote, 10)
  assert.ok(Math.abs((spec.fundingAprPct ?? 0) - 3.504) < 1e-9, 'Lighter rate (per 8 h), not Hyperliquid or Binance')
  assert.equal(acct.equity, 2)
  assert.equal(acct.available, 2)
  assert.equal(acct.positions.get(15)?.base, 0)
})

test('real read: funding 3.5% a year is under 15%, so the agent waits', () => {
  const p = propose(rule, limits, spec, acct.positions.get(15) ?? null, view)
  assert.equal(p.kind, 'hold')
  assert.match(p.reason, /Funding is 3\.5% a year\. Waiting for 15\.0% either way/)
})

test('funding +20% (changed): short $10 at 10x fits the real $2', () => {
  const p = asPlan(propose(rule, limits, withFunding(20), null, view))
  assert.equal(p.kind, 'open')
  assert.equal(p.side, 'short')
  assert.equal(p.isAsk, true, 'opening a short sells')
  assert.equal(p.reduceOnly, false)
  assert.equal(p.baseInt, 631, '$10 / $158.64 rounded UP to 0.0631, since 0.0630 is $9.99, under the $10 minimum')
  assert.ok(p.notionalUsd >= 10)
  assert.equal(p.priceInt, 15705, 'sell no lower than mark - 1% = $157.05')
})

test('funding −20% (changed): long, buy no higher than mark + 1%', () => {
  const p = asPlan(propose(rule, limits, withFunding(-20), null, view))
  assert.equal(p.side, 'long')
  assert.equal(p.isAsk, false)
  assert.equal(p.priceInt, 16023)
})

test('5x on the real $2 is refused: $10 needs about $2 margin', () => {
  const p = propose({ ...rule, leverage: 5 }, limits, withFunding(20), null, view)
  assert.equal(p.kind, 'blocked')
  assert.match(p.reason, /Needs \$2\.01 margin at 5x, but \$2\.00 is free/, '0.0631 x $158.64 / 5 = $2.002, at mark, not the lower sell price')
  assert.equal('needsUsd' in p && p.needsUsd, 0.01, 'the page offers Add USDG for the missing cent')
})

test('5x long on the real $2 is refused too: a buy is checked at its higher worst price', () => {
  const p = propose({ ...rule, leverage: 5 }, limits, withFunding(-20), null, view)
  assert.equal(p.kind, 'blocked')
  assert.match(p.reason, /Needs \$2\.03 margin at 5x/)
})

test('a $10 position limit caps the size under the minimum, and says the limit is why', () => {
  const p = propose(rule, { ...limits, maxPositionUsd: 10 }, withFunding(20), null, view)
  assert.equal(p.kind, 'blocked')
  assert.match(p.reason, /largest position limit of \$10/)
})

test('daily loss limit stops new positions', () => {
  const p = propose(rule, limits, withFunding(20), null, { equity: 1.89, available: 1.89, dayStartEquity: 2 })
  assert.equal(p.kind, 'blocked')
  assert.match(p.reason, /Today's loss passed your 5\.0% limit/)
})

const shortPos = (pnl: number) => ({ base: -0.0631, entry: 158.64, unrealizedPnl: pnl, liquidationPrice: 180 })

test('open short (changed) down 6%: close with a reduce-only buy of the whole size', () => {
  const p = asPlan(propose(rule, limits, withFunding(20), shortPos(-0.61), view))
  assert.equal(p.kind, 'close')
  assert.equal(p.side, 'short')
  assert.equal(p.isAsk, false, 'closing a short buys')
  assert.equal(p.reduceOnly, true)
  assert.equal(p.baseInt, 631)
  assert.match(p.reason, /Down 6\.1% from entry/)
})

test('open short (changed) while funding turns negative: close on carry', () => {
  const p = asPlan(propose(rule, limits, withFunding(-1), shortPos(0.05), view))
  assert.equal(p.kind, 'close')
  assert.match(p.reason, /collects -1\.0% a year, under your close level of 0\.0%/)
})

test('no funding rate from Lighter: the stop still closes a position past it', () => {
  const p = asPlan(propose(rule, limits, { ...spec, fundingAprPct: null }, shortPos(-0.61), view))
  assert.equal(p.kind, 'close')
  assert.match(p.reason, /Down 6\.1% from entry/)
})

test('no funding rate from Lighter, under the stop: hold, and say only the stop is checked', () => {
  const p = propose(rule, limits, { ...spec, fundingAprPct: null }, shortPos(-0.1), view)
  assert.equal(p.kind, 'hold')
  assert.match(p.reason, /only your stop is checked/)
})

test('open short (changed), funding still high, small loss: hold', () => {
  const p = propose(rule, limits, withFunding(20), shortPos(-0.1), view)
  assert.equal(p.kind, 'hold')
})

test('second check right before signing', () => {
  const approved = asPlan(propose(rule, limits, withFunding(20), null, view))
  assert.equal(stillValid(approved, propose(rule, limits, withFunding(19), null, view)), true, 'still a short of the same size')
  assert.equal(stillValid(approved, propose(rule, limits, withFunding(5), null, view)), false, 'funding fell: now a hold')
  assert.equal(stillValid(approved, propose(rule, limits, withFunding(-20), null, view)), false, 'flipped to long')
  assert.equal(stillValid(approved, propose(rule, limits, { ...withFunding(20), mark: 100 }, null, view)), false, 'price fell, size grew')
})

test('rule checks and the sentence shown to the user', () => {
  assert.equal(ruleProblem(rule, spec, limits), null)
  assert.match(ruleProblem({ ...rule, leverage: 25 }, spec, limits) ?? '', /between 1x and 20x/)
  assert.match(ruleProblem({ ...rule, sizeUsd: 500 }, spec, limits) ?? '', /over your largest position limit of \$100/)
  assert.match(ruleProblem({ ...rule, exitAprPct: 20 }, spec, limits) ?? '', /under the open level/)
  assert.equal(
    describeRule(rule, ['NVDA']),
    'Watch NVDA. Open a $10 position at 10x on the side Lighter pays, once that pay reaches 15.0% a year. One position at a time. Close it when the pay falls under 0.0% a year, or when it is down 5.0% from entry.',
  )
  assert.match(describeRule({ ...rule, only: 'short' }, ['NVDA', 'IREN']), /^Watch NVDA, IREN\. Open a \$10 short at 10x when Lighter pays shorts on the market that pays most,/)
  assert.match(describeRule(rule, ['A', 'B', 'C', 'D', 'E']), /^Watch 5 markets\./)
})

test('the shipped signer signs the market order, leverage and one-market cancel /app sends', async () => {
  await import('../public/signer/wasm_exec.js')
  const g = globalThis as unknown as Record<string, unknown> & { Go: new () => { importObject: WebAssembly.Imports; run(i: WebAssembly.Instance): void } }
  if (typeof g._signCreateOrder !== 'function') {
    const go = new g.Go()
    const { instance } = await WebAssembly.instantiate(readFileSync(new URL('../public/signer/lighter-signer-web.wasm', import.meta.url)), go.importObject)
    const quiet = console.log
    console.log = () => {}
    go.run(instance)
    console.log = quiet
  }
  ;(globalThis as unknown as { window: unknown }).window = globalThis
  const { signCancelMarket, signLeverage, signMarketOrder } = await import('../src/lib/lighter-signer.ts')
  const account = 777
  const c = await (g._createClient as (...a: unknown[]) => () => Promise<{ error?: string }>)('cd'.repeat(32), LIGHTER_CHAIN_ID, account, 0, 5)()
  assert.ok(!c.error, c.error)

  const plan = asPlan(propose(rule, limits, withFunding(20), null, view))
  const order = JSON.parse(await signMarketOrder(account, plan, 3))
  assert.equal(order.MarketIndex, 15)
  assert.equal(order.BaseAmount, 631)
  assert.equal(order.Price, 15705)
  assert.equal(order.IsAsk, 1)
  assert.equal(order.Type, 1, 'market order')
  assert.equal(order.TimeInForce, 0, 'immediate or cancel')
  assert.equal(order.OrderExpiry, 0, 'market orders carry no expiry, Lighter refuses one')
  assert.equal(order.ApiKeyIndex, 5)
  assert.equal(order.Nonce, 3)

  const lev = JSON.parse(await signLeverage(account, 15, 10, 4))
  assert.equal(lev.InitialMarginFraction, 1000, '10x')
  assert.equal(lev.MarginMode, 0, 'cross')

  const cancel = JSON.parse(await signCancelMarket(account, 15, 5))
  assert.equal(cancel.MarketIndex ?? cancel.CancelAllMarketIndex ?? 15, 15)
})

test('the free Stockpit attribution: orders carry #56922 at fee 0, approved by the key alone', async () => {
  const { signApproveIntegrator, signMarketOrder } = await import('../src/lib/lighter-signer.ts')
  const { integratorFor } = await import('../src/lib/integrator.ts')
  const account = 777
  const order = JSON.parse(await signMarketOrder(account, asPlan(propose(rule, limits, withFunding(20), null, view)), 6))
  assert.deepEqual(order.L2TxAttributes, { 1: 56922 }, 'attribution to #56922; fees of 0 are left out by the signer')
  const f = integratorFor(account)!
  const approve = JSON.parse(await signApproveIntegrator(account, 5, '', 7, f, Date.now() + 86_400_000))
  assert.equal(approve.IntegratorAccountIndex, 56922)
  assert.equal(approve.MaxPerpsTakerFee, 0)
  assert.equal(approve.MaxPerpsMakerFee, 0)
  assert.equal(approve.L1Sig, '', 'a fee of 0 needs no wallet signature')
  assert.ok(approve.Sig, 'signed by the agent key')
})

test('distance to liquidation, as shown on /agent', async () => {
  const { liquidationDistancePct } = await import('../src/data/lighter-trading.ts')
  assert.equal(liquidationDistancePct(100, 90), 10)
  assert.equal(liquidationDistancePct(100, 125), 25, 'a short is liquidated above the price')
  assert.equal(liquidationDistancePct(100, 0), null, 'Lighter sends 0 when there is no liquidation price')
})

test('entrySide and waitReason give the preview the same decision as propose', () => {
  assert.equal(entrySide(rule, 20), 'short')
  assert.equal(entrySide(rule, -20), 'long')
  assert.equal(entrySide(rule, 8), null)
  assert.equal(entrySide({ ...rule, only: 'long' }, 20), null)
  for (const apr of [-30, -15, -3, 0, 8, 15, 22]) {
    const p = propose(rule, limits, withFunding(apr), null, view)
    if (entrySide(rule, apr) === null) assert.deepEqual(p, { kind: 'hold', reason: waitReason(rule, apr) })
    else assert.notEqual(p.kind, 'hold')
  }
  assert.equal(waitReason(rule, 8), 'Funding is 8.0% a year. Waiting for 15.0% either way.')
})
