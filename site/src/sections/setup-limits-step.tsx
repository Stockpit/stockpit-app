import { useEffect, useState } from 'react'
import { SetupStep, type StepState } from '@/components/setup-step'
import type { Limits } from '@/lib/agent-rule'
import { DEFAULT_LIMITS, loadLimits, saveLimits } from '@/lib/agent-store'

// Step 5: the agent's own limits on top of the key lock, kept in this browser. The agent checks them when it builds a
// proposal and again right before the order is signed (PLAN section 3).
export function SetupLimitsStep({ state, address }: { state: StepState; address?: string }) {
  const [limits, setLimits] = useState<Limits>(DEFAULT_LIMITS)
  const [savedAt, setSavedAt] = useState<string | null>(null)

  useEffect(() => {
    if (address) setLimits(loadLimits(address))
  }, [address])

  const save = () => {
    if (!address) return
    setSavedAt(saveLimits(address, limits) ? new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null)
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
          <span>No new trades after a day's loss of, %</span>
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
    </SetupStep>
  )
}
