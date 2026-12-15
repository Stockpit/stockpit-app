import { signedPct, signedUsd, usd } from '@/lib/format-number'
import { clock } from '@/lib/us-time'
import type { PositionFacts } from '@/lib/position-facts'

// The position card (owner's decision, 3 Dec 2026, PLAN 14.4): the open position against the rule, from one Lighter read.
// The stop line fills as the loss grows toward the stop; the carry line shows the pay against the close level.

/** `exits`: who closes this position at the stop and the close level, in one sentence. */
export function AgentPositionCard({ facts, exits, readAt, busy, onClose }: { facts: PositionFacts; exits?: string; readAt: Date; busy: boolean; onClose?: () => void }) {
  const f = facts
  const stopFill = Math.min(1, f.stopUsed)
  const carryGap = f.carryPct === null ? null : f.carryPct - f.closeUnderPct
  return (
    <section className={`position-card is-${f.side}`} aria-labelledby="position-title">
      <div className="position-head">
        <h2 id="position-title" className="position-title">
          {f.side === 'long' ? 'Long' : 'Short'} {f.symbol}
        </h2>
        <p className={`position-pnl num ${f.pnlUsd >= 0 ? 'is-up' : 'is-down'}`}>
          {signedUsd(f.pnlUsd)} <span>{signedPct(f.pnlPct)}</span>
        </p>
      </div>

      <dl className="position-facts">
        <div>
          <dt>Size</dt>
          <dd className="num">
            {f.size} {f.symbol} ≈ {usd(f.valueUsd)}
          </dd>
        </div>
        <div>
          <dt>Leverage</dt>
          <dd className="num">{f.leverage === null ? 'no data yet' : `${f.leverage}x`}</dd>
        </div>
        <div>
          <dt>Entry → now</dt>
          <dd className="num">
            {usd(f.entry)} → {usd(f.mark)}
          </dd>
        </div>
        <div>
          <dt>Liquidation</dt>
          <dd className="num">{f.liquidationPrice === null ? 'none' : usd(f.liquidationPrice)}</dd>
        </div>
        <div>
          <dt>Funding since open</dt>
          <dd>no data yet</dd>
        </div>
      </dl>

      <div className="position-gauge">
        <p className="position-gauge-label">
          <span>Stop</span>
          <span className="num">
            {f.stopUsed > 0 ? `${Math.round(f.stopUsed * 100)}% of the way` : 'not down'} · closes at about {usd(f.stopPrice)}
          </span>
        </p>
        <div
          className="position-bar is-stop"
          role="meter"
          aria-label="Loss toward the stop"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(stopFill * 100)}
        >
          <span style={{ transform: `scaleX(${stopFill})` }} />
        </div>
      </div>

      <div className="position-gauge">
        <p className="position-gauge-label">
          <span>Close rule</span>
          <span className="num">
            {f.carryPct === null
              ? 'no funding rate from Lighter yet'
              : `${f.side === 'long' ? 'longs' : 'shorts'} collect ${f.carryPct.toFixed(1)}% a year · closes under ${f.closeUnderPct.toFixed(1)}%`}
          </span>
        </p>
        {carryGap !== null && (
          <p className={`setup-small ${carryGap < 0 ? 'setup-error' : ''}`}>
            {carryGap < 0 ? 'Under the close level.' : `${carryGap.toFixed(1)} points above the close level.`}
          </p>
        )}
      </div>

      {exits && <p className="setup-small">{exits}</p>}

      <div className="position-foot">
        {onClose && (
          <button type="button" className="setup-btn" disabled={busy} onClick={onClose}>
            Close now
          </button>
        )}
        <p className="setup-small">
          Read from Lighter at {clock(readAt)}. Funding since open shows once we have checked Lighter's funding history on a real position.
        </p>
      </div>
    </section>
  )
}
