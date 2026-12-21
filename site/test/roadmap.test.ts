import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toMergedPulls } from '../src/data/merged-pulls.ts'
import { holderTiers } from '../src/data/holder-tiers.ts'
import { groupByDay, plannedStages, pullUrl, shippedWork, withMergeTimes } from '../src/data/roadmap-plan.ts'

const changelog = readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8')

test('every shipped line is a pull request the changelog links, newest first', () => {
  for (const w of shippedWork) assert.ok(changelog.includes(pullUrl(w.pull)), `#${w.pull} is not in CHANGELOG.md`)
  const times = shippedWork.map((w) => Date.parse(w.mergedAt))
  assert.deepEqual(times, [...times].sort((a, b) => b - a))
  assert.equal(new Set(shippedWork.map((w) => w.pull)).size, shippedWork.length)
})

test('the plan promises no dates beyond Q2 2027, no safety and no profit', () => {
  const copy = [...plannedStages.flatMap((s) => [s.when, s.name, ...s.items]), ...shippedWork.map((w) => w.text), ...holderTiers.flatMap((t) => [...t.live, ...t.planned])].join('\n')
  assert.deepEqual(plannedStages.filter((s) => /\d{4}/.test(s.when)).map((s) => s.when), ['Q2 2027', 'Q1 2027, v1.0'])
  assert.doesNotMatch(copy, /—|\bsafe(ly)?\b|guarante|profit(?! beside)/i)
})

test('days follow New York, not UTC', () => {
  const work = [
    { pull: 2, mergedAt: '2026-12-10T04:59:00Z', text: 'late evening in New York' },
    { pull: 1, mergedAt: '2026-12-09T15:00:00Z', text: 'same day' },
  ]
  assert.deepEqual(groupByDay(work).map((d) => [d.day, d.work.length]), [['Dec 9', 2]])
})

test('GitHub: the total, the last 7 days and the newest merge, whatever order the items come in', () => {
  const at = (number: number, merged_at: string | null) => ({ number, pull_request: { merged_at } })
  const readAt = new Date('2026-12-15T16:00:00Z')
  const read = toMergedPulls({ total_count: 60, items: [at(49, '2026-12-08T15:59:00Z'), at(61, '2026-12-15T15:11:51Z'), at(62, null), at(50, '2026-12-09T00:00:00Z')] }, readAt)
  const mergedAt = new Map([[49, '2026-12-08T15:59:00Z'], [61, '2026-12-15T15:11:51Z'], [50, '2026-12-09T00:00:00Z']])
  assert.deepEqual(read, { total: 60, week: 2, lastAt: new Date('2026-12-15T15:11:51Z'), mergedAt, readAt })
  assert.throws(() => toMergedPulls({}, readAt))
})

test("a date written before the merge gives way to GitHub's own, and stays when GitHub does not have it", () => {
  // 21 Dec 2026: #69 was merged at 10:26 PM in New York on the 20th, and the page said the 21st.
  const written = [
    { pull: 69, mergedAt: '2026-12-21T15:01:00Z', text: 'guessed' },
    { pull: 1, mergedAt: '2026-12-01T09:43:23Z', text: 'not on the page GitHub sent' },
  ]
  const shown = groupByDay(withMergeTimes(written, new Map([[69, '2026-12-21T03:26:48Z']])))
  assert.deepEqual(shown.map((d) => d.day), ['Dec 20', 'Dec 1'])
})
