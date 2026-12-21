// The agent's brain for "Ask first": a pure function from the user's rule plus live Lighter numbers to one proposal.
// No network and no signing here, so the same inputs always give the same proposal and tests can replay real reads.
//
// The rule is a funding carry rule (PLAN section 2): Lighter pays funding every hour. When the yearly funding rate is
// high, longs pay shorts, so a short collects it; when it is very negative, a long collects it.

/** The user's rule. It watches every market the agent key is locked to (owner's decision, 3 Dec 2026: PLAN 13). */
export type CarryRule = {
  /** Open when the carry the position would collect is at least this, % per year. */
  enterAprPct: number
  /** Close when the carry the open position collects falls under this, % per year. */
  exitAprPct: number
  sizeUsd: number
  leverage: number
  /** Close when the position is down this much from its entry, % of its entry value. */
  stopLossPct: number
  /** Close when the position is up this much from its entry, % of its entry value. Unset or 0: no profit target. */
  takeProfitPct?: number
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
  /** Share of a position's value that must stay behind it, or Lighter liquidates: 0.06 is 6%. Null when Lighter gave none. */
  maintenance: number | null
}

export type PositionView = { base: number; entry: number; unrealizedPnl: number; liquidationPrice: number }

/** The cross-margin side of an account, $: what it is worth, and the least its open positions need. */
export type CrossMargin = { worth: number; needed: number }

export type AccountView = {
  equity: number
  available: number
  dayStartEquity: number
  /** Null when Lighter gave none, and then nothing opens. Only the backtest leaves it out: it has no account to liquidate. */
  cross?: CrossMargin | null
}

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

/** A hold or block names the market it is about when there is one (the open position, or the closest market). */
export type Proposal =
  | OrderPlan
  | {
      kind: 'hold' | 'blocked'
      reason: string
      market?: number
      /** Dollars missing on Lighter for this order. */
      needsUsd?: number
      /** Refused because it would be liquidated before its stop. Another market may still take the order. */
      liquidatesFirst?: boolean
    }

/** A market order may fill up to this far from the mark price, or Lighter cancels it. */
export const SLIPPAGE = 0.01

/** The limits in plain words (wording from PR #13, 3 Dec 2026). */
export const limitsText = (l: Limits) =>
  `Positions up to $${l.maxPositionUsd.toLocaleString('en-US')}. No new trades after a ${l.dailyLossPct}% loss in a day.`

export const DEFAULT_RULE: CarryRule = { enterAprPct: 15, exitAprPct: 0, sizeUsd: 10, leverage: 10, stopLossPct: 5 }

const pct = (n: number) => `${n.toFixed(1)}%`

/** Carry a position on this side collects, % per year. Negative means it pays. */
export const carryFor = (side: Side, fundingAprPct: number) => (side === 'short' ? fundingAprPct : -fundingAprPct)

/** The rule in one plain paragraph, for the markets the key is locked to. */
export function describeRule(r: CarryRule, symbols: string[]): string {
  const where = symbols.length === 0 ? 'your markets' : symbols.length <= 4 ? symbols.join(', ') : `${symbols.length} markets`
  const what = r.only ?? 'position'
  const when = r.only ? `when Lighter pays ${r.only}s` : 'on the side Lighter pays'
  const pick = symbols.length === 1 ? '' : ' on the market that pays most'
  return (
    `Watch ${where}. Open a $${r.sizeUsd} ${what} at ${r.leverage}x ${when}${pick}, once that pay reaches ` +
    `${pct(r.enterAprPct)} a year. One position at a time. Close it when the pay falls under ${pct(r.exitAprPct)} a year, ` +
    `or when it is down ${pct(r.stopLossPct)} from entry` +
    `${r.takeProfitPct && r.takeProfitPct > 0 ? `, or up ${pct(r.takeProfitPct)}` : ''}.`
  )
}

/**
 * A rule from untrusted JSON (a request body, or a model's answer): only known fields, each the right type. It says
 * nothing about whether the numbers make sense for a market; ruleProblem does that.
 */
export function carryRuleFrom(v: unknown): { rule: CarryRule } | { error: string } {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const nums = ['enterAprPct', 'exitAprPct', 'sizeUsd', 'leverage', 'stopLossPct'] as const
  // An older client may still send rule.market; the markets now come from the key's lock, so it is ignored.
  for (const k of nums) if (typeof r[k] !== 'number' || !Number.isFinite(r[k])) return { error: `rule.${k} must be a number` }
  if (r.only !== undefined && r.only !== null && r.only !== 'long' && r.only !== 'short') return { error: 'rule.only must be long or short' }
  const rule: CarryRule = {
    enterAprPct: r.enterAprPct as number,
    exitAprPct: r.exitAprPct as number,
    sizeUsd: r.sizeUsd as number,
    leverage: r.leverage as number,
    stopLossPct: r.stopLossPct as number,
  }
  if (r.only === 'long' || r.only === 'short') rule.only = r.only
  // The profit target is optional: absent, null and 0 all mean none, so rules saved before it existed keep working.
  if (r.takeProfitPct !== undefined && r.takeProfitPct !== null) {
    if (typeof r.takeProfitPct !== 'number' || !Number.isFinite(r.takeProfitPct)) return { error: 'rule.takeProfitPct must be a number' }
    if (r.takeProfitPct !== 0) rule.takeProfitPct = r.takeProfitPct
  }
  return { rule }
}

/** Size and leverage against Lighter's minimum, the market's leverage cap and the user's largest position limit. */
export function orderProblem(sizeUsd: number, leverage: number, m: Pick<MarketSpec, 'minQuote' | 'maxLeverage'>, limits: Limits): string | null {
  if (!(sizeUsd >= m.minQuote)) return `Size must be at least $${m.minQuote}, Lighter's smallest order.`
  if (sizeUsd > limits.maxPositionUsd) return `Size is over your largest position limit of $${limits.maxPositionUsd} (Rule & limits).`
  if (!(leverage >= 1 && leverage <= m.maxLeverage)) return `Leverage must be between 1x and ${m.maxLeverage}x on this market.`
  return null
}

export function ruleProblem(r: CarryRule, m: Pick<MarketSpec, 'minQuote' | 'maxLeverage'>, limits: Limits): string | null {
  const order = orderProblem(r.sizeUsd, r.leverage, m, limits)
  if (order) return order
  if (!(r.enterAprPct > 0)) return 'The open level must be above 0% a year.'
  if (!(r.exitAprPct < r.enterAprPct)) return 'The close level must be under the open level.'
  if (!(r.stopLossPct > 0 && r.stopLossPct < 100)) return 'The stop must be between 0% and 100%.'
  if (r.takeProfitPct !== undefined && !(r.takeProfitPct >= 0 && r.takeProfitPct <= 1000))
    return 'The take profit must be between 0% and 1000%, or empty for none.'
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

/** The rule against every market the key may trade: the first problem, with the market it is on, or null. */
/**
 * Whether the rule can run on the key's markets: its rule-wide problem, or a problem when not one market can take its
 * order. A market that only some Lighter limit rules out is skipped instead (skippedMarkets says which and why).
 */
export function ruleProblemAcross(r: CarryRule, specs: MarketSpec[], limits: Limits): string | null {
  const wide = ruleProblem(r, { minQuote: 0, maxLeverage: Infinity }, limits)
  if (wide) return wide
  const skips = skippedMarkets(r, specs, limits)
  if (specs.length && skips.length === specs.length)
    return `No market your key is locked to can take this order: ${skips.map((x) => `${x.symbol} ${x.why}`).join('. ')}.`
  return null
}

/** Who chose a position: the rule, or the user with "Your own order". */
export type OpenedBy = 'rule' | 'own'

/**
 * An open position: close it at the stop, the take profit or the rule's close level, or hold. The user's own order keeps
 * only the stop and the take profit: they picked the side, and the funding level would close it the next minute whenever
 * that side pays.
 */
export function exitProposal(rule: CarryRule, m: MarketSpec, position: PositionView, by: OpenedBy = 'rule'): Proposal {
  if (!(m.mark > 0)) return { kind: 'hold', reason: `No ${m.symbol} price from Lighter yet.` }
  const side: Side = position.base > 0 ? 'long' : 'short'
  const close = (reason: string) => closeOrder(m, position.base, rule.leverage, reason)
  const entryValue = Math.abs(position.base) * position.entry
  const lossPct = entryValue > 0 ? (-position.unrealizedPnl / entryValue) * 100 : 0
  const down = lossPct > 0 ? `down ${pct(lossPct)}` : 'not down'
  // The stop needs no funding rate, so it is checked first (3 Dec 2026: with no rate the agent skipped the stop too).
  if (lossPct >= rule.stopLossPct) return close(`Down ${pct(lossPct)} from entry. Your stop is ${pct(rule.stopLossPct)}.`)
  // The profit target needs no funding rate either, so it sits beside the stop (owner, 12 Dec 2026: "profit stop").
  const gainPct = -lossPct
  const target = rule.takeProfitPct ?? 0
  if (target > 0 && gainPct >= target) return close(`Up ${pct(gainPct)} from entry. Your take profit is ${pct(target)}.`)
  const onlyStop = `only your stop${target > 0 ? ' and take profit are' : ' is'} checked.`
  if (by === 'own') return { kind: 'hold', reason: `Holding your own ${side}, ${down} from entry. It is your order, so ${onlyStop}` }
  if (m.fundingAprPct === null)
    return { kind: 'hold', reason: `Holding the ${side}, ${down} from entry. No ${m.symbol} funding rate from Lighter right now, so ${onlyStop}` }
  const carry = carryFor(side, m.fundingAprPct)
  if (carry < rule.exitAprPct)
    return close(`The ${side} now collects ${pct(carry)} a year, under your close level of ${pct(rule.exitAprPct)}.`)
  return { kind: 'hold', reason: `Holding the ${side}. It collects ${pct(carry)} a year and is ${down} from entry.` }
}

/** One market: what the rule does there, given its position (or none). */
export function propose(rule: CarryRule, limits: Limits, m: MarketSpec, position: PositionView | null, account: AccountView): Proposal {
  if (position && position.base !== 0) return exitProposal(rule, m, position)
  if (!(m.mark > 0)) return { kind: 'hold', reason: `No ${m.symbol} price from Lighter yet.` }

  if (m.fundingAprPct === null) return { kind: 'hold', reason: `No ${m.symbol} funding rate from Lighter yet.` }
  const apr = m.fundingAprPct

  const side = entrySide(rule, apr)
  if (!side) return { kind: 'hold', reason: waitReason(rule, apr) }

  const problem = ruleProblem(rule, m, limits)
  if (problem) return { kind: 'blocked', reason: problem }
  return sizedOpen(side, rule, limits, m, account, `Funding is ${pct(apr)} a year, so a ${side} collects ${pct(carryFor(side, apr))}. Your open level is ${pct(rule.enterAprPct)}.`)
}

/** Round the size up so $10 stays at or above Lighter's $10 minimum, but never past the largest-position limit. */
function sizeFor(sizeUsd: number, limits: Limits, m: MarketSpec): { baseInt: number; capped: boolean } {
  const scale = 10 ** m.sizeDecimals
  const baseInt = Math.ceil((sizeUsd / m.mark) * scale)
  if ((baseInt / scale) * m.mark <= limits.maxPositionUsd) return { baseInt, capped: false }
  return { baseInt: Math.floor((limits.maxPositionUsd / m.mark) * scale), capped: true }
}

/**
 * Lighter's own limits on one market that stop the rule's order there (owner's decision, 3 Dec 2026: such a market is
 * skipped and the next best one is used): its leverage cap, its smallest order in dollars, its smallest size. Null when
 * the order fits. Rule-wide problems (close level, stop, largest position) are ruleProblem's.
 */
export function marketMisfit(r: Pick<CarryRule, 'sizeUsd' | 'leverage'>, m: MarketSpec, limits: Limits): string | null {
  if (r.leverage > m.maxLeverage) return `allows up to ${m.maxLeverage}x, your rule uses ${r.leverage}x`
  if (r.sizeUsd < m.minQuote) return `its smallest order is $${m.minQuote}`
  if (m.mark > 0) {
    const base = sizeFor(r.sizeUsd, limits, m).baseInt / 10 ** m.sizeDecimals
    if (base < m.minBase) return `$${r.sizeUsd} buys ${base}, under its smallest size of ${m.minBase}`
  }
  return null
}

/** The locked markets this rule skips, each with Lighter's reason. */
export const skippedMarkets = (r: CarryRule, specs: MarketSpec[], limits: Limits) =>
  specs.flatMap((m) => {
    const why = marketMisfit(r, m, limits)
    return why ? [{ id: m.id, symbol: m.symbol, why }] : []
  })

/**
 * Dollars missing for the price to reach the stop before Lighter liquidates; under zero when the account covers it. The
 * agent trades on cross margin, so the whole account stands behind the position: at the stop it must still be worth more
 * than all its positions need. Leverage plays no part, only size, stop and balance. `valueUsd`: the position at its fill.
 */
export function missingAtStop(side: Side, valueUsd: number, stopLossPct: number, maintenance: number, cross: CrossMargin): number {
  const loss = (valueUsd * stopLossPct) / 100
  const valueAtStop = side === 'long' ? valueUsd - loss : valueUsd + loss
  return cross.needed + maintenance * valueAtStop + loss - cross.worth
}

/** Why an open would be liquidated before its stop, or null when the stop comes first (owner, 15 Dec 2026). */
function liquidationProblem(side: Side, valueUsd: number, stopLossPct: number, m: MarketSpec, account: AccountView): Proposal | null {
  if (account.cross === undefined) return null
  if (account.cross === null || m.maintenance === null)
    return { kind: 'blocked', reason: 'Lighter did not give the numbers for the liquidation price, so nothing opens until it does.' }
  const missing = missingAtStop(side, valueUsd, stopLossPct, m.maintenance, account.cross)
  if (missing < 0) return null
  // A cent past the exact amount: at the exact amount both prices are the same.
  const needsUsd = (Math.floor(missing * 100) + 1) / 100
  return {
    kind: 'blocked',
    reason: `Lighter would liquidate this ${side} before your ${pct(stopLossPct)} stop, so it is not opened. Add at least $${needsUsd.toFixed(2)}, or use a smaller size or a closer stop.`,
    needsUsd,
    liquidatesFirst: true,
  }
}

type OrderSize = Pick<CarryRule, 'sizeUsd' | 'leverage' | 'stopLossPct'>

/** An open order of this size and leverage, after the daily loss limit, the size rounding, the margin and the liquidation check. */
function sizedOpen(side: Side, { sizeUsd, leverage, stopLossPct }: OrderSize, limits: Limits, m: MarketSpec, account: AccountView, reason: string): Proposal {
  const floor = account.dayStartEquity * (1 - limits.dailyLossPct / 100)
  if (account.dayStartEquity > 0 && account.equity < floor)
    return { kind: 'blocked', reason: `Today's loss passed your ${pct(limits.dailyLossPct)} limit. No new positions until tomorrow (UTC).` }

  const { baseInt, capped } = sizeFor(sizeUsd, limits, m)
  const plan = order('open', side, baseInt, m, leverage, reason)
  if (plan.base < m.minBase || plan.notionalUsd < m.minQuote)
    return {
      kind: 'blocked',
      reason: capped
        ? `Your largest position limit of $${limits.maxPositionUsd} buys only ${plan.base} ${m.symbol}, under Lighter's $${m.minQuote} minimum. Raise it a little in Rule & limits.`
        : `$${sizeUsd} buys ${plan.base} ${m.symbol}, under Lighter's minimum order. Raise the size a little.`,
    }
  // At the higher of mark and worst fill price (a short's worst price is under the mark).
  const valueUsd = plan.base * Math.max(m.mark, plan.worstPrice)
  const margin = Math.ceil((valueUsd / leverage) * 100) / 100
  if (margin > account.available)
    return {
      kind: 'blocked',
      reason: `Needs $${margin.toFixed(2)} margin at ${leverage}x, but $${account.available.toFixed(2)} is free on Lighter.`,
      needsUsd: Math.ceil((margin - account.available) * 100) / 100,
    }
  return liquidationProblem(side, valueUsd, stopLossPct, m, account) ?? plan
}

// ---------- many markets: the key's whole lock, one position at a time (PLAN 13: decisions 6 and 7, PLAN 14: 3) ----------

/** "Not now" on a proposal: the same market and side is not proposed again for an hour, or until its pay dips under the open level. */
export type NotNow = { market: number; side: Side; at: number }
export const NOT_NOW_MS = 60 * 60 * 1000

/** The "Not now" entries still in force: younger than an hour, and the market still pays that side past the open level. */
export function activeNotNow(list: NotNow[], rule: CarryRule, specs: MarketSpec[], now: number): NotNow[] {
  return list.filter((n) => {
    if (now - n.at >= NOT_NOW_MS) return false
    const m = specs.find((s) => s.id === n.market)
    // Without a fresh rate there is nothing to say the opportunity ended, so the entry stays.
    return !m || m.fundingAprPct === null || entrySide(rule, m.fundingAprPct) === n.side
  })
}

const isOpen = (p: PositionView | undefined): p is PositionView => !!p && p.base !== 0

/**
 * The agent over every market the key may trade. Every position in those markets is the agent's to manage (Lighter does
 * not say who opened it). While any is open: close it when the rule says so, otherwise hold, and open nothing new. With
 * none open: open on the market whose side pays most past the open level, skipping what the user put on "Not now".
 */
export function proposeAcross(
  rule: CarryRule,
  limits: Limits,
  specs: MarketSpec[],
  positions: Map<number, PositionView>,
  account: AccountView,
  notNow: NotNow[] = [],
): Proposal {
  const ranked = specs
    .flatMap((m) => {
      const side = m.fundingAprPct === null || !(m.mark > 0) ? null : entrySide(rule, m.fundingAprPct)
      return side ? [{ m, side, carry: carryFor(side, m.fundingAprPct as number) }] : []
    })
    .sort((a, b) => b.carry - a.carry)

  const open = specs.filter((m) => isOpen(positions.get(m.id)))
  if (open.length) {
    const held = open.map((m) => ({ m, p: propose(rule, limits, m, positions.get(m.id) ?? null, account) }))
    const close = held.find((x) => 'side' in x.p)
    if (close) return close.p
    const h = { m: held[0].m, reason: held[0].p.reason }
    const other = ranked.find((c) => !open.includes(c.m))
    const passed = other ? ` ${other.m.symbol} pays ${other.side}s ${pct(other.carry)} a year, but it is one position at a time, so the agent keeps ${h.m.symbol} until your close rule.` : ''
    const more = open.length > 1 ? ` ${open.length - 1} more open position${open.length > 2 ? 's' : ''} in your markets ${open.length > 2 ? 'are' : 'is'} watched the same way.` : ''
    return { kind: 'hold', reason: `${h.reason}${passed}${more}`, market: h.m.id }
  }

  const skipped = (c: { m: MarketSpec; side: Side }) => notNow.some((n) => n.market === c.m.id && n.side === c.side)
  // Best pay first. A market Lighter's limits rule out is skipped, and the order says which were skipped and why.
  const misfits: string[] = []
  let refused: Proposal | null = null
  for (const c of ranked) {
    if (skipped(c)) continue
    const why = marketMisfit(rule, c.m, limits)
    if (why) {
      misfits.push(`${c.m.symbol} (${why})`)
      continue
    }
    const note = misfits.length ? ` Skipped ${misfits.join(', ')}.` : ''
    const p = propose(rule, limits, c.m, null, account)
    if ('side' in p) return { ...p, reason: `${p.reason}${note}` }
    // Name the market on a block: with many markets, a reason alone does not say which one.
    const block = { ...p, reason: `${c.m.symbol}: ${p.reason}${note}`, market: c.m.id }
    if (!p.liquidatesFirst) return block
    // What must stay behind a position differs per market, so the next one may still fit. If none does, this one says why.
    refused ??= block
    misfits.push(`${c.m.symbol} (Lighter would liquidate it before your stop)`)
  }
  if (refused) return refused

  const onNotNow = ranked.filter(skipped).length
  const skippedNote =
    (onNotNow ? ` ${onNotNow} market${onNotNow === 1 ? '' : 's'} past it ${onNotNow === 1 ? 'is' : 'are'} on Not now.` : '') +
    (misfits.length ? ` Skipped by Lighter's limits: ${misfits.join(', ')}.` : '')
  const funded = specs.filter((m): m is MarketSpec & { fundingAprPct: number } => m.fundingAprPct !== null)
  if (!funded.length) return { kind: 'hold', reason: 'No funding rates from Lighter yet.' }
  const closest = funded
    .map((m) => {
      const side: Side = rule.only ?? (m.fundingAprPct >= 0 ? 'short' : 'long')
      return { m, side, carry: carryFor(side, m.fundingAprPct) }
    })
    .filter((c) => !ranked.some((r) => r.m.id === c.m.id))
    .sort((a, b) => b.carry - a.carry)[0]
  if (!closest) return { kind: 'hold', reason: `Nothing to open right now.${skippedNote}` }
  return {
    kind: 'hold',
    reason: `No market pays past your ${pct(rule.enterAprPct)} open level. Closest: ${closest.m.symbol}, where ${closest.side}s collect ${pct(closest.carry)} a year.${skippedNote}`,
    market: closest.m.id,
  }
}

/**
 * "Your own order" from the ticket: the user's market, side, size and leverage, through the same hard limits as the
 * agent (largest position, daily loss, margin, liquidation, Lighter's minimum) and one position at a time.
 */
export function ownOrder(
  side: Side,
  size: OrderSize,
  limits: Limits,
  m: MarketSpec,
  specs: MarketSpec[],
  positions: Map<number, PositionView>,
  account: AccountView,
): Proposal {
  if (!specs.some((s) => s.id === m.id)) return { kind: 'blocked', reason: `${m.symbol} is not one of the markets your agent key is locked to.`, market: m.id }
  const open = specs.find((s) => isOpen(positions.get(s.id)))
  if (open) return { kind: 'blocked', reason: `One position at a time: close the ${open.symbol} position first.`, market: open.id }
  if (!(m.mark > 0)) return { kind: 'hold', reason: `No ${m.symbol} price from Lighter yet.`, market: m.id }
  const problem = orderProblem(size.sizeUsd, size.leverage, m, limits)
  if (problem) return { kind: 'blocked', reason: problem, market: m.id }
  const pay = m.fundingAprPct === null ? 'no funding rate from Lighter yet' : `${side}s ${carryFor(side, m.fundingAprPct) >= 0 ? 'collect' : 'pay'} ${pct(Math.abs(carryFor(side, m.fundingAprPct)))} a year`
  const p = sizedOpen(side, size, limits, m, account, `Your own order. On ${m.symbol} ${pay}.`)
  return 'side' in p ? p : { ...p, market: m.id }
}

/**
 * The second check, right before signing: rebuild the proposal from fresh reads. Send only if it is still the same
 * action on the same side and not bigger than what the user approved.
 */
export function stillValid(approved: OrderPlan, fresh: Proposal): fresh is OrderPlan {
  return fresh.kind === approved.kind && 'side' in fresh && fresh.market === approved.market && fresh.side === approved.side && fresh.baseInt <= approved.baseInt
}
