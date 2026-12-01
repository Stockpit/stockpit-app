// Robinhood Chain and Lighter RH constants plus the pure encoders /app needs. No DOM, no network, so tests run them
// directly. Every value here was checked on chain or against Lighter on 1 Dec 2026 (the $2 mainnet test).

export const ROBINHOOD_CHAIN = {
  id: 4663,
  hex: '0x1237',
  name: 'Robinhood Chain',
  rpc: 'https://rpc.mainnet.chain.robinhood.com',
  explorer: 'https://robinhoodchain.blockscout.com',
} as const

export const LIGHTER_CHAIN_ID = 466324 // Lighter RH signing chain id
export const USDG = '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168' // symbol USDG, 6 decimals
export const LIGHTER_CONTRACT = '0x94bAB9693Ba2f6358507eFfcbd372b0660AFfF9d' // Lighter RH (proxy)
const USDG_ASSET_INDEX = 3
const ROUTE_PERPS = 0

export const TX_TYPE = { changePubKey: 8, createOrder: 14, cancelAllOrders: 16, updateLeverage: 20, approveIntegrator: 45 } as const

// Key slots 0-3 and 157 are reserved for Lighter's own apps on RH. 255 is "all keys" in /apikeys.
const RESERVED_KEY_SLOTS = new Set([0, 1, 2, 3, 157])
export const FIRST_KEY_SLOT = 4
export const LAST_KEY_SLOT = 254

export const MAX_KEY_MARKETS = 16
export const MAX_KEY_DAYS = 180
export const MIN_DEPOSIT_USDG = 1

const word = (hex: string) => hex.replace(/^0x/, '').toLowerCase().padStart(64, '0')
const uint = (n: bigint | number) => word(BigInt(n).toString(16))

/** Dollars typed by the user to USDG base units (6 decimals). */
export const usdgUnits = (dollars: number) => BigInt(Math.round(dollars * 1e6))
export const usdgFromUnits = (units: bigint) => Number(units) / 1e6

export const encBalanceOf = (owner: string) => '0x70a08231' + word(owner)
export const encAllowance = (owner: string, spender: string) => '0xdd62ed3e' + word(owner) + word(spender)
export const encApprove = (spender: string, amount: bigint) => '0x095ea7b3' + word(spender) + uint(amount)
/** deposit(address _to, uint16 _assetIndex, uint8 _routeType, uint256 _amount), selector read from the live contract. */
export const encDeposit = (to: string, amount: bigint) =>
  '0x8a857083' + word(to) + uint(USDG_ASSET_INDEX) + uint(ROUTE_PERPS) + uint(amount)

const hex16 = (n: number) => '0x' + BigInt(n).toString(16).padStart(16, '0')

export type Restriction = {
  accountIndex: number
  apiKeyIndex: number
  pubKey: string
  marketIds: number[]
  validUntil: number
  timestamp: number
}

/** Lighter's list syntax for market ids, e.g. "[15,16]". */
export const marketList = (ids: number[]) => `[${ids.join(',')}]`

/** The exact text the wallet signs for setApiKeyRestrictions (docs.lighter.xyz api-keys, no trailing newline). */
export function restrictionMessage(r: Restriction): string {
  return [
    'Set API Key Restrictions',
    '',
    `account index: ${hex16(r.accountIndex)}`,
    `api key index: ${hex16(r.apiKeyIndex)}`,
    `pubkey: 0x${r.pubKey.replace(/^0x/, '').toLowerCase()}`,
    `market ids: ${marketList(r.marketIds)}`,
    'series: []',
    'allowed ips: []',
    `valid until: ${hex16(r.validUntil)}`,
    `timestamp: ${hex16(r.timestamp)}`,
    `chainId: ${hex16(LIGHTER_CHAIN_ID)}`,
    'Only sign this message for a trusted client!',
  ].join('\n')
}

/** Lowest key slot the account is not using yet, or null when all are taken. */
export function freeKeySlot(used: number[]): number | null {
  const taken = new Set(used)
  for (let i = FIRST_KEY_SLOT; i <= LAST_KEY_SLOT; i++) {
    if (!RESERVED_KEY_SLOTS.has(i) && !taken.has(i)) return i
  }
  return null
}

export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`
