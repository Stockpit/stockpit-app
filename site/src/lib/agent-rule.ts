// The agent's brain for "Ask first": a pure function from the user's rule plus live Lighter numbers to one proposal.
// No network and no signing here, so the same inputs always give the same proposal and tests can replay real reads.
//
// The rule is a funding carry rule (PLAN section 2): Lighter pays funding every hour. When the yearly funding rate is
// high, longs pay shorts, so a short collects it; when it is very negative, a long collects it.

export type CarryRule = {
  market: number
  /** Open when the carry the position would collect is at least this, % per year. */
  enterAprPct: number
  /** Close when the carry the open position collects falls under this, % per year. */
  exitAprPct: number
  sizeUsd: number
  leverage: number
  /** Close when the position is down this much from its entry, % of its entry value. */
  stopLossPct: number
  /** Open only this side. Unset: whichever side Lighter pays. */
  only?: Side
}

export type Limits = { maxPositionUsd: number; dailyLossPct: number }

export type MarketSpec = {
  id: number
  symbol: string
  mark: number
  /** Yearly funding at the current hourly rate, %. Positive: longs pay shorts. Null when Lighter gave none. */
  fundingAprPct: number | null
  sizeDecimals: number
  priceDecimals: number
  minBase: number
  minQuote: number
  maxLeverage: number
}

export type PositionView = { base: number; entry: number; unrealizedPnl: number; liquidationPrice: number }

export type AccountView = { equity: number; available: number; dayStartEquity: number }

export type Side = 'long' | 'short'

export type OrderPlan = {
  kind: 'open' | 'close'
  side: Side
  market: number
  symbol: string
  isAsk: boolean
  reduceOnly: boolean
  baseInt: number
  /** Worst price Lighter may fill at, in Lighter's integer price units. */
  priceInt: number
  base: number
  worstPrice: number
  notionalUsd: number
  leverage: number
  reason: string
}

export type Proposal = OrderPlan | { kind: 'hold' | 'blocked'; reason: string }

/** A market order may fill up to this far from the mark price, or Lighter cancels it. */
export const SLIPPAGE = 0.01

export const DEFAULT_RULE: Omit<CarryRule, 'market'> = { enterAprPct: 15, exitAprPct: 0, sizeUsd: 10, leverage: 10, stopLossPct: 5 }

const pct = (n: number) => `${n.toFixed(1)}%`

/** Carry a position on this side collects, % per year. Negative means it pays. */
export const carryFor = (side: Side, fundingAprPct: number) => (side === 'short' ? fundingAprPct : -fundingAprPct)

export function describeRule(r: CarryRule, symbol: string): string {
  const what = r.only ? `${r.only} ${symbol}` : `${symbol} position`
  const when = r.only ? `when Lighter pays ${r.only}s` : 'on the side Lighter pays'
  return (
    `Open a $${r.sizeUsd} ${what} at ${r.leverage}x ${when}, once that pay reaches ` +
    `${pct(r.enterAprPct)} a year. Close it when the pay falls under ${pct(r.exitAprPct)} a year, ` +
    `or when it is down ${pct(r.stopLossPct)} from entry.`
  )
}

/**
 * A rule from untrusted JSON (a request body, or a model's answer): only known fields, each the right type. It says
 * nothing about whether the numbers make sense for a market; ruleProblem does that.
 */
export function carryRuleFrom(v: unknown): { rule: CarryRule } | { error: string } {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const nums = ['enterAprPct', 'exitAprPct', 'sizeUsd', 'leverage', 'stopLossPct'] as const
  if (typeof r.market !== 'number' || !Number.isInteger(r.market) || r.market < 0) return { error: 'rule.market must be a whole number' }
  for (const k of nums) if (typeof r[k] !== 'number' || !Number.isFinite(r[k])) return { error: `rule.${k} must be a number` }
  if (r.only !== undefined && r.only !== null && r.only !== 'long' && r.only !== 'short') return { error: 'rule.only must be long or short' }
  const rule: CarryRule = {
    market: r.market,
    enterAprPct: r.enterAprPct as number,
    exitAprPct: r.exitAprPct as number,
    sizeUsd: r.sizeUsd as number,
    leverage: r.leverage as number,
    stopLossPct: r.stopLossPct as number,
  }
  if (r.only === 'long' || r.only === 'short') rule.only = r.only
  return { rule }
}

export function ruleProblem(r: CarryRule, m: Pick<MarketSpec, 'minQuote' | 'maxLeverage'>, limits: Limits): string | null {
  if (!(r.sizeUsd >= m.minQuote)) return `Size must be at least $${m.minQuote}, Lighter's smallest order.`
  if (r.sizeUsd > limits.maxPositionUsd) return `Size is over your largest position limit of $${limits.maxPositionUsd} (step 5).`
  if (!(r.leverage >= 1 && r.leverage <= m.maxLeverage)) return `Leverage must be between 1x and ${m.maxLeverage}x on this market.`
  if (!(r.enterAprPct > 0)) return 'The open level must be above 0% a year.'
  if (!(r.exitAprPct < r.enterAprPct)) return 'The close level must be under the open level.'
  if (!(r.stopLossPct > 0 && r.stopLossPct < 100)) return 'The stop must be between 0% and 100%.'
  return null
}

function order(kind: 'open' | 'close', side: Side, baseInt: number, m: MarketSpec, leverage: number, reason: string): OrderPlan {
  // Opening a long or closing a short buys; a buy may pay up to mark + slippage, a sell may get down to mark - slippage.
  const buy = (kind === 'open') === (side === 'long')
  const scale = 10 ** m.priceDecimals
  const priceInt = buy ? Math.ceil(m.mark * (1 + SLIPPAGE) * scale) : Math.floor(m.mark * (1 - SLIPPAGE) * scale)
  const base = baseInt / 10 ** m.sizeDecimals
  return {
    kind,
    side,
    market: m.id,
    symbol: m.symbol,
    isAsk: !buy,
    reduceOnly: kind === 'close',
    baseInt,
    priceInt,
    base,
    worstPrice: priceInt / scale,
    notionalUsd: base * m.mark,
    leverage,
    reason,
  }
}

/** Reduce-only market order that closes a whole position: it can shrink the position, never open or flip one. */
export function closeOrder(m: MarketSpec, positionBase: number, leverage: number, reason: string): OrderPlan {
  const side: Side = positionBase > 0 ? 'long' : 'short'
  return order('close', side, Math.round(Math.abs(positionBase) * 10 ** m.sizeDecimals), m, leverage, reason)
}

/** With no position open: the side the rule would open at this funding rate, or null to wait. */
export function entrySide(rule: Pick<CarryRule, 'enterAprPct' | 'only'>, apr: number): Side | null {
  const paid: Side | null = apr >= rule.enterAprPct ? 'short' : apr <= -rule.enterAprPct ? 'long' : null
  return rule.only && paid !== rule.only ? null : paid
}

export function waitReason(rule: CarryRule, apr: number): string {
  const wait = rule.only === 'short' ? `+${pct(rule.enterAprPct)} to open a short` : rule.only === 'long' ? `-${pct(rule.enterAprPct)} to open a long` : `${pct(rule.enterAprPct)} either way`
  return `Funding is ${pct(apr)} a year. Waiting for ${wait}.`
}

export function propose(rule: CarryRule, limits: Limits, m: MarketSpec, position: PositionView | null, account: AccountView): Proposal {
  if (m.id !== rule.market) return { kind: 'blocked', reason: 'Market data is for a different market than the rule.' }
  if (!(m.mark > 0)) return { kind: 'hold', reason: `No ${m.symbol} price from Lighter yet.` }
  if (m.fundingAprPct === null) return { kind: 'hold', reason: `No ${m.symbol} funding rate from Lighter yet.` }
  const apr = m.fundingAprPct

  if (position && position.base !== 0) {
    const side: Side = position.base > 0 ? 'long' : 'short'
    const close = (reason: string) => closeOrder(m, position.base, rule.leverage, reason)
    const entryValue = Math.abs(position.base) * position.entry
    const lossPct = entryValue > 0 ? (-position.unrealizedPnl / entryValue) * 100 : 0
    if (lossPct >= rule.stopLossPct)
      return close(`Down ${pct(lossPct)} from entry. Your stop is ${pct(rule.stopLossPct)}.`)
    const carry = carryFor(side, apr)
    if (carry < rule.exitAprPct)
      return close(`The ${side} now collects ${pct(carry)} a year, under your close level of ${pct(rule.exitAprPct)}.`)
    return { kind: 'hold', reason: `Holding the ${side}. It collects ${pct(carry)} a year and is ${lossPct > 0 ? `down ${pct(lossPct)}` : 'not down'} from entry.` }
  }

  const side = entrySide(rule, apr)
  if (!side) return { kind: 'hold', reason: waitReason(rule, apr) }

  const problem = ruleProblem(rule, m, limits)
  if (problem) return { kind: 'blocked', reason: problem }
  const floor = account.dayStartEquity * (1 - limits.dailyLossPct / 100)
  if (account.dayStartEquity > 0 && account.equity < floor)
    return { kind: 'blocked', reason: `Today's loss passed your ${pct(limits.dailyLossPct)} limit. No new positions until tomorrow (UTC).` }

  // Round the size up so $10 stays at or above Lighter's $10 minimum, but never past the largest-position limit.
  const scale = 10 ** m.sizeDecimals
  let baseInt = Math.ceil((rule.sizeUsd / m.mark) * scale)
  const capped = (baseInt / scale) * m.mark > limits.maxPositionUsd
  if (capped) baseInt = Math.floor((limits.maxPositionUsd / m.mark) * scale)
  const plan = order('open', side, baseInt, m, rule.leverage, `Funding is ${pct(apr)} a year, so a ${side} collects ${pct(carryFor(side, apr))}. Your open level is ${pct(rule.enterAprPct)}.`)
  if (plan.base < m.minBase || plan.notionalUsd < m.minQuote)
    return {
      kind: 'blocked',
      reason: capped
        ? `Your largest position limit of $${limits.maxPositionUsd} buys only ${plan.base} ${m.symbol}, under Lighter's $${m.minQuote} minimum. Raise the limit in step 5 a little.`
        : `$${rule.sizeUsd} buys ${plan.base} ${m.symbol}, under Lighter's minimum order. Raise the size a little.`,
    }
  // Margin at the higher of mark and worst fill price (a short's worst price is under the mark), rounded up to the cent.
  const margin = Math.ceil(((plan.base * Math.max(m.mark, plan.worstPrice)) / rule.leverage) * 100) / 100
  if (margin > account.available)
    return { kind: 'blocked', reason: `Needs $${margin.toFixed(2)} margin at ${rule.leverage}x; $${account.available.toFixed(2)} is free on Lighter.` }
  return plan
}

/**
 * The second check, right before signing: rebuild the proposal from fresh reads. Send only if it is still the same
 * action on the same side and not bigger than what the user approved.
 */
export function stillValid(approved: OrderPlan, fresh: Proposal): fresh is OrderPlan {
  return fresh.kind === approved.kind && 'side' in fresh && fresh.side === approved.side && fresh.baseInt <= approved.baseInt
}
