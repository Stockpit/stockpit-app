// Lighter's official browser signer (lighter-go v1.0.13, Apache-2.0, public/signer/), loaded only when /app needs it:
// the file is 7.7 MB. Each export returns a function that returns a Promise, so calls look like `fn(...args)()`.
// Signed transactions carry ExpiredAt = now + ~10 minutes, so sign right before sending.

type SignerResult = { error?: string; txInfo?: string; txHash?: string; pk?: string; body?: string }
type SignerFn = (...args: unknown[]) => () => Promise<SignerResult>
type GoRuntime = { importObject: WebAssembly.Imports; run(i: WebAssembly.Instance): Promise<void> }

let ready: Promise<void> | null = null

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = src
    s.onload = () => resolve()
    s.onerror = () => reject(new Error(`Could not load ${src}`))
    document.head.appendChild(s)
  })
}

export function loadSigner(): Promise<void> {
  ready ??= (async () => {
    await loadScript('/signer/wasm_exec.js')
    const Go = (window as unknown as { Go: new () => GoRuntime }).Go
    const go = new Go()
    const { instance } = await WebAssembly.instantiateStreaming(fetch('/signer/lighter-signer-web.wasm'), go.importObject)
    void go.run(instance)
    // Unlike the signing exports, _lighterTest returns its Promise directly (one call, not two).
    const hello = await (window as unknown as { _lighterTest: () => Promise<string> })._lighterTest()
    if (hello !== 'Hello, World!') throw new Error('Lighter signer did not start')
  })().catch((e) => {
    ready = null
    throw e
  })
  return ready
}

async function call(name: string, ...args: unknown[]): Promise<SignerResult> {
  const fn = (window as unknown as Record<string, SignerFn>)[name]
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

// Agent key signing. The key's seed was made in this browser in step 4; Lighter only accepts what it signs inside the
// key's lock (picked markets, expiry), so withdrawals and transfers signed with it fail with 71003.
// Values are from lighter-go v1.0.13 types/txtypes/constants.go: order type 1 = market, time in force 0 = immediate or
// cancel, which needs order expiry 0. Margin mode 0 = cross.

const MARKET_ORDER = 1
const IMMEDIATE_OR_CANCEL = 0
const CROSS_MARGIN = 0

/** Makes the signer sign as the agent key. Rebuilt from the saved seed after every page load. */
export async function activateAgentKey(seed: string, chainId: number, account: number, slot: number) {
  await loadSigner()
  await call('_createClient', seed, chainId, account, 0, slot)
}

export type MarketOrder = { market: number; baseInt: number; priceInt: number; isAsk: boolean; reduceOnly: boolean }

export async function signMarketOrder(account: number, o: MarketOrder, nonce: number) {
  // Client order index: any number up to 2^48 - 1 that the account has not used; the time in ms is unique enough here.
  const clientIndex = Date.now() % 2 ** 48
  const r = await call('_signCreateOrder', account, o.market, clientIndex, String(o.baseInt), String(o.priceInt), o.isAsk ? 1 : 0, MARKET_ORDER, IMMEDIATE_OR_CANCEL, o.reduceOnly ? 1 : 0, '0', 0, nonce)
  return String(r.txInfo)
}

/** Leverage on one market, cross margin. Lighter stores it as the initial margin fraction in 1e4 units (5x = 2000). */
export async function signLeverage(account: number, market: number, leverage: number, nonce: number) {
  return String((await call('_signUpdateLeverage', account, market, Math.round(10000 / leverage), CROSS_MARGIN, nonce)).txInfo)
}

/** Cancels every open order in one market. Without the market it would touch all markets and fail with 71003. */
export async function signCancelMarket(account: number, market: number, nonce: number) {
  return String((await call('_signCancelAllOrders', account, 0, 0, nonce, market)).txInfo)
}
