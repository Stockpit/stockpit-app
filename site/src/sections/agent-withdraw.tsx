import { usd } from '@/lib/format-number'
import { clock } from '@/lib/us-time'

/**
 * Portfolio page of Lighter's own app for Robinhood Chain: with the wallet connected, Withdraw sits at its top right, beside
 * Transfer and Deposit (checked 9 Dec 2026). The app's home opens a market's trade page instead.
 */
const LIGHTER_RH_PORTFOLIO = 'https://robinhoodchain.lighter.xyz/portfolio'

type Props = {
  /** Free margin on Lighter, the part that can leave now. */
  free: number | null
  /** Everything in the Lighter account (collateral, or equity once positions move it). */
  total: number | null
  readAt: Date | null
}

// Withdraw, opened from Withdraw on the action bar's Money line beside Add USDG (owner's decisions, 3 Dec 2026, PLAN
// 14.6). The agent key is locked to trading only, so it cannot withdraw: Lighter refuses it (71003). That is the point,
// so the panel says it as a safety fact and sends the user to Lighter, where their own wallet signs and the money can
// only go to the wallet that owns the account.
export function AgentWithdraw({ free, total, readAt }: Props) {
  const inPositions = free === null || total === null ? null : Math.max(0, total - free)
  return (
    <div className="withdraw">
      <p className="withdraw-lead">Your agent cannot take money out. Only your wallet can.</p>
      <dl className="setup-facts is-two">
        <div>
          <dt>Free to withdraw</dt>
          <dd className="num">{free === null ? '…' : usd(free)}</dd>
        </div>
        <div>
          <dt>Held in positions</dt>
          <dd className="num">{inPositions === null ? '…' : usd(inPositions)}</dd>
        </div>
      </dl>
      <ol className="withdraw-steps">
        <li>To free the money held in a position, close it first: Close now on the position card, or Stop to close everything.</li>
        <li>Open your Lighter portfolio on Robinhood Chain and connect the same wallet.</li>
        <li>Press Withdraw at the top right. Your wallet signs it. The agent key plays no part.</li>
      </ol>
      <a className="setup-btn withdraw-go" href={LIGHTER_RH_PORTFOLIO} target="_blank" rel="noopener noreferrer">
        <img src="/logos/built-on-lighter.svg" alt="" width={88} height={24} />
        Open Lighter to withdraw
      </a>
      <p className="setup-small">
        {readAt && `Read from Lighter at ${clock(readAt)}. `}Stockpit is in beta. Withdrawing inside this app, signed by your own wallet, comes after release.
        The agent key will still never be able to withdraw.
      </p>
    </div>
  )
}
