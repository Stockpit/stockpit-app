// The H100 rent shown next to NVDA, run on a real Flopx reply saved on 21 Dec 2026.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toH100Rent, type RawFlopxIndex } from '../src/data/flopx-gpu-rent.ts'

const raw: RawFlopxIndex = JSON.parse(readFileSync(new URL('./fixtures/flopx-index-2026-12-21.json', import.meta.url), 'utf8'))
const updated = Date.parse(raw.updatedAt)
const MINUTE = 60_000

test('reads the H100 SXM price from the index, not another H100', () => {
  assert.equal(toH100Rent(raw, updated)?.usdPerHour, 3.75)
})

test('a price older than 30 minutes is not shown', () => {
  assert.ok(toH100Rent(raw, updated + 30 * MINUTE))
  assert.equal(toH100Rent(raw, updated + 31 * MINUTE), null)
})

test('a missing, empty or zero price is not shown', () => {
  assert.equal(toH100Rent({ ...raw, gpus: [] }, updated), null)
  for (const index of [null, 0]) assert.equal(toH100Rent({ ...raw, gpus: [{ gpu: 'H100_SXM', index }] }, updated), null)
  assert.equal(toH100Rent({ ...raw, updatedAt: '' }, updated), null)
})

test('only the display reads it: nothing in the rule, order or server code imports Flopx', () => {
  const src = new URL('../src/', import.meta.url)
  const users = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && /flopx-gpu-rent|h100-rent/.test(readFileSync(new URL(f, src), 'utf8')))
    .sort()
  assert.deepEqual(users, ['components/h100-rent.tsx', 'sections/app-terminal.tsx'])
})
