import { useEffect, useState } from 'react'
import { SetupStep, type StepState } from '@/components/setup-step'

type Limits = { maxPositionUsd: number; dailyLossPct: number }
const DEFAULT_LIMITS: Limits = { maxPositionUsd: 100, dailyLossPct: 5 }
const storageKey = (wallet: string) => `stockpit.limits.${wallet.toLowerCase()}`

function readLimits(wallet: string): Limits {
  try {
    const raw = localStorage.getItem(storageKey(wallet))
    return raw ? { ...DEFAULT_LIMITS, ...(JSON.parse(raw) as Partial<Limits>) } : DEFAULT_LIMITS
  } catch {
    return DEFAULT_LIMITS
  }
}

// Step 5: the agent's own limits on top of the key lock. Kept in this browser for now; the agent is not running yet,
// and when it does it checks them when an order is built and again before it is sent (PLAN section 3).
export function SetupLimitsStep({ state, address }: { state: StepState; address?: string }) {
  const [limits, setLimits] = useState<Limits>(DEFAULT_LIMITS)
  const [savedAt, setSavedAt] = useState<string | null>(null)

  useEffect(() => {
    if (address) setLimits(readLimits(address))
  }, [address])

  const save = () => {
    if (!address) return
    try {
      localStorage.setItem(storageKey(address), JSON.stringify(limits))
      setSavedAt(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }))
    } catch {
      setSavedAt(null)
    }
  }
  const valid = limits.maxPositionUsd >= 10 && limits.dailyLossPct > 0 && limits.dailyLossPct <= 100

  return (
    <SetupStep n={5} title="Set its limits" why="Hard numbers the agent may never cross, on top of the key lock." state={state}>
      <div className="setup-row">
        <label className="setup-field">
          <span>Largest position, $</span>
          <input
            type="number"
            inputMode="decimal"
            min={10}
            step="10"
            value={limits.maxPositionUsd}
            onChange={(e) => setLimits({ ...limits, maxPositionUsd: Number(e.target.value) })}
          />
        </label>
        <label className="setup-field">
          <span>Stop after a day's loss of, %</span>
          <input
            type="number"
            inputMode="decimal"
            min={1}
            max={100}
            step="1"
            value={limits.dailyLossPct}
            onChange={(e) => setLimits({ ...limits, dailyLossPct: Number(e.target.value) })}
          />
        </label>
        <button type="button" className="setup-btn is-main" disabled={!valid} onClick={save}>
          Save limits
        </button>
      </div>
      {!valid && <p className="setup-error">Largest position must be at least $10 (Lighter's minimum order). Daily loss between 1 and 100%.</p>}
      {savedAt && <p className="setup-note" role="status">Saved in this browser at {savedAt}.</p>}
      <p className="setup-small">The agent that reads your rule and proposes orders is the next part being built. It will check these limits on every order.</p>
    </SetupStep>
  )
}
