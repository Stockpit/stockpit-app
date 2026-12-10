import { useMemo, useState } from 'react'
import { SetupStep, type StepState } from '@/components/setup-step'
import type { StockMarket } from '@/data/lighter-markets'
import type { CarryRule, Limits } from '@/lib/agent-rule'
import { MAX_KEY_DAYS, MAX_KEY_MARKETS } from '@/lib/lighter-chain'
import { marketPicks } from '@/lib/market-pick'
import { sizeThatFits } from '@/lib/market-scan'
import { signedPct, usd } from '@/lib/format-number'

const DAY_CHOICES = [7, 30, 90, MAX_KEY_DAYS]

type Props = {
  state: StepState
  markets: StockMarket[]
  /** The rule and limits the cards are held against: the saved ones, or the defaults before setup. */
  rule: CarryRule
  limits: Limits
  picked: number[]
  onPick: (ids: number[]) => void
  days: number
  onDays: (d: number) => void
}

// Step 2: the markets the agent key may trade (Lighter allows up to 16) and how long the key lives (up to 180 days).
// Both are written into the key's lock in the Key & start step, so the agent can never trade anything else.
export function SetupMarketsStep({ state, markets, rule, limits, picked, onPick, days, onDays }: Props) {
  const [query, setQuery] = useState('')
  const q = query.trim().toUpperCase()
  // Best pay first, each with what the rule collects there now and whether Lighter's limits rule it out (owner, 3 Dec 2026).
  const picks = useMemo(() => marketPicks(rule, limits, markets), [rule, limits, markets])
  const shown = q ? picks.filter((p) => p.symbol.includes(q)) : picks
  const full = picked.length >= MAX_KEY_MARKETS
  const toggle = (id: number) => onPick(picked.includes(id) ? picked.filter((x) => x !== id) : full ? picked : [...picked, id])
  const names = picked.map((id) => markets.find((m) => m.id === id)?.symbol ?? `#${id}`)

  return (
    <SetupStep
      n={2}
      title="Pick its markets"
      why={`The key will trade only these, up to ${MAX_KEY_MARKETS}. Anything else is refused by Lighter. The agent watches all of them and treats every position in them as its own, so lock only markets you let the agent manage.`}
      state={state}
    >
      <div className="setup-row">
        <label className="setup-field is-wide">
          <span>Find</span>
          <input type="search" placeholder="NVDA" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <span className="setup-count num" aria-live="polite">
          {picked.length}/{MAX_KEY_MARKETS} picked
        </span>
      </div>

      <p className="setup-why">
        Best pay first. Each card shows which side Lighter pays there and what that side collects in a year at the rate read now (paid every hour). Your rule
        opens past {rule.enterAprPct}% a year at {rule.leverage}x. A market marked <strong>skipped</strong> cannot take that order, so the agent passes it over.
        You set the rule in the next step, Rule & limits.
      </p>
      <div className="setup-markets" data-lenis-prevent role="group" aria-label="Markets for the agent key">
        {shown.map((p) => {
          const m = p.market
          const on = picked.includes(m.id)
          const status = p.skip ? 'is-skip' : p.opens ? 'is-opens' : 'is-wait'
          // Skipped for size: the smallest whole-dollar size Lighter takes there at today's price, when that size fits.
          const needs = p.skip ? sizeThatFits(rule, limits, m.spec) : null
          return (
            <button
              key={m.id}
              type="button"
              className={`setup-market ${on ? 'is-on' : ''}`}
              aria-pressed={on}
              disabled={!on && full}
              onClick={() => toggle(m.id)}
              title={p.skip ? `Skipped: ${m.symbol} ${p.skip}${needs ? `; $${needs} or more fits` : ''}.` : undefined}
            >
              <span className="setup-market-sym">{m.symbol}</span>
              <span className="setup-market-pay">
                {p.side && p.carryPct !== null ? (
                  <>
                    <span className="num">{p.carryPct.toFixed(1)}%</span> a year to {p.side}s
                  </>
                ) : (
                  'no pay data yet'
                )}
              </span>
              <span className={`setup-market-status ${status}`}>
                {p.skip
                  ? `skipped: ${p.skip.startsWith('allows up to') ? `max ${m.spec.maxLeverage}x` : needs ? `needs $${needs}+` : 'order too small'}`
                  : p.opens
                    ? `past your ${rule.enterAprPct}%`
                    : p.toOpenPct === null
                      ? ''
                      : `${p.toOpenPct.toFixed(1)}% to go`}
              </span>
              <span className="setup-market-price num">
                {usd(m.price)} <span className={m.changePct >= 0 ? 'text-accent-deep' : 'text-muted'}>{signedPct(m.changePct)}</span>
              </span>
            </button>
          )
        })}
        {markets.length === 0 && <p className="setup-why">Reading Lighter markets…</p>}
      </div>

      <fieldset className="setup-row">
        <legend className="setup-legend">Key lives for</legend>
        {DAY_CHOICES.map((d) => (
          <label key={d} className={`setup-choice ${days === d ? 'is-on' : ''}`}>
            <input type="radio" name="key-days" value={d} checked={days === d} onChange={() => onDays(d)} />
            {d} days
          </label>
        ))}
      </fieldset>

      {picked.length > 0 && <p className="setup-why">Picked: {names.join(', ')}.</p>}
    </SetupStep>
  )
}
