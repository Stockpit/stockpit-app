import type { CarryRule } from '@/lib/agent-rule'

// Ready-made rules for people who do not want to start from an empty form (owner, 8 Dec 2026). Every one has a stop,
// low leverage and Lighter's smallest order size, so a misread rule costs little. They fill the form; nothing is saved
// until the user keeps it, and the numbers stay editable.

export type RuleTemplate = { name: string; why: string; rule: CarryRule }

export const RULE_TEMPLATES: RuleTemplate[] = [
  {
    name: 'Careful short',
    why: 'Short only when longs pay at least 20% a year, close under 5%, $10 at 2x, stop at a 3% loss.',
    rule: { only: 'short', enterAprPct: 20, exitAprPct: 5, sizeUsd: 10, leverage: 2, stopLossPct: 3 },
  },
  {
    name: 'Either side, small',
    why: 'Whichever side Lighter pays at 15% a year or more, close when it stops paying, $10 at 3x, stop at a 5% loss.',
    rule: { enterAprPct: 15, exitAprPct: 0, sizeUsd: 10, leverage: 3, stopLossPct: 5 },
  },
  {
    name: 'Careful long',
    why: 'Long only when shorts pay at least 20% a year, close under 5%, $10 at 2x, stop at a 3% loss.',
    rule: { only: 'long', enterAprPct: 20, exitAprPct: 5, sizeUsd: 10, leverage: 2, stopLossPct: 3 },
  },
]
