import { LIGHTER_API } from '@/data/lighter-markets'
import { marketList, type Restriction } from '@/lib/lighter-chain'

// Lighter account reads and the writes /app makes (register a key, lock it, and with an integrator fee set, approve it
// and move to Plus). Writes carry the user's own wallet signature; Lighter checks it, Stockpit cannot forge or widen it.

export type LighterAccount = { index: number; collateral: number; available: number; openOrders: number; positions: number }

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(LIGHTER_API + path)
  // Lighter's own answers are JSON, also its errors (21100 "account not found"). Anything else, like the plain
  // "404 page not found" it gave while down on 3 Dec 2026, means no answer: thrown, never read as "no account".
  try {
    return (await r.json()) as T
  } catch {
    throw new Error(`Lighter is not answering (HTTP ${r.status}).`)
  }
}

type RawSub = { index: number; account_type: number; collateral: string; available_balance: string; pending_order_count: number; total_order_count?: number }
type RawFull = { accounts?: { collateral?: string; available_balance?: string; positions?: { position: string }[] }[] }

/** The wallet's main account from the lookup by address (the first deposit creates it). */
export const mainSub = (subs: RawSub[]) => subs.find((a) => a.account_type === 0) ?? subs[0]

/**
 * One account from both reads. The lookup by address leaves available_balance empty (seen 3 Dec 2026: "" for #56922 while
 * /account said "2.000000"), so money figures come from /account, the same read the agent trades on.
 */
export function toLighterAccount(main: RawSub, full: RawFull): LighterAccount {
  const a = full.accounts?.[0]
  return {
    index: main.index,
    collateral: Number(a?.collateral ?? main.collateral),
    available: Number(a?.available_balance ?? main.available_balance),
    openOrders: main.pending_order_count ?? 0,
    positions: (a?.positions ?? []).filter((p) => Number(p.position) !== 0).length,
  }
}

/** The main Lighter account for a wallet, or null when it has none yet (its first deposit creates it). */
export async function findAccount(l1Address: string): Promise<LighterAccount | null> {
  const j = await getJson<{ code: number; sub_accounts?: RawSub[] }>(`/accountsByL1Address?l1_address=${l1Address}`)
  if (j.code === 21100) return null // "account not found"
  const main = mainSub(j.sub_accounts ?? [])
  if (!main) return null
  return toLighterAccount(main, await getJson<RawFull>(`/account?by=index&value=${main.index}`))
}

export type LighterKey = { slot: number; publicKey: string; nonce: number }

export async function readKeys(account: number): Promise<LighterKey[]> {
  const j = await getJson<{ api_keys?: { api_key_index: number; public_key: string; nonce: number }[] }>(
    `/apikeys?account_index=${account}&api_key_index=255`,
  )
  return (j.api_keys ?? []).map((k) => ({ slot: k.api_key_index, publicKey: k.public_key.replace(/^0x/, '').toLowerCase(), nonce: k.nonce }))
}

export async function nextNonce(account: number, slot: number): Promise<number> {
  const j = await getJson<{ nonce?: number }>(`/nextNonce?account_index=${account}&api_key_index=${slot}`)
  if (typeof j.nonce !== 'number') throw new Error('Lighter did not return a nonce')
  return j.nonce
}

export type LighterReply = { code: number; message?: string; tx_hash?: string }

async function postForm(path: string, fields: Record<string, string>, headers?: Record<string, string>): Promise<LighterReply> {
  const r = await fetch(LIGHTER_API + path, { method: 'POST', body: new URLSearchParams(fields), headers })
  return (await r.json()) as LighterReply
}

export function sendTx(txType: number, txInfo: string): Promise<LighterReply> {
  return postForm('/sendTx', { tx_type: String(txType), tx_info: txInfo })
}

export function setKeyRestrictions(r: Restriction, walletSig: string): Promise<LighterReply> {
  return postForm('/setApiKeyRestrictions', {
    account_index: String(r.accountIndex),
    api_key_index: String(r.apiKeyIndex),
    public_key: r.pubKey.toLowerCase(),
    market_ids: marketList(r.marketIds),
    series: '[]',
    allowed_ips: '[]',
    valid_until: String(r.validUntil),
    timestamp: String(r.timestamp),
    signature: walletSig,
  })
}

/**
 * Moves the account to Lighter's Plus tier, which orders with an integrator fee need. Proven by a login token from a key
 * that is not market-locked (a locked key gets 71003). Lighter allows a move back down 24 hours after a change.
 */
export function changeToPlusTier(account: number, authToken: string): Promise<LighterReply> {
  return postForm('/changeAccountTier', { account_index: String(account), new_tier: 'plus' }, { Authorization: authToken })
}
