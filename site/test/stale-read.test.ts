// Run: npm test. An old read is never shown as fresh after a failed one (3 Dec 2026, 19:00 WIB).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { staleNote } from '../src/lib/stale-read.ts'

test('a failed read over an older good one says so, with the older read time', () => {
  // 11:58:05 UTC is 6:58:05 AM in New York, the clock every time on the site uses (owner, 4 Dec 2026).
  const note = staleNote('Failed to fetch', new Date(Date.UTC(2026, 11, 3, 11, 58, 5)))
  assert.match(note ?? '', /^Lighter is not answering\. .* at 6:58:05 AM EST\.$/)
})

test('nothing to say when the latest read worked, or when there is no older read', () => {
  assert.equal(staleNote(null, new Date()), null)
  assert.equal(staleNote('Failed to fetch', undefined), null)
})
