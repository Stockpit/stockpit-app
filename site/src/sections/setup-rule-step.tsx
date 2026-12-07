import { SetupStep, type StepState } from '@/components/setup-step'
import type { StockMarket } from '@/data/lighter-markets'
import type { CarryRule, Limits } from '@/lib/agent-rule'
import { limitsText } from '@/lib/agent-store'
import { AgentRulePanel } from '@/sections/agent-rule-panel'

type Props = {
  state: StepState
  rule: CarryRule
  limits: Limits
  /** The markets picked in the Markets step, not locked yet. */
  picked: number[]
  board: StockMarket[]
  onSaveRule: (r: CarryRule) => void
  onSaveLimits: (l: Limits) => void
}

// Step 3: the rule and the limits in one form, in place, saved as the user types (owner's decision, 3 Dec 2026). The
// preview inside shows what the draft would do on the picked markets right now.
export function SetupRuleStep({ state, rule, limits, picked, board, onSaveRule, onSaveLimits }: Props) {
  return (
    <SetupStep
      n={3}
      title="Set its rule and limits"
      why="When the agent opens and closes a position, and the hard numbers it may never cross. You can change them any time later with Edit rule."
      state={state}
    >
      <AgentRulePanel
        rule={rule}
        keyMarkets={picked.map((id) => ({ id, symbol: board.find((m) => m.id === id)?.symbol ?? `#${id}` }))}
        locked={false}
        board={board}
        specs={board.filter((m) => picked.includes(m.id)).map((m) => m.spec)}
        limits={limits}
        limitsLine={limitsText(limits)}
        busy={false}
        onSave={(r, l) => {
          onSaveRule(r)
          onSaveLimits(l)
        }}
        editLimits
        autoSave
      />
    </SetupStep>
  )
}
