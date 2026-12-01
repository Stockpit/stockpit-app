// node --test test/*.test.ts
// Checks the pieces /app signs or sends, with no wallet and no network: nothing here reaches Lighter or the chain.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  encAllowance,
  encApprove,
  encDeposit,
  freeKeySlot,
  LIGHTER_CHAIN_ID,
  marketList,
  restrictionMessage,
  usdgUnits,
} from '../src/lib/lighter-chain.ts'

const WALLET = '0x857E51fc0d2028A193ea041bca06D21563c5920f'

test('restriction text follows Lighter docs, same as the 1 Dec $2 test that Lighter accepted', () => {
  const msg = restrictionMessage({ accountIndex: 56922, apiKeyIndex: 4, pubKey: '0xABCDEF', marketIds: [15], validUntil: 1796700000, timestamp: 1796095200 })
  assert.equal(
    msg,
    [
      'Set API Key Restrictions',
      '',
      'account index: 0x000000000000de5a',
      'api key index: 0x0000000000000004',
      'pubkey: 0xabcdef',
      'market ids: [15]',
      'series: []',
      'allowed ips: []',
      'valid until: 0x000000006b177760',
      'timestamp: 0x000000006b0e3ce0',
      'chainId: 0x0000000000071d94',
      'Only sign this message for a trusted client!',
    ].join('\n'),
  )
  assert.ok(!msg.endsWith('\n'), 'no trailing newline')
  assert.equal(LIGHTER_CHAIN_ID, 0x71d94)
})

test('market list uses Lighter syntax', () => {
  assert.equal(marketList([15, 16, 26]), '[15,16,26]')
})

test('free key slot skips reserved and used slots', () => {
  assert.equal(freeKeySlot([]), 4)
  assert.equal(freeKeySlot([4]), 5, 'account #56922 already uses #4')
  assert.equal(freeKeySlot(Array.from({ length: 153 }, (_, i) => i + 4)), 158, '157 is reserved for Lighter')
  assert.equal(freeKeySlot(Array.from({ length: 255 }, (_, i) => i)), null)
})

test('deposit and approve calldata', () => {
  const two = usdgUnits(2)
  assert.equal(two, 2_000_000n)
  assert.equal(usdgUnits(0.1), 100_000n, 'no float drift on 0.1')
  const dep = encDeposit(WALLET, two)
  assert.equal(dep.slice(0, 10), '0x8a857083')
  assert.equal(dep.length, 2 + 8 + 64 * 4)
  assert.ok(dep.includes(WALLET.slice(2).toLowerCase()))
  assert.equal(dep.slice(-64), two.toString(16).padStart(64, '0'))
  assert.equal(dep.slice(10 + 64, 10 + 128), '3'.padStart(64, '0'), 'USDG asset index 3')
  assert.equal(encApprove(WALLET, two).slice(0, 10), '0x095ea7b3')
  assert.equal(encAllowance(WALLET, WALLET).length, 2 + 8 + 128)
})

test('the shipped signer registers a key with the exact arguments /app uses', async () => {
  await import('../public/signer/wasm_exec.js')
  const Go = (globalThis as unknown as { Go: new () => { importObject: WebAssembly.Imports; run(i: WebAssembly.Instance): void } }).Go
  const go = new Go()
  const wasm = readFileSync(new URL('../public/signer/lighter-signer-web.wasm', import.meta.url))
  const { instance } = await WebAssembly.instantiate(wasm, go.importObject)
  const quiet = console.log
  console.log = () => {}
  go.run(instance)
  console.log = quiet
  // /app's loader checks this: it returns its Promise directly, unlike the signing exports (found 1 Dec, /app broke).
  assert.equal(await (globalThis as unknown as { _lighterTest: () => Promise<string> })._lighterTest(), 'Hello, World!')
  const g = globalThis as unknown as Record<string, (...a: unknown[]) => () => Promise<Record<string, string>>>

  const account = 777
  const slot = 5
  const seed = 'ab'.repeat(32)
  const c = await g._createClient(seed, LIGHTER_CHAIN_ID, account, 0, slot)()
  assert.ok(!c.error, c.error)
  assert.match(c.body, /^Register Lighter Account/)
  assert.ok(c.body.includes(c.pk.slice(0, 20)), 'the wallet text names the new key')

  const fakeWalletSig = '0x' + '11'.repeat(65) // shape only; Lighter would refuse it, and nothing is sent
  const r = await g._signChangePubKey(account, fakeWalletSig, 0, slot)()
  assert.ok(!r.error, r.error)
  const tx = JSON.parse(r.txInfo)
  assert.equal(tx.AccountIndex, account)
  assert.equal(tx.ApiKeyIndex, slot)
})
