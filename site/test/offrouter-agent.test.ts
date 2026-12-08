// Run: npm test. The fixture is OffRouter's public read of Stockpit's market agent, saved 8 Dec 2026 at 21:20 WIB.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseAgent, pulse, runLine, span } from '../src/data/offrouter-agent.ts'

const raw = JSON.parse(readFileSync(new URL('./fixtures/offrouter-agent-public-2026-12-08.json', import.meta.url), 'utf8'))
const agent = parseAgent(raw)
const LAST_GOOD = 1796737910

test('the public read gives the standing the site shows', () => {
  assert.equal(agent.status, 'active')
  assert.equal(agent.model, 'gemma-4-31b')
  assert.deepEqual(agent.tools, ['fetch_url'])
  assert.equal(agent.goodRuns, 11)
  assert.equal(agent.failedRuns, 5)
  assert.equal(agent.lastGoodRunAt, LAST_GOOD)
  // Three tasks we wrote and three the judge picked, all scored.
  assert.deepEqual(agent.judge, { score: 100, passed: true, at: 1796630136, expiresAt: 1797234936, tasks: 6, ownTasks: 3 })
})

test('credits are USDG in 6 decimals, and every receipt of a run is kept', () => {
  const [latest] = agent.runs
  assert.equal(agent.runs.length, 30)
  assert.equal(latest.at, LAST_GOOD)
  assert.equal(latest.usd, 0.05)
  assert.equal(latest.receipts.length, 5)
  assert.match(latest.receipts[0], /^rcpt-[0-9a-f]{24}$/)
})

test('the pulse counts the next run from the last scheduled one', () => {
  const now = LAST_GOOD + 2 * 3600 + 5 * 60
  assert.deepEqual(pulse(agent, now), ['Awake', 'last good run 2h 5m ago', 'next run in 1h 55m'])
  assert.deepEqual(pulse(agent, LAST_GOOD + 5 * 3600), ['Awake', 'last good run 5h ago', 'next run due now'])
})

test('a stopped agent says so and promises no next run', () => {
  assert.deepEqual(pulse({ ...agent, status: 'paused' }, LAST_GOOD + 60), ['Not running (paused)', 'last good run 1m ago'])
})

test('runs read as words, failures with their reason and what they cost', () => {
  assert.equal(runLine(agent.runs[0]), 'Scheduled read · 5 steps · $0.05')
  assert.equal(runLine(agent.runs[4]), "Scheduled read · failed: the model's server failed · $0.02")
  assert.equal(runLine({ ...agent.runs[4], note: 'something_new' }), 'Scheduled read · failed: something_new · $0.02')
})

test('spans round down to the minute', () => {
  assert.equal(span(30), 'under a minute')
  assert.equal(span(40 * 60 + 59), '40m')
  assert.equal(span(3 * 3600), '3h')
  assert.equal(span(-5), 'under a minute')
})

