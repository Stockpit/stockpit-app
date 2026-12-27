// What holding $STOCKPIT adds (owner, 15 Dec 2026): one list for the server, /token, /roadmap and the API. Amounts may go
// down, never up, and nothing that keeps a trade in check may ever need the token.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { AUTOPILOT_TOKENS, freeForEveryone, holderTiers } from '../src/data/holder-tiers.ts'
import { holdersBody } from '../src/data/public-api.ts'
import { TOKEN_ADDRESS } from '../src/data/stockpit-token.ts'

test('the amounts posted on 15 Dec 2026 have not gone up', () => {
  const posted = [1_000_000, 5_000_000, 15_000_000]
  assert.equal(holderTiers.length, posted.length)
  holderTiers.forEach((t, i) => assert.ok(t.tokens <= posted[i], t.short))
  assert.ok(AUTOPILOT_TOKENS <= posted[0])
})

test('the live extras, and no safety tool is for sale', () => {
  assert.deepEqual(holderTiers.map((t) => t.live), [['Autopilot', 'a vote on what we build'], ['a daily summary in Telegram'], []])
  const extras = holderTiers.flatMap((t) => [...t.live, ...t.planned]).join(' ')
  assert.doesNotMatch(extras, /stop|limit|withdraw|exit|liquidat|ask first/i)
  for (const never of ['Ask first', 'your stop loss, take profit and limits', 'the Stop button', 'withdrawing']) assert.ok(freeForEveryone.includes(never), never)
})

test('/api/v1/holders gives the same list and says it is no claim on income', () => {
  const body = holdersBody()
  assert.equal(body.token.address, TOKEN_ADDRESS)
  assert.deepEqual(body.steps.map((s) => s.tokens), holderTiers.map((t) => t.tokens))
  assert.match(body.terms, /no claim on Stockpit or on any income\. Not financial advice/)
  const spec = JSON.parse(readFileSync(new URL('../public/openapi.json', import.meta.url), 'utf8'))
  assert.deepEqual([...spec.components.schemas.Holders.required].sort(), Object.keys(body).sort())
})

test('no page still says that everything works without the token', () => {
  for (const file of ['../../README.md', '../public/llms.txt', '../src/pages/token-page.tsx', '../src/pages/docs-page.tsx']) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\s+/g, ' ')
    assert.doesNotMatch(text, /same without (it|the token)|free for every wallet/i, file)
    assert.match(text, /1,000,000|AUTOPILOT_TOKENS/, file)
  }
})
