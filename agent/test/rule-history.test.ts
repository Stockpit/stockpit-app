// Run: npm test. Rule versions: a change writes one receipt with the old and new rule in words; the same rule writes none.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_RULE } from '../../site/src/lib/agent-rule.ts'
import { DEFAULT_LIMITS } from '../../site/src/lib/agent-store.ts'
import { firstRuleText, ruleChangeReceipt } from '../src/rule-history.ts'
import { addReceipt, putAgent, recentReceipts } from '../src/store.ts'
import { memoryD1 } from './memory-d1.ts'

const AT = 1_796_100_000_000
const before = { rule: DEFAULT_RULE, limits: DEFAULT_LIMITS }

test('saving the same rule, even with its fields in another order, records nothing', () => {
  const reordered = { rule: { stopLossPct: 5, leverage: 10, sizeUsd: 10, exitAprPct: 0, enterAprPct: 15 }, limits: { dailyLossPct: 5, maxPositionUsd: 100 } }
  assert.equal(ruleChangeReceipt(before, reordered, ['NVDA'], AT), null)
})

test('a change records both versions in words', () => {
  const r = ruleChangeReceipt(before, { rule: { ...DEFAULT_RULE, only: 'short', stopLossPct: 3 }, limits: { ...DEFAULT_LIMITS, maxPositionUsd: 50 } }, ['NVDA'], AT)
  assert.ok(r)
  assert.equal(r.action, 'Rule changed')
  assert.equal(r.at, AT)
  assert.deepEqual(r.sent, [])
  const [was, now] = r.reason.split('\n')
  assert.match(was, /^Before: Watch NVDA\. .*Positions up to \$100\./)
  assert.match(now, /^Now: Watch NVDA\. .*short.*Positions up to \$50\./)
})

test('the receipt goes into the same log the app and Telegram read', async () => {
  const db = memoryD1()
  await putAgent(db, { account: 7, wallet: '0x' + '7'.padStart(40, '0'), slot: 5, pubkey: 'ab', seed_sealed: 's', markets: '[15]', valid_until: 1_900_000_000, rule: '{}', limits: '{}', status: 'running', mode: 'ask' }, AT)
  const r = ruleChangeReceipt(before, { rule: { ...DEFAULT_RULE, leverage: 3 }, limits: DEFAULT_LIMITS }, ['NVDA'], AT + 1)!
  await addReceipt(db, 7, r)
  const [latest] = await recentReceipts(db, 7, 1)
  assert.equal(latest.action, 'Rule changed')
  assert.match(firstRuleText(DEFAULT_RULE, DEFAULT_LIMITS, ['NVDA']), /^Rule: Watch NVDA\./)
})
