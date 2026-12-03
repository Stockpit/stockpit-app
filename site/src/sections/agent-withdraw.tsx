import type { TradingAccount } from '@/data/lighter-trading'
import { clock, usd } from '@/lib/format-number'

/** Lighter's own app for Robinhood Chain, linked from lighter.xyz (checked 3 Dec 2026). */
const LIGHTER_RH_APP = 'https://robinhoodchain.lighter.xyz'

// Withdraw (owner's decision, 3 Dec 2026, PLAN 14.6). The agent key is locked to trading only, so it cannot withdraw:
// Lighter refuses it (71003). That is the point, so the panel says it as a safety fact and sends the user to Lighter,
// where their own wallet signs and the money can only go to the wallet that owns the account.
export function AgentWithdraw({ account, readAt }: { account: TradingAccount | null; readAt: Date | null }) {
  const inPositions = account ? Math.max(0, account.equity - account.available) : null
  return (
    <section className="withdraw" aria-labelledby="withdraw-title">
      <h2 id="withdraw-title" className="console-panel-title">
        Withdraw
      </h2>
      <p className="withdraw-lead">Your agent cannot take money out. Only your wallet can.</p>
      <dl className="setup-facts is-two">
        <div>
          <dt>Free to withdraw</dt>
          <dd className="num">{account ? usd(account.available) : '…'}</dd>
        </div>
        <div>
          <dt>Held in positions</dt>
          <dd className="num">{inPositions === null ? '…' : usd(inPositions)}</dd>
        </div>
      </dl>
      <ol className="withdraw-steps">
        <li>To free the money held in a position, close it first: Close now on the position card, or Stop to close everything.</li>
        <li>Open Lighter on Robinhood Chain and connect the same wallet.</li>
        <li>Withdraw there. Your wallet signs it; the agent key plays no part.</li>
      </ol>
      <a className="setup-btn withdraw-go" href={LIGHTER_RH_APP} target="_blank" rel="noopener noreferrer">
        <img src="/logos/built-on-lighter.svg" alt="" width={88} height={24} />
        Open Lighter to withdraw
      </a>
      <p className="setup-small">
        {readAt && `Read from Lighter at ${clock(readAt)}. `}Stockpit is in beta. Withdrawing inside this app, signed by your own wallet, comes after release.
        The agent key will still never be able to withdraw.
      </p>
    </section>
  )
}
