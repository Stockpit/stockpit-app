// Lighter's answers in plain words. 20558 is the answer the team account's close got on 15 Dec 2026 from a browser whose
// connection showed the US.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { answerText, outcomeText } from '../src/lib/lighter-answer.ts'

const answer = (code: number) => ({ what: 'Close short 0.22 CRCL', code })

test('each answer reads without knowing the codes', () => {
  assert.equal(answerText(answer(200)), 'accepted')
  assert.equal(answerText(answer(0)), 'no answer')
  assert.equal(answerText(answer(21739)), 'refused 21739')
  assert.equal(answerText(answer(20558)), 'refused, your connection shows a country Lighter does not serve (20558)')
})

test('the line after sending names the one thing to do', () => {
  const after = (code: number) => outcomeText({ at: 0, action: 'Close', reason: '', sent: [answer(code)], after: 'no CRCL position' })
  assert.equal(after(200), 'Lighter accepted it. Now: no CRCL position.')
  assert.match(after(0), /^No answer from Lighter/)
  assert.match(after(20558), /a country Lighter does not serve\. If a VPN is on, turn it off and try again\.$/)
  assert.equal(after(21739), 'Lighter refused part of it. See the receipt.')
})
