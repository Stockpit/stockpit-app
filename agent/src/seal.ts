// Seals an agent key seed for storage: AES-256-GCM with AGENT_SEAL_KEY (a Worker secret, 32 bytes in base64).
// The account and slot are bound in as associated data, so a sealed seed cannot be moved to another row.

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function sealKey(secretB64: string) {
  const raw = unb64(secretB64)
  if (raw.length !== 32) throw new Error('AGENT_SEAL_KEY must be 32 bytes in base64')
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

const label = (account: number, slot: number) => new TextEncoder().encode(`stockpit-agent:${account}:${slot}`)

export async function sealSeed(secretB64: string, account: number, slot: number, seed: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: label(account, slot) }, await sealKey(secretB64), new TextEncoder().encode(seed))
  return `${b64(iv)}.${b64(new Uint8Array(ct))}`
}

export async function openSeed(secretB64: string, account: number, slot: number, sealed: string): Promise<string> {
  const [iv, ct] = sealed.split('.')
  if (!iv || !ct) throw new Error('sealed seed is malformed')
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: label(account, slot) }, await sealKey(secretB64), unb64(ct))
  return new TextDecoder().decode(pt)
}
