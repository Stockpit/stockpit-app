// What the site may see of a stored agent. "Open with wallet" (4 Dec 2026) counts trades from when the agent was first
// handed to the server, so the view carries that time, and still never the sealed seed.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toPublicView, toView, type AgentRow } from '../src/store.ts'

const row: AgentRow = {
  account: 56922,
  wallet: '0x7e5f4552091a69125d5dfcb7b8c2659029395bdf',
  slot: 5,
  pubkey: 'pk',
  seed_sealed: 'sealed-seed',
  markets: '[15,3]',
  valid_until: 1798848000,
  rule: '{"enterAprPct":15}',
  limits: '{"maxPositionUsd":50}',
  status: 'running',
  mode: 'server',
  note: 'Running.',
  day: null,
  day_equity: null,
  created_at: 1764764700000,
  updated_at: 1764815520000,
  chat_id: '123',
  failing_since: null,
  failing_told: 0,
  holder_day: null,
}

test('the view carries when the agent came to the server, and no seed or wallet', () => {
  const v = toView(row)
  assert.equal(v.createdAt, 1764764700000)
  assert.deepEqual(v.markets, [15, 3])
  assert.equal(v.telegramLinked, true)
  const text = JSON.stringify(v)
  assert.ok(!text.includes('sealed-seed'))
  assert.ok(!text.includes(row.wallet))
})

test('the public view (no signature) shows status, mode, markets, rule and dates, and nothing private', () => {
  const v = toPublicView(row)
  assert.deepEqual(Object.keys(v).sort(), ['account', 'createdAt', 'markets', 'mode', 'note', 'rule', 'status', 'stopping', 'updatedAt', 'validUntil'])
  assert.equal(v.status, 'running')
  const text = JSON.stringify(v)
  for (const secret of ['sealed-seed', row.wallet, 'pk', 'maxPositionUsd', '"123"']) assert.ok(!text.includes(secret), secret)
})
