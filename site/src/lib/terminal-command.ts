import type { CarryRule } from '@/lib/agent-rule'
import { ruleFromWords, type MarketName } from '@/lib/rule-from-words'

// The app's command line, read by code: stop, start, approve, a market to look at, or a change to the rule in plain words
// ("open at 20%"). A market named beside other words is refused, so nobody takes "short NVDA" for an order: orders come
// from the rule.

export type TerminalCommand =
  | { kind: 'stop' | 'start' | 'approve' }
  | { kind: 'market'; id: number }
  | { kind: 'rule'; rule: CarryRule; heard: string[] }
  | { kind: 'named' }
  | { kind: 'unknown' }

const isVerb = (word: string): word is 'stop' | 'start' | 'approve' => word === 'stop' || word === 'start' || word === 'approve'

/** The market a line names, when it names nothing else. */
export const marketNamed = (text: string, markets: MarketName[]) => markets.find((m) => m.symbol.toLowerCase() === text.trim().toLowerCase())

export function readCommand(text: string, markets: MarketName[], rule: CarryRule): TerminalCommand {
  const said = text.trim().toLowerCase()
  if (isVerb(said)) return { kind: said }
  const market = marketNamed(said, markets)
  if (market) return { kind: 'market', id: market.id }
  const read = ruleFromWords(said, markets, rule)
  if (read.marketNote) return { kind: 'named' }
  return read.heard.length ? { kind: 'rule', rule: read.rule, heard: read.heard } : { kind: 'unknown' }
}
