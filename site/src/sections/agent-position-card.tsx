import { liquidationDistancePct } from '@/data/lighter-trading'
import type { ExitWatch } from '@/lib/exit-watch'
import type { FilledOrder } from '@/lib/filled-orders'
import { signedPct, signedUsd, usd } from '@/lib/format-number'
import type { PositionFacts } from '@/lib/position-facts'
import { clock } from '@/lib/us-time'

// The open position against the rule, from one Lighter read (owner's decision, 3 Dec 2026, PLAN 14.4). It has no close
// button: the exits close it, or Stop does (owner, 15 Dec 2026).

const wayThere = (used: number, idle: string) => (used > 0 ? `${Math.round(Math.min(1, used) * 100)}% of the way` : idle)

/** `exits`: who closes this position at the stop and the close level. */
export function AgentPositionCard({ facts: f, exits, readAt }: { facts: PositionFacts; exits: ExitWatch | null; readAt: Date }) {
  // With nobody to close it, the exits are only numbers in the rule, so the cells do not say "closes".
  const nobody = exits?.closes === 'nobody'
  const closes = nobody ? 'Set to close' : 'Closes'
  const away = f.liquidationPrice === null ? null : liquidationDistancePct(f.mark, f.liquidationPrice)
  const tone = f.pnlUsd < 0 ? 'is-down' : 'is-up'
  return (
    <>
      <dl className="term-cells">
        <div>
          <dt>
            {f.side === 'long' ? 'Long' : 'Short'} {f.symbol}
          </dt>
          <dd className={tone}>
            {signedUsd(f.pnlUsd)}
            <small>{signedPct(f.pnlPct, 1)} from entry</small>
          </dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>
            {usd(f.valueUsd)}
            <small>
              {f.size} {f.symbol}
              {f.leverage !== null && ` at ${f.leverage}x`}
            </small>
          </dd>
        </div>
        <div>
          <dt>Entry</dt>
          <dd>
            {usd(f.entry)}
            <small>now {usd(f.mark)}</small>
          </dd>
        </div>
        <div>
          <dt>{closes} at your stop</dt>
          <dd>
            {usd(f.stopPrice)}
            <small>{wayThere(f.stopUsed, 'not down')}</small>
          </dd>
        </div>
        {f.profit && (
          <div>
            <dt>{closes} at take profit</dt>
            <dd>
              {usd(f.profit.price)}
              <small>{wayThere(f.profit.used, 'not up')}</small>
            </dd>
          </div>
        )}
        <div>
          <dt>{closes} when pay is under</dt>
          <dd>
            {f.closeUnderPct.toFixed(1)}% a year
            <small>{f.carryPct === null ? 'no funding rate yet' : `${f.side}s collect ${f.carryPct.toFixed(1)}% now`}</small>
          </dd>
        </div>
        <div>
          <dt>Liquidation</dt>
          <dd>
            {f.liquidationPrice === null ? 'none' : usd(f.liquidationPrice)}
            <small>{away === null ? '' : `${away.toFixed(1)}% away`}</small>
          </dd>
        </div>
        <div>
          <dt>Funding received</dt>
          <dd className={f.funding === null ? 'is-empty' : undefined}>
            {f.funding === null ? 'no data yet' : signedUsd(f.funding, 4)}
            <small>since it opened</small>
          </dd>
        </div>
      </dl>
      <p className={`term-note ${nobody ? 'is-down' : ''}`}>
        {exits?.text} Read from Lighter at {clock(readAt)}.
      </p>
    </>
  )
}

/** Nothing is open: the last order the agent filled, and what it waits for. `known` is false before the first read. */
export function AgentNoPosition({ known, last, name, text }: { known: boolean; last: FilledOrder | undefined; name: (market: number) => string; text: string }) {
  return (
    <>
      <dl className="term-cells">
        <div>
          <dt>Open now</dt>
          <dd>{known ? 'Nothing' : '…'}</dd>
        </div>
        {last && (
          <div>
            <dt>Last trade</dt>
            <dd>
              {name(last.market)} {last.side}
              <small>
                {last.action === 'open' ? 'opened' : 'closed'} at {usd(last.price)}
              </small>
            </dd>
          </div>
        )}
        {last && last.pnl !== null && (
          <div>
            <dt>It made</dt>
            <dd className={last.pnl < 0 ? 'is-down' : 'is-up'}>{signedUsd(last.pnl)}</dd>
          </div>
        )}
      </dl>
      <p className="term-note">{text}</p>
    </>
  )
}
