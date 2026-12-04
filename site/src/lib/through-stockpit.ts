import type { PartnerStats } from '@/data/lighter-partner-stats'
import { tradeResults, type Fill } from '@/data/lighter-trading'

/**
 * Our own Lighter account (#56922) is both where trades are attributed and Stockpit's test account. Lighter's partnerStats
 * never counts an account's trades for itself, so the owner's tests (owner, 4 Dec 2026: they count too) are read from the
 * account's public fills and added. The account was opened for Stockpit's first test on 1 Dec 2026.
 */
export const TEST_ACCOUNT_SINCE = Date.UTC(2026, 11, 1)

export type ThroughStockpit = {
  volumeUsd: number
  trades: number
  accounts: number
  /** The test account's fills filled a whole page, so its older trades are missing and the totals are a floor. */
  atLeast: boolean
  test: { trades: number; volumeUsd: number }
}

export function throughStockpit(partner: Pick<PartnerStats, 'volumeUsd' | 'trades' | 'clients'>, testFills: Fill[], more: boolean): ThroughStockpit {
  const test = { trades: tradeResults(testFills).trades, volumeUsd: testFills.reduce((a, f) => a + Math.abs(f.base) * f.price, 0) }
  return {
    volumeUsd: partner.volumeUsd + test.volumeUsd,
    trades: partner.trades + test.trades,
    accounts: partner.clients + (test.trades > 0 ? 1 : 0),
    atLeast: more,
    test,
  }
}
