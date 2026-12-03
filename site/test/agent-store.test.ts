// Run: npm test. The setup picks are kept per wallet (3 Dec 2026: 16 markets were picked, the page lost them before the
// lock, and the key was locked to NVDA alone).
import assert from 'node:assert/strict'
import { test } from 'node:test'

const mem = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size
  },
} as Storage

const { loadPicked, savePicked } = await import('../src/lib/agent-store.ts')

test('picked markets survive a reload, per wallet, whatever the address case', () => {
  assert.equal(loadPicked('0xAbC'), null)
  savePicked('0xAbC', [15, 3, 7])
  assert.deepEqual(loadPicked('0xabc'), [15, 3, 7])
  assert.equal(loadPicked('0xdef'), null)
})
