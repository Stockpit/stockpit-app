import { describeRule, limitsText, type CarryRule, type Limits } from '@/lib/agent-rule'
import type { Receipt } from '@/lib/agent-run'

// Rule versions (owner, 8 Dec 2026): every change to the rule or limits goes into the agent's receipts, the log the app
// and /receipts on Telegram already show, with the old and the new version in words. No receipt when nothing changed,
// so saving the same rule twice writes nothing to D1.

const words = (r: CarryRule, l: Limits, symbols: string[]) => `${describeRule(r, symbols)} ${limitsText(l)}`

/** The receipt for a save, or null when rule and limits are the same as before (compared field by field). */
export function ruleChangeReceipt(before: { rule: CarryRule; limits: Limits }, after: { rule: CarryRule; limits: Limits }, symbols: string[], at: number): Receipt | null {
  const same = (a: object, b: object) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort())
  if (same(before.rule, after.rule) && same(before.limits, after.limits)) return null
  return {
    at,
    action: 'Rule changed',
    reason: `Before: ${words(before.rule, before.limits, symbols)}\nNow: ${words(after.rule, after.limits, symbols)}`,
    sent: [],
  }
}

/** The first version, written into the receipt that records the agent being saved. */
export const firstRuleText = (rule: CarryRule, limits: Limits, symbols: string[]) => `Rule: ${words(rule, limits, symbols)}`
