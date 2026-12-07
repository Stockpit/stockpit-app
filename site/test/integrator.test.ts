// Lighter partner attribution. Owner decided 4 Dec 2026: Stockpit is free, so orders are attributed to #56922 with a
// fee of 0 (works on Lighter's free Standard tier, needs no wallet signature for the approval).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { INTEGRATOR, integratorFor } from '../src/lib/integrator.ts'

test('attribution to account #56922 with no fee, never sent from that account itself', () => {
  assert.deepEqual(INTEGRATOR, { account: 56922, takerFee: 0, makerFee: 0 })
  assert.deepEqual(integratorFor(1000), INTEGRATOR)
  assert.equal(integratorFor(56922), null)
})
