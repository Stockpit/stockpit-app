// Autopilot for wallets holding 1,000,000 $STOCKPIT (owner, 15 Dec 2026): when the balance is read, what is stored, and
// what happens when Robinhood Chain does not answer. The chain is a stand-in; the reply shape is a real eth_call of
// 21 Dec 2026. That a low balance never touches the exits is tested in keep-closing.test.ts.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { TOKEN_ADDRESS } from '../../site/src/data/stockpit-token.ts'
import { readTokenBalance } from '../../site/src/data/token-balance.ts'
import { autopilotPause, HolderError, requireHolder } from '../src/holder.ts'
import { getAgent, putAgent, setMode, toView } from '../src/store.ts'
import { memoryD1 } from './memory-d1.ts'

const WALLET = '0x857E51fc0d2028A193ea041bca06D21563c5920f'
const DAY1 = Date.parse('2026-12-21T23:58:00Z')
const DAY2 = Date.parse('2026-12-22T00:01:00Z')
const units = (tokens: number, wei = 0n) => '0x' + (BigInt(tokens) * 10n ** 18n + wei).toString(16).padStart(64, '0')

let result: string | undefined
let asked: { to: string; data: string }[]
beforeEach(() => {
  result = units(1_000_000)
  asked = []
})
globalThis.fetch = (async (_url: string, init: RequestInit) => {
  asked.push((JSON.parse(String(init.body)) as { params: [{ to: string; data: string }] }).params[0])
  if (result === undefined) throw new TypeError('fetch failed')
  return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }))
}) as typeof fetch

async function agent() {
  const db = memoryD1()
  await putAgent(
    db,
    { account: 7, wallet: WALLET, slot: 5, pubkey: 'pk', seed_sealed: 's', markets: '[15]', valid_until: 1_900_000_000, rule: '{}', limits: '{}', status: 'running', mode: 'server' },
    DAY1,
  )
  return async () => ({ db, row: (await getAgent(db, 7))! })
}

test('reads balanceOf on the real token, in whole tokens rounded down', async () => {
  result = units(999_999, 10n ** 18n - 1n)
  assert.equal(await readTokenBalance(WALLET), 999_999)
  assert.deepEqual(asked, [{ to: TOKEN_ADDRESS, data: '0x70a08231' + WALLET.slice(2).toLowerCase().padStart(64, '0') }])
  result = '0x'
  await assert.rejects(readTokenBalance(WALLET), /gave no balance/)
})

test('turning Autopilot on: 1,000,000 is enough, one less is not, and no answer changes nothing', async () => {
  await requireHolder(WALLET)
  result = units(999_999)
  await assert.rejects(requireHolder(WALLET), (e) => e instanceof HolderError && e.status === 403 && /needs 1,000,000 \$STOCKPIT in your wallet\. It holds 999,999\. Ask first works without any/.test(e.message))
  result = undefined
  await assert.rejects(requireHolder(WALLET), (e) => e instanceof HolderError && e.status === 503 && /Nothing changed/.test(e.message))
})

test('enough: read once a UTC day', async () => {
  const load = await agent()
  for (let i = 0; i < 3; i++) {
    const { db, row } = await load()
    assert.equal(await autopilotPause(db, row, DAY1), null)
  }
  assert.equal(asked.length, 1)
  assert.equal((await load()).row.holder_day, '2026-12-21')
  const { db, row } = await load()
  assert.equal(await autopilotPause(db, row, DAY2), null)
  assert.equal(asked.length, 2)
  assert.equal((await load()).row.holder_day, '2026-12-22')
})

test('too little on the next day pauses it; it is read every minute, and opens again once the tokens are back', async () => {
  const load = await agent()
  const minute = async (at: number) => {
    const { db, row } = await load()
    return autopilotPause(db, row, at)
  }
  assert.equal(await minute(DAY1), null)
  result = units(250_000)
  assert.equal(await minute(DAY2), 'Autopilot opens nothing: your wallet holds 250,000 $STOCKPIT and it needs 1,000,000. Your exits keep running.')
  assert.equal(toView((await load()).row).autopilotPaused, true)
  await minute(DAY2)
  assert.equal(asked.length, 3)
  result = units(1_000_001)
  assert.equal(await minute(DAY2), null)
  assert.equal(toView((await load()).row).autopilotPaused, false)
})

test('no answer from the chain: the last answer stands', async () => {
  const load = await agent()
  result = undefined
  const first = await load()
  assert.match((await autopilotPause(first.db, first.row, DAY1)) ?? '', /until our server can read your \$STOCKPIT balance/, 'never read before')
  result = units(2_000_000)
  await autopilotPause(first.db, first.row, DAY1)
  result = undefined
  const next = await load()
  assert.equal(await autopilotPause(next.db, next.row, DAY2), null, 'was enough yesterday')
  assert.equal((await load()).row.holder_day, '2026-12-21', 'and is asked again the next minute')
})

test('Ask first is never paused', async () => {
  const load = await agent()
  const { db } = await load()
  await setMode(db, 7, 'ask', 'running', 'n', DAY1)
  assert.equal(toView((await load()).row).autopilotPaused, false)
})
