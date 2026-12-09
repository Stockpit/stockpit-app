// cd agent && npm test
// The OffRouter call for the market note, with fetch replaced by a stand-in. The reply below is shaped as
// https://docs.offrouter.org describes it (7 Dec 2026): an OpenAI chat completion, the charge in X-OffRouter-Charge-USD
// and the receipt id in X-OffRouter-Receipt. Plus the note's storage on the real migrations.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NOTE_MODEL, type AskModel } from '../src/market-note.ts'
import { askOffRouter, noModel, OFFROUTER_CHAT_URL } from '../src/offrouter.ts'
import { getNote, putNote, usdOn } from '../src/store.ts'
import { memoryD1 } from './memory-d1.ts'

const messages = [{ role: 'user', content: 'MU: shorts collect 12.0% a year' }] as Parameters<AskModel>[0]

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  const seen: { url?: string; init?: RequestInit } = {}
  const send = (async (url: string, init: RequestInit) => {
    seen.url = url
    seen.init = init
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
  }) as unknown as typeof fetch
  return { send, seen }
}

const completion = { id: 'chatcmpl-9f2', choices: [{ message: { role: 'assistant', content: 'Shorts collect 12.0% a year on MU.' } }] }

test('asks gemma-4-31b with the key, at most 200 tokens, and reads text, charge and receipt', async () => {
  const { send, seen } = reply(200, completion, { 'x-offrouter-charge-usd': '0.000141', 'x-offrouter-receipt': 'chatcmpl-9f2' })
  const r = await askOffRouter('off_sk_test', send)(messages)
  assert.deepEqual(r, { text: 'Shorts collect 12.0% a year on MU.', usd: 0.000141, receipt: 'chatcmpl-9f2' })
  assert.equal(seen.url, OFFROUTER_CHAT_URL)
  assert.equal((seen.init?.headers as Record<string, string>).authorization, 'Bearer off_sk_test')
  assert.deepEqual(JSON.parse(String(seen.init?.body)), { model: NOTE_MODEL, max_tokens: 200, messages })
})

test('a missing charge is unknown, not free; a receipt id that is not plain is dropped', async () => {
  const { send } = reply(200, completion, { 'x-offrouter-receipt': '../keys/me' })
  const r = await askOffRouter('off_sk_test', send)(messages)
  assert.deepEqual([r.usd, r.receipt], [null, null])
})

test('an error status throws, so the note falls back to code', async () => {
  const { send } = reply(403, '{"error":{"code":"key_paused"}}')
  await assert.rejects(askOffRouter('off_sk_test', send)(messages), /OffRouter: HTTP 403 .*key_paused/)
})

test('without a key nothing is asked and nothing is spent', async () => {
  assert.deepEqual(await noModel(messages), { text: null, usd: 0, receipt: null })
})

test('storage: the note keeps its receipt, the spend adds up per day, a free note writes no spend row', async () => {
  const db = memoryD1()
  const day = '2026-12-07'
  const row = { text: 'A', source: 'ai' as const, paused: 0, facts: '[]', snapshot: '{}', read_at: 1, receipt: 'chatcmpl-9f2' }
  await putNote(db, row, 0.000141, day, 10)
  await putNote(db, { ...row, text: 'B', receipt: 'chatcmpl-a01' }, 0.000159, day, 20)
  const n = await getNote(db)
  assert.deepEqual([n?.text, n?.receipt, n?.made_at], ['B', 'chatcmpl-a01', 20])
  assert.ok(Math.abs((await usdOn(db, day)) - 0.0003) < 1e-12)
  await putNote(db, { ...row, text: 'C', source: 'code', receipt: null }, 0, '2026-12-08', 30)
  assert.equal((await getNote(db))?.receipt, null)
  assert.equal(await usdOn(db, '2026-12-08'), 0)
})
