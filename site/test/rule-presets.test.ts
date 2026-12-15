// The quick rule choices beside the agent change one number and nothing else.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { presetChoices, presetValue, rulePresets, withPreset } from '@/data/rule-presets'
import { DEFAULT_RULE, type CarryRule } from '@/lib/agent-rule'

const preset = (field: string) => rulePresets.find((p) => p.field === field)!

test('a choice changes only its own number', () => {
  assert.deepEqual(withPreset(DEFAULT_RULE, 'sizeUsd', 25), { ...DEFAULT_RULE, sizeUsd: 25 })
  const shortOnly: CarryRule = { ...DEFAULT_RULE, only: 'short', takeProfitPct: 5 }
  assert.deepEqual(withPreset(shortOnly, 'leverage', 3), { ...shortOnly, leverage: 3 })
})

test('no take profit takes the field away, so the saved rule is the same as one that never had it', () => {
  assert.deepEqual(withPreset({ ...DEFAULT_RULE, takeProfitPct: 5 }, 'takeProfitPct', null), DEFAULT_RULE)
  assert.equal(presetValue(DEFAULT_RULE, 'takeProfitPct'), null)
  assert.equal(presetValue({ ...DEFAULT_RULE, takeProfitPct: 0 }, 'takeProfitPct'), null)
})

test("the rule's own number is always among the choices, in order", () => {
  assert.deepEqual(presetChoices(preset('leverage'), 7), [3, 5, 7, 10])
  assert.deepEqual(presetChoices(preset('leverage'), 5), [3, 5, 10])
  assert.deepEqual(presetChoices(preset('takeProfitPct'), 8), [null, 5, 8, 10])
})

test('every choice is one the default limits take', () => {
  for (const p of rulePresets) for (const v of p.values) assert.ok(v === null ? p.field === 'takeProfitPct' : v > 0)
  assert.equal(preset('takeProfitPct').text(null), 'None')
})
