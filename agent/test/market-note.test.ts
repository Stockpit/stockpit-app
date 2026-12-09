// cd agent && npm test
// The shared market note on the real Lighter RH read saved on 1 Dec 2026. The model is replaced by a stand-in that
// returns a fixed answer, so these tests check what code decides around it: the facts, the number check, the dollar
// cap, the timeout, the fallback and which note keeps a receipt. The OffRouter call itself is in offrouter.test.ts.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toStockMarkets } from '../../site/src/data/lighter-markets.ts'
import { checkedNote, codeNote, DAILY_USD_CAP, makeNote, pickFacts, USD_BOOKED, type AskModel } from '../src/market-note.ts'

const fx = JSON.parse(readFileSync(new URL('../../site/test/fixtures/lighter-rh-2026-12-01.json', import.meta.url), 'utf8'))
const markets = toStockMarkets(fx.orderBookDetails.order_book_details, fx.fundingRates.funding_rates)
const READ_AT = Date.UTC(2026, 11, 1, 12, 0)

test('facts: best pay each way and the biggest moves, units written by code', () => {
  const { facts, snapshot } = pickFacts(markets, null)
  assert.ok(facts.length > 0 && facts.length <= 8)
  for (const f of facts) assert.match(f, /% a year$|% in 24 hours$/, f)
  const funded = markets.filter((m) => m.fundingAprPct !== null)
  assert.equal(Object.keys(snapshot).length, funded.length)
  const bestShort = funded.filter((m) => m.fundingAprPct! > 0).sort((a, b) => b.fundingAprPct! - a.fundingAprPct!)[0]
  if (bestShort) assert.ok(facts.includes(`${bestShort.symbol}: shorts collect ${bestShort.fundingAprPct!.toFixed(1)}% a year`))
})

test('facts: a move of 2 points or more since the last note comes first (previous rate changed for this case)', () => {
  const { snapshot } = pickFacts(markets, null)
  const sym = Object.keys(snapshot)[0]
  const prev = { snapshot: { ...snapshot, [sym]: snapshot[sym] - 5 }, readAt: Date.UTC(2026, 11, 1, 11, 45) }
  const { facts } = pickFacts(markets, prev)
  assert.match(facts[0], new RegExp(`^${sym}: .* at 11:45 UTC, now `))
  const small = { snapshot: { ...snapshot, [sym]: snapshot[sym] - 1 }, readAt: prev.readAt }
  assert.ok(!pickFacts(markets, small).facts.some((f) => f.includes('UTC')), 'a 1 point move is not a change')
})

test('number check: a figure the facts do not hold is refused, em dashes become commas', () => {
  const facts = ['ANT: longs collect 16.6% a year', 'MU: price up 3.2% in 24 hours']
  assert.equal(checkedNote('Longs collect 16.6% a year on ANT — MU is up 3.2% in 24 hours.', facts, 47), 'Longs collect 16.6% a year on ANT, MU is up 3.2% in 24 hours.')
  assert.equal(checkedNote('Out of 47 markets, ANT longs collect 16.6% a year.', facts, 47), 'Out of 47 markets, ANT longs collect 16.6% a year.')
  assert.equal(checkedNote('ANT longs collect 17% a year.', facts, 47), null, 'rounded or made-up number')
  assert.equal(checkedNote('ANT could pay 30% soon.', facts, 47), null)
  assert.equal(checkedNote('', facts, 47), null)
  assert.equal(checkedNote('x'.repeat(601), facts, 47), null)
})

const answer =
  (text: string | null, usd: number | null = 0.00012, receipt: string | null = 'chatcmpl-test'): AskModel =>
  async () => ({ text, usd, receipt })

test('the model note is used when its numbers check out, with its real charge and its receipt', async () => {
  const { facts } = pickFacts(markets, null)
  const n = await makeNote(markets, READ_AT, null, 0, answer(`Right now ${facts[0]}.`))
  assert.deepEqual([n.source, n.paused, n.usd, n.receipt], ['ai', false, 0.00012, 'chatcmpl-test'])
  assert.equal(n.text, `Right now ${facts[0]}.`)
})

test('a made-up number, an empty answer, an error or a slow answer falls back to the code note', async () => {
  const fallback = codeNote(pickFacts(markets, null).facts)
  const made = await makeNote(markets, READ_AT, null, 0, answer('Funding is 99.9% a year everywhere.'))
  assert.deepEqual([made.source, made.text, made.usd, made.receipt], ['code', fallback, 0.00012, null], 'paid for, but no receipt on a code note')
  const empty = await makeNote(markets, READ_AT, null, 0, answer(null, null))
  assert.deepEqual([empty.source, empty.usd], ['code', USD_BOOKED], 'an unknown charge books the worst case')
  const broken = await makeNote(markets, READ_AT, null, 0, async () => Promise.reject(new Error('OffRouter: HTTP 403')))
  assert.deepEqual([broken.source, broken.usd, broken.receipt], ['code', USD_BOOKED, null])
  const slow = await makeNote(markets, READ_AT, null, 0, () => new Promise(() => {}), 20)
  assert.deepEqual([slow.source, slow.text, slow.usd], ['code', fallback, USD_BOOKED])
})

test('at the daily cap the model is not called and the note says it is paused', async () => {
  let called = false
  const ask: AskModel = async () => ((called = true), { text: 'x', usd: 0.0001, receipt: null })
  const n = await makeNote(markets, READ_AT, null, DAILY_USD_CAP - USD_BOOKED + 0.0001, ask)
  assert.equal(called, false)
  assert.deepEqual([n.source, n.paused, n.usd], ['code', true, 0])
  const under = await makeNote(markets, READ_AT, null, DAILY_USD_CAP - USD_BOOKED - 0.0001, ask)
  assert.equal(called, true)
  assert.equal(under.paused, false)
})
