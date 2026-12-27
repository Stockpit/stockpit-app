import type { StockMarket } from '@/data/lighter-markets'
import type { TradingAccount } from '@/data/lighter-trading'
import { describeRule } from '@/lib/agent-rule'
import { describePositions, type Receipt, type ServerAgent } from '@/lib/agent-run'

// @stockpitai_bot: commands and the words it sends. Pure, so tests cover every reply without Telegram or Lighter.
// A chat is linked to one agent only through a one-time code the site makes for the key's owner (POST
// /api/agent/telegram-link, proven with the key's login token), opened as t.me/stockpitai_bot?start=<code>.
// Nothing here can trade: the bot reads and reports. Stop, start and changes stay on the site, behind the key.

export const TELEGRAM_BOT = 'stockpitai_bot'
export const LINK_TTL_MS = 15 * 60_000

export type Command =
  | { cmd: 'start'; code?: string }
  | { cmd: 'status' }
  | { cmd: 'receipts' }
  | { cmd: 'markets' }
  | { cmd: 'help' }
  | { cmd: 'stop' }
  | { cmd: 'resume' }
  | { cmd: 'alert'; args: string[] }
  | { cmd: 'alerts' }
  | { cmd: 'unalert'; symbol?: string }
  | { cmd: 'summary'; set?: 'on' | 'off' }
  | { cmd: 'unknown' }

/** Codes are 22 url-safe characters (16 random bytes), inside Telegram's 64-character start parameter. */
export const isLinkCode = (s: string) => /^[A-Za-z0-9_-]{22}$/.test(s)

export function newLinkCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export const linkUrl = (code: string) => `https://t.me/${TELEGRAM_BOT}?start=${code}`

export function parseCommand(text: string): Command {
  const [head = '', arg, ...rest] = text.trim().split(/\s+/)
  // In groups Telegram appends the bot name: /status@stockpitai_bot.
  const cmd = head.toLowerCase().replace(new RegExp(`@${TELEGRAM_BOT}$`), '')
  if (cmd === '/start') return arg && isLinkCode(arg) ? { cmd: 'start', code: arg } : { cmd: 'start' }
  if (cmd === '/status') return { cmd: 'status' }
  if (cmd === '/receipts') return { cmd: 'receipts' }
  if (cmd === '/markets') return { cmd: 'markets' }
  if (cmd === '/help') return { cmd: 'help' }
  if (cmd === '/stop') return { cmd: 'stop' }
  if (cmd === '/resume') return { cmd: 'resume' }
  if (cmd === '/alert') return { cmd: 'alert', args: [arg, ...rest].filter((s): s is string => Boolean(s)) }
  if (cmd === '/alerts') return { cmd: 'alerts' }
  if (cmd === '/unalert') return arg ? { cmd: 'unalert', symbol: arg.toUpperCase() } : { cmd: 'unalert' }
  if (cmd === '/summary') {
    const set = arg?.toLowerCase()
    return set === 'on' || set === 'off' ? { cmd: 'summary', set } : { cmd: 'summary' }
  }
  return { cmd: 'unknown' }
}

/**
 * The bot's command menu in Telegram (setMyCommands), in menu order. Keyed by Command, so a new command fails the
 * typecheck until it has a line here. `npm run telegram-menu` sends it to Telegram when it differs from what is set.
 */
const MENU: Record<Exclude<Command['cmd'], 'unknown'>, string> = {
  status: 'Your agent, its rule and its position now',
  receipts: 'The latest orders and what Lighter answered',
  markets: 'Stock perps paying the most funding now',
  alert: 'Tell me when funding reaches a level, like /alert NVDA 20',
  alerts: 'My funding alerts',
  unalert: 'Remove one alert, like /unalert NVDA',
  summary: 'Your day in one message, for wallets with 5M $STOCKPIT',
  stop: 'No more messages from me (your agent keeps running)',
  resume: 'Messages again',
  help: 'What I can do',
  start: 'Start or link this chat',
}

export const BOT_COMMANDS = Object.entries(MENU).map(([command, description]) => ({ command, description }))

const named = BOT_COMMANDS.filter((c) => c.command !== 'start').map((c) => `/${c.command}`)
export const UNKNOWN = `I only know ${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}.`

export const HELP = [
  'Stockpit reports what your agent does on Lighter Robinhood.',
  '',
  '/status : your agent, its rule and its position now',
  '/receipts : the latest orders and what Lighter answered',
  '/markets : stock perps paying the most funding now',
  '/alert NVDA 20 : tell me when NVDA funding reaches 20% a year (free, up to 3)',
  '/alerts : my funding alerts',
  '/unalert NVDA : remove one',
  '/summary : your day in one message. Sent every day at 4:15 PM New York time to wallets with 5,000,000 $STOCKPIT',
  '/summary off : stop the daily one',
  '/stop : no more messages from me (your agent keeps running)',
  '/resume : messages again',
  '/help : this message',
  '',
  'To link this chat, open your agent in the Stockpit app, press "Change" next to Mode, then "Connect Telegram".',
  'This bot cannot trade, stop or change your agent. Its key can trade only the markets your wallet locked. Only you can withdraw or transfer, never the agent.',
].join('\n')

export const STOPPED =
  'Messages off. I will not write to this chat on my own: no orders, stops, server news, funding alerts or daily summary. Your agent is not stopped: it keeps running as before. To stop it, use the Stop button in the app. Send /resume to get messages again.'

export const RESUMED = 'Messages on again. You will hear from me when your agent sends orders or stops, and when a funding alert fires.'

export const NOT_LINKED = 'This chat is not linked to an agent yet. In the Stockpit app, press "Change" next to Mode, then "Connect Telegram".'

const utc = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
const day = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 10)

export function statusText(a: ServerAgent, markets: { id: number; symbol: string }[], account: TradingAccount | null, readAt: Date): string {
  const running = a.mode === 'ask' ? 'running, Ask first' : 'running on Autopilot'
  return [
    `Agent for Lighter account #${a.account}: ${a.status === 'running' ? running : 'stopped'}.`,
    `Rule: ${describeRule(a.rule, markets.map((m) => m.symbol))}`,
    `Key #${a.slot} trades only its locked markets until ${day(a.validUntil)}.`,
    a.note ? `Last check: ${a.note}` : 'Last check: no data yet.',
    account
      ? `Now: ${describePositions(account, markets)}, equity $${account.equity.toFixed(2)} (Lighter, ${utc(readAt.getTime())}).`
      : 'Now: Lighter did not answer, so no position or equity right now.',
  ].join('\n')
}

export function receiptText(r: Receipt): string {
  const lines = [`${r.action} (${utc(r.at)})`, r.reason]
  for (const s of r.sent) lines.push(`${s.code === 200 ? 'accepted' : s.code === 0 ? 'no answer' : `refused ${s.code}`}: ${s.what}${s.message && s.code !== 200 ? ` (${s.message})` : ''}`)
  if (r.after) lines.push(`After: ${r.after}`)
  return lines.join('\n')
}

export const receiptsText = (rs: Receipt[]) => (rs.length ? rs.map(receiptText).join('\n\n') : 'No receipts yet. Nothing has been sent for this agent.')

/** The five stock perps with the largest yearly funding either way, as Lighter shows them now. */
export function marketsText(markets: StockMarket[], readAt: Date): string {
  const top = markets
    .filter((m): m is StockMarket & { fundingAprPct: number } => m.fundingAprPct !== null)
    .sort((a, b) => Math.abs(b.fundingAprPct) - Math.abs(a.fundingAprPct))
    .slice(0, 5)
  if (!top.length) return 'No funding from Lighter yet.'
  const rows = top.map((m) => `${m.symbol}: ${m.fundingAprPct >= 0 ? '+' : ''}${m.fundingAprPct.toFixed(1)}% a year, ${m.fundingAprPct >= 0 ? 'longs pay shorts' : 'shorts pay longs'}`)
  return [`Funding now, yearly at the current hourly rate (Lighter, ${utc(readAt.getTime())}):`, ...rows, '', 'A reading, not advice.'].join('\n')
}

/** The message a linked chat gets when the server sent something or stopped the agent. */
export const pushReceipt = (r: Receipt) => `Your agent sent orders.\n\n${receiptText(r)}`
export const pushStopped = (note: string) => `Your agent stopped.\n${note}`
