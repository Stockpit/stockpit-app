// What the panel says is not saved yet.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_RULE } from '@/lib/agent-rule'
import { ruleChanges } from '@/lib/rule-changes'

test('only what differs is named', () => {
  assert.deepEqual(ruleChanges(DEFAULT_RULE, DEFAULT_RULE), [])
  assert.deepEqual(ruleChanges(DEFAULT_RULE, { ...DEFAULT_RULE, only: 'short', sizeUsd: 25 }), ['short only', 'size $25'])
})

test('taking something away is a change too; a take profit of 0 is none', () => {
  const from = { ...DEFAULT_RULE, only: 'long' as const, takeProfitPct: 10 }
  assert.deepEqual(ruleChanges(from, DEFAULT_RULE), ['either side', 'no take profit'])
  assert.deepEqual(ruleChanges(DEFAULT_RULE, { ...DEFAULT_RULE, takeProfitPct: 0 }), [])
})
