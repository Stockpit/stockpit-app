// Run: npm test. Real Lighter RH replies for account #56922, read 3 Dec 2026.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { mainSub, toLighterAccount } from '../src/data/lighter-account.ts'

const fx = JSON.parse(readFileSync(new URL('./fixtures/lighter-account-56922-2026-12-03.json', import.meta.url), 'utf8'))

test('free margin comes from /account, not the empty field of the lookup by address', () => {
  const main = mainSub(fx.accountsByL1Address.sub_accounts)
  assert.equal(main.available_balance, '') // what Lighter really sends in the lookup
  const a = toLighterAccount(main, fx.account)
  assert.deepEqual(a, { index: 56922, collateral: 2, available: 2, openOrders: 0, positions: 0 })
})

test('falls back to the lookup when /account has no account in it', () => {
  const main = mainSub(fx.accountsByL1Address.sub_accounts)
  assert.equal(toLighterAccount(main, {}).collateral, 2)
})
