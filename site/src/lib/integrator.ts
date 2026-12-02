// Lighter integrator fee (Partner Attribution, PLAN section 5): each order may carry our integrator account and a fee
// that Lighter pays to it in USDG. The user approves a maximum once, signed by their wallet, while the new agent key is
// still unlocked (a market-locked key gets 71003 for the approval). Orders with a fee need the account on Lighter's Plus
// tier, so the same moment moves the account to Plus.
//
// Units are Lighter's: 1,000,000 = 100%, so 100 = 0.01%. Lighter Robinhood caps perps integrator fees at 10,000 (1%).
// Lighter refuses an order whose fee is over the approved maximum (21150) or has no live approval (21149).

export type IntegratorFee = {
  /** Our Lighter account that receives the fee. */
  account: number
  takerFee: number
  makerFee: number
}

/** Owner decided 1 Dec 2026: 0.01% on every trade, taker and maker. */
export const STOCKPIT_FEE = 100

/**
 * Our Lighter account that receives the fee: #56922, the owner's account from the 1 Dec $2 test (owner decided 1 Dec
 * 2026). Set to null to switch the fee off: no approval is asked, no tier is changed, orders carry no integrator fee.
 */
export const INTEGRATOR_ACCOUNT: number | null = 56922

export const INTEGRATOR: IntegratorFee | null =
  INTEGRATOR_ACCOUNT === null ? null : { account: INTEGRATOR_ACCOUNT, takerFee: STOCKPIT_FEE, makerFee: STOCKPIT_FEE }

/**
 * The fee for orders from one account: none for our own account, which would only pay itself and move to Plus for
 * nothing (Lighter also treats an approval to the same owner differently).
 */
export const integratorFor = (account: number): IntegratorFee | null => (INTEGRATOR && INTEGRATOR.account !== account ? INTEGRATOR : null)

/** Lighter's own fee on the Plus tier on Robinhood Chain, maker and taker (docs.lighter.xyz robinhood-chain, 1 Dec 2026). */
export const LIGHTER_PLUS_FEE = 150

/** What a user pays per trade with the fee on, as one line for the screens that ask them to approve it. */
export const feeLine = (f: IntegratorFee) =>
  `${feePct(f.takerFee)} to Stockpit plus ${feePct(LIGHTER_PLUS_FEE)} to Lighter for its Plus tier, on each trade. ` +
  `Trading on Lighter directly on its free Standard tier costs 0%.`

/** How long the user's approval lasts. Lighter takes Unix milliseconds. */
export const APPROVAL_DAYS = 365

export const RH_MAX_PERPS_FEE = 10_000

/** A fee in Lighter units as a percent for people, e.g. 100 -> "0.01%". */
export const feePct = (units: number) => `${(units / 10_000).toFixed(units % 100 === 0 ? 2 : 4).replace(/0+$/, '').replace(/\.$/, '')}%`

export function integratorProblem(f: IntegratorFee): string | null {
  if (!Number.isInteger(f.account) || f.account < 0) return 'integrator account must be a whole number'
  for (const fee of [f.takerFee, f.makerFee])
    if (!Number.isInteger(fee) || fee < 0 || fee > RH_MAX_PERPS_FEE) return `integrator fees must be whole numbers from 0 to ${RH_MAX_PERPS_FEE}`
  return null
}
