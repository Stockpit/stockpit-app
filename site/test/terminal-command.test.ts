// What the app's command line understands, and what it must never take for an order.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buttonCommands, ruleCommands } from '@/data/command-list'
import { DEFAULT_RULE } from '@/lib/agent-rule'
import { readCommand } from '@/lib/terminal-command'

const markets = [
  { id: 15, symbol: 'NVDA' },
  { id: 30, symbol: 'CRCL' },
]
const read = (text: string) => readCommand(text, markets, DEFAULT_RULE)

test('stop, start and approve are read alone, in any case', () => {
  assert.deepEqual(read(' Stop '), { kind: 'stop' })
  assert.deepEqual(read('start'), { kind: 'start' })
  assert.deepEqual(read('APPROVE'), { kind: 'approve' })
})

test('a market alone opens its chart', () => assert.deepEqual(read('nvda'), { kind: 'market', id: 15 }))

test('rule words change only what they say', () => {
  const c = read('open at 20%')
  assert.ok(c.kind === 'rule')
  assert.deepEqual(c.rule, { ...DEFAULT_RULE, enterAprPct: 20 })
  assert.deepEqual(c.heard, ['Open at 20% a year'])
  const stop = read('stop at a 3% loss')
  assert.ok(stop.kind === 'rule', 'a stop level is a rule, not the Stop button')
  assert.equal(stop.rule.stopLossPct, 3)
})

test('a market with other words is never an order or a rule', () => {
  assert.deepEqual(read('short nvda'), { kind: 'named' })
  assert.deepEqual(read('buy $50 crcl'), { kind: 'named' })
})

test('anything else is said to be unknown', () => {
  assert.deepEqual(read('hello'), { kind: 'unknown' })
  assert.deepEqual(read(''), { kind: 'unknown' })
})

test('every command the list shows is understood as what it says', () => {
  for (const { say } of buttonCommands) assert.deepEqual(read(say), { kind: say })
  for (const { say } of ruleCommands) assert.equal(read(say).kind, 'rule', say)
})

test('the words named beside a command work too', () => {
  const short = { ...DEFAULT_RULE, only: 'short' as const, takeProfitPct: 10 }
  const either = readCommand('either side', markets, short)
  assert.ok(either.kind === 'rule')
  assert.equal(either.rule.only, undefined)
  const none = readCommand('no take profit', markets, short)
  assert.ok(none.kind === 'rule')
  assert.equal(none.rule.takeProfitPct, undefined)
  assert.equal(none.rule.only, 'short')
  const long = readCommand('long only', markets, short)
  assert.ok(long.kind === 'rule')
  assert.equal(long.rule.only, 'long')
})
