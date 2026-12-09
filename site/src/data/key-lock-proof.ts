// Our own mainnet tests on account #56922 (Stockpit's own; shown on the site since the owner's OK, 9 Dec 2026). Real
// transactions, accepted or refused by Lighter.
export const TEST_ACCOUNT = 56922
export const PROOF: [string, string, boolean][] = [
  ['Register agent key #4', 'Accepted', true],
  ['Lock key to NVDA for 7 days', 'Accepted', true],
  ['Set NVDA leverage to 10x', 'Accepted', true],
  ['Place a post-only NVDA order', 'Accepted', true],
  ['Cancel orders on every market', 'Refused · 71003', false],
  ['Cancel orders on NVDA', 'Accepted', true],
]

/**
 * 9 Dec 2026: a fresh key #6, locked by the wallet to NVDA for 1 day, then the key alone tried to move money. Lighter's raw
 * replies, with times and links to check the key and the balance, are in public/proof (KEY_LOCK_PROOF_URL).
 */
export const WITHDRAW_PROOF: [string, string, boolean][] = [
  ['Lock new key #6 to NVDA for 1 day', 'Accepted', true],
  ['Withdraw $1 with that key', 'Refused · 71003', false],
  ['Cancel orders on every market with it', 'Refused · 71003', false],
]
export const KEY_LOCK_PROOF_URL = '/proof/key-lock-2026-12-09.json'
