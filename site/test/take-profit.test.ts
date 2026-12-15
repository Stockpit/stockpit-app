// node --test test/*.test.ts
// The profit target (owner, 12 Dec 2026: there is a stop loss, so what about a profit stop?). Same real NVDA read and
// account as agent-rule.test.ts; a case changes only the funding rate or the open position and says so.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toMarketSpec } from '../src/data/lighter-markets.ts'
import { toTradingAccount } from '../src/data/lighter-trading.ts'
import { carryRuleFrom, DEFAULT_RULE, describeRule, propose, ruleProblem, type CarryRule, type OrderPlan } from '../src/lib/agent-rule.ts'
import { profitPriceFor, ticketFacts } from '../src/lib/order-ticket.ts'
import { ruleFromWords } from '../src/lib/rule-from-words.ts'

const real = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-nvda-trading-2026-12-01.json', import.meta.url), 'utf8'))
const spec = toMarketSpec(real.details, real.fundings)
const acct = toTradingAccount(real.account)
const view = { equity: acct.equity, available: acct.available, dayStartEquity: acct.equity }
const limits = { maxPositionUsd: 100, dailyLossPct: 5 }
const withFunding = (apr: number) => ({ ...spec, fundingAprPct: apr })
const rule: CarryRule = { ...DEFAULT_RULE, takeProfitPct: 10 }
// 0.0631 NVDA at 158.64 is $10.01 of entry value, so a pnl of 1.1 is a gain of 11.0%.
const shortPos = (pnl: number) => ({ base: -0.0631, entry: 158.64, unrealizedPnl: pnl, liquidationPrice: 180 })
const longPos = (pnl: number) => ({ base: 0.0631, entry: 158.64, unrealizedPnl: pnl, liquidationPrice: 140 })
const asPlan = (p: ReturnType<typeof propose>) => {
  assert.ok('side' in p, `expected an order, got ${p.kind}: ${p.reason}`)
  return p as OrderPlan
}

test('a short up 11% with a 10% take profit closes, reduce-only, and says why', () => {
  const p = asPlan(propose(rule, limits, withFunding(20), shortPos(1.1), view))
  assert.equal(p.kind, 'close')
  assert.equal(p.side, 'short')
  assert.equal(p.isAsk, false, 'closing a short buys')
  assert.equal(p.reduceOnly, true)
  assert.equal(p.baseInt, 631)
  assert.match(p.reason, /Up 11\.0% from entry\. Your take profit is 10\.0%\./)
})

test('a long up 11% closes by selling', () => {
  const p = asPlan(propose(rule, limits, withFunding(-20), longPos(1.1), view))
  assert.equal(p.kind, 'close')
  assert.equal(p.side, 'long')
  assert.equal(p.isAsk, true, 'closing a long sells')
  assert.match(p.reason, /Up 11\.0% from entry/)
})

test('up 5% with funding still high: hold, the target is not reached', () => {
  const p = propose(rule, limits, withFunding(20), shortPos(0.5), view)
  assert.equal(p.kind, 'hold')
  assert.match(p.reason, /Holding the short/)
})

test('exactly on the target closes', () => {
  // 10% of the entry value 0.0631 * 158.64 = 10.010...
  const p = propose(rule, limits, withFunding(20), shortPos(0.0631 * 158.64 * 0.1), view)
  assert.equal(p.kind, 'close')
})

test('no funding rate from Lighter: the take profit still closes, like the stop', () => {
  const p = asPlan(propose(rule, limits, { ...spec, fundingAprPct: null }, shortPos(1.1), view))
  assert.equal(p.kind, 'close')
  assert.match(p.reason, /Up 11\.0%/)
})

test('no funding rate, under the target: hold, and say the stop and the take profit are checked', () => {
  const p = propose(rule, limits, { ...spec, fundingAprPct: null }, shortPos(0.1), view)
  assert.equal(p.kind, 'hold')
  assert.match(p.reason, /only your stop and take profit are checked/)
})

test('funding turning against the position still closes it before the target', () => {
  const p = asPlan(propose(rule, limits, withFunding(-1), shortPos(0.5), view))
  assert.match(p.reason, /under your close level/)
})

test('a rule with no take profit holds a big gain, as before', () => {
  for (const r of [DEFAULT_RULE, { ...DEFAULT_RULE, takeProfitPct: 0 }]) {
    const p = propose(r, limits, withFunding(20), shortPos(5), view)
    assert.equal(p.kind, 'hold', JSON.stringify(r))
  }
})

test('a loss is never a take profit: down 6% closes on the stop, not the target', () => {
  const p = asPlan(propose(rule, limits, withFunding(20), shortPos(-0.61), view))
  assert.match(p.reason, /Down 6\.1% from entry\. Your stop is 5\.0%\./)
})

test('the rule in words says the target, and is unchanged without one', () => {
  assert.match(describeRule(rule, ['NVDA']), /or when it is down 5\.0% from entry, or up 10\.0%\.$/)
  assert.match(describeRule(DEFAULT_RULE, ['NVDA']), /or when it is down 5\.0% from entry\.$/)
  assert.match(describeRule({ ...DEFAULT_RULE, takeProfitPct: 0 }, ['NVDA']), /from entry\.$/)
})

test('a rule from JSON: the target is optional, null and 0 mean none, a bad one is refused', () => {
  const base = { enterAprPct: 15, exitAprPct: 0, sizeUsd: 10, leverage: 10, stopLossPct: 5 }
  const from = (extra: object) => carryRuleFrom({ ...base, ...extra })
  assert.deepEqual(from({}), { rule: base })
  assert.deepEqual(from({ takeProfitPct: null }), { rule: base })
  assert.deepEqual(from({ takeProfitPct: 0 }), { rule: base })
  assert.deepEqual(from({ takeProfitPct: 12.5 }), { rule: { ...base, takeProfitPct: 12.5 } })
  assert.deepEqual(from({ takeProfitPct: '10' }), { error: 'rule.takeProfitPct must be a number' })
  assert.deepEqual(from({ takeProfitPct: Infinity }), { error: 'rule.takeProfitPct must be a number' })
})

test('the target must be between 0% and 1000%', () => {
  assert.equal(ruleProblem(rule, spec, limits), null)
  assert.equal(ruleProblem(DEFAULT_RULE, spec, limits), null)
  assert.equal(ruleProblem({ ...DEFAULT_RULE, takeProfitPct: 0 }, spec, limits), null)
  assert.match(ruleProblem({ ...DEFAULT_RULE, takeProfitPct: -1 }, spec, limits) ?? '', /take profit must be between 0% and 1000%/)
  assert.match(ruleProblem({ ...DEFAULT_RULE, takeProfitPct: 2000 }, spec, limits) ?? '', /take profit must be between 0% and 1000%/)
})

test('plain words: the target is read from take profit, profit stop and tp', () => {
  const heard = (text: string, current: CarryRule = DEFAULT_RULE) => ruleFromWords(text, [], current)
  assert.equal(heard('short over 15% a year, stop at a 5% loss, take profit at 10%').rule.takeProfitPct, 10)
  assert.equal(heard('stop loss 5% or take profit 12%').rule.stopLossPct, 5)
  assert.equal(heard('stop loss 5% or take profit 12%').rule.takeProfitPct, 12)
  assert.equal(heard('profit stop 8%').rule.takeProfitPct, 8)
  assert.equal(heard('tp 20%').rule.takeProfitPct, 20)
  assert.ok(heard('take profit 10%').heard.includes('Take profit at a gain of 10%'))
})

test('plain words: a profit clause is never read as the open level, and the target is kept when not said', () => {
  const r = ruleFromWords('take profit at 10%', [], DEFAULT_RULE).rule
  assert.equal(r.enterAprPct, DEFAULT_RULE.enterAprPct)
  const kept = ruleFromWords('stop at a 3% loss', [], rule)
  assert.equal(kept.rule.takeProfitPct, 10)
  assert.ok(kept.assumed.includes('Take profit at a gain of 10%'))
  assert.equal(ruleFromWords('stop at a 3% loss', [], DEFAULT_RULE).rule.takeProfitPct, undefined)
  assert.ok(!ruleFromWords('stop at a 3% loss', [], DEFAULT_RULE).assumed.some((a) => /Take profit/.test(a)))
})

test('the ticket shows the profit price: up for a long, down for a short', () => {
  assert.ok(Math.abs(profitPriceFor('long', 100, 10) - 110) < 1e-9)
  assert.ok(Math.abs(profitPriceFor('short', 100, 10) - 90) < 1e-9)
  const open = asPlan(propose(rule, limits, withFunding(20), null, view))
  const t = ticketFacts(open, { stopLossPct: 5, takeProfitPct: 10 })
  assert.ok(t.profit && t.profit.price < spec.mark, 'a short profits when the price falls')
  assert.equal(t.profit?.usd.toFixed(2), '1.00', '10% of $10.01')
  assert.equal(ticketFacts(open, { stopLossPct: 5 }).profit, null)
  assert.equal(ticketFacts(open, { stopLossPct: 5, takeProfitPct: 0 }).profit, null)
  const close = asPlan(propose(rule, limits, withFunding(20), shortPos(1.1), view))
  assert.equal(ticketFacts(close, { stopLossPct: 5, takeProfitPct: 10 }).profit, null, 'not for a close')
})
