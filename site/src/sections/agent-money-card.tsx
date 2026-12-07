import { usd } from '@/lib/format-number'
import { clock } from '@/lib/us-time'

/** The Lighter account in dollars. Undefined while it is being read, null when the wallet has no Lighter account yet. */
export type MoneyView = { index: number; free: number; total: number } | null | undefined

type Props = {
  /** A wallet is connected (on any chain). */
  connected: boolean
  /** The wallet is on Robinhood Chain, so it can sign a deposit. */
  ready: boolean
  money: MoneyView
  readAt: Date | null
  /** The account could not be read because Lighter does not answer; it is tried again. */
  lighterDown?: boolean
  onAdd: () => void
  onWithdraw: () => void
}

// Your money on Lighter, one card at the top of /app (owner's decision, 3 Dec 2026, like the balance card of a wallet
// app): the balance, what is free and what is held, and Add USDG and Withdraw side by side. Each opens a side panel. An
// order that needs more margin also offers Add USDG on its own, as a shortcut.
export function AgentMoneyCard({ connected, ready, money, readAt, lighterDown, onAdd, onWithdraw }: Props) {
  const has = Boolean(money && money.total > 0)
  const held = money ? Math.max(0, money.total - money.free) : 0
  return (
    <section className="money-card" aria-labelledby="money-title">
      <div className="money-card-main">
        <h2 id="money-title" className="money-card-label">
          Your money on Lighter{money ? ` · account #${money.index}` : ''}
        </h2>
        <p className="money-card-total num">{!connected ? '—' : money === undefined ? '…' : usd(money?.total ?? 0)}</p>
        <p className="money-card-sub">
          {!connected
            ? 'Connect your wallet to see it.'
            : money === undefined
              ? lighterDown
                ? 'Lighter is not answering. Trying again every 30 seconds.'
                : 'Reading Lighter…'
              : money === null
                ? 'No Lighter account yet. Your first deposit opens one.'
                : has
                  ? `Free ${usd(money.free)} · Held in positions ${usd(held)}${readAt ? ` · read ${clock(readAt)}` : ''}`
                  : 'No USDG on Lighter yet. The agent needs some to trade.'}
        </p>
      </div>
      <div className="money-card-actions">
        <button type="button" className="setup-btn is-main" disabled={!ready} onClick={onAdd}>
          {has ? 'Add USDG' : 'Deposit USDG'}
        </button>
        <button type="button" className="setup-btn" disabled={!has} onClick={onWithdraw}>
          Withdraw
        </button>
      </div>
    </section>
  )
}
