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
