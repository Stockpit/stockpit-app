// "Ask first" exits on our server (owner, 15 Dec 2026): the user approves what opens, the server closes it at the stop,
// the take profit or the close level with every page closed. NVDA's market data is the real Lighter read of 1 Dec 2026;
// each test sets only the position and the funding rate. Nothing is signed or sent: the signer and Lighter are stand-ins.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import type { AgentRuntime, Guard } from '../../site/src/lib/agent-run.ts'
import { GUARD_GRACE_MS, guardsFor } from '../../site/src/lib/agent-run.ts'
import { TX_TYPE } from '../../site/src/lib/lighter-chain.ts'
import { askTick } from '../src/ask-exits.ts'
import { getAgent, getGuards, putAgent, putGuard, recentReceipts } from '../src/store.ts'
import { memoryD1 } from './memory-d1.ts'

const real = JSON.parse(readFileSync(new URL('../../site/test/fixtures/lighter-rh-nvda-trading-2026-12-01.json', import.meta.url), 'utf8'))
const RULE = { enterAprPct: 15, exitAprPct: 5, sizeUsd: 10, leverage: 5, stopLossPct: 5, takeProfitPct: 10 }
const KEY = { account: 56922, slot: 5, seed: 'ab'.repeat(32), markets: [15] }
const NOW = Date.now()

// Lighter, as each test sets it: the NVDA position (0.0631 at 158.64 is $10.01 of entry value) and yearly funding.
let position: { base: number; pnl: number } | null
let fundingApr: number
let answer: { code: number; message?: string } | Error
let sentOrders: { type: number; tx: { ask: number; reduceOnly: number; base: string } }[]
let reads: number
let said: string[]

beforeEach(() => {
  position = { base: -0.0631, pnl: 0 }
  fundingApr = 20
  answer = { code: 200 }
  sentOrders = []
  reads = 0
  said = []
})

const json = (b: unknown) => new Response(JSON.stringify(b))
globalThis.fetch = (async (url: string) => {
  const path = new URL(url).pathname
  if (path.endsWith('/orderBookDetails')) return json({ order_book_details: [real.details] })
  if (path.endsWith('/funding-rates')) return json({ funding_rates: [{ market_id: 15, exchange: 'lighter', symbol: 'NVDA', rate: (fundingApr / 100 / 365 / 24) * 8 }] })
  if (path.endsWith('/nextNonce')) return json({ nonce: 7 })
  reads++
  const p = position
  const positions = p
    ? [{ market_id: 15, symbol: 'NVDA', sign: Math.sign(p.base), position: String(Math.abs(p.base)), avg_entry_price: '158.64', unrealized_pnl: String(p.pnl), liquidation_price: '180', open_order_count: 0 }]
    : []
  return json({ accounts: [{ ...real.account, positions }] })
}) as typeof fetch
// The send waits two seconds before it reads the position back; not worth waiting for here.
globalThis.setTimeout = ((f: () => void) => queueMicrotask(f)) as unknown as typeof setTimeout
Object.assign(globalThis, {
  _createClient: () => async () => ({ pk: '0xpk' }),
  _signCreateOrder: (_a: number, _m: number, _id: number, base: string, _p: string, ask: number, _t: number, _tif: number, reduceOnly: number) => async () => ({
    txInfo: JSON.stringify({ base, ask, reduceOnly }),
  }),
})

const rt: AgentRuntime = {
  ready: async () => {},
  dayStart: () => 2,
  sendTx: async (type, info) => {
    sentOrders.push({ type, tx: JSON.parse(info) })
    if (answer instanceof Error) throw answer
    if (answer.code === 200) position = null
    return answer
  },
}

async function setup(guard: Partial<Guard> | null = {}, rule: object = RULE) {
  const db = memoryD1()
  await putAgent(
    db,
    { account: KEY.account, wallet: '0x1', slot: 5, pubkey: 'pk', seed_sealed: 's', markets: '[15]', valid_until: 1_900_000_000, rule: JSON.stringify(rule), limits: '{"maxPositionUsd":50,"dailyLossPct":10}', status: 'running', mode: 'ask' },
    NOW,
  )
  if (guard) await putGuard(db, KEY.account, { market: 15, side: 'short', by: 'rule', at: NOW - 60 * 60_000, ...guard })
  const tick = async (key = KEY) => askTick(db, (await getAgent(db, KEY.account))!, key, rt, async (t) => void said.push(t), NOW)
  return { db, tick, row: async () => (await getAgent(db, KEY.account))!, receipts: () => recentReceipts(db, KEY.account), guards: () => getGuards(db, KEY.account) }
}

test('a short past its stop is closed, reduce-only, with a receipt and one message; then the guard goes', async () => {
  const a = await setup()
  position = { base: -0.0631, pnl: -0.6 } // 6% down, the stop is 5%
  await a.tick()
  assert.deepEqual(sentOrders, [{ type: TX_TYPE.createOrder, tx: { base: '631', ask: 0, reduceOnly: 1 } }], 'one buy that can only shrink the short')
  const [r] = await a.receipts()
  assert.match(r.reason, /Down 6\.0% from entry\. Your stop is 5\.0%/)
  assert.equal(r.after, 'no NVDA position')
  assert.equal(said.length, 1)
  assert.match((await a.row()).note ?? '', /^Sent: Close short 0\.0631 NVDA/)
  assert.equal((await a.row()).status, 'running')

  await a.tick()
  assert.deepEqual(await a.guards(), [], 'Lighter shows no position, so nothing is left to watch')
  assert.equal(sentOrders.length, 1)
})

test('take profit and the close level close it too', async () => {
  position = { base: -0.0631, pnl: 1.1 }
  await (await setup()).tick()
  assert.match(said[0], /Up 11\.0% from entry/)

  position = { base: -0.0631, pnl: 0 }
  fundingApr = 2
  await (await setup()).tick()
  assert.match(said[1], /under your close level of 5\.0%/)
  assert.equal(sentOrders.length, 2)
})

test('inside its exits: nothing sent, and the note is written once, not every minute', async () => {
  const a = await setup()
  await a.tick()
  assert.equal((await a.row()).note, 'Our server watches your NVDA short and runs the exits every minute.')
  const { updated_at } = await a.row()
  position = { base: -0.0631, pnl: -0.2 }
  await a.tick()
  assert.equal((await a.row()).updated_at, updated_at)
  assert.deepEqual([sentOrders, said, await a.receipts()], [[], [], []])
})

test('it never opens: no position, and funding far past the open level', async () => {
  const a = await setup()
  position = null
  fundingApr = 300
  await a.tick()
  assert.deepEqual(sentOrders, [])
})

test('positions it did not open are left alone, however deep the loss', async () => {
  position = { base: -0.0631, pnl: -5 }
  await (await setup(null)).tick()
  assert.deepEqual(sentOrders, [], 'no guard: opened by hand on Lighter')

  const a = await setup()
  position = { base: 0.0631, pnl: -5 }
  await a.tick()
  assert.deepEqual(sentOrders, [], 'guarded as a short, now a long')
  assert.deepEqual(await a.guards(), [])
})

test("the user's own order keeps the stop, not the funding close level", async () => {
  const a = await setup({ by: 'own' })
  fundingApr = -20 // the short now pays 20% a year
  await a.tick()
  assert.deepEqual(sentOrders, [])
  position = { base: -0.0631, pnl: -0.6 }
  await a.tick()
  assert.equal(sentOrders.length, 1)
})

test('a refused close keeps the agent running and tries every minute, but is stored and told once', async () => {
  const a = await setup()
  position = { base: -0.0631, pnl: -0.6 }
  answer = { code: 21739, message: 'not enough margin' }
  await a.tick()
  await a.tick()
  await a.tick()
  assert.equal(sentOrders.length, 3)
  assert.equal((await a.receipts()).length, 1)
  assert.equal(said.length, 1)
  assert.match(said[0], /did not accept closing your NVDA short \(21739\)\. Our server tries again every minute/)
  assert.equal((await a.row()).status, 'running')

  answer = new Error('timeout')
  await a.tick()
  assert.match(said[1], /\(no answer\)/)
  answer = { code: 200 }
  await a.tick()
  assert.match(said[2], /^Your agent sent orders\./)
  assert.equal((await a.receipts()).length, 3)
})

test('back inside the stop on the second read: nothing is sent', async () => {
  const a = await setup()
  position = { base: -0.0631, pnl: -0.6 }
  const inner = globalThis.fetch
  globalThis.fetch = (async (url: string) => {
    if (reads === 1 && url.includes('/account')) position = { base: -0.0631, pnl: -0.1 }
    return inner(url)
  }) as typeof fetch
  await a.tick()
  globalThis.fetch = inner
  assert.deepEqual([sentOrders, said], [[], []])
  assert.equal((await a.guards()).length, 1)
})

test('an order approved a moment ago keeps its guard until it can have filled', async () => {
  position = null
  const fresh = await setup({ at: Date.now() - GUARD_GRACE_MS + 10_000 })
  await fresh.tick()
  assert.equal((await fresh.guards()).length, 1)
  const old = await setup({ at: Date.now() - GUARD_GRACE_MS - 1 })
  await old.tick()
  assert.equal((await old.guards()).length, 0)
})

test('a key locked again without that market cannot close it: say so once', async () => {
  const a = await setup()
  position = { base: -0.0631, pnl: -0.6 }
  await a.tick({ ...KEY, markets: [3] })
  await a.tick({ ...KEY, markets: [3] })
  assert.deepEqual(sentOrders, [])
  assert.equal(said.length, 1)
  assert.match(said[0], /no longer covers market #15, so our server cannot close your short there/)
})

test('leaving the mode that trades by itself: every open position in the locked markets keeps its exits', () => {
  const positions = new Map([
    [15, { base: -0.0631 }],
    [3, { base: 0 }],
    [4, { base: 2 }],
    [99, { base: 1 }],
  ])
  assert.deepEqual(guardsFor({ positions } as never, [15, 3, 4], NOW), [
    { market: 15, side: 'short', by: 'rule', at: NOW },
    { market: 4, side: 'long', by: 'rule', at: NOW },
  ])
})
