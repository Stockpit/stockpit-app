// Loads Lighter's signer into this page only when /app needs it: the wasm is 7.7 MB.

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
