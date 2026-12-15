import { usd } from '@/lib/format-number'

/** The Lighter account in dollars. Undefined while it is being read, null when the wallet has no Lighter account yet. */
export type MoneyView = { free: number; total: number } | null | undefined

type Props = {
  /** The wallet is on Robinhood Chain, so it can sign a deposit. */
  ready: boolean
  money: MoneyView
  /** The account could not be read because Lighter does not answer; it is tried again. */
  lighterDown: boolean
  onAdd: () => void
  onWithdraw: () => void
}

function moneyLine({ money, lighterDown }: Pick<Props, 'money' | 'lighterDown'>): string {
  if (money === undefined) return lighterDown ? 'Lighter is not answering' : 'Reading Lighter…'
  if (money === null) return 'No Lighter account yet'
  return money.total > 0 ? `${usd(money.free)} free` : 'No USDG on Lighter yet'
}

/** Your money on Lighter, with Add and Withdraw beside it; each opens a side panel. */
export function AgentMoneyCard({ ready, money, lighterDown, onAdd, onWithdraw }: Props) {
  const has = Boolean(money && money.total > 0)
  return (
    <section className="term-money" aria-label="Your money on Lighter">
      <p>
        <strong className="num">{money === undefined ? '…' : usd(money?.total ?? 0)}</strong>
        <span className="num">{moneyLine({ money, lighterDown })}</span>
      </p>
      <button type="button" className="term-btn" disabled={!ready} onClick={onAdd}>
        {has ? 'Add' : 'Deposit'}
        <span className="sr-only"> USDG</span>
      </button>
      <button type="button" className="term-btn" disabled={!has} onClick={onWithdraw}>
        Withdraw
      </button>
    </section>
  )
}
