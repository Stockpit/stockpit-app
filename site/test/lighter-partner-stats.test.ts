// partnerStats: real RH reply for account 4 (saved 1 Dec 2026, all zero), plus Lighter leaving zero fields out.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { toPartnerStats } from '../src/data/lighter-partner-stats.ts'

const at = new Date('2026-12-01T00:00:00Z')

test('real all-zero reply', () => {
  const raw = JSON.parse(readFileSync(new URL('./fixtures/lighter-rh-partner-stats-4-2026-12-01.json', import.meta.url), 'utf8'))
  assert.deepEqual(toPartnerStats(raw, at), { feesUsd: 0, volumeUsd: 0, trades: 0, clients: 0, readAt: at })
})

test('missing fields are zero only on code 200', () => {
  assert.deepEqual(toPartnerStats({ code: 200, total_fees_earned: '1.250000', total_trades: 3 }, at), { feesUsd: 1.25, volumeUsd: 0, trades: 3, clients: 0, readAt: at })
  assert.throws(() => toPartnerStats({ code: 20001 }, at), /code 20001/)
})
