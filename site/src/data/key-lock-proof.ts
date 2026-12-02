// Our own mainnet test on 1 Dec 2026. Real transactions, accepted or refused by Lighter. The account stays off the
// site's pages (owner, 2 Dec); TEST_ACCOUNT is kept for the integrator fee and API examples.
export const TEST_ACCOUNT = 56922
export const PROOF: [string, string, boolean][] = [
  ['Register agent key #4', 'Accepted', true],
  ['Lock key to NVDA for 7 days', 'Accepted', true],
  ['Set NVDA leverage to 10x', 'Accepted', true],
  ['Place a post-only NVDA order', 'Accepted', true],
  ['Cancel orders on every market', 'Refused · 71003', false],
  ['Cancel orders on NVDA', 'Accepted', true],
]
