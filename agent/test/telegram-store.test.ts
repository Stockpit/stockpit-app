// Telegram is per user: a one-time code links one chat to one agent, and a chat only ever sees the agent it is linked to.
// Runs the real migrations on an in-memory SQLite (node:sqlite) behind a small stand-in for the D1 calls store.ts uses.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { agentByChat, forgetAgent, getAgent, linkChat, outageIfChanged, putAgent, putLinkCode, takeLinkCode } from '../src/store.ts'

type Arg = string | number | null

function memoryD1(): D1Database {
  const sql = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const f of readdirSync(dir).sort()) sql.exec(readFileSync(new URL(f, dir), 'utf8'))
  const statement = (query: string, args: Arg[] = []) => ({
    bind: (...next: Arg[]) => statement(query, next),
    first: async () => (sql.prepare(query).get(...args) as unknown) ?? null,
    all: async () => ({ results: sql.prepare(query).all(...args) }),
    run: async () => {
      sql.prepare(query).run(...args)
      return { success: true }
    },
  })
  return {
    prepare: (query: string) => statement(query),
    batch: async (list: ReturnType<typeof statement>[]) => Promise.all(list.map((s) => s.run())),
  } as unknown as D1Database
}

const agent = (account: number) => ({
  account,
  wallet: `0x${String(account).padStart(40, '0')}`,
  slot: 5,
  pubkey: 'ab',
  seed_sealed: 'sealed',
  markets: '[15]',
  valid_until: 1_900_000_000,
  rule: '{}',
  limits: '{}',
  status: 'running' as const,
})

const NOW = 1_796_100_000_000
const ALICE = '111'
const BOB = '222'

test('two users, two chats: each chat sees only its own agent', async () => {
  const db = memoryD1()
  await putAgent(db, agent(1000), NOW)
  await putAgent(db, agent(2000), NOW)
  await putLinkCode(db, 'code-a', 1000, NOW + 900_000, NOW)
  await putLinkCode(db, 'code-b', 2000, NOW + 900_000, NOW)

  const a = await takeLinkCode(db, 'code-a', NOW)
  const b = await takeLinkCode(db, 'code-b', NOW)
  assert.equal(a, 1000)
  assert.equal(b, 2000)
  await linkChat(db, a as number, ALICE)
  await linkChat(db, b as number, BOB)

  assert.equal((await agentByChat(db, ALICE))?.account, 1000)
  assert.equal((await agentByChat(db, BOB))?.account, 2000)
  assert.equal(await agentByChat(db, '333'), null, 'a chat that never linked sees nothing')
})

test('a code works once, and not after it expires', async () => {
  const db = memoryD1()
  await putAgent(db, agent(1000), NOW)
  await putLinkCode(db, 'once', 1000, NOW + 900_000, NOW)
  assert.equal(await takeLinkCode(db, 'once', NOW), 1000)
  assert.equal(await takeLinkCode(db, 'once', NOW), null, 'already used')

  await putLinkCode(db, 'late', 1000, NOW + 900_000, NOW)
  assert.equal(await takeLinkCode(db, 'late', NOW + 900_001), null, 'expired')
  assert.equal(await takeLinkCode(db, 'late', NOW), null, 'an expired code is deleted when tried')
  assert.equal(await takeLinkCode(db, 'never-made', NOW), null)
})

test('a new code drops the older ones for that account only', async () => {
  const db = memoryD1()
  await putLinkCode(db, 'old-a', 1000, NOW + 900_000, NOW)
  await putLinkCode(db, 'b', 2000, NOW + 900_000, NOW)
  await putLinkCode(db, 'new-a', 1000, NOW + 900_000, NOW)
  assert.equal(await takeLinkCode(db, 'old-a', NOW), null)
  assert.equal(await takeLinkCode(db, 'new-a', NOW), 1000)
  assert.equal(await takeLinkCode(db, 'b', NOW), 2000, "another user's code stays")
})

test('one chat follows one agent: relinking moves it, the other agent loses it', async () => {
  const db = memoryD1()
  await putAgent(db, agent(1000), NOW)
  await putAgent(db, agent(2000), NOW)
  await linkChat(db, 1000, ALICE)
  await linkChat(db, 2000, ALICE)
  assert.equal((await agentByChat(db, ALICE))?.account, 2000)
  await linkChat(db, 1000, BOB)
  assert.equal((await agentByChat(db, BOB))?.account, 1000)
  assert.equal((await agentByChat(db, ALICE))?.account, 2000, "Bob linking agent 1000 does not touch Alice's link")
})

test('forgetting an agent ends its chat link', async () => {
  const db = memoryD1()
  await putAgent(db, agent(1000), NOW)
  await linkChat(db, 1000, ALICE)
  await forgetAgent(db, 1000)
  assert.equal(await agentByChat(db, ALICE), null)
})

test('outage state: written only when it changes, and cleared by a new hand-over', async () => {
  const db = memoryD1()
  await putAgent(db, agent(1000), NOW)
  const row = (await getAgent(db, 1000))!
  assert.equal(row.failing_since, null)
  assert.equal(row.failing_told, 0)

  await outageIfChanged(db, row, NOW, false)
  await outageIfChanged(db, row, NOW, true)
  const stored = (await getAgent(db, 1000))!
  assert.equal(stored.failing_since, NOW)
  assert.equal(stored.failing_told, 1)

  await putAgent(db, agent(1000), NOW + 1)
  const again = (await getAgent(db, 1000))!
  assert.equal(again.failing_since, null, 'a fresh hand-over starts with no outage')
  assert.equal(again.failing_told, 0)
})
