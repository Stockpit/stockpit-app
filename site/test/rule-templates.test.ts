// Run: npm test. Every template must pass the same checks a typed rule does, on a real Lighter read (NVDA, 1 Dec 2026).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toMarketSpec } from '../src/data/lighter-markets.ts'
import { describeRule, ruleProblem } from '../src/lib/agent-rule.ts'
import { DEFAULT_LIMITS } from '../src/lib/agent-store.ts'
import { RULE_TEMPLATES } from '../src/lib/rule-templates.ts'

const real = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-nvda-trading-2026-12-01.json', import.meta.url), 'utf8'))
const spec = toMarketSpec(real.details, real.fundings)

test('every template is a rule the agent accepts, with the default limits', () => {
  for (const t of RULE_TEMPLATES) assert.equal(ruleProblem(t.rule, spec, DEFAULT_LIMITS), null, t.name)
})

test('every template has a stop and stays at 3x or under', () => {
  for (const t of RULE_TEMPLATES) {
    assert.ok(t.rule.stopLossPct > 0 && t.rule.stopLossPct <= 5, t.name)
    assert.ok(t.rule.leverage <= 3, t.name)
  }
})

test('each template says in words what its numbers are', () => {
  for (const t of RULE_TEMPLATES) {
    const r = t.rule
    assert.ok(t.why.includes(`${r.enterAprPct}% a year`), t.name)
    assert.ok(t.why.includes(`$${r.sizeUsd} at ${r.leverage}x`), t.name)
    assert.ok(t.why.includes(`${r.stopLossPct}% loss`), t.name)
    assert.ok(describeRule(r, ['NVDA']).length > 0)
  }
})
