// The holder vote on /token (owner, 15 Dec 2026): three features we can build, one vote per wallet holding 1,000,000
// $STOCKPIT, one free signature. Shared by the page, which builds the message, and the agent server, which checks it.
import { AUTOPILOT_TOKENS } from '@/data/holder-tiers'

export const VOTE_TOKENS = AUTOPILOT_TOKENS

export type VoteOption = { id: string; name: string; about: string }

export const holderVote = {
  id: 'q2-2027-feature',
  question: 'Which one do we build for Q2 2027?',
  /** Jan 4, 2027, 8 PM in New York. */
  closesAt: Date.UTC(2027, 0, 5, 1),
  options: [
    { id: 'price-rules', name: 'Price rules', about: 'Open when a stock moves, like NVDA down 5% in 24 hours. A take profit is required.' },
    { id: 'trading-hours', name: 'Trading hours', about: 'Open positions only while US stock markets are open.' },
    { id: 'shared-rules', name: 'Shared rules', about: 'Send your rule as a link. Others can test it and use it.' },
  ] satisfies VoteOption[] as VoteOption[],
}

/** What GET and POST /api/agent/vote answer. Totals only: no wallet and no single choice. */
export type VoteCount = {
  id: string
  /** open: running count. counting: closed, balances are being read again. closed: the final count. */
  state: 'open' | 'counting' | 'closed'
  closesAt: number
  votes: Record<string, number>
  readAt: number
}

export const voteMessage = (option: VoteOption, wallet: string, at: Date) =>
  [
    'Stockpit: my holder vote',
    `Vote: ${holderVote.id}`,
    `Choice: ${option.id} (${option.name})`,
    `Wallet: ${wallet.toLowerCase()}`,
    `Time: ${at.toISOString()}`,
    '',
    'This only records my choice. It sends nothing and costs nothing.',
  ].join('\n')

/** The choice, wallet and time a vote message names, or null when it is not exactly one of ours for this vote. */
export function readVoteMessage(message: string): { choice: string; wallet: string; at: number } | null {
  const m = /^Stockpit: my holder vote\nVote: \S+\nChoice: (\S+) \([^)]*\)\nWallet: (0x[0-9a-f]{40})\nTime: (\S+)\n/.exec(message)
  const option = m && holderVote.options.find((o) => o.id === m[1])
  const at = m ? Date.parse(m[3]) : NaN
  if (!m || !option || !Number.isFinite(at) || message !== voteMessage(option, m[2], new Date(at))) return null
  return { choice: option.id, wallet: m[2], at }
}
