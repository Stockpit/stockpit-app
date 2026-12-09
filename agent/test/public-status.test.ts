// GET /api/agent/status for anyone: the team agent's public view, the latest note's receipt and the proof links.
// The team agent below is the public view of #56922 as /api/agent/public returned it on 9 Dec 2026.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PROOF_LINKS, publicStatusBody, TEAM_ACCOUNT } from '../src/public-status.ts'
import type { NoteRow } from '../src/store.ts'

const TEAM = {
  account: 56922,
  markets: [15, 21, 53, 56, 12, 26, 25, 10, 16, 14, 11, 18, 31, 24, 28, 30],
  validUntil: 1798888798,
  rule: { enterAprPct: 15, exitAprPct: 0, sizeUsd: 10, leverage: 10, stopLossPct: 5 },
  status: 'stopped',
  mode: 'server',
  note: 'Stopped by you.',
  updatedAt: 1796367968988,
  createdAt: 1796300753104,
} as const
const NOTE: NoteRow = { text: 'x', source: 'ai', paused: 0, facts: '[]', snapshot: '{}', read_at: 1, made_at: Date.UTC(2026, 11, 9, 8, 30), receipt: 'rcpt-3c551b8aaeb6f61b14a327be' }
const NOW = Date.UTC(2026, 11, 9, 9, 30)

test('anyone sees the team agent, its key validity, the note receipt as JSON and the proof links', () => {
  const b = publicStatusBody(TEAM as never, NOTE, NOW)
  assert.equal(TEAM_ACCOUNT, 56922)
  assert.equal(b.team_agent?.account, 56922)
  assert.equal(b.team_agent?.key_valid, true)
  assert.equal(b.team_agent?.mode, 'server')
  assert.equal(b.market_note?.offrouter_receipt_json, 'https://offrouter.org/v1/private/receipts/rcpt-3c551b8aaeb6f61b14a327be')
  assert.equal(b.market_note?.made_at, '2026-12-09T08:30:00.000Z')
  assert.equal(b.proof, PROOF_LINKS)
})

test('a missing agent or note shows as null, and a code note has no receipt link', () => {
  const b = publicStatusBody(null, { ...NOTE, source: 'code', receipt: null }, NOW)
  assert.equal(b.team_agent, null)
  assert.equal(b.market_note?.offrouter_receipt_json, null)
  assert.equal(publicStatusBody(null, null, NOW).market_note, null)
})

test('the proof files linked are the ones the site publishes', () => {
  for (const url of [PROOF_LINKS.key_lock_withdrawal_refused, PROOF_LINKS.agent_orders_on_its_own]) {
    const file = new URL(`../../site/public${new URL(url).pathname}`, import.meta.url)
    assert.doesNotThrow(() => JSON.parse(readFileSync(file, 'utf8')), url)
  }
})
