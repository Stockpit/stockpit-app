// The agent belongs to the account (owner, 4 Dec 2026): one row holds the mode, rule, status and lock for every browser
// and the cron, and a removed key can never be saved back.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dropGuards, getAgent, getGuards, linkChat, lockIfChanged, putAgent, putGuard, removeAgent, replaceGuards, runningAgents, serverChats, setMode, setRule, setStatus, wasRemoved } from '../src/store.ts'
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

const guard = (market: number, at = NOW) => ({ market, side: 'short' as const, by: 'rule' as const, at })

test('an Ask first agent is ticked only while it runs and has a position to close', async () => {
  const db = memoryD1()
  await putAgent(db, agent(1, 'ask'), NOW)
  await linkChat(db, 1, 'chat-1')
  const ticked = async () => (await runningAgents(db)).map((r) => r.account)
  assert.deepEqual(await ticked(), [])
  assert.deepEqual(await serverChats(db), [], 'nothing of it depends on the courier yet')

  await putGuard(db, 1, guard(15))
  assert.deepEqual(await ticked(), [1])
  assert.deepEqual(await serverChats(db), ['chat-1'], 'its stop leaves through the courier, so it hears when that is down')
  await setStatus(db, 1, 'stopped', 'Stopped by you.', NOW + 1)
  assert.deepEqual(await ticked(), [], 'stopped means stopped')
})

test('one guard per market, replaced when approved again, dropped only as the tick saw it', async () => {
  const db = memoryD1()
  await putAgent(db, agent(1, 'ask'), NOW)
  await putGuard(db, 1, guard(15))
  const seen = await getGuards(db, 1)
  await putGuard(db, 1, { market: 15, side: 'long', by: 'own', at: NOW + 60_000 })
  await dropGuards(db, 1, seen)
  assert.deepEqual(await getGuards(db, 1), [{ market: 15, side: 'long', by: 'own', at: NOW + 60_000 }], 'approved again while the tick ran: it stays')

  await replaceGuards(db, 1, [guard(3), guard(4)])
  assert.deepEqual((await getGuards(db, 1)).map((g) => g.market).sort(), [3, 4])
  await removeAgent(db, 1, 'pk-1', NOW)
  assert.deepEqual(await getGuards(db, 1), [], 'gone with the agent')
})
