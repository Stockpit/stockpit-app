import { signedPct, signedUsd, usd } from '@/lib/format-number'
import { clock } from '@/lib/us-time'
import type { ExitWatch } from '@/lib/exit-watch'
import type { PositionFacts } from '@/lib/position-facts'

// The position card (owner's decision, 3 Dec 2026, PLAN 14.4): the open position against the rule, from one Lighter read.
// The stop and take profit lines fill as the price moves toward them; the carry line shows the pay against the close level.

/** `exits`: who closes this position at the stop and the close level. */
export function AgentPositionCard({ facts, exits, readAt, busy, onClose }: { facts: PositionFacts; exits: ExitWatch | null; readAt: Date; busy: boolean; onClose?: () => void }) {
  const f = facts
  // With nobody to close it, the exits are only numbers in the rule, so the card does not say "closes".
  const closes = exits?.closes !== 'nobody'
  const carryGap = f.carryPct === null ? null : f.carryPct - f.closeUnderPct
  return (
    <section className={`position-card is-${f.side}`} aria-labelledby="position-title">
      <div className="position-head">
        <h2 id="position-title" className="position-title">
          {f.side === 'long' ? 'Long' : 'Short'} {f.symbol}
        </h2>
        <p className={`position-pnl num ${f.pnlUsd >= 0 ? 'is-up' : 'is-down'}`}>
          {signedUsd(f.pnlUsd)}{' '}
          <span>
            {f.margin && `${signedPct(f.margin.pnlPct, 0)} on ${usd(f.margin.usd)} margin · `}
            {signedPct(f.pnlPct, 1)} from entry
          </span>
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
          <dd className="num">{f.funding === null ? 'no data yet' : signedUsd(f.funding, 4)}</dd>
        </div>
      </dl>

      <ExitGauge name="Stop" tone="stop" closes={closes} used={f.stopUsed} price={f.stopPrice} idle="not down" meaning="Loss toward the stop" />
      {f.profit ? (
        <ExitGauge name="Take profit" tone="profit" closes={closes} used={f.profit.used} price={f.profit.price} idle="not up" meaning="Gain toward the take profit" />
      ) : (
        <p className="position-gauge-label">
          <span>Take profit</span>
          <span>none in your rule</span>
        </p>
      )}

      <div className="position-gauge">
        <p className="position-gauge-label">
          <span>Close rule</span>
          <span className="num">
            {f.carryPct === null
              ? 'no funding rate from Lighter yet'
              : `${f.side === 'long' ? 'longs' : 'shorts'} collect ${f.carryPct.toFixed(1)}% a year · ${closes ? 'closes' : 'set to close'} under ${f.closeUnderPct.toFixed(1)}%`}
          </span>
        </p>
        {carryGap !== null && (
          <p className={`setup-small ${carryGap < 0 ? 'setup-error' : ''}`}>
            {carryGap < 0 ? 'Under the close level.' : `${carryGap.toFixed(1)} points above the close level.`}
          </p>
        )}
      </div>

      {exits && <p className={exits.closes === 'nobody' ? 'setup-error' : 'setup-small'}>{exits.text}</p>}

      <div className="position-foot">
        {onClose && (
          <button type="button" className="setup-btn" disabled={busy} onClick={onClose}>
            Close now
          </button>
        )}
        <p className="setup-small">Read from Lighter at {clock(readAt)}.</p>
      </div>
    </section>
  )
}

/** One exit price and how far the price has come toward it since entry. */
function ExitGauge({ name, tone, closes, used, price, idle, meaning }: { name: string; tone: 'stop' | 'profit'; closes: boolean; used: number; price: number; idle: string; meaning: string }) {
  const fill = Math.min(1, used)
  return (
    <div className="position-gauge">
      <p className="position-gauge-label">
        <span>{name}</span>
        <span className="num">
          {used > 0 ? `${Math.round(used * 100)}% of the way` : idle} · {closes ? 'closes' : 'set'} at about {usd(price)}
        </span>
      </p>
      <div className={`position-bar is-${tone}`} role="meter" aria-label={meaning} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fill * 100)}>
        <span style={{ transform: `scaleX(${fill})` }} />
      </div>
    </div>
  )
}
