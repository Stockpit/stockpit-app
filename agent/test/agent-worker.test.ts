// cd agent && npm test
// Server pieces that need no network: sealing seeds, reading a key's lock from Lighter's documented /apikeys reply,
// and turning courier answers into receipt lines. The courier answers below are the shapes courier/index.ts returns.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { courierSend } from '../src/courier.ts'
import { KeyCheckError, lockFromReply } from '../src/lighter-key-check.ts'
import { openSeed, sealSeed } from '../src/seal.ts'

const SECRET = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i * 7 + 1)))
const SEED = 'ab'.repeat(32)

test('a sealed seed opens only with the same secret, account and slot', async () => {
  const sealed = await sealSeed(SECRET, 56922, 5, SEED)
  assert.ok(!sealed.includes(SEED), 'the seed is not stored in clear')
  assert.equal(await openSeed(SECRET, 56922, 5, sealed), SEED)
  await assert.rejects(openSeed(SECRET, 56922, 6, sealed), 'moved to another slot')
  await assert.rejects(openSeed(SECRET, 1, 5, sealed), 'moved to another account')
  const other = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)))
  await assert.rejects(openSeed(other, 56922, 5, sealed), 'another secret')
  assert.notEqual(await sealSeed(SECRET, 56922, 5, SEED), sealed, 'a fresh random IV each time')
  await assert.rejects(sealSeed('c2hvcnQ=', 1, 1, SEED), /32 bytes/)
})

const NOW = 1796100000
// Shape from docs.lighter.xyz api-keys "Reading restrictions"; account and key from the 1 Dec $2 test.
const reply = (restrictions?: object) => ({
  code: 200,
  api_keys: [{ account_index: 56922, api_key_index: 4, nonce: 7, public_key: '6DB9a24b', transaction_time: 1, ...(restrictions ? { restrictions } : {}) }],
})

test('a key locked to markets and a future date is accepted', () => {
  const lock = lockFromReply(reply({ market_ids: [15], series: [], allowed_ips: [], valid_until: NOW + 3600 }), 56922, 4, NOW)
  assert.deepEqual(lock, { pubkey: '6db9a24b', markets: [15], validUntil: NOW + 3600, allowedIps: [] })
})

test('keys the server must refuse', () => {
  const refuse = (r: Parameters<typeof lockFromReply>[0], re: RegExp, slot = 4) =>
    assert.throws(() => lockFromReply(r, 56922, slot, NOW), (e) => e instanceof KeyCheckError && re.test(e.message))
  refuse({ code: 20013, message: 'invalid auth: expired token' }, /refused the key's login \(20013 invalid auth/)
  refuse(reply(), /did not show the key lock/, 4)
  refuse(reply({ market_ids: [], valid_until: NOW + 3600 }), /not locked to markets/)
  refuse(reply({ market_ids: [15], valid_until: 0 }), /no expiry or has expired/)
  refuse(reply({ market_ids: [15], valid_until: NOW - 1 }), /no expiry or has expired/)
  refuse(reply({ market_ids: [15], valid_until: NOW + 1 }), /no key #5/, 5)
})

test('courier answers become receipt lines', async () => {
  const env = { COURIER_URL: 'https://courier.test', COURIER_REGION: 'ap-northeast-1', COURIER_SECRET: 's' }
  const seen: RequestInit[] = []
  const answer = (status: number, body: unknown) => {
    globalThis.fetch = (async (_u: string, init: RequestInit) => {
      seen.push(init)
      return new Response(JSON.stringify(body), { status })
    }) as typeof fetch
  }
  const send = courierSend(env)

  answer(200, { code: 200, tx_hash: 'abc' })
  assert.deepEqual(await send(14, '{"x":1}'), { code: 200, tx_hash: 'abc' })
  const h = seen[0].headers as Record<string, string>
  assert.equal(h['x-region'], 'ap-northeast-1')
  assert.equal(h['x-courier-key'], 's')
  assert.deepEqual(JSON.parse(String(seen[0].body)), { tx_type: 14, tx_info: '{"x":1}' })

  answer(400, { code: 21739, message: 'not enough margin' })
  assert.deepEqual(await send(14, '{}'), { code: 21739, message: 'not enough margin' }, "Lighter's refusal passes through")

  answer(403, { error: 'tx_type_not_allowed', tx_type: 13 })
  assert.deepEqual(await send(13, '{}'), { code: 403, message: 'courier: tx_type_not_allowed' })

  answer(401, { error: 'unauthorized' })
  assert.deepEqual(await send(14, '{}'), { code: 401, message: 'courier: unauthorized' })
})
