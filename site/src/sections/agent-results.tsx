import { useEffect, useState } from 'react'
import { feesPaid, netResult, readAccountFunding, readAccountTrades, readFeeRates, tradeResults, type FeeRates, type Fill } from '@/data/lighter-trading'
import type { Receipt } from '@/lib/agent-run'
import { signedUsd, usd } from '@/lib/format-number'
import { clock, dayTime } from '@/lib/us-time'

// Results and receipts (owner's decision, 3 Dec 2026, PLAN 14.5). Every number comes from Lighter with its read time.
// Funding received is the sum of the `change` of Lighter's own /positionFunding list (USDG, matched against real trades on
// 12 Dec 2026, see RawFundingPayment). Fees paid is $0 only while Lighter lists no fee on the markets traded; otherwise, and
// whenever a read is missing or cut short, the cell says "no data yet": money numbers are not guessed here. Net needs all three.

type Trades = { fills: Fill[]; more: boolean; readAt: Date }
type Funding = { received: number; more: boolean; readAt: Date }

export function AgentResults({
  accountIndex,
  since,
  sinceLabel = 'since the key was made',
  markets,
  receipts,
  showReceipts = true,
}: {
  accountIndex: number
  /** When the agent key was made (ms): trades are counted from here. */
  since: number
  sinceLabel?: string
  markets: number[]
  /** New receipts trigger a fresh count. Shown here unless the page lists them elsewhere. */
  receipts: Receipt[]
  showReceipts?: boolean
}) {
  const [trades, setTrades] = useState<Trades | null | 'error'>(null)
  const [funding, setFunding] = useState<Funding | null | 'error'>(null)
  const [rates, setRates] = useState<FeeRates | null | 'error'>(null)
  // Count again whenever a new receipt lands; otherwise once per visit is enough.
  const last = receipts[0]?.at ?? 0
  useEffect(() => {
    let alive = true
    readAccountTrades(accountIndex, since)
      .then((t) => alive && setTrades(t))
      .catch(() => alive && setTrades('error'))
    readAccountFunding(accountIndex, since, markets)
      .then((f) => alive && setFunding(f))
      .catch(() => alive && setFunding('error'))
    readFeeRates()
      .then((r) => alive && setRates(r))
      .catch(() => alive && setRates('error'))
    return () => {
      alive = false
    }
    // `markets` is the key's lock, which only changes with a new key.
  }, [accountIndex, since, last, markets.join(',')])

  const got = trades && trades !== 'error' ? trades : null
  const mine = got ? got.fills.filter((f) => markets.includes(f.market)) : []
  const sum = got ? tradeResults(mine) : null
  const fund = funding && funding !== 'error' && !funding.more ? funding : null
  const fees = got && rates && rates !== 'error' ? feesPaid(mine, rates) : null
  const realized = sum && got && !got.more ? sum.realizedPnl : null
  const net = netResult(realized, fund ? fund.received : null, fees)
  const waiting = trades === null || funding === null || rates === null
  const cells: [string, string, string | null][] = [
    [
      'Trades',
      trades === null ? '…' : !sum || !got ? 'no data yet' : `${sum.trades}${got.more ? '+' : ''}`,
      got ? `${sinceLabel} · ${clock(got.readAt)}` : null,
    ],
    [
      'Realized P&L',
      trades === null ? '…' : !sum || !got || got.more ? 'no data yet' : signedUsd(sum.realizedPnl),
      got ? `from your fills on Lighter · ${clock(got.readAt)}` : null,
    ],
    [
      'Funding received',
      funding === null ? '…' : !fund ? 'no data yet' : signedUsd(fund.received, 4),
      fund ? `Lighter's funding payments · ${clock(fund.readAt)}` : null,
    ],
    [
      'Fees paid',
      rates === null ? '…' : fees === null ? 'no data yet' : usd(fees),
      fees === null ? null : `Lighter lists 0% fees on these markets · ${got ? clock(got.readAt) : ''}`,
    ],
    ['Net', waiting ? '…' : net === null ? 'no data yet' : signedUsd(net, 4), net === null ? 'needs all three above' : 'price result + funding − fees'],
  ]

  return (
    <section className="results" aria-labelledby="results-title">
      <h2 id="results-title" className="console-panel-title">
        Results
      </h2>
      <dl className="results-strip">
        {cells.map(([k, v, note]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className={`num ${v === 'no data yet' ? 'is-empty' : ''}`}>{v}</dd>
            {note && <p className="results-note">{note}</p>}
          </div>
        ))}
      </dl>
      <p className="setup-small">
        Funding is Lighter's own list of funding payments for this account. Fees show $0 only while Lighter lists no fee on the markets traded. Anything
        Lighter did not give, or gave only in part, says no data yet: money numbers are not guessed here.
      </p>

      {showReceipts && <h3 className="setup-legend">Receipts</h3>}
      {!showReceipts ? null : receipts.length === 0 ? (
        <p className="console-empty">Every order sent from this page shows here with Lighter's answer.</p>
      ) : (
        <div className="receipts-scroll" data-lenis-prevent>
          <table className="receipts-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">What</th>
                <th scope="col">Lighter</th>
                <th scope="col">After</th>
              </tr>
            </thead>
            <tbody>
              {receipts.map((r) => {
                const ok = r.sent.length > 0 && r.sent.every((s) => s.code === 200)
                const unknown = r.sent.some((s) => s.code === 0)
                return (
                  <tr key={r.at}>
                    <td className="num">{dayTime(r.at)}</td>
                    <td>
                      {r.action}
                      <span className="receipts-why">{r.reason}</span>
                    </td>
                    <td className={ok ? 'is-ok' : unknown ? 'is-unknown' : r.sent.length ? 'is-refused' : ''}>
                      {r.sent.length === 0
                        ? 'nothing sent'
                        : r.sent.map((s) => `${s.what}: ${s.code === 200 ? 'accepted' : s.code === 0 ? 'no answer' : `refused ${s.code}`}`).join(', ')}
                    </td>
                    <td>{r.after ?? ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
