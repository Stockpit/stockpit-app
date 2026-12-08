import type { StockMarket } from '@/data/lighter-markets'

// Funding alerts on @stockpitai_bot (owner, 8 Dec 2026): "tell me when NVDA funding reaches 20% a year". Free and open
// to any private chat, as a way in before someone sets up an agent. Pure, so tests cover every crossing without
// Telegram, Lighter or D1. The level is yearly funding at the current hourly rate, the same number /markets shows.

export const MAX_ALERTS_PER_CHAT = 3
/** Funding above a few hundred % a year is not a real level on these markets; refuse it rather than wait forever. */
export const MAX_ALERT_APR = 500

export type FundingAlert = { chatId: string; symbol: string; apr: number; armed: boolean }

/** Funding has reached the level: at or above a positive one, at or below a negative one. */
export const crossed = (apr: number, fundingAprPct: number) => (apr >= 0 ? fundingAprPct >= apr : fundingAprPct <= apr)

export type AlertStep = { alert: FundingAlert; armed: boolean; fire: string | null }

/**
 * One check of every alert against one market read. An armed alert that crossed fires and disarms; a disarmed one
 * re-arms once funding is back on the other side. Markets Lighter gave no funding for change nothing.
 * Only steps whose `armed` changed are returned, so the caller writes only those rows.
 */
export function checkAlerts(alerts: FundingAlert[], markets: StockMarket[], readAt: Date): AlertStep[] {
  const steps: AlertStep[] = []
  for (const a of alerts) {
    const m = markets.find((x) => x.symbol.toUpperCase() === a.symbol)
    if (!m || m.fundingAprPct === null) continue
    const hit = crossed(a.apr, m.fundingAprPct)
    if (a.armed && hit) steps.push({ alert: a, armed: false, fire: firedText(a, m.fundingAprPct, readAt) })
    else if (!a.armed && !hit) steps.push({ alert: a, armed: true, fire: null })
  }
  return steps
}

const signed = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`
const who = (n: number) => (n >= 0 ? 'longs pay shorts' : 'shorts pay longs')
const utc = (d: Date) => d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
const levelText = (apr: number) => `${apr >= 0 ? 'at or above' : 'at or below'} ${signed(apr)} a year`

export function firedText(a: FundingAlert, fundingAprPct: number, readAt: Date): string {
  return [
    `${a.symbol} funding is ${signed(fundingAprPct)} a year now, ${who(fundingAprPct)} (Lighter, ${utc(readAt)}).`,
    `Your alert was ${levelText(a.apr)}. I will tell you again after it goes back and crosses once more.`,
    '',
    'A reading, not advice. To act on it with a rule and a stop: stockpit.pro/app',
  ].join('\n')
}

export const setText = (symbol: string, apr: number, fundingAprPct: number | null) =>
  `Alert set: I will message you when ${symbol} funding is ${levelText(apr)}.` +
  (fundingAprPct === null ? ' Lighter gives no funding for it right now.' : ` Now: ${signed(fundingAprPct)} a year.`) +
  ' Checked every 15 minutes. /alerts lists yours, /unalert ' + symbol + ' removes it.'

export const listText = (alerts: FundingAlert[]) =>
  alerts.length
    ? ['Your funding alerts:', ...alerts.map((a) => `${a.symbol}: ${levelText(a.apr)}${a.armed ? '' : ' (told, waiting for it to go back)'}`)].join('\n')
    : 'No funding alerts. Set one with /alert NVDA 20 (or a negative level, like /alert TSLA -20).'

export const ALERT_USAGE =
  'Send /alert, a symbol and a yearly funding level, like /alert NVDA 20 (when longs pay shorts 20% a year or more) or /alert TSLA -20 (when shorts pay longs 20% or more).'

/** "/alert nvda 20" → { symbol: 'NVDA', apr: 20 }; anything else is null. Accepts "20%", "-15.5" and "15,5". */
export function parseAlert(args: string[]): { symbol: string; apr: number } | null {
  const [sym, level] = args
  if (!sym || !level || !/^[A-Za-z][A-Za-z0-9]{0,9}$/.test(sym)) return null
  const apr = Number(level.replace('%', '').replace(',', '.'))
  if (!Number.isFinite(apr) || apr === 0 || Math.abs(apr) > MAX_ALERT_APR) return null
  return { symbol: sym.toUpperCase(), apr }
}
