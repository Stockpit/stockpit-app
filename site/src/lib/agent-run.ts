import { nextNonce, type LighterReply } from '@/data/lighter-account'
import { accountView, readMarketSpecs, readTradingAccount, type TradingAccount } from '@/data/lighter-trading'
import { activeNotNow, closeOrder, exitProposal, ownOrder, proposeAcross, stillValid, type CarryRule, type Limits, type MarketSpec, type NotNow, type OpenedBy, type OrderPlan, type Proposal, type Side } from '@/lib/agent-rule'
import { LIGHTER_CHAIN_ID, TX_TYPE } from '@/lib/lighter-chain'
import { activateAgentKey, signCancelMarket, signLeverage, signMarketOrder } from '@/lib/lighter-signer'

// One agent loop for both modes. "Ask first" runs it in the browser and opens only after the user approves, while the
// Cloudflare Worker closes what it opened (runGuards). Autopilot runs all of it in the Worker every minute. Either
// way: read Lighter, propose, read again, check again, sign with the locked agent key, send. Nothing here touches the
// wallet, and the key cannot withdraw or transfer.

/** What one action did: its reason, Lighter's answer per transaction, and the position read afterwards. */
export type Receipt = {
  at: number
  action: string
  reason: string
  /** Lighter's answer per transaction sent, in order: leverage, cancel, order. */
  sent: { what: string; code: number; message?: string; txHash?: string }[]
  /** Position read back from Lighter after sending, e.g. "short 0.0630 NVDA" or "no position". */
  after?: string
}

/** A position opened through Stockpit in Ask first: our server runs its exits, also with every page closed. */
export type Guard = { market: number; side: Side; by: OpenedBy; /** Unix ms it was approved. */ at: number }

export type AgentMode = 'ask' | 'server'

/** An agent as our server shows it to its owner, in either mode: everything except the sealed key. */
export type ServerAgent = {
  account: number
  slot: number
  markets: number[]
  validUntil: number
  rule: CarryRule
  limits: Limits
  status: 'running' | 'stopped'
  /** Stop was pressed and our server has not yet seen that nothing is open any more. */
  stopping?: boolean
  /** Who opens positions: our server ('server', Autopilot) or an open page after each approve ('ask', Ask first). */
  mode: AgentMode
  note: string | null
  /** In Ask first: the positions our server closes by itself. */
  guards?: Guard[]
  /** A Telegram chat follows this agent through @stockpitai_bot. */
  telegramLinked?: boolean
  updatedAt: number
  /** When the agent was first saved on our server (ms). */
  createdAt?: number
}

/** An agent as anyone sees it without signing: see toPublicView in ../agent/src/store.ts. */
export type PublicAgent = Pick<ServerAgent, 'account' | 'markets' | 'validUntil' | 'rule' | 'status' | 'stopping' | 'mode' | 'note' | 'updatedAt' | 'createdAt'>

/** What differs between the browser and the server. */
export type AgentRuntime = {
  /** Loads the signer if needed: the browser fetches the wasm, the Worker has it bundled. */
  ready: () => Promise<void>
  /** Sends one signed transaction: the browser posts to Lighter, the server goes through the Tokyo courier. */
  sendTx: (txType: number, txInfo: string) => Promise<LighterReply>
  /** Equity at the start of the UTC day, for the daily loss limit. */
  dayStart: (equityNow: number) => number | Promise<number>
}

/** The second read no longer gives the approved action, so nothing was sent. */
export class StaleProposalError extends Error {}

export type AgentKey = { account: number; slot: number; seed: string; markets: number[] }

/**
 * One read of every market the key may trade, the account, and the agent's proposal across them. `spec` is the market
 * the proposal is about (the order's, the open position's, or the closest), or null when there is none.
 */
export type Reading = { specs: MarketSpec[]; spec: MarketSpec | null; account: TradingAccount; proposal: Proposal; readAt: Date }

type KeyMarkets = Pick<AgentKey, 'account' | 'markets'>

export async function readAndPropose(key: KeyMarkets, rule: CarryRule, limits: Limits, rt: AgentRuntime, notNow: NotNow[] = []): Promise<Reading> {
  const [specs, account] = await Promise.all([readMarketSpecs(key.markets), readTradingAccount(key.account)])
  const view = accountView(account, await rt.dayStart(account.equity))
  const proposal = proposeAcross(rule, limits, specs, account.positions, view, activeNotNow(notNow, rule, specs, Date.now()))
  const focus = 'market' in proposal ? proposal.market : undefined
  return { specs, spec: specs.find((s) => s.id === focus) ?? null, account, proposal, readAt: new Date() }
}

/** The user's own order from the ticket: market, side, size and leverage. */
export type OwnOrder = { market: number; side: Side; sizeUsd: number; leverage: number }

/** What one order would do, and the read it was worked out from. */
export type OrderPreview = Pick<Reading, 'proposal' | 'specs' | 'account' | 'readAt'>

/** The ticket's preview of an own order: the plan the hard limits allow, or why they refuse it. */
export async function readOwnOrder(key: KeyMarkets, limits: Limits, own: OwnOrder, rt: AgentRuntime): Promise<OrderPreview> {
  const [specs, account] = await Promise.all([readMarketSpecs(key.markets), readTradingAccount(key.account)])
  const view = accountView(account, await rt.dayStart(account.equity))
  const m = specs.find((s) => s.id === own.market)
  const proposal: Proposal = m
    ? ownOrder(own.side, own.sizeUsd, own.leverage, limits, m, specs, account.positions, view)
    : { kind: 'blocked', reason: `Market #${own.market} is not one of the markets your agent key is locked to.` }
  return { proposal, specs, account, readAt: new Date() }
}

export function describePosition(account: TradingAccount, market: number, symbol: string): string {
  const p = account.positions.get(market)
  if (!p || p.base === 0) return `no ${symbol} position`
  return `${p.base > 0 ? 'long' : 'short'} ${Math.abs(p.base)} ${symbol} from $${p.entry}`
}

/** Every open position among these markets, in words, or "no position" when there is none. */
export function describePositions(account: TradingAccount, specs: Pick<MarketSpec, 'id' | 'symbol'>[]): string {
  const open = specs.filter((m) => (account.positions.get(m.id)?.base ?? 0) !== 0)
  return open.length ? open.map((m) => describePosition(account, m.id, m.symbol)).join(', ') : 'no position'
}

type Sent = Receipt['sent'][number]

/**
 * Sends one signed transaction and always returns a receipt line. A network failure is code 0: Lighter may or may not
 * have received it, so the receipt says to check the position rather than calling it refused.
 */
async function send(rt: AgentRuntime, what: string, txType: number, txInfo: string): Promise<Sent> {
  try {
    const r = await rt.sendTx(txType, txInfo)
    return { what, code: r.code, message: r.message, txHash: r.tx_hash }
  } catch (e) {
    return { what, code: 0, message: `no answer from Lighter (${e instanceof Error ? e.message : String(e)}). Check the position.` }
  }
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function signer(key: AgentKey, rt: AgentRuntime) {
  await rt.ready()
  await activateAgentKey(key.seed, LIGHTER_CHAIN_ID, key.account, key.slot)
  let nonce = await nextNonce(key.account, key.slot)
  // Lighter wants each transaction from this key to use the next nonce, so count up locally within one action. Every
  // action starts again from the nonce Lighter reports, so a crash or restart cannot leave a stale count behind.
  return () => nonce++
}

function orderLabel(p: OrderPlan) {
  const verb = p.kind === 'open' ? `Open ${p.side}` : `Close ${p.side}`
  return `${verb} ${p.base} ${p.symbol}, worst price $${p.worstPrice}`
}

/** Sends an approved proposal. Throws, with nothing sent, if a fresh read no longer gives the same action. */
/** `notNow` must be the list the approved proposal was made with, or the second read may pick a market the user passed on. */
export const sendApproved = (
  key: AgentKey,
  rule: CarryRule,
  limits: Limits,
  approved: OrderPlan,
  rt: AgentRuntime,
  notNow: NotNow[] = [],
  say: (s: string) => void = () => {},
) => sendChecked(key, approved, async () => (await readAndPropose(key, rule, limits, rt, notNow)).proposal, rt, say)

/** "Close now" from the position card: a reduce-only order for the whole position as Lighter reads it now. */
export async function readCloseNow(key: KeyMarkets, market: number): Promise<{ proposal: Proposal; readAt: Date }> {
  const [specs, account] = await Promise.all([readMarketSpecs(key.markets), readTradingAccount(key.account)])
  const m = specs.find((s) => s.id === market)
  const p = account.positions.get(market)
  const proposal: Proposal =
    !m || !p || p.base === 0
      ? { kind: 'hold', reason: `No open position on ${m?.symbol ?? `#${market}`} now.`, market }
      : closeOrder(m, p.base, p.leverage ?? 1, `Closed by you from the position card.`)
  return { proposal, readAt: new Date() }
}

/** Sends a "Close now" after a second read; the size may only be the same or smaller than the one shown. */
export const sendCloseNow = (key: AgentKey, market: number, approved: OrderPlan, rt: AgentRuntime, say: (s: string) => void = () => {}) =>
  sendChecked(key, approved, async () => (await readCloseNow(key, market)).proposal, rt, say)

/** Sends the user's own order, through the same second read and the same hard limits. */
export const sendOwnOrder = (key: AgentKey, limits: Limits, own: OwnOrder, approved: OrderPlan, rt: AgentRuntime, say: (s: string) => void = () => {}) =>
  sendChecked(key, approved, async () => (await readOwnOrder(key, limits, own, rt)).proposal, rt, say)

async function sendChecked(key: AgentKey, approved: OrderPlan, rebuild: () => Promise<Proposal>, rt: AgentRuntime, say: (s: string) => void): Promise<Receipt> {
  say('Reading Lighter again before signing…')
  const plan = await rebuild()
  if (!stillValid(approved, plan)) throw new StaleProposalError(`The numbers changed, so nothing was sent. Now: ${plan.reason}`)

  say('Signing with the agent key…')
  const next = await signer(key, rt)
  const sent: Sent[] = []
  if (plan.kind === 'open') {
    const lev = await send(rt, `Leverage ${plan.leverage}x on ${plan.symbol}`, TX_TYPE.updateLeverage, await signLeverage(key.account, plan.market, plan.leverage, next()))
    sent.push(lev)
    if (lev.code !== 200) return receipt(plan, sent)
  }
  say('Sending the order to Lighter…')
  sent.push(await send(rt, orderLabel(plan), TX_TYPE.createOrder, await signMarketOrder(key.account, plan, next())))

  await pause(2000)
  const after = await readTradingAccount(key.account).then((a) => describePosition(a, plan.market, plan.symbol)).catch(() => undefined)
  return { ...receipt(plan, sent), after }
}

function receipt(plan: OrderPlan, sent: Sent[]): Receipt {
  return { at: Date.now(), action: orderLabel(plan), reason: plan.reason, sent }
}

/** Takes each receipt as it is made, with the order it is about. */
export type OnReceipt = (r: Receipt, plan: OrderPlan) => Promise<void>

/**
 * Autopilot, one tick: read, and if the rule gives an order, send it through the same second check as Approve. Once the
 * rule closes anything, every open position gets its own try, so a close Lighter keeps refusing cannot hold back
 * another one's stop. A changed second read sends nothing and is not an error.
 */
export async function runOnce(key: AgentKey, rule: CarryRule, limits: Limits, rt: AgentRuntime, onReceipt: OnReceipt): Promise<Reading> {
  const reading = await readAndPropose(key, rule, limits, rt)
  const p = reading.proposal
  if (!('side' in p)) return reading
  if (p.kind === 'close') {
    await runGuards(key, rule, guardsFor(reading.account, key.markets, Date.now()), rt, onReceipt)
    return reading
  }
  try {
    await onReceipt(await sendApproved(key, rule, limits, p, rt), p)
  } catch (e) {
    if (!(e instanceof StaleProposalError)) throw e
  }
  return reading
}

/** A guard for every open position in these markets: what Autopilot closes, and what it hands over to Ask first. */
export const guardsFor = (account: TradingAccount, markets: number[], now: number): Guard[] =>
  markets.flatMap((market) => {
    const base = account.positions.get(market)?.base ?? 0
    return base === 0 ? [] : [{ market, side: base > 0 ? ('long' as const) : ('short' as const), by: 'rule' as const, at: now }]
  })

/** A guard is written before its order is sent, so an empty account this soon after may only mean "not filled yet". */
export const GUARD_GRACE_MS = 5 * 60_000

/** The open position a guard stands for, or null when it is gone or has turned to the other side. */
function guardedPosition(account: TradingAccount, g: Guard) {
  const p = account.positions.get(g.market)
  return p && p.base !== 0 && p.base > 0 === (g.side === 'long') ? p : null
}

/**
 * The exits, one tick on our server: close each guarded position its exits say to close, through the same second check
 * as Approve. It never opens anything, and a position without a guard (in Ask first: opened by hand on Lighter, or since
 * turned to the other side) is left alone. Each receipt is handed over as it is made, so a failure on the next one cannot lose it.
 * Returns the guards whose position is gone, the positions it holds on to ("NVDA short"), and the guards in markets the
 * key is no longer locked to, which Lighter would refuse.
 */
export async function runGuards(
  key: AgentKey,
  rule: CarryRule,
  guards: Guard[],
  rt: AgentRuntime,
  onReceipt: OnReceipt,
): Promise<{ gone: Guard[]; watching: string[]; outside: Guard[] }> {
  const account = await readTradingAccount(key.account)
  const held = guards.filter((g) => guardedPosition(account, g))
  const gone = guards.filter((g) => !held.includes(g) && Date.now() - g.at >= GUARD_GRACE_MS)
  const mine = held.filter((g) => key.markets.includes(g.market))
  const watching: string[] = []
  const exitNow = (g: Guard, m: MarketSpec, a: TradingAccount): Proposal => {
    const p = guardedPosition(a, g)
    return p ? exitProposal(rule, m, p, g.by) : { kind: 'hold', reason: `No ${g.side} open on ${m.symbol} now.`, market: g.market }
  }
  const specs = mine.length ? await readMarketSpecs(mine.map((g) => g.market)) : []
  for (const [i, g] of mine.entries()) {
    const label = `${specs[i].symbol} ${g.side}`
    const plan = exitNow(g, specs[i], account)
    if (!('side' in plan)) {
      watching.push(label)
      continue
    }
    const again = async () => {
      const [[m], a] = await Promise.all([readMarketSpecs([g.market]), readTradingAccount(key.account)])
      return exitNow(g, m, a)
    }
    try {
      await onReceipt(await sendChecked(key, plan, again, rt, () => {}), plan)
    } catch (e) {
      if (!(e instanceof StaleProposalError)) throw e
      watching.push(label)
    }
  }
  return { gone, watching, outside: held.filter((g) => !key.markets.includes(g.market)) }
}

/**
 * Stop: cancel open orders and close the position in every market the key may trade. Closing uses reduce-only market
 * orders, so they can only shrink a position, never open or flip one. `left` is why something may still be open, or null
 * once a read after sending shows nothing is.
 *
 * Only markets with something to close are read, all in one call. Until 15 Dec 2026 every market the key trades was read
 * one after the other, 35 reads for 16 markets, and one failed read was enough to close nothing.
 */
export async function stopAll(key: AgentKey, rt: AgentRuntime, say: (s: string) => void = () => {}, reason = 'You pressed Stop.'): Promise<{ receipt: Receipt; left: string | null }> {
  say('Reading positions…')
  const account = await readTradingAccount(key.account)
  const busy = key.markets.filter((id) => {
    const p = account.positions.get(id)
    return p && (p.openOrders > 0 || p.base !== 0)
  })
  if (!busy.length) return { receipt: { at: Date.now(), action: 'Stop: nothing was open', reason, sent: [] }, left: null }

  const specs = await readMarketSpecs(busy)
  const next = await signer(key, rt)
  const sent: Sent[] = []
  for (const spec of specs) {
    const p = account.positions.get(spec.id)
    if (p?.openOrders) {
      say(`Cancelling ${spec.symbol} orders…`)
      sent.push(await send(rt, `Cancel ${spec.symbol} orders`, TX_TYPE.cancelAllOrders, await signCancelMarket(key.account, spec.id, next())))
    }
    if (p && p.base !== 0) {
      say(`Closing the ${spec.symbol} position…`)
      const close = closeOrder(spec, p.base, 1, reason)
      sent.push(await send(rt, orderLabel(close), TX_TYPE.createOrder, await signMarketOrder(key.account, close, next())))
    }
  }
  await pause(2000)
  const fresh = await readTradingAccount(key.account).catch(() => null)
  const after = fresh ? specs.map((m) => describePosition(fresh, m.id, m.symbol)).join(', ') : undefined
  const receipt: Receipt = { at: Date.now(), action: 'Stop: cancel orders and close positions', reason, sent, after }
  return { receipt, left: whatIsLeft(sent, fresh, specs) }
}

/**
 * What Stop left open, or null when a read after sending shows nothing is. That read decides, not Lighter's answers: an
 * accepted order can end up unfilled, and one with no answer can have filled. No prices that move, so the same trouble
 * gives the same words every minute.
 */
function whatIsLeft(sent: Sent[], fresh: TradingAccount | null, specs: MarketSpec[]): string | null {
  if (!fresh) return 'Lighter did not show the positions afterwards'
  const open = specs.filter((m) => {
    const p = fresh.positions.get(m.id)
    return p && (p.base !== 0 || p.openOrders > 0)
  })
  if (!open.length) return null
  const what = open.map((m) => (fresh.positions.get(m.id)?.base ? describePosition(fresh, m.id, m.symbol) : `orders on ${m.symbol}`)).join(', ')
  const bad = sent.find((s) => s.code !== 200)
  if (!bad) return `${what}; Lighter took the order but has not filled it`
  return `${what}; ${bad.code === 0 ? 'no answer from Lighter' : `Lighter refused with ${bad.code}`}`
}
