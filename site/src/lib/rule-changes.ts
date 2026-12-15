import type { CarryRule } from '@/lib/agent-rule'

/** What a changed rule would do differently, in a few words each; nothing for a number that stayed the same. */
export function ruleChanges(from: CarryRule, to: CarryRule): string[] {
  const changes: string[] = []
  if (to.only !== from.only) changes.push(to.only ? `${to.only} only` : 'either side')
  if (to.enterAprPct !== from.enterAprPct) changes.push(`opens at ${to.enterAprPct}% a year`)
  if (to.exitAprPct !== from.exitAprPct) changes.push(`closes under ${to.exitAprPct}% a year`)
  if (to.sizeUsd !== from.sizeUsd) changes.push(`size $${to.sizeUsd}`)
  if (to.leverage !== from.leverage) changes.push(`leverage ${to.leverage}x`)
  if (to.stopLossPct !== from.stopLossPct) changes.push(`stop loss ${to.stopLossPct}%`)
  if ((to.takeProfitPct || 0) !== (from.takeProfitPct || 0)) changes.push(to.takeProfitPct ? `take profit ${to.takeProfitPct}%` : 'no take profit')
  return changes
}
