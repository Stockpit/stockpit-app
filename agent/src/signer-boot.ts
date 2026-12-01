// Boots Lighter's official signer (lighter-go v1.0.13 wasm, Apache-2.0) once per Worker instance. Its Go main() never
// returns: it installs the signing functions on globalThis and waits. Proven in a local Worker on 1 Dec (signer-test/).
import '../../site/public/signer/wasm_exec.js'
import signerWasm from '../../site/public/signer/lighter-signer-web.wasm'

type GoRuntime = { importObject: WebAssembly.Imports; run(i: WebAssembly.Instance): Promise<void> }
let booted = false

export async function bootSigner() {
  if (booted) return
  const go = new (globalThis as unknown as { Go: new () => GoRuntime }).Go()
  void go.run(new WebAssembly.Instance(signerWasm, go.importObject))
  booted = true
}
