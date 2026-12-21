// What our server does when Lighter does not take an order (owner, 15 Dec 2026): a position never loses its stop because
// one close was refused, and Stop keeps going until nothing is open. NVDA's market data is the real Lighter read of
// 1 Dec 2026, and CRCL is the same data under its own id; positions, funding and answers are set by each test. Nothing is
// signed or sent: the signer and Lighter are stand-ins.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import type { AgentRuntime } from '../../site/src/lib/agent-run.ts'
import { ROBINHOOD_CHAIN, TX_TYPE } from '../../site/src/lib/lighter-chain.ts'
import { autopilotTick } from '../src/autopilot-tick.ts'
import { stopTick } from '../src/stop-tick.ts'
import { beginStop, getAgent, putAgent, recentReceipts, runningAgents, setMode, setStatus } from '../src/store.ts'
import { memoryD1 } from './memory-d1.ts'

const real = JSON.parse(readFileSync(new URL('../../site/test/fixtures/lighter-rh-nvda-trading-2026-12-01.json', import.meta.url), 'utf8'))
const NVDA = 15
const CRCL = 24
const RULE = { enterAprPct: 15, exitAprPct: 5, sizeUsd: 10, leverage: 5, stopLossPct: 5 }
const PAST_STOP = -0.6 // 0.0631 at 158.64 is $10.01, so this is 6% down
const NOW = Date.now()

type Answer = { code: number; message?: string } | Error
let open: Map<number, number> // market -> P&L of a 0.0631 short there
let fundingApr: number
let answer: (type: number, market: number) => Answer
let fills: boolean
let broken: (path: string) => boolean
let mark: number
let tokens: number // $STOCKPIT in the wallet
let worth: string // what stands behind the account's positions, as Lighter words it
let calls: string[]
let sent: { type: number; market: number }[]
let said: string[]

beforeEach(() => {
  open = new Map()
  fundingApr = 20
  answer = () => ({ code: 200 })
  fills = true
  broken = () => false
  mark = Number(real.details.mark_price)
  worth = '10'
  tokens = 1_000_000
  calls = []
  sent = []
  said = []
})

const json = (b: unknown) => new Response(JSON.stringify(b))
globalThis.fetch = (async (url: string) => {
  if (url === ROBINHOOD_CHAIN.rpc) return json({ result: '0x' + (BigInt(tokens) * 10n ** 18n).toString(16).padStart(64, '0') })
  const path = new URL(url).pathname.split('/').pop()!
  calls.push(path)
  if (broken(path)) return new Response('{}', { status: 429 })
  if (path === 'orderBookDetails') {
    mark += 0.1 // the price moves between reads, as it does on Lighter
    // The 1 Dec read was saved without its maintenance margin; Lighter gave 300, so 3%, on 21 Dec 2026.
    const details = { ...real.details, maintenance_margin_fraction: 300, mark_price: String(mark) }
    return json({ order_book_details: [details, { ...details, market_id: CRCL, symbol: 'CRCL' }] })
  }
  if (path === 'funding-rates') return json({ funding_rates: [NVDA, CRCL].map((market_id) => ({ market_id, exchange: 'lighter', rate: (fundingApr / 100 / 365 / 24) * 8 })) })
  if (path === 'nextNonce') return json({ nonce: 7 })
  const positions = [...open].map(([market_id, pnl]) => ({ market_id, sign: -1, position: '0.0631', avg_entry_price: '158.64', unrealized_pnl: String(pnl), liquidation_price: '180', open_order_count: 0 }))
  return json({ accounts: [{ ...real.account, available_balance: '10', cross_asset_value: worth, cross_maintenance_margin_requirement: '0', positions }] })
}) as typeof fetch
// The send waits two seconds before it reads the position back; not worth waiting for here.
globalThis.setTimeout = ((f: () => void) => queueMicrotask(f)) as unknown as typeof setTimeout
Object.assign(globalThis, {
  _createClient: () => async () => ({ pk: '0xpk' }),
  _signUpdateLeverage: (_a: number, market: number) => async () => ({ txInfo: JSON.stringify({ market }) }),
  _signCreateOrder: (_a: number, market: number, _id: number, _b: string, _p: string, _ask: number, _t: number, _tif: number, reduceOnly: number) => async () => ({
    txInfo: JSON.stringify({ market, reduceOnly }),
  }),
})

const rt: AgentRuntime = {
  ready: async () => {},
  dayStart: () => 2,
  sendTx: async (type, info) => {
    const { market, reduceOnly } = JSON.parse(info) as { market: number; reduceOnly?: number }
    sent.push({ type, market })
    const a = answer(type, market)
    if (a instanceof Error) throw a
    if (a.code === 200 && type === TX_TYPE.createOrder && fills) reduceOnly ? open.delete(market) : open.set(market, 0)
    return a
  },
}

async function setup(markets = [NVDA, CRCL]) {
  const db = memoryD1()
  await putAgent(
    db,
    { account: 56922, wallet: '0x1', slot: 5, pubkey: 'pk', seed_sealed: 's', markets: JSON.stringify(markets), valid_until: 1_900_000_000, rule: JSON.stringify(RULE), limits: '{"maxPositionUsd":50,"dailyLossPct":10}', status: 'running', mode: 'server' },
    NOW,
  )
  const key = { account: 56922, slot: 5, seed: 'ab'.repeat(32), markets }
  const say = async (t: string) => void said.push(t)
  const row = async () => (await getAgent(db, 56922))!
  return {
    db,
    row,
    receipts: () => recentReceipts(db, 56922),
    tick: async (now = NOW) => autopilotTick(db, await row(), key, rt, say, now),
    pressStop: async () => {
      await beginStop(db, 56922, NOW)
      await stopTick(db, await row(), key, rt, say, NOW, true)
    },
    stopMinute: async () => stopTick(db, await row(), key, rt, say, NOW),
  }
}

test('Autopilot: a refused close keeps the agent running and tries every minute, stored and told once', async () => {
  const a = await setup()
  open.set(NVDA, PAST_STOP)
  answer = () => ({ code: 21739, message: 'not enough margin' })
  for (let i = 0; i < 3; i++) await a.tick()
  assert.equal(sent.length, 3)
  assert.deepEqual([(await a.receipts()).length, said.length], [1, 1])
  assert.match(said[0], /did not accept closing your NVDA short \(21739\)\. Our server tries again every minute/)
  assert.equal((await a.row()).status, 'running')

  answer = () => ({ code: 200 })
  await a.tick()
  assert.equal(open.size, 0)
  assert.match((await a.row()).note ?? '', /^Sent: Close short 0\.0631 NVDA/)
  assert.equal((await a.receipts()).length, 2)
})

test('Autopilot: a close Lighter keeps refusing does not hold back the stop of another position', async () => {
  const a = await setup()
  open.set(NVDA, PAST_STOP).set(CRCL, PAST_STOP)
  answer = (_t, market) => ({ code: market === NVDA ? 21739 : 200 })
  await a.tick()
  assert.deepEqual([...open.keys()], [NVDA], 'CRCL closed in the same minute')
  assert.match((await a.row()).note ?? '', /closing your NVDA short.*Sent: Close short 0\.0631 CRCL/)
})

test('Autopilot: an open with no answer may have filled, so the agent keeps running and its stop works', async () => {
  const a = await setup([NVDA])
  answer = (type) => (type === TX_TYPE.createOrder ? new Error('timeout') : { code: 200 })
  await a.tick()
  await a.tick()
  assert.equal((await a.row()).status, 'running')
  assert.deepEqual([(await a.receipts()).length, said.length], [1, 1], 'told once, however often it happens')
  assert.match(said[0], /no answer: Open short/)
  assert.match((await a.row()).note ?? '', /^No answer from Lighter for opening your NVDA short/)

  open.set(NVDA, PAST_STOP) // it had filled, and the price went the wrong way
  answer = () => ({ code: 200 })
  await a.tick()
  assert.equal(open.size, 0, 'closed at the stop')
})

test('Autopilot: an open Lighter refuses stops the agent, but not while a position is open', async () => {
  const a = await setup([NVDA])
  answer = () => ({ code: 21739, message: 'not enough margin' })
  await a.tick()
  assert.equal((await a.row()).status, 'stopped')
  assert.match(said.at(-1)!, /^Your agent stopped\.\nStopped: Lighter did not accept "Open short/)

  const b = await setup([NVDA])
  answer = () => {
    open.set(NVDA, 0) // last minute's unanswered order fills now, and takes the nonce of this one
    return { code: 21104, message: 'invalid nonce' }
  }
  await b.tick()
  assert.equal((await b.row()).status, 'running')
})

test('Stop after one failed read: regression for 13 Dec 2026, when the CRCL short stayed open with nobody on it', async () => {
  const a = await setup()
  open.set(CRCL, 0)
  broken = (path) => path === 'orderBookDetails'
  await a.pressStop()
  await a.stopMinute()
  assert.deepEqual([(await a.row()).status, (await a.row()).stopping], ['stopped', 1])
  assert.equal(said.length, 1)
  assert.match(said[0], /not everything is closed yet \(Lighter answered 429 for \/orderBookDetails\)\. Our server tries again every minute/)
  assert.deepEqual((await runningAgents(a.db)).map((r) => r.account), [56922], 'the cron still runs it')

  broken = () => false
  await a.stopMinute()
  assert.equal(open.size, 0)
  assert.equal(said[1], 'Stop is done: no CRCL position.')
  assert.equal((await a.receipts())[0].reason, 'You pressed Stop.')

  await a.stopMinute()
  assert.deepEqual([(await a.row()).stopping, (await a.row()).note], [0, 'Stopped by you.'])
  assert.deepEqual(await runningAgents(a.db), [])
  assert.equal(said.length, 2)
})

test('Stop reads only the markets with something open, in one call', async () => {
  const a = await setup([15, 21, 53, 56, 12, 26, 25, 10, 16, 14, 11, 18, 31, 24, 28, 30])
  open.set(CRCL, 0)
  await a.pressStop()
  assert.deepEqual(calls, ['account', 'orderBookDetails', 'funding-rates', 'nextNonce', 'account'])
  assert.deepEqual([said, (await a.row()).note], [[], 'Stopped by you.'])
})

test('Stop: refused, unanswered or taken but not filled all count as not closed', async () => {
  const a = await setup()
  open.set(CRCL, 0)
  answer = () => ({ code: 21739 })
  await a.pressStop()
  await a.stopMinute()
  await a.stopMinute()
  assert.match((await a.row()).note ?? '', /\(short 0\.0631 CRCL from \$158\.64; Lighter refused with 21739\)/)
  assert.deepEqual([sent.length, (await a.receipts()).length], [3, 1], 'tried every minute, stored once although the price moved')
  answer = () => new Error('timeout')
  await a.stopMinute()
  assert.match((await a.row()).note ?? '', /; no answer from Lighter\)/)
  answer = () => ({ code: 200 })
  fills = false
  await a.stopMinute()
  assert.match((await a.row()).note ?? '', /; Lighter took the order but has not filled it\)/)
  assert.equal(said.length, 1, 'told once, not for every way it fails')
})

test('an order on its way when Stop was pressed is closed by the next minute', async () => {
  const a = await setup()
  await a.pressStop()
  assert.equal((await a.receipts())[0].action, 'Stop: nothing was open')
  open.set(NVDA, 0)
  await a.stopMinute()
  assert.equal(open.size, 0)
  assert.equal((await a.row()).stopping, 1, 'one more look')
  await a.stopMinute()
  assert.equal((await a.row()).stopping, 0)
})

test('starting again ends a Stop that is still closing; switching to Ask first does not', async () => {
  const a = await setup()
  await beginStop(a.db, 56922, NOW)
  await setMode(a.db, 56922, 'ask', 'stopped', 'n', NOW)
  assert.equal((await a.row()).stopping, 1)
  await setMode(a.db, 56922, 'server', 'running', 'n', NOW)
  assert.equal((await a.row()).stopping, 0)
  await beginStop(a.db, 56922, NOW)
  await setStatus(a.db, 56922, 'running', 'Started again by you.', NOW)
  assert.equal((await a.row()).stopping, 0)
})

test('a close with no answer that did fill counts as closed', async () => {
  const a = await setup()
  open.set(CRCL, 0)
  answer = (_t, market) => {
    open.delete(market)
    return new Error('timeout')
  }
  await a.pressStop()
  assert.deepEqual([(await a.row()).note, said], ['Stopped by you.', []])
})

test('Autopilot: an open that would be liquidated before its stop is never sent, and the agent keeps watching', async () => {
  const a = await setup([NVDA])
  worth = '0.5' // $10 with a 5% stop loses $0.50 there, and Lighter wants 3% behind it
  await a.tick()
  assert.deepEqual([sent.length, said.length, (await a.row()).status], [0, 0, 'running'])
  assert.match((await a.row()).note ?? '', /^NVDA: Lighter would liquidate this short before your 5\.0% stop, so it is not opened\. Add at least \$0\.32/)

  worth = '2'
  await a.tick()
  assert.deepEqual([...open.keys()], [NVDA], 'opens by itself once the balance covers it')
})

test('Autopilot with too little $STOCKPIT opens nothing, tells once, and still closes at the stop', async () => {
  const a = await setup([NVDA])
  await a.tick()
  assert.deepEqual([...open.keys()], [NVDA], 'opened while the wallet held enough')
  const before = sent.length

  tokens = 400_000
  const nextDay = NOW + 24 * 3600_000
  await a.tick(nextDay)
  await a.tick(nextDay)
  assert.match((await a.row()).note ?? '', /^Autopilot opens nothing: your wallet holds 400,000 \$STOCKPIT and it needs 1,000,000\. Your exits keep running\. Holding the short\./)
  assert.equal(said.filter((t) => t.startsWith('Autopilot opens nothing')).length, 1)
  assert.equal(sent.length, before)

  open.set(NVDA, PAST_STOP)
  await a.tick(nextDay)
  assert.equal(open.size, 0, 'closed at the stop')
  const closed = sent.length

  await a.tick(nextDay)
  assert.equal(sent.length, closed, 'the rule fires, and nothing opens')
  assert.equal((await a.row()).note, 'Autopilot opens nothing: your wallet holds 400,000 $STOCKPIT and it needs 1,000,000. Your exits keep running.')
  assert.equal((await a.row()).status, 'running')

  tokens = 1_000_000
  await a.tick(nextDay)
  assert.deepEqual([...open.keys()], [NVDA], 'opens again within a minute of the tokens coming back')
})
