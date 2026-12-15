import { useEffect } from 'react'
import { useRuleBacktest } from '@/hooks/use-rule-backtest'
import type { CarryRule, Limits, MarketSpec } from '@/lib/agent-rule'
import { signedUsd } from '@/lib/format-number'
import { simulationText, zeroTradeReason } from '@/lib/rule-backtest'

export type BacktestInput = { rule: CarryRule; limits: Limits }

const tone = (n: number) => (n > 0 ? 'is-up' : n < 0 ? 'is-down' : undefined)

/**
 * The 30-day test of the rule on the market of the chart, as a tab (owner, 15 Dec 2026: it sat two screens down in the
 * rule editor and nobody found it). It runs when the tab opens. Give it the market as `key`, so another one starts anew.
 */
export function BacktestTab({ rule, limits, spec }: BacktestInput & { spec: MarketSpec }) {
  const { run, stale, busy, error, start } = useRuleBacktest(rule, limits, spec)
  useEffect(() => {
    start()
    // Once per market: a changed rule shows the button instead, so typing in the rule does not read Lighter each time.
  }, [])

  const again = (
    <button type="button" className="term-btn" disabled={busy} onClick={start}>
      {busy ? 'Reading Lighter…' : 'Test again'}
    </button>
  )
  if (error) {
    return (
      <div className="term-note is-alone">
        <p className="is-down">{error}</p>
        {again}
      </div>
    )
  }
  if (!run) return <p className="term-note is-alone">Reading 30 days of {spec.symbol} from Lighter…</p>
  const r = run.result
  if (!r) return <p className="term-note is-alone">Lighter gave too little history for {run.symbol} to test.</p>

  const none = zeroTradeReason(r, run.rule, run.symbol, Boolean(run.skip))
  const cells: [string, string, string | undefined, string][] = [
    [`${run.symbol}, 30 days`, signedUsd(r.net), tone(r.net), `simulated, $${run.rule.sizeUsd} at ${run.rule.leverage}x`],
    ['Funding', signedUsd(r.fundingPnl), tone(r.fundingPnl), 'collected or paid'],
    ['Price moves', signedUsd(r.pricePnl), tone(r.pricePnl), 'up or down'],
    ['Lowest point', signedUsd(r.worst), tone(r.worst), 'on the way'],
    ['Trades', String(r.trades.length), undefined, 'opened'],
    ['In a position', `${r.hoursHeld} h`, undefined, `of ${r.hours} hours`],
  ]
  return (
    <>
      <dl className="term-cells" aria-live="polite">
        {cells.map(([name, value, color, note]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd className={color}>
              {value}
              <small>{note}</small>
            </dd>
          </div>
        ))}
      </dl>
      <div className="term-note">
        {stale && (
          <p>
            <strong>The rule changed since this test.</strong> {again}
          </p>
        )}
        {run.skip && <p>{run.skip}</p>}
        {none && <p>{none}</p>}
        <p>{simulationText(run.symbol, r, run.rule)}</p>
      </div>
    </>
  )
}
