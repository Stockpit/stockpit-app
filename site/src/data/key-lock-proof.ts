// Our own $2 mainnet test on 1 Dec 2026. Real transactions, accepted or refused by Lighter.
export const TEST_ACCOUNT = 56922
export const PROOF: [string, string, boolean][] = [
  ['Deposit 2 USDG', 'Done', true],
  ['Register agent key #4', 'Accepted', true],
  ['Lock key to NVDA for 7 days', 'Accepted', true],
  ['Set NVDA leverage to 10x', 'Accepted', true],
  ['Post-only buy NVDA 0.0854 at $123.09', 'Accepted', true],
  ['Cancel orders on every market', 'Refused · 71003', false],
  ['Cancel orders on NVDA', 'Accepted', true],
]
