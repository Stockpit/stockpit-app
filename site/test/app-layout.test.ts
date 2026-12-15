// The saved arrangement of /app: sizes stay in range, and whatever else is in storage is ignored.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { layoutFrom, paneSizes, resized, unsized, withHidden } from '@/lib/app-layout'

const start = { size: {}, hidden: [] }

test('nothing saved, or something unreadable, opens the first layout', () => {
  for (const saved of [null, '', 'x{', '5', 'null', '{"size":{"trades":"wide"},"hidden":"trades"}', '{"hidden":["chart"]}']) assert.deepEqual(layoutFrom(saved), start, String(saved))
})

test('a saved layout comes back the same', () => {
  const l = withHidden(resized(resized(layoutFrom(null), 'trades', 400), 'side', 350), 'below', true)
  assert.deepEqual(layoutFrom(JSON.stringify(l)), l)
})

test('a pane never gets smaller or larger than it can be used', () => {
  assert.equal(resized(start, 'side', 10).size.side, paneSizes.side.min)
  assert.equal(resized(start, 'below', 99_999).size.below, paneSizes.below.max)
  assert.equal(layoutFrom('{"size":{"side":10}}').size.side, paneSizes.side.min)
})

test('a size can be taken back, and putting a pane away twice is once', () => {
  assert.deepEqual(layoutFrom(JSON.stringify(unsized(resized(start, 'trades', 400), 'trades'))), start)
  assert.deepEqual(withHidden(withHidden(start, 'trades', true), 'trades', true).hidden, ['trades'])
  assert.deepEqual(withHidden(withHidden(start, 'trades', true), 'trades', false).hidden, [])
})
