// Lighter Partner Attribution (PLAN section 5). Owner decided 4 Dec 2026: Stockpit is free. Orders carry our account with
// a fee of 0, so Lighter counts the trades and volume that came through Stockpit (public partnerStats, shown on /stats)
// and charges nothing for it. A fee of 0 works on Lighter's free Standard tier; any fee above 0 would need the user's
// account on Plus (0.015% to Lighter) and a wallet signature for the approval, so it is not offered.
//
// The user's account still approves our account once (Lighter refuses attributed orders without a live approval,
// 21149), signed by the new agent key alone while it is still unlocked: a market-locked key gets 71003 for it.

export type IntegratorFee = {
  /** Our Lighter account that the trades are attributed to. */
  account: number
  takerFee: number
  makerFee: number
}

/**
 * Our Lighter account: #56922, the owner's account from the 1 Dec $2 test (owner decided 1 Dec 2026). Set to null to
 * switch attribution off: no approval is sent and orders carry no partner fields.
 */
export const INTEGRATOR_ACCOUNT: number | null = 56922

export const INTEGRATOR: IntegratorFee | null = INTEGRATOR_ACCOUNT === null ? null : { account: INTEGRATOR_ACCOUNT, takerFee: 0, makerFee: 0 }

/** The attribution for orders from one account: none for our own account (Lighter treats an approval to the same owner differently). */
export const integratorFor = (account: number): IntegratorFee | null => (INTEGRATOR && INTEGRATOR.account !== account ? INTEGRATOR : null)

/** How long the user's approval lasts. Lighter takes Unix milliseconds. */
export const APPROVAL_DAYS = 365
