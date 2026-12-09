// The proof must be readable without JavaScript (checkers fetch pages with curl): index.html, served for every route,
// carries it in plain HTML, and each proof file it links must exist and say what the HTML says.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const noscript = html.slice(html.indexOf('<noscript>'), html.indexOf('</noscript>'))

test('index.html carries the proof in plain HTML, outside the app root', () => {
  assert.ok(noscript.length > 0, 'a noscript block')
  for (const needle of ['71003', '1.761252', '#56922', '/api/agent/status', 'github.com/Stockpit/stockpit-app']) assert.ok(noscript.includes(needle), needle)
  assert.ok(!noscript.includes('—'), 'no em dash')
})

test('every proof file linked from the HTML exists and matches it', () => {
  const files = [...noscript.matchAll(/href="(\/proof\/[^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(files, ['/proof/key-lock-2026-12-09.json', '/proof/agent-orders-56922-2026-12-03.json'])
  for (const f of files) assert.ok(existsSync(new URL(`../public${f}`, import.meta.url)), f)
  const lock = JSON.parse(readFileSync(new URL('../public/proof/key-lock-2026-12-09.json', import.meta.url), 'utf8'))
  assert.equal(lock.steps[1].lighter_reply.code, 71003)
  assert.equal(lock.account_collateral_usdg.after, '1.761252')
})
