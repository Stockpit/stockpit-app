import type { CarryRule } from '@/lib/agent-rule'

// The quick choices beside the agent: each rule number with a few values to pick from. Any other number is typed in Edit
// rule. Null means the rule has none (take profit only).

type Field = 'sizeUsd' | 'leverage' | 'enterAprPct' | 'stopLossPct' | 'takeProfitPct'

export type RulePreset = { field: Field; label: string; values: (number | null)[]; text: (n: number | null) => string }

export const rulePresets: RulePreset[] = [
  { field: 'sizeUsd', label: 'Size', values: [10, 25, 50], text: (n) => `$${n}` },
  { field: 'leverage', label: 'Leverage', values: [3, 5, 10], text: (n) => `${n}x` },
  { field: 'enterAprPct', label: 'Opens at, a year', values: [10, 15, 25], text: (n) => `${n}%` },
  { field: 'stopLossPct', label: 'Stop loss', values: [3, 5, 10], text: (n) => `${n}%` },
  { field: 'takeProfitPct', label: 'Take profit', values: [null, 5, 10], text: (n) => (n === null ? 'None' : `${n}%`) },
]

/** The rule's number for a preset; a take profit of 0 is none. */
export const presetValue = (rule: CarryRule, field: Field): number | null => rule[field] || null

/** The rule with that number set; null takes the take profit away. */
export function withPreset(rule: CarryRule, field: Field, value: number | null): CarryRule {
  if (value !== null) return { ...rule, [field]: value }
  const { takeProfitPct: _none, ...rest } = rule
  return rest
}

/** The choices to show, with the rule's own number among them when it is another one. */
export const presetChoices = (p: RulePreset, now: number | null): (number | null)[] =>
  p.values.includes(now) ? p.values : [...p.values, now].sort((a, b) => (a ?? 0) - (b ?? 0))
