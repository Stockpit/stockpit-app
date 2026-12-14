// Funding received, fees paid and net on the Results card (owner, 12 Dec 2026: "kok no data yet?").
// Real data: Lighter's /positionFunding for account #56922 read on 12 Dec 2026 (8 hourly payments on CRCL, USAR and SMCI).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { feesPaid, fundingReceived, netResult, type FeeRates, type Fill, type RawFundingPayment } from '../src/data/lighter-trading.ts'

const fx = JSON.parse(readFileSync(new URL('./fixtures/lighter-position-funding-56922-2026-12-12.json', import.meta.url), 'utf8'))
const payments: RawFundingPayment[] = fx.position_fundings
const CRCL = 24
const USAR = 21
const SMCI = 53
const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`)

test('all eight payments add up to $0.002285, on every market', () => {
  assert.equal(payments.length, 8)
  close(fundingReceived(payments, 0, [CRCL, USAR, SMCI]), 0.002285)
})

test('only the markets the key is locked to count', () => {
  close(fundingReceived(payments, 0, [CRCL]), 0.001715)
  close(fundingReceived(payments, 0, [USAR]), 0.00053)
  close(fundingReceived(payments, 0, [SMCI]), 0.00004)
  assert.equal(fundingReceived(payments, 0, []), 0)
})

test('payments before the key was made are left out (timestamps are seconds, the key time is ms)', () => {
  const newest = Math.max(...payments.map((p) => p.timestamp))
  close(fundingReceived(payments, newest * 1000, [CRCL, USAR, SMCI]), 0.000441)
  assert.equal(fundingReceived(payments, newest * 1000 + 1, [CRCL, USAR, SMCI]), 0)
})

test('the amount is the position value times the hourly rate, and positive when the account is on the paid side', () => {
  // CRCL long 0.222 at a negative rate and USAR short 1.305 at a positive rate: both receive.
  const crclLong = payments.find((p: any) => p.market_id === CRCL && p.position_side === 'long') as any
  const usarShort = payments.find((p: any) => p.market_id === USAR) as any
  assert.ok(Number(crclLong.rate) < 0 && Number(crclLong.change) > 0)
  assert.ok(Number(usarShort.rate) > 0 && Number(usarShort.change) > 0)
  close(Number(crclLong.change), 0.222 * 45.124 * Math.abs(Number(crclLong.rate)), 2e-6)
  close(Number(usarShort.change), 1.305 * 7.665 * Number(usarShort.rate), 2e-6)
})

test('the 3 Dec SMCI short: the account balance moved by 0.000039, Lighter lists 0.00004', () => {
  close(fundingReceived(payments, 0, [SMCI]), 0.000039, 2e-6)
})

const fill = (market: number): Fill => ({ at: 1, market, base: 1, price: 10 })
const rates = (r: Record<number, [number, number]>): FeeRates => new Map(Object.entries(r).map(([m, [taker, maker]]) => [Number(m), { taker, maker }]))

test('fees are $0 only when every traded market lists no fee', () => {
  assert.equal(feesPaid([fill(CRCL), fill(SMCI)], rates({ [CRCL]: [0, 0], [SMCI]: [0, 0], [USAR]: [0.0002, 0] })), 0)
  assert.equal(feesPaid([], rates({})), 0, 'no trades, no fees')
})

test('a listed fee, or a market Lighter did not list, gives no number instead of a guess', () => {
  assert.equal(feesPaid([fill(CRCL), fill(USAR)], rates({ [CRCL]: [0, 0], [USAR]: [0.00015, 0] })), null)
  assert.equal(feesPaid([fill(CRCL)], rates({ [CRCL]: [0, 0.0001] })), null)
  assert.equal(feesPaid([fill(CRCL)], rates({})), null)
  assert.equal(feesPaid([fill(CRCL)], rates({ [CRCL]: [NaN, NaN] })), null, 'a rate that is not a number')
})

test('net is price result plus funding minus fees, and unknown while any part is', () => {
  close(netResult(-0.3, 0.002285, 0) as number, -0.297715)
  close(netResult(0.1, 0.01, 0.02) as number, 0.09)
  assert.equal(netResult(null, 0.002285, 0), null)
  assert.equal(netResult(-0.3, null, 0), null)
  assert.equal(netResult(-0.3, 0.002285, null), null)
})
