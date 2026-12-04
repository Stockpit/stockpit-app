// Times on the site are New York time in US style, whatever zone the visitor's computer is in.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clock, dayDate, dayTime, hourMinute } from '@/lib/us-time'

// 18:10:31 UTC on 4 Dec 2026 is 1:10:31 PM in New York (EST, UTC-5).
const WINTER = Date.UTC(2026, 11, 4, 18, 10, 31)
// 17:05 UTC on 1 Jul 2026 is 1:05 PM in New York (EDT, UTC-4).
const SUMMER = Date.UTC(2026, 6, 1, 17, 5, 0)

test('clock and hourMinute show New York time with its zone', () => {
  assert.equal(clock(new Date(WINTER)), '1:10:31 PM EST')
  assert.equal(hourMinute(WINTER), '1:10 PM EST')
  assert.equal(hourMinute(SUMMER), '1:05 PM EDT')
})

test('dates are month first, on the New York calendar day', () => {
  assert.equal(dayDate(WINTER), 'Dec 4, 2026')
  // 02:00 UTC on 5 Dec is still 4 Dec in New York.
  assert.equal(dayDate(Date.UTC(2026, 11, 5, 2, 0, 0)), 'Dec 4, 2026')
  assert.equal(dayTime(WINTER), 'Dec 4, 1:10 PM EST')
})
