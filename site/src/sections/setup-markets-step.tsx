import { useState } from 'react'
import { SetupStep, type StepState } from '@/components/setup-step'
import type { StockMarket } from '@/data/lighter-markets'
import { MAX_KEY_DAYS, MAX_KEY_MARKETS } from '@/lib/lighter-chain'
import { signedPct, usd } from '@/lib/format-number'

const DAY_CHOICES = [7, 30, 90, MAX_KEY_DAYS]

type Props = {
  state: StepState
  markets: StockMarket[]
  picked: number[]
  onPick: (ids: number[]) => void
  days: number
  onDays: (d: number) => void
}

// Step 3: the markets the agent key may trade (Lighter allows up to 16) and how long the key lives (up to 180 days).
// Both are written into the key's lock in step 4, so the agent can never trade anything else.
export function SetupMarketsStep({ state, markets, picked, onPick, days, onDays }: Props) {
  const [query, setQuery] = useState('')
  const q = query.trim().toUpperCase()
  const shown = q ? markets.filter((m) => m.symbol.includes(q)) : markets
  const full = picked.length >= MAX_KEY_MARKETS
  const toggle = (id: number) => onPick(picked.includes(id) ? picked.filter((x) => x !== id) : full ? picked : [...picked, id])
  const names = picked.map((id) => markets.find((m) => m.id === id)?.symbol ?? `#${id}`)

  return (
    <SetupStep
      n={3}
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

      <div className="setup-markets" data-lenis-prevent role="group" aria-label="Markets for the agent key">
        {shown.map((m) => {
          const on = picked.includes(m.id)
          return (
            <button
              key={m.id}
              type="button"
              className={`setup-market ${on ? 'is-on' : ''}`}
              aria-pressed={on}
              disabled={!on && full}
              onClick={() => toggle(m.id)}
            >
              <span className="setup-market-sym">{m.symbol}</span>
              <span className="num">{usd(m.price)}</span>
              <span className={`num ${m.changePct >= 0 ? 'text-accent-deep' : 'text-muted'}`}>{signedPct(m.changePct)}</span>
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
