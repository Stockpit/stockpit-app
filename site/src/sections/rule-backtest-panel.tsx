import { useState } from 'react'
import { readBacktestData } from '@/data/lighter-fundings'
import { useAction } from '@/hooks/use-action'
import type { CarryRule, Limits, MarketSpec } from '@/lib/agent-rule'
import { signedUsd } from '@/lib/format-number'
import { skipNote } from '@/lib/market-scan'
import { backtest, zeroTradeReason, type BacktestResult } from '@/lib/rule-backtest'
import { dayDate, dayTime } from '@/lib/us-time'

// "Test this rule on the last 30 days" under the rule (owner, 8 Dec 2026). Reads Lighter's real hourly funding and
// prices for one market and replays the draft rule over them (lib/rule-backtest.ts). Labelled as a simulation every
// time: it is not a record of trades, and nothing here is sent anywhere.

type Run = { symbol: string; rule: CarryRule; result: BacktestResult | null; skip: string | null }

export function RuleBacktestPanel({ rule, limits, specs }: { rule: CarryRule; limits: Limits; specs: MarketSpec[] }) {
  const act = useAction()
  const [market, setMarket] = useState<number>(specs[0]?.id ?? 0)
  const [run, setRun] = useState<Run | null>(null)
  const spec = specs.find((s) => s.id === market) ?? specs[0]
  if (!spec) return null

  const start = () =>
    void act.run(async () => {
      const { candles, fundings } = await readBacktestData(spec.id)
      setRun({ symbol: spec.symbol, rule, result: backtest(rule, limits, spec, candles, fundings), skip: skipNote(rule, limits, spec) })
    })
  const stale = run && JSON.stringify(run.rule) !== JSON.stringify(rule)
  const r = run?.result
  const none = run && r ? zeroTradeReason(r, run.rule, run.symbol, Boolean(run.skip)) : null

  return (
    <section className="rule-backtest" aria-labelledby="rule-backtest-title">
      <p id="rule-backtest-title" className="setup-legend">
        Test this rule on the last 30 days
      </p>
      <div className="setup-row">
        {specs.length > 1 && (
          <label className="setup-field">
            <span>Market</span>
            <select value={spec.id} onChange={(e) => setMarket(Number(e.target.value))}>
              {specs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.symbol}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className="setup-btn" disabled={act.busy} onClick={start}>
          {act.busy ? 'Reading 30 days from Lighter…' : `Run on ${spec.symbol}`}
        </button>
      </div>
      {act.error && <p className="setup-error">{act.error}</p>}

      {run && !r && <p className="setup-small">Lighter gave too little history for {run.symbol} to test.</p>}
      {run && r && (
        <div className="rule-backtest-run" aria-live="polite">
          <p className="setup-small">
            Simulation on Lighter's real hourly funding and prices for {run.symbol}, {dayDate(r.from)} to {dayDate(r.to)}. Fills at
            the hour's close, no slippage, no fees, checked once an hour. Not a record of real trades and not a promise.
            {stale && ' The rule changed since this run: run it again to see the new one.'}
          </p>
          {run.skip && <p className="setup-small">{run.skip}</p>}
          {none && <p className="setup-small">{none}</p>}
          <dl className="setup-facts">
            <div>
              <dt>Trades</dt>
              <dd className="num">{r.trades.length}</dd>
            </div>
            <div>
              <dt>Hours in a position</dt>
              <dd className="num">
                {r.hoursHeld} of {r.hours}
              </dd>
            </div>
            <div>
              <dt>Funding</dt>
              <dd className="num">{signedUsd(r.fundingPnl)}</dd>
            </div>
            <div>
              <dt>Price moves</dt>
              <dd className="num">{signedUsd(r.pricePnl)}</dd>
            </div>
            <div>
              <dt>Together</dt>
              <dd className="num">{signedUsd(r.net)}</dd>
            </div>
            <div>
              <dt>Lowest point</dt>
              <dd className="num">{signedUsd(r.worst)}</dd>
            </div>
          </dl>
          {r.trades.length > 0 && (
            <ol className="agent-receipts mt-4">
              {r.trades
                .slice(-5)
                .reverse()
                .map((t) => (
                  <li key={t.openAt} className="agent-receipt">
                    <p className="agent-receipt-head">
                      {t.side} from {dayTime(t.openAt)}
                      {t.closeAt ? ` to ${dayTime(t.closeAt)}` : ', still open at the end'}
                    </p>
                    <p>
                      Funding {signedUsd(t.fundingPnl)}, price {signedUsd(t.pricePnl)}
                      {t.closeReason ? `. ${t.closeReason}` : ''}
                    </p>
                  </li>
                ))}
            </ol>
          )}
        </div>
      )}
    </section>
  )
}
