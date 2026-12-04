// Run: npm test. "Open with wallet": the server learns which wallet signed a login message, so only the account's own
// wallet can open its agent from another browser.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { secp256k1 } from '@noble/curves/secp256k1.js'
import { keccak_256 } from '@noble/hashes/sha3.js'
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js'
import { personalSignSigner, readWalletLoginMessage, walletLoginMessage } from '../src/lib/wallet-proof.ts'

/** What a wallet's personal_sign returns: r, s and v (27 or 28), signed over the EIP-191 hash. */
function personalSign(message: string, secretKeyHex: string) {
  const bytes = utf8ToBytes(message)
  const hash = keccak_256(new Uint8Array([...utf8ToBytes(`\x19Ethereum Signed Message:\n${bytes.length}`), ...bytes]))
  const rec = secp256k1.sign(hash, hexToBytes(secretKeyHex), { prehash: false, format: 'recovered' })
  return `0x${bytesToHex(rec.slice(1))}${(rec[0] + 27).toString(16)}`
}

// The best-known test key: secret 1 belongs to this address.
const KEY_ONE = '0000000000000000000000000000000000000000000000000000000000000001'
const ADDRESS_ONE = '0x7e5f4552091a69125d5dfcb7b8c2659029395bdf'

test('the signer of a personal_sign is the wallet that signed it', () => {
  const msg = walletLoginMessage(56922, ADDRESS_ONE, new Date('2026-12-04T02:40:00Z'))
  assert.equal(personalSignSigner(msg, personalSign(msg, KEY_ONE)), ADDRESS_ONE)
})

test('another wallet, or a changed message, gives another signer', () => {
  const msg = walletLoginMessage(56922, ADDRESS_ONE, new Date('2026-12-04T02:40:00Z'))
  const other = '0000000000000000000000000000000000000000000000000000000000000002'
  assert.notEqual(personalSignSigner(msg, personalSign(msg, other)), ADDRESS_ONE)
  assert.notEqual(personalSignSigner(msg.replace('#56922', '#1'), personalSign(msg, KEY_ONE)), ADDRESS_ONE)
})

test('the message reads back, and anything else is refused', () => {
  const at = new Date('2026-12-04T02:40:00Z')
  assert.deepEqual(readWalletLoginMessage(walletLoginMessage(56922, '0xABCDEF0000000000000000000000000000000001', at)), {
    account: 56922,
    wallet: '0xabcdef0000000000000000000000000000000001',
    at: at.getTime(),
  })
  assert.equal(readWalletLoginMessage('Sign in to some other site\nLighter account: #56922'), null)
})

test('a signature of the wrong length is refused', () => {
  assert.throws(() => personalSignSigner('x', '0x1234'), /65 bytes/)
})
