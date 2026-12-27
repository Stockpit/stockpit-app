import { tokenAmount } from '@/data/holder-tiers'
import { readAccountFunding, readAccountTrades, readMarketSpecs, readTradingAccount, type Fill, type TradingAccount } from '@/data/lighter-trading'
import { readTokenBalance } from '@/data/token-balance'
import type { MarketSpec } from '@/lib/agent-rule'
import { describePositions } from '@/lib/agent-run'
import { filledOrders } from '@/lib/filled-orders'
import { signedUsd, usd } from '@/lib/format-number'
import { dayTime, US_TIME_ZONE } from '@/lib/us-time'
import { claimSummary, summaryAgents, type AgentRow } from './store.ts'

// The daily Telegram summary for wallets holding 5,000,000 $STOCKPIT (owner, 15 Dec 2026): one message a day to the chat
// linked to the agent, a quarter of an hour after the US stock market closes. The balance is read when it is sent. It only
// reports: every order, stop and safety message goes to every linked chat, whatever the wallet holds.

export const SUMMARY_TOKENS = 5_000_000
export const SUMMARY_TIME = '4:15 PM New York time'
const DAY_MS = 24 * 60 * 60_000
const FROM_MINUTE = 16 * 60 + 15
/** When Lighter or the chain does not answer, the server tries again every minute for this long, then skips the day. */
const TRY_MINUTES = 30

const nyParts = new Intl.DateTimeFormat('en-US', { timeZone: US_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** The New York day whose summary is due this minute, or null. Follows daylight saving time. */
export function summaryDue(now: number): string | null {
  const p = Object.fromEntries(nyParts.formatToParts(now).map((x) => [x.type, x.value]))
  const minute = Number(p.hour) * 60 + Number(p.minute)
  return minute >= FROM_MINUTE && minute < FROM_MINUTE + TRY_MINUTES ? `${p.year}-${p.month}-${p.day}` : null
}

export type SummaryFacts = {
  row: Pick<AgentRow, 'account' | 'status' | 'mode'>
  account: TradingAccount
  specs: MarketSpec[]
  /** Every fill since the key was made, so a position opened before today still has its entry price. */
  fills: Fill[]
  /** The list was cut short, so counts and results may miss some. */
  fillsCut: boolean
  /** Funding in the last 24 hours, null when Lighter's list was cut short. */
  funding: number | null
}

export function summaryText({ row, account, specs, fills, fillsCut, funding }: SummaryFacts, now: number): string {
  const today = filledOrders(fills).filter((o) => o.at >= now - DAY_MS)
  const closed = today.filter((o) => o.pnl !== null)
  const pnl = closed.reduce((sum, o) => sum + (o.pnl ?? 0), 0)
  const mode = row.mode === 'server' ? 'Autopilot' : 'Ask first'
  const top = specs
    .filter((m): m is MarketSpec & { fundingAprPct: number } => m.fundingAprPct !== null)
    .sort((a, b) => Math.abs(b.fundingAprPct) - Math.abs(a.fundingAprPct))[0]
  return [
    `Daily summary, ${dayTime(now)}`,
    `Lighter account #${row.account}, ${row.status === 'running' ? `running, ${mode}` : 'stopped'}.`,
    '',
    `Equity: ${usd(account.equity)}`,
    `Open now: ${describePositions(account, specs)}`,
    '',
    'Last 24 hours:',
    fillsCut ? 'Orders filled: no data yet' : `Orders filled: ${today.length}`,
    fillsCut ? 'Closed positions: no data yet' : `Closed positions: ${closed.length ? signedUsd(pnl) : 'none'}`,
    `Funding received: ${funding === null ? 'no data yet' : signedUsd(funding, funding ? 4 : 2)}`,
    ...(top ? ['', `Paying most in your markets: ${top.symbol}, ${top.fundingAprPct >= 0 ? 'shorts' : 'longs'} collect ${Math.abs(top.fundingAprPct).toFixed(1)}% a year.`] : []),
    '',
    'Read from Lighter. A reading, not advice. /summary off stops this daily message.',
  ].join('\n')
}

export async function readSummary(row: AgentRow, now: number): Promise<string> {
  const markets = JSON.parse(row.markets) as number[]
  const [account, specs, trades, funding] = await Promise.all([
    readTradingAccount(row.account),
    readMarketSpecs(markets),
    readAccountTrades(row.account, row.created_at),
    readAccountFunding(row.account, now - DAY_MS, markets),
  ])
  return summaryText({ row, account, specs, fills: trades.fills.filter((f) => markets.includes(f.market)), fillsCut: trades.more, funding: funding.more ? null : funding.received }, now)
}

export const needsMore = (held: number) =>
  `The daily summary is for wallets holding ${tokenAmount(SUMMARY_TOKENS)} $STOCKPIT. This agent's wallet holds ${tokenAmount(held)}. /status and /receipts work without any.`

/** Every minute: sends what is due, once per chat and New York day. Never throws into the agent ticks. */
export async function sendSummaries(db: D1Database, now: number, tell: (chatId: string, text: string) => Promise<void>) {
  const day = summaryDue(now)
  if (!day) return
  for (const row of await summaryAgents(db, day)) {
    try {
      const enough = (await readTokenBalance(row.wallet)) >= SUMMARY_TOKENS
      const text = enough ? await readSummary(row, now) : null
      // Claimed before it is sent: two overlapping minutes can never send it twice.
      if ((await claimSummary(db, row.account, day)) && text) await tell(row.chat_id!, text)
    } catch (e) {
      console.log(JSON.stringify({ summary: row.account, error: e instanceof Error ? e.message : String(e) }))
    }
  }
}
