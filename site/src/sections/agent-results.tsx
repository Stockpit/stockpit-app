import { feesPaid, netResult, tradeResults } from '@/data/lighter-trading'
import type { AgentTrades } from '@/data/use-agent-trades'
import { signedUsd, usd } from '@/lib/format-number'
import { clock } from '@/lib/us-time'

// Results (owner's decision, 3 Dec 2026, PLAN 14.5). Every number comes from Lighter with its read time. Funding received
// is the sum of the `change` of Lighter's own /positionFunding list (USDG, matched against real trades on 12 Dec 2026, see
// RawFundingPayment). Fees paid is $0 only while Lighter lists no fee on the markets traded; otherwise, and whenever a
// read is missing or cut short, the cell says "no data yet": money numbers are not guessed here. The total counts the open
// position too (owner, 15 Dec 2026: a losing "Net" next to a winning position looked wrong).

type Props = {
  read: AgentTrades
  /** What the counting starts from, in words. */
  sinceLabel?: string
  /** Profit or loss of what is open now, from the page's latest read; null before it. */
  openPnl: { usd: number; readAt: Date } | null
}

export function AgentResults({ read: { trades, funding, rates }, sinceLabel = 'since the key was made', openPnl }: Props) {
  const got = trades && trades !== 'error' ? trades : null
  const sum = got ? tradeResults(got.fills) : null
  const fund = funding && funding !== 'error' && !funding.more ? funding : null
  const fees = got && rates && rates !== 'error' ? feesPaid(got.fills, rates) : null
  const realized = sum && got && !got.more ? sum.realizedPnl : null
  const net = netResult(realized, fund ? fund.received : null, fees)
  const waiting = trades === null || funding === null || rates === null
  const total = net === null || !openPnl ? null : net + openPnl.usd

  // Value, the number behind it (for its colour), and one short line under it.
  const cells: [string, string, number | null, string][] = [
    ['Total', waiting || !openPnl ? '…' : total === null ? 'no data yet' : signedUsd(total), total, total === null ? 'needs all the others' : sinceLabel],
    ['Closed trades', trades === null ? '…' : realized === null ? 'no data yet' : signedUsd(realized), realized, 'from your fills'],
    ['Open now', openPnl ? signedUsd(openPnl.usd) : '…', openPnl?.usd ?? null, 'still moves'],
    ['Funding received', funding === null ? '…' : !fund ? 'no data yet' : signedUsd(fund.received, 4), null, "Lighter's payments"],
    ['Fees paid', rates === null ? '…' : fees === null ? 'no data yet' : usd(fees), null, fees === null ? '' : 'Lighter lists 0%'],
    ['Orders filled', trades === null ? '…' : !sum || !got ? 'no data yet' : `${sum.trades}${got.more ? '+' : ''}`, null, 'opens and closes'],
  ]
  return (
    <>
      <dl className="term-cells">
        {cells.map(([name, value, n, note]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd className={value === 'no data yet' ? 'is-empty' : n === null || n === 0 ? undefined : n > 0 ? 'is-up' : 'is-down'}>
              {value}
              <small>{note}</small>
            </dd>
          </div>
        ))}
      </dl>
      <p className="term-note">
        {got ? `Read from Lighter at ${clock(got.readAt)}. ` : ''}Total is closed trades, funding and what is open now, less fees. What Lighter did not give, or gave
        only in part, says no data yet.
      </p>
    </>
  )
}
