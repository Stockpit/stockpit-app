// Who closes an open position, as /app says it (owner, 15 Dec 2026: the stop of an Ask first agent must work with the page
// closed). NVDA's market data is the real Lighter read of 1 Dec 2026.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toMarketSpec } from '../src/data/lighter-markets.ts'
import { DEFAULT_RULE, exitProposal, type OrderPlan } from '../src/lib/agent-rule.ts'
import { exitWatch, serverCloses } from '../src/lib/exit-watch.ts'

const real = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-nvda-trading-2026-12-01.json', import.meta.url), 'utf8'))
const spec = (fundingAprPct: number) => ({ ...toMarketSpec(real.details, real.fundings), fundingAprPct })
const rule = { ...DEFAULT_RULE, exitAprPct: 5, stopLossPct: 5, takeProfitPct: 10 }
const guard = (by: 'rule' | 'own', side: 'long' | 'short' = 'short') => ({ market: 15, side, by, at: 0 })
const held = { market: 15, side: 'short' as const }
const agent = (over: object = {}) => ({ status: 'running' as const, mode: 'ask' as const, rule, guards: [guard('rule')], ...over })

test('the sentence names who closes it and at what', () => {
  assert.deepEqual(exitWatch(agent(), held), { closes: 'server', text: 'Our server closes it at your stop, take profit or close level, also with every page closed. To close it sooner, press Stop.' })
  assert.match(exitWatch(agent({ rule: { ...rule, takeProfitPct: 0 } }), held).text, /at your stop or close level,/)
  assert.match(exitWatch(agent({ guards: [guard('own')] }), held).text, /^Your own order\. Our server closes it at your stop or take profit,/)
  assert.equal(exitWatch(agent({ mode: 'server', guards: [] }), held).closes, 'server')
})

test('no promise where our server does not watch: opened elsewhere, on the other side, or stopped', () => {
  assert.equal(exitWatch(agent({ guards: [] }), held).closes, 'page')
  assert.equal(exitWatch(agent({ guards: [guard('rule', 'long')] }), held).closes, 'page')
  assert.equal(exitWatch(agent({ guards: undefined }), held).closes, 'page', 'an answer from before this change')
  assert.equal(exitWatch(agent({ status: 'stopped' }), held).closes, 'nobody')
})

test('after Stop our server keeps closing until nothing is open, and the card says so', () => {
  const w = exitWatch(agent({ status: 'stopped', stopping: true, guards: [] }), held)
  assert.equal(w.closes, 'server')
  assert.match(w.text, /You pressed Stop and this is not closed yet\. Our server tries again every minute/)
})

test('a close needs no approval only when our server sends it itself', () => {
  const position = { base: -0.0631, entry: 158.64, unrealizedPnl: 0, liquidationPrice: 180 }
  const reading = (funding: number, pnl = 0) => ({ specs: [spec(funding)], account: { positions: new Map([[15, { ...position, unrealizedPnl: pnl }]]) } }) as never
  const close = exitProposal(rule, spec(2), position) as OrderPlan
  assert.equal(close.kind, 'close')
  assert.equal(serverCloses(close, reading(2), rule, [guard('rule')]), true)
  assert.equal(serverCloses(close, reading(2), rule, []), false, 'not opened through Stockpit')
  assert.equal(serverCloses(close, reading(2), rule, [guard('own')]), false, 'own order: the close level is only a proposal')
  assert.equal(serverCloses(close, reading(2, -0.6), rule, [guard('own')]), true, 'own order past its stop')
  assert.equal(serverCloses({ ...close, kind: 'open' }, reading(2), rule, [guard('rule')]), false)
})
