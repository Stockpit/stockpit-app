// Run: npm test. The example in the words box fills every field it names, so trying it shows the feature working.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_RULE } from '../src/lib/agent-rule.ts'
import { ruleFromWords, WORDS_EXAMPLE } from '../src/lib/rule-from-words.ts'

test('the words box example is read in full', () => {
  const r = ruleFromWords(WORDS_EXAMPLE, [], DEFAULT_RULE)
  assert.deepEqual(r.heard, ['Short only', 'Open at 15% a year', 'Size $50', 'Stop at a loss of 5%'])
})
