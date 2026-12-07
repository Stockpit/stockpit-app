import { useEffect, useState } from 'react'
import { readAccountTrades, tradeResults, type Fill } from '@/data/lighter-trading'
import type { Receipt } from '@/lib/agent-run'
import { signedUsd } from '@/lib/format-number'
import { clock, dayTime } from '@/lib/us-time'

// Results and receipts (owner's decision, 3 Dec 2026, PLAN 14.5). Every number comes from Lighter with its read time.
// Funding received and fees paid stay "no data yet": Lighter's API docs do not say which /positionFunding field holds the
// amount (or its sign), nor the unit of a trade's fee fields, and we do not guess money numbers. Net needs both.

type Trades = { fills: Fill[]; more: boolean; readAt: Date }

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
  // Count again whenever a new receipt lands; otherwise once per visit is enough.
  const last = receipts[0]?.at ?? 0
  useEffect(() => {
    let alive = true
    readAccountTrades(accountIndex, since)
      .then((t) => alive && setTrades(t))
      .catch(() => alive && setTrades('error'))
    return () => {
      alive = false
    }
  }, [accountIndex, since, last])

  const got = trades && trades !== 'error' ? trades : null
  const sum = got ? tradeResults(got.fills.filter((f) => markets.includes(f.market))) : null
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
    ['Funding received', 'no data yet', null],
    ['Fees paid', 'no data yet', null],
    ['Net', 'no data yet', 'needs funding and fees'],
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
        Funding and fees show once we have matched Lighter's funding and fee fields against a real trade. Lighter's docs do not say their units yet, and money
        numbers are not guessed here.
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
