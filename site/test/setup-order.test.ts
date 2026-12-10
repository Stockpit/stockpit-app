// The /app setup order (10 Dec 2026): steps 02 and 03 open without a wallet, step 04 waits and names the step to go
// back to, and /app#rule opens step 03.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { keyStepWaiting, SETUP_IDS, setupStates, stepFromHash } from '../src/lib/setup-order.ts'

const visitor = { ready: false, funded: false, keyLocked: false, noMarkets: false, ruleProblem: null }

test('without a wallet, markets and rule are open and only the key step waits', () => {
  assert.deepEqual(setupStates(visitor), { wallet: 'now', markets: 'now', rule: 'now', key: 'later' })
})

test('the key step opens only with USDG, a market and a rule that fits', () => {
  const funded = { ...visitor, ready: true, funded: true }
  assert.equal(setupStates(funded).key, 'now')
  assert.equal(setupStates({ ...funded, noMarkets: true }).key, 'later')
  assert.equal(setupStates({ ...funded, ruleProblem: 'Leverage above 5x on SKHYNIXUSD.' }).key, 'later')
  assert.deepEqual(setupStates({ ...funded, keyLocked: true }), { wallet: 'done', markets: 'done', rule: 'done', key: 'done' })
})

test('the key step says what it needs and links back to the step that gives it', () => {
  assert.deepEqual(keyStepWaiting(visitor), { text: 'Connect your wallet and add USDG in step 01 first.', goTo: 'wallet', label: 'Go to step 01' })
  assert.equal(keyStepWaiting({ ...visitor, ready: true })?.goTo, 'wallet')
  assert.equal(keyStepWaiting({ ...visitor, ready: true, funded: true, noMarkets: true })?.goTo, 'markets')
  const rule = keyStepWaiting({ ...visitor, ready: true, funded: true, ruleProblem: 'Leverage above 5x.' })
  assert.equal(rule?.goTo, 'rule')
  assert.match(rule?.text ?? '', /Leverage above 5x\./)
  assert.equal(keyStepWaiting({ ...visitor, ready: true, funded: true }), null)
})

test('a link names a step by its id', () => {
  assert.equal(stepFromHash('#rule', SETUP_IDS), 2)
  assert.equal(stepFromHash('#wallet', SETUP_IDS), 0)
  assert.equal(stepFromHash('', SETUP_IDS), null)
  assert.equal(stepFromHash('#offrouter', SETUP_IDS), null)
})

test('the page title and the plain HTML lead with what works without a wallet', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.match(html, /<title>Stockpit · Write a stock perp rule in plain words, test it on 30 days<\/title>/)
  assert.match(html, /no wallet needed/)
  assert.match(html, /href="\/app#rule"/)
  assert.ok(!html.includes('—'), 'no em dash')
})
