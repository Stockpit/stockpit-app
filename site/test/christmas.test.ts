import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isChristmas } from '../src/lib/christmas.ts'

test('the Christmas look runs Dec 15 to Jan 1 in New York, then takes itself down', () => {
  assert.equal(isChristmas(Date.parse('2026-12-15T04:59:00Z')), false) // 11:59 PM on Dec 14 in New York
  assert.equal(isChristmas(Date.parse('2026-12-15T05:00:00Z')), true)
  assert.equal(isChristmas(Date.parse('2026-12-25T17:00:00Z')), true)
  assert.equal(isChristmas(Date.parse('2027-01-02T04:59:00Z')), true) // still Jan 1 in New York
  assert.equal(isChristmas(Date.parse('2027-01-02T05:00:00Z')), false)
  assert.equal(isChristmas(Date.parse('2027-01-15T17:00:00Z')), false)
  assert.equal(isChristmas(Date.parse('2027-07-01T17:00:00Z')), false)
})
