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

/**
 * 3-4 Dec 2026: the agent in Run on its own on #56922 (key #5), from its receipts on our server. Each order's Lighter tx
 * hash matches a fill in Lighter's public trade list; the file has the receipts and the fills (AGENT_ORDERS_PROOF_URL).
 */
export const AGENT_ORDERS: [string, string, boolean][] = [
  ['3 Dec 12:26 UTC · open short 0.229 CRCL, funding 150.7% a year', 'Filled $43.821', true],
  ['3 Dec 14:11 UTC · close it, down 5.2% with a 5% stop', 'Filled $46.141', true],
  ['4 Dec 00:01 UTC · open short 0.218 CRCL, funding 32.4% a year', 'Filled $46.028', true],
  ['4 Dec 03:03 UTC · close it, Stop pressed', 'Filled $45.069', true],
  ['4 Dec 06:59 UTC · open short 1.305 USAR, funding 46.4% a year', 'Filled $7.665', true],
  ['4 Dec 07:06 UTC · close it, Stop pressed', 'Filled $7.662', true],
]
export const AGENT_ORDERS_PROOF_URL = '/proof/agent-orders-56922-2026-12-03.json'
