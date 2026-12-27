// The holder vote (owner, 15 Dec 2026): who may vote, one row per wallet, and the second balance read at the close. Real
// signatures from throwaway keys; Robinhood Chain is a stand-in that answers in the shape of a real eth_call.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { secp256k1 } from '../../site/node_modules/@noble/curves/secp256k1.js'
import { keccak_256 } from '../../site/node_modules/@noble/hashes/sha3.js'
import { bytesToHex, utf8ToBytes } from '../../site/node_modules/@noble/hashes/utils.js'
import { holderVote, readVoteMessage, voteMessage } from '../../site/src/data/holder-vote.ts'
import { castVote, countVotes, voteCount, VoteError } from '../src/vote.ts'
import { memoryD1 } from './memory-d1.ts'

const NOW = Date.parse('2026-12-29T12:00:00Z')
const AFTER = holderVote.closesAt + 60_000
const [price, hours] = holderVote.options

function voter(n: number) {
  const key = new Uint8Array(32).fill(n)
  const wallet = `0x${bytesToHex(keccak_256(secp256k1.getPublicKey(key, false).slice(1)).slice(-20))}`
  const sign = (message: string) => {
    const bytes = utf8ToBytes(message)
    const hash = keccak_256(new Uint8Array([...utf8ToBytes(`\x19Ethereum Signed Message:\n${bytes.length}`), ...bytes]))
    const s = secp256k1.sign(hash, key, { prehash: false, format: 'recovered' })
    return `0x${bytesToHex(s.slice(1))}${(s[0] + 27).toString(16)}`
  }
  const ballot = (option = price, at = NOW) => {
    const message = voteMessage(option, wallet, new Date(at))
    return { message, signature: sign(message) }
  }
  return { wallet, sign, ballot }
}

const held = new Map<string, number>()
beforeEach(() => held.clear())
globalThis.fetch = (async (_url: string, init: RequestInit) => {
  const { data } = (JSON.parse(String(init.body)) as { params: [{ data: string }] }).params[0]
  const n = held.get(`0x${data.slice(-40)}`)
  if (n === undefined) throw new TypeError('fetch failed')
  return new Response(JSON.stringify({ result: '0x' + (BigInt(n) * 10n ** 18n).toString(16).padStart(64, '0') }))
}) as typeof fetch
const refused = (status: number, words: RegExp) => (e: unknown) => e instanceof VoteError && e.status === status && words.test(e.message)

test('a wallet with exactly 1,000,000 votes, one short does not', async () => {
  const db = memoryD1()
  const [a, b] = [voter(1), voter(2)]
  held.set(a.wallet, 1_000_000).set(b.wallet, 999_999)
  const c = await castVote(db, a.ballot(), NOW)
  assert.equal(c.state, 'open')
  assert.deepEqual(c.votes, { 'price-rules': 1, 'trading-hours': 0, 'shared-rules': 0 })
  await assert.rejects(castVote(db, b.ballot(), NOW), refused(403, /needs 1,000,000 \$STOCKPIT in your wallet\. It holds 999,999/))
  assert.equal((await voteCount(db, NOW)).votes['price-rules'], 1)
})

test('a second vote replaces the first, and an older signature never replaces a newer one', async () => {
  const db = memoryD1()
  const a = voter(1)
  held.set(a.wallet, 2_000_000)
  await castVote(db, a.ballot(price, NOW), NOW)
  assert.deepEqual((await castVote(db, a.ballot(hours, NOW + 1000), NOW + 1000)).votes, { 'price-rules': 0, 'trading-hours': 1, 'shared-rules': 0 })
  assert.equal((await castVote(db, a.ballot(price, NOW), NOW + 2000)).votes['trading-hours'], 1, 'the old message sent again changes nothing')
})

test('refused: another wallet signed, changed words, old or future time, a broken signature, missing fields', async () => {
  const db = memoryD1()
  const [a, b] = [voter(1), voter(2)]
  held.set(a.wallet, 5_000_000).set(b.wallet, 5_000_000)
  const good = a.ballot()
  await assert.rejects(castVote(db, { ...good, signature: b.sign(good.message) }, NOW), refused(403, /not from the wallet/))
  const other = good.message.replace('price-rules (Price rules)', 'price-rules (Trading hours)')
  await assert.rejects(castVote(db, { message: other, signature: a.sign(other) }, NOW), refused(400, /not a message for the current vote/))
  await assert.rejects(castVote(db, a.ballot(price, NOW - 11 * 60_000), NOW), refused(400, /too old/))
  await assert.rejects(castVote(db, a.ballot(price, NOW + 11 * 60_000), NOW), refused(400, /too far ahead/))
  await assert.rejects(castVote(db, { ...good, signature: '0x12' }, NOW), refused(400, /could not be read/))
  await assert.rejects(castVote(db, {}, NOW), refused(400, /are needed/))
  assert.equal(readVoteMessage(good.message.replace(holderVote.id, 'another-vote')), null, 'a signature for another vote')
  assert.deepEqual(Object.values((await voteCount(db, NOW)).votes), [0, 0, 0])
})

test('no answer from the chain saves nothing and says so', async () => {
  const db = memoryD1()
  await assert.rejects(castVote(db, voter(1).ballot(), NOW), refused(503, /was not saved/))
  assert.deepEqual(Object.values((await voteCount(db, NOW)).votes), [0, 0, 0])
})

test('at the close every balance is read again: the same tokens moved between wallets count once', async () => {
  const db = memoryD1()
  const [a, b, c] = [voter(1), voter(2), voter(3)]
  for (const v of [a, b, c]) {
    held.set(v.wallet, 1_000_000)
    await castVote(db, v.ballot(v === c ? hours : price), NOW)
  }
  await countVotes(db, NOW)
  assert.equal((await voteCount(db, NOW)).votes['price-rules'], 2, 'nothing is counted before the close')
  held.set(a.wallet, 0)
  held.delete(c.wallet)
  await assert.rejects(castVote(db, b.ballot(hours, AFTER), AFTER), refused(403, /closed/))
  await countVotes(db, AFTER)
  const half = await voteCount(db, AFTER)
  assert.equal(half.state, 'counting', 'one wallet could not be read yet')
  assert.deepEqual(half.votes, { 'price-rules': 1, 'trading-hours': 1, 'shared-rules': 0 })
  held.set(c.wallet, 1_500_000)
  await countVotes(db, AFTER + 60_000)
  held.set(b.wallet, 0)
  await countVotes(db, AFTER + 120_000)
  const done = await voteCount(db, AFTER + 120_000)
  assert.equal(done.state, 'closed')
  assert.deepEqual(done.votes, { 'price-rules': 1, 'trading-hours': 1, 'shared-rules': 0 }, 'selling after the count changes nothing')
})

test('the words: no dash, no promise, and what it costs', () => {
  const m = voteMessage(price, voter(1).wallet, new Date(NOW))
  assert.match(m, /sends nothing and costs nothing/)
  assert.doesNotMatch([m, holderVote.question, ...holderVote.options.map((o) => o.about)].join(' '), /—|\bsafe|profit(?! is required)|guarante/i)
})
