// This browser's copy of the account's agent key; our server keeps the sealed original (owner, 4 Dec 2026). It is a
// separate Lighter key, not the wallet key: once locked, Lighter refuses withdrawals and transfers made with it, and it trades only the markets it was locked to,
// until its expiry. One saved key per wallet address.

export type SavedAgentKey = {
  wallet: string
  account: number
  slot: number
  seed: string
  pubKey: string
  markets: number[]
  validUntil: number // unix seconds; 0 until the key is locked
  createdAt: number
}

const keyFor = (wallet: string) => `stockpit.agentKey.${wallet.toLowerCase()}`

export function loadAgentKey(wallet: string): SavedAgentKey | null {
  try {
    const raw = localStorage.getItem(keyFor(wallet))
    return raw ? (JSON.parse(raw) as SavedAgentKey) : null
  } catch {
    return null
  }
}

export function saveAgentKey(k: SavedAgentKey) {
  localStorage.setItem(keyFor(k.wallet), JSON.stringify(k))
}

export function forgetAgentKey(wallet: string) {
  try {
    localStorage.removeItem(keyFor(wallet))
  } catch {
    /* nothing saved */
  }
}
