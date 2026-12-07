// The agent belongs to the account (owner, 4 Dec 2026): one row holds the mode, rule, status and lock for every browser
// and the cron, and a removed key can never be saved back.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getAgent, lockIfChanged, putAgent, removeAgent, runningAgents, setMode, setRule, wasRemoved } from '../src/store.ts'
import { memoryD1 } from './memory-d1.ts'

const NOW = 1_796_100_000_000
const agent = (account: number, mode: 'ask' | 'server') => ({
  account,
  wallet: `0x${String(account).padStart(40, '0')}`,
  slot: 5,
  pubkey: `pk-${account}`,
  seed_sealed: 'sealed',
  markets: '[15]',
  valid_until: 1_900_000_000,
  rule: '{}',
  limits: '{}',
  status: 'running' as const,
  mode,
})

test('the cron trades only running agents set to run on their own', async () => {
  const db = memoryD1()
  await putAgent(db, agent(1, 'server'), NOW)
  await putAgent(db, agent(2, 'ask'), NOW)
  assert.deepEqual(
    (await runningAgents(db)).map((r) => r.account),
    [1],
  )

  await setMode(db, 2, 'server', 'running', 'Running on its own.', NOW + 1)
  assert.deepEqual((await runningAgents(db)).map((r) => r.account).sort(), [1, 2])

  await setMode(db, 1, 'ask', 'stopped', 'Stopped.', NOW + 2)
  assert.deepEqual(
    (await runningAgents(db)).map((r) => r.account),
    [2],
  )
  const one = await getAgent(db, 1)
  assert.equal(one?.mode, 'ask')
  assert.equal(one?.status, 'stopped')
})

test('a saved rule is the one every browser and the cron read next', async () => {
  const db = memoryD1()
  await putAgent(db, agent(1, 'ask'), NOW)
  await setRule(db, 1, '{"enterAprPct":20}', '{"maxPositionUsd":40}', NOW + 1)
  const row = await getAgent(db, 1)
  assert.equal(row?.rule, '{"enterAprPct":20}')
  assert.equal(row?.limits, '{"maxPositionUsd":40}')
})

test('Lock again writes only when the markets or the date changed', async () => {
  const db = memoryD1()
  await putAgent(db, agent(1, 'ask'), NOW)
  const row = (await getAgent(db, 1))!
  await lockIfChanged(db, row, [15], 1_900_000_000, NOW + 1)
  assert.equal((await getAgent(db, 1))?.updated_at, NOW, 'same lock, no write')

  await lockIfChanged(db, row, [15, 3], 1_950_000_000, NOW + 2)
  const after = await getAgent(db, 1)
  assert.equal(after?.markets, '[15,3]')
  assert.equal(after?.valid_until, 1_950_000_000)
  assert.equal(after?.updated_at, NOW + 2)
})

test('a removed key is gone from the server and remembered, other keys are not', async () => {
  const db = memoryD1()
  await putAgent(db, agent(1, 'server'), NOW)
  await removeAgent(db, 1, 'pk-1', NOW + 1)
  assert.equal(await getAgent(db, 1), null)
  assert.equal(await wasRemoved(db, 1, 'pk-1'), true)
  assert.equal(await wasRemoved(db, 1, 'pk-new'), false)
  assert.equal(await wasRemoved(db, 2, 'pk-1'), false)
  // Removing twice (two tabs) is fine.
  await removeAgent(db, 1, 'pk-1', NOW + 2)
  assert.equal(await wasRemoved(db, 1, 'pk-1'), true)
})
