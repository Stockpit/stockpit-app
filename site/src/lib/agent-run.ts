import { nextNonce, type LighterReply } from '@/data/lighter-account'
import { accountView, readMarketSpec, readMarketSpecs, readTradingAccount, type TradingAccount } from '@/data/lighter-trading'
import { activeNotNow, closeOrder, exitProposal, ownOrder, proposeAcross, stillValid, type CarryRule, type Limits, type MarketSpec, type NotNow, type OpenedBy, type OrderPlan, type Proposal, type Side } from '@/lib/agent-rule'
import { LIGHTER_CHAIN_ID, TX_TYPE } from '@/lib/lighter-chain'
import { activateAgentKey, signCancelMarket, signLeverage, signMarketOrder } from '@/lib/lighter-signer'

// One agent loop for both modes. "Ask first" runs it in the browser and opens only after the user approves, while the
// Cloudflare Worker closes what it opened (runGuards). "Run on its own" runs all of it in the Worker every minute. Either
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
  /** Who opens positions: our server ('server', Run on its own) or an open page after each approve ('ask', Ask first). */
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
export type PublicAgent = Pick<ServerAgent, 'account' | 'markets' | 'validUntil' | 'rule' | 'status' | 'mode' | 'note' | 'updatedAt' | 'createdAt'>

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

/** The ticket's preview of an own order: the plan the hard limits allow, or why they refuse it. */
export async function readOwnOrder(key: KeyMarkets, limits: Limits, own: OwnOrder, rt: AgentRuntime): Promise<{ proposal: Proposal; readAt: Date }> {
  const [specs, account] = await Promise.all([readMarketSpecs(key.markets), readTradingAccount(key.account)])
  const view = accountView(account, await rt.dayStart(account.equity))
  const m = specs.find((s) => s.id === own.market)
  const proposal: Proposal = m
    ? ownOrder(own.side, own.sizeUsd, own.leverage, limits, m, specs, account.positions, view)
    : { kind: 'blocked', reason: `Market #${own.market} is not one of the markets your agent key is locked to.` }
  return { proposal, readAt: new Date() }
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

/**
 * "Run on its own", one tick: read, and if the rule gives an order, send it through the same second check as Approve.
 * Returns the reading and, when something was sent, its receipt. A changed second read sends nothing and is not an error.
 */
export async function runOnce(key: AgentKey, rule: CarryRule, limits: Limits, rt: AgentRuntime): Promise<{ reading: Reading; receipt?: Receipt }> {
  const reading = await readAndPropose(key, rule, limits, rt)
  const p = reading.proposal
  if (!('side' in p)) return { reading }
  try {
    return { reading, receipt: await sendApproved(key, rule, limits, p, rt) }
  } catch (e) {
    if (e instanceof StaleProposalError) return { reading }
    throw e
  }
}

/** A guard is written before its order is sent, so an empty account this soon after may only mean "not filled yet". */
export const GUARD_GRACE_MS = 5 * 60_000

/** The open position a guard stands for, or null when it is gone or has turned to the other side. */
function guardedPosition(account: TradingAccount, g: Guard) {
  const p = account.positions.get(g.market)
  return p && p.base !== 0 && p.base > 0 === (g.side === 'long') ? p : null
}

/**
 * "Ask first", one tick on our server: close each guarded position its exits say to close, through the same second check
 * as Approve. It never opens anything, and a position without a guard (opened by hand on Lighter, or since turned to the
 * other side) is left alone. Each receipt is handed over as it is made, so a failure on the next one cannot lose it.
 * Returns the guards whose position is gone, the positions it holds on to ("NVDA short"), and the guards in markets the
 * key is no longer locked to, which Lighter would refuse.
 */
export async function runGuards(
  key: AgentKey,
  rule: CarryRule,
  guards: Guard[],
  rt: AgentRuntime,
  onReceipt: (r: Receipt, plan: OrderPlan) => Promise<void>,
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
 * orders, so they can only shrink a position, never open or flip one.
 */
export async function stopAll(key: AgentKey, rt: AgentRuntime, say: (s: string) => void = () => {}, reason = 'You pressed Stop.'): Promise<Receipt> {
  say('Reading positions…')
  const account = await readTradingAccount(key.account)
  const next = await signer(key, rt)
  const sent: Sent[] = []
  const touched: MarketSpec[] = []
  for (const market of key.markets) {
    const spec = await readMarketSpec(market)
    const p = account.positions.get(market)
    if (p?.openOrders || (p && p.base !== 0)) touched.push(spec)
    if (p?.openOrders) {
      say(`Cancelling ${spec.symbol} orders…`)
      sent.push(await send(rt, `Cancel ${spec.symbol} orders`, TX_TYPE.cancelAllOrders, await signCancelMarket(key.account, market, next())))
    }
    if (p && p.base !== 0) {
      say(`Closing the ${spec.symbol} position…`)
      const close = closeOrder(spec, p.base, 1, reason)
      sent.push(await send(rt, orderLabel(close), TX_TYPE.createOrder, await signMarketOrder(key.account, close, next())))
    }
  }
  let after: string | undefined
  if (sent.length) {
    await pause(2000)
    const fresh = await readTradingAccount(key.account).catch(() => null)
    if (fresh) after = touched.map((m) => describePosition(fresh, m.id, m.symbol)).join(', ')
  }
  return {
    at: Date.now(),
    action: sent.length ? 'Stop: cancel orders and close positions' : 'Stop: nothing was open',
    reason,
    sent,
    after,
  }
}
