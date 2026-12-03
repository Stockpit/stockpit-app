// Lighter's official signer (lighter-go v1.0.13, Apache-2.0, public/signer/). The same calls run in the browser (loaded
// by browser-signer-loader.ts) and in the Cloudflare Worker (agent/src/signer-boot.ts). Each export returns a function
// that returns a Promise, so calls look like `fn(...args)()`.
// Signed transactions carry ExpiredAt = now + ~10 minutes, so sign right before sending.

import { integratorFor, type IntegratorFee } from '@/lib/integrator'

type SignerResult = { error?: string; txInfo?: string; txHash?: string; pk?: string; body?: string; token?: string }
type SignerFn = (...args: unknown[]) => () => Promise<SignerResult>

// globalThis, not window: the same calls run in the browser and in the Cloudflare Worker, where the Go runtime also
// installs the signer's functions on the global object.
async function call(name: string, ...args: unknown[]): Promise<SignerResult> {
  const fn = (globalThis as unknown as Record<string, SignerFn>)[name]
  if (typeof fn !== 'function') throw new Error(`Signer has no ${name}`)
  const r = await fn(...args)()
  if (r && typeof r === 'object' && r.error) throw new Error(`${name}: ${r.error}`)
  return r
}

/** Random 32-byte seed for a new agent key, made in this browser. */
export function newKeySeed(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, '0')).join('')
}

/** Builds the client for a key and returns its public key plus the "Register Lighter Account" text the wallet signs. */
export async function createKeyClient(seed: string, chainId: number, account: number, nonce: number, slot: number) {
  const r = await call('_createClient', seed, chainId, account, nonce, slot)
  return { pubKey: String(r.pk), registerText: String(r.body) }
}

export async function signChangePubKey(account: number, walletSig: string, nonce: number, slot: number) {
  return String((await call('_signChangePubKey', account, walletSig, nonce, slot)).txInfo)
}

// Agent key signing. The key's seed was made in this browser in the Key & start step; Lighter only accepts what it signs inside the
// key's lock (picked markets, expiry), so withdrawals and transfers signed with it fail with 71003.
// Values are from lighter-go v1.0.13 types/txtypes/constants.go: order type 1 = market, time in force 0 = immediate or
// cancel, which needs order expiry 0. Margin mode 0 = cross.

const MARKET_ORDER = 1
const IMMEDIATE_OR_CANCEL = 0
const CROSS_MARGIN = 0

/**
 * Makes the signer sign as the agent key and returns its public key. Rebuilt from the seed before each action; the
 * signer must already be loaded (loadSigner in the browser, the bundled wasm in the Worker).
 */
export async function activateAgentKey(seed: string, chainId: number, account: number, slot: number) {
  const r = await call('_createClient', seed, chainId, account, 0, slot)
  return String(r.pk).replace(/^0x/, '').toLowerCase()
}

/** Login token for Lighter's auth-gated reads, signed by the active agent key, valid one hour. */
export async function createAuthToken(account: number, slot: number) {
  return String((await call('_createAuthToken', account, slot)).token)
}

export type MarketOrder = { market: number; baseInt: number; priceInt: number; isAsk: boolean; reduceOnly: boolean }

/** With `integrator` set, the order carries our integrator account and fees (L2TxAttributes); null leaves them out. */
export async function signMarketOrder(account: number, o: MarketOrder, nonce: number, integrator: IntegratorFee | null = integratorFor(account)) {
  // Client order index: any number up to 2^48 - 1 that the account has not used; the time in ms is unique enough here.
  const clientIndex = Date.now() % 2 ** 48
  const fee = integrator ? [integrator.account, integrator.takerFee, integrator.makerFee] : []
  const r = await call('_signCreateOrder', account, o.market, clientIndex, String(o.baseInt), String(o.priceInt), o.isAsk ? 1 : 0, MARKET_ORDER, IMMEDIATE_OR_CANCEL, o.reduceOnly ? 1 : 0, '0', 0, nonce, ...fee)
  return String(r.txInfo)
}

// Integrator approval, signed by the new key while it is still unlocked, plus the wallet's signature over the text
// below (needed because our integrator account belongs to another owner and the fees are above 0). Both calls take the
// same nonce. Argument order is web-wasm main.go v1.0.13; the docs' global SignApproveIntegrator uses another order.

/** The "Approve Integrator" text the wallet signs. */
export async function approveIntegratorText(account: number, slot: number, nonce: number, f: IntegratorFee, expiryMs: number) {
  const r = await call('_getApproveIntegratorTransaction', account, nonce, slot, f.account, f.takerFee, f.makerFee, 0, 0, expiryMs)
  return String(r.body)
}

export async function signApproveIntegrator(account: number, slot: number, walletSig: string, nonce: number, f: IntegratorFee, expiryMs: number) {
  return String((await call('_signApproveIntegrator', account, walletSig, nonce, slot, f.account, f.takerFee, f.makerFee, 0, 0, expiryMs)).txInfo)
}

/** Leverage on one market, cross margin. Lighter stores it as the initial margin fraction in 1e4 units (5x = 2000). */
export async function signLeverage(account: number, market: number, leverage: number, nonce: number) {
  return String((await call('_signUpdateLeverage', account, market, Math.round(10000 / leverage), CROSS_MARGIN, nonce)).txInfo)
}

/** Cancels every open order in one market. Without the market it would touch all markets and fail with 71003. */
export async function signCancelMarket(account: number, market: number, nonce: number) {
  return String((await call('_signCancelAllOrders', account, 0, 0, nonce, market)).txInfo)
}
