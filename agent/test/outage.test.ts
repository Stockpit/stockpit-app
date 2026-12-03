// The Telegram chat hears once when the agent cannot run for 5 minutes, and once when it runs again (3 Dec 2026: Lighter
// Robinhood was down for 15 minutes at 19:00 WIB and nobody was told). Replays the minutes of that outage.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { OUTAGE_TELL_MS, outageStep, pushBack, pushDown, type Outage } from '../src/outage.ts'

const MIN = 60_000
const T0 = 1_796_300_400_000 // 12:00 UTC

/** Runs ticks (true = ran) one minute apart and returns what the chat heard, with the minute. */
function replay(ticks: boolean[]) {
  let o: Outage = { since: null, told: false }
  const heard: [number, 'down' | 'back'][] = []
  ticks.forEach((ok, i) => {
    const s = outageStep(o, ok, T0 + i * MIN)
    if (s.tell) heard.push([i, s.tell])
    o = s.next
  })
  return { heard, end: o }
}

test('15 failed minutes, then back: told once at minute 5 of the outage, once when back', () => {
  const r = replay([true, ...Array(15).fill(false), true, true])
  assert.deepEqual(r.heard, [
    [6, 'down'],
    [16, 'back'],
  ])
  assert.deepEqual(r.end, { since: null, told: false })
})

test('a short blip says nothing, before or after', () => {
  const r = replay([false, false, false, true, false, true])
  assert.deepEqual(r.heard, [])
})

test('a running agent writes nothing: the state object stays the same', () => {
  const o: Outage = { since: null, told: false }
  assert.equal(outageStep(o, true, T0).next, o)
})

test('the threshold is 5 minutes from the first failure', () => {
  const o: Outage = { since: T0, told: false }
  assert.equal(outageStep(o, false, T0 + OUTAGE_TELL_MS - 1).tell, null)
  assert.equal(outageStep(o, false, T0 + OUTAGE_TELL_MS).tell, 'down')
})

test('the words say what is at stake and how long', () => {
  assert.match(pushDown(T0, T0 + 5 * MIN, 'Lighter answered 404'), /could not run for 5 minutes, so it cannot trade or close at your stop/)
  assert.match(pushDown(T0, T0 + 5 * MIN, 'Lighter answered 404'), /Last error: Lighter answered 404/)
  assert.equal(pushBack(T0, T0 + 15 * MIN), 'Your agent runs again, after 15 minutes. Your rule and stop apply as before.')
})
