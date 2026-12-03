import { LIGHTER_API } from '@/data/lighter-markets'

// Proof of ownership without the wallet: Lighter only accepts an auth token signed by a key registered on that account,
// and only the account's wallet can register a key (ChangePubKey). With the token, /apikeys also shows the key's lock
// (docs.lighter.xyz api-keys "Reading restrictions"). So a token Lighter accepts, for a key that is locked to markets
// and an expiry, is all the server needs to take or obey a key.

export type KeyLock = { pubkey: string; markets: number[]; validUntil: number; allowedIps: string[] }

type RawKey = {
  account_index: number
  api_key_index: number
  public_key: string
  restrictions?: { market_ids?: number[]; series?: unknown[]; allowed_ips?: string[]; valid_until?: number }
}

export class KeyCheckError extends Error {}

/** Pure part, tested on Lighter's documented reply shape. */
export function lockFromReply(reply: { code?: number; message?: string; api_keys?: RawKey[] }, account: number, slot: number, nowSec: number): KeyLock {
  if (reply.code !== 200) throw new KeyCheckError(`Lighter refused the key's login (${reply.code ?? '?'} ${reply.message ?? ''}).`.trim())
  const k = reply.api_keys?.find((x) => x.account_index === account && x.api_key_index === slot)
  if (!k) throw new KeyCheckError(`Lighter has no key #${slot} on account #${account}.`)
  const r = k.restrictions
  if (!r) throw new KeyCheckError('Lighter did not show the key lock, so the login was not accepted.')
  const markets = r.market_ids ?? []
  if (markets.length === 0) throw new KeyCheckError('The key is not locked to markets. Lock it in the Key & start step first.')
  if (!r.valid_until || r.valid_until <= nowSec) throw new KeyCheckError('The key has no expiry or has expired. Lock it again in the Key & start step.')
  return { pubkey: k.public_key.replace(/^0x/, '').toLowerCase(), markets, validUntil: r.valid_until, allowedIps: r.allowed_ips ?? [] }
}

export async function readKeyLock(account: number, slot: number, token: string, nowSec = Math.floor(Date.now() / 1000)): Promise<KeyLock> {
  const r = await fetch(`${LIGHTER_API}/apikeys?account_index=${account}&api_key_index=${slot}`, { headers: { Authorization: token } })
  const body = (await r.json().catch(() => ({ code: r.status, message: 'no JSON' }))) as Parameters<typeof lockFromReply>[0]
  return lockFromReply(body, account, slot, nowSec)
}
