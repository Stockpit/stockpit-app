import { secp256k1 } from '@noble/curves/secp256k1.js'
import { keccak_256 } from '@noble/hashes/sha3.js'
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js'

// "Open with wallet" (owner, 4 Dec 2026): the agent key lives in the browser that made it, so another browser (or the
// live site after a test on localhost) showed "not running yet" while the agent traded on our server. The wallet that
// owns the Lighter account signs one plain message (personal_sign: no gas, sends nothing), and the server checks the
// signature against the account's wallet on Lighter. Shared by the site, which builds the message, and the server.

/** How long a signed message is accepted after its time, either way (clock skew). */
export const WALLET_LOGIN_MAX_AGE_MS = 10 * 60_000

export const walletLoginMessage = (account: number, wallet: string, at: Date) =>
  [
    'Stockpit: open my agent on the server',
    `Lighter account: #${account}`,
    `Wallet: ${wallet.toLowerCase()}`,
    `Time: ${at.toISOString()}`,
    '',
    'This only proves the wallet is yours. It sends nothing and costs nothing.',
  ].join('\n')

/** The account, wallet and time a login message names, or null when it is not one. */
export function readWalletLoginMessage(message: string): { account: number; wallet: string; at: number } | null {
  const m = /^Stockpit: open my agent on the server\nLighter account: #(\d+)\nWallet: (0x[0-9a-f]{40})\nTime: (\S+)\n/.exec(message)
  if (!m) return null
  const at = Date.parse(m[3])
  return Number.isFinite(at) ? { account: Number(m[1]), wallet: m[2], at } : null
}

/** The Ethereum address (lowercase) that made a personal_sign signature (65 bytes r, s, v) over this message. */
export function personalSignSigner(message: string, signature: string): string {
  const bytes = utf8ToBytes(message)
  const hash = keccak_256(new Uint8Array([...utf8ToBytes(`\x19Ethereum Signed Message:\n${bytes.length}`), ...bytes]))
  const sig = hexToBytes(signature.replace(/^0x/, ''))
  if (sig.length !== 65) throw new Error('The signature must be 65 bytes.')
  const v = sig[64] >= 27 ? sig[64] - 27 : sig[64]
  if (v !== 0 && v !== 1) throw new Error('The signature has an unknown recovery byte.')
  // noble's recovered format puts the recovery byte first, then r and s.
  const recovered = new Uint8Array([v, ...sig.slice(0, 64)])
  const publicKey = secp256k1.recoverPublicKey(recovered, hash, { prehash: false })
  const uncompressed = secp256k1.Point.fromBytes(publicKey).toBytes(false)
  return `0x${bytesToHex(keccak_256(uncompressed.slice(1)).slice(-20))}`
}
