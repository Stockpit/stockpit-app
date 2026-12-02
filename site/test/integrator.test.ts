// Integrator fee config: Lighter units (1,000,000 = 100%) shown as percents, and the RH cap of 10,000 (1%).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { feeLine, feePct, INTEGRATOR, integratorFor, integratorProblem, STOCKPIT_FEE } from '../src/lib/integrator.ts'

test('fee units read as percents', () => {
  assert.equal(feePct(100), '0.01%')
  assert.equal(feePct(50), '0.005%')
  assert.equal(feePct(10_000), '1%')
  assert.equal(feePct(0), '0%')
})

test('fees over the Robinhood cap or not whole are refused', () => {
  assert.equal(integratorProblem({ account: 1, takerFee: 100, makerFee: 0 }), null)
  assert.match(integratorProblem({ account: 1, takerFee: 10_001, makerFee: 0 }) ?? '', /0 to 10000/)
  assert.match(integratorProblem({ account: 1, takerFee: 1.5, makerFee: 0 }) ?? '', /whole numbers/)
  assert.match(integratorProblem({ account: -1, takerFee: 1, makerFee: 0 }) ?? '', /account/)
})

test('owner decision: 0.01% to account #56922, never charged to that account itself', () => {
  assert.deepEqual(INTEGRATOR, { account: 56922, takerFee: 100, makerFee: 100 })
  assert.equal(feePct(STOCKPIT_FEE), '0.01%')
  assert.equal(integratorProblem(INTEGRATOR!), null)
  assert.deepEqual(integratorFor(1000), INTEGRATOR)
  assert.equal(integratorFor(56922), null)
})

test('the user sees both fees and the free alternative', () => {
  assert.equal(
    feeLine({ account: 1, takerFee: STOCKPIT_FEE, makerFee: STOCKPIT_FEE }),
    '0.01% to Stockpit plus 0.015% to Lighter for its Plus tier, on each trade. Trading on Lighter directly on its free Standard tier costs 0%.',
  )
})
