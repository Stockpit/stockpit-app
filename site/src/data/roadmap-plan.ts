// What /roadmap says: the plan, and the shipped work a visitor can see or use. The same plan was posted on X on
// 15 Dec 2026; change both together. Only the two quarters named here carry a date.
import { monthDay } from '@/lib/us-time'

export const REPO_URL = 'https://github.com/Stockpit/stockpit-app'
export const pullUrl = (n: number) => `${REPO_URL}/pull/${n}`

export type Stage = { when: string; name: string; items: string[] }

/** Furthest away first: the page reads down to today. */
export const plannedStages: Stage[] = [
  { when: 'Later, no dates', name: 'After that', items: ['Pause after losses in a row', 'An outside audit', 'Private chat on the site', 'Sign up inside Telegram'] },
  {
    when: 'Q2 2027',
    name: 'AI that suggests',
    items: [
      'Ask about a stock in Telegram',
      'It can suggest a rule and show its 30-day test, losses included. It never trades',
      'Holders pick one: price rules, trading hours or shared rules',
    ],
  },
  {
    when: 'Q1 2027, v1.0',
    name: 'Trade from Telegram',
    items: [
      'Orders arrive in the chat. Tap Approve or Skip',
      'Watch, pause, stop and restart Autopilot from the chat',
      'You set the most you want to lose, the engine sizes the trade',
      'The stop placed as an order on Lighter itself',
      'A withdraw button on the site, for everyone',
    ],
  },
  {
    when: 'This quarter',
    name: 'Next up',
    items: ['More funding alerts for $STOCKPIT holders', 'One rule tested on all markets at once'],
  },
]

export type Shipped = { pull: number; mergedAt: string; text: string }

/**
 * Newest first. Add a line when something a visitor can see ships. `mergedAt` is written before the merge, so it can be
 * off; the page puts GitHub's own time in its place (withMergeTimes) and falls back to this one.
 */
export const shippedWork: Shipped[] = [
  { pull: 72, mergedAt: '2026-12-28T03:00:00Z', text: 'The first holder vote, and a daily summary in Telegram' },
  { pull: 71, mergedAt: '2026-12-21T10:09:10Z', text: 'H100 rent from the FLOPX index beside NVDA' },
  { pull: 69, mergedAt: '2026-12-21T03:26:48Z', text: 'Autopilot for wallets holding 1M $STOCKPIT. Ask first stays free for everyone' },
  { pull: 68, mergedAt: '2026-12-21T03:26:29Z', text: 'The engine refuses a trade that would be liquidated before its stop' },
  { pull: 65, mergedAt: '2026-12-16T13:26:42Z', text: 'Hyperliquid funding beside Lighter, on the site and over MCP' },
  { pull: 61, mergedAt: '2026-12-15T15:11:51Z', text: 'The app as one trading terminal, with a Backtest tab' },
  { pull: 58, mergedAt: '2026-12-15T11:15:50Z', text: 'Liquidation price shown before you approve' },
  { pull: 56, mergedAt: '2026-12-15T11:15:24Z', text: 'Stop loss runs on our server with the page closed' },
  { pull: 51, mergedAt: '2026-12-14T14:56:34Z', text: '$STOCKPIT contract address on the site' },
  { pull: 50, mergedAt: '2026-12-12T10:05:55Z', text: 'Results with funding, fees and net' },
  { pull: 49, mergedAt: '2026-12-12T09:52:44Z', text: 'Take profit beside the stop loss' },
  { pull: 43, mergedAt: '2026-12-10T03:27:22Z', text: 'Try a rule without a wallet' },
  { pull: 38, mergedAt: '2026-12-09T09:59:09Z', text: 'Phone wallets through WalletConnect' },
  { pull: 24, mergedAt: '2026-12-09T07:11:47Z', text: '30-day rule test, rule templates, funding alerts' },
  { pull: 20, mergedAt: '2026-12-07T04:46:44Z', text: 'Wallet sign-in, and no Stockpit fee' },
  { pull: 16, mergedAt: '2026-12-03T05:25:59Z', text: 'Watches up to 16 markets, one position at a time' },
  { pull: 15, mergedAt: '2026-12-03T05:25:52Z', text: 'AI market note every 15 minutes' },
  { pull: 6, mergedAt: '2026-12-02T14:40:51Z', text: 'Telegram bot with order reports' },
  { pull: 5, mergedAt: '2026-12-02T14:26:39Z', text: 'Rules in plain words, public API and MCP' },
  { pull: 4, mergedAt: '2026-12-01T13:06:15Z', text: 'Autopilot: our server runs your rule every minute' },
  { pull: 3, mergedAt: '2026-12-01T12:19:38Z', text: 'Ask first: it proposes, you approve each order' },
  { pull: 1, mergedAt: '2026-12-01T09:43:23Z', text: 'Landing page with live Lighter prices' },
]

export const withMergeTimes = (work: Shipped[], times: Map<number, string>): Shipped[] =>
  work.map((w) => ({ ...w, mergedAt: times.get(w.pull) ?? w.mergedAt }))

/** One entry per New York day, in the order given. */
export function groupByDay(work: Shipped[]): { day: string; work: Shipped[] }[] {
  const days: { day: string; work: Shipped[] }[] = []
  for (const w of work) {
    const day = monthDay(new Date(w.mergedAt))
    const last = days.at(-1)
    if (last?.day === day) last.work.push(w)
    else days.push({ day, work: [w] })
  }
  return days
}
