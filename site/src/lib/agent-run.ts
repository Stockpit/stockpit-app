import { nextNonce, type LighterReply } from '@/data/lighter-account'
import { accountView, readMarketSpec, readTradingAccount, type TradingAccount } from '@/data/lighter-trading'
import { closeOrder, propose, stillValid, type CarryRule, type Limits, type MarketSpec, type OrderPlan, type Proposal } from '@/lib/agent-rule'
import { LIGHTER_CHAIN_ID, TX_TYPE } from '@/lib/lighter-chain'
import { activateAgentKey, signCancelMarket, signLeverage, signMarketOrder } from '@/lib/lighter-signer'

// One agent loop for both modes. "Ask first" runs it in the browser and sends only after the user approves; "Run on its
// own" runs it in the Cloudflare Worker every minute. Either way: read Lighter, propose, read again, check again, sign
// with the locked agent key, send. Nothing here touches the wallet, and the key cannot withdraw or transfer.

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

/** An agent as the "Run on its own" server shows it to its owner: everything except the sealed key. */
export type ServerAgent = {
  account: number
  slot: number
  markets: number[]
  validUntil: number
  rule: CarryRule
  limits: Limits
  status: 'running' | 'stopped'
  note: string | null
  /** A Telegram chat follows this agent through @stockpitai_bot. */
  telegramLinked?: boolean
  updatedAt: number
}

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

export type Reading = { spec: MarketSpec; account: TradingAccount; proposal: Proposal; readAt: Date }

export async function readAndPropose(accountIndex: number, rule: CarryRule, limits: Limits, rt: AgentRuntime): Promise<Reading> {
  const [spec, account] = await Promise.all([readMarketSpec(rule.market), readTradingAccount(accountIndex)])
  const view = accountView(account, await rt.dayStart(account.equity))
  const proposal = propose(rule, limits, spec, account.positions.get(rule.market) ?? null, view)
  return { spec, account, proposal, readAt: new Date() }
}

export function describePosition(account: TradingAccount, market: number, symbol: string): string {
  const p = account.positions.get(market)
  if (!p || p.base === 0) return `no ${symbol} position`
  return `${p.base > 0 ? 'long' : 'short'} ${Math.abs(p.base)} ${symbol} from $${p.entry}`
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
  // Lighter wants each transaction from this key to use the next nonce, so count up locally within one action.
  return () => nonce++
}

function orderLabel(p: OrderPlan) {
  const verb = p.kind === 'open' ? `Open ${p.side}` : `Close ${p.side}`
  return `${verb} ${p.base} ${p.symbol}, worst price $${p.worstPrice}`
}

/** Sends an approved proposal. Throws, with nothing sent, if a fresh read no longer gives the same action. */
export async function sendApproved(
  key: AgentKey,
  rule: CarryRule,
  limits: Limits,
  approved: OrderPlan,
  rt: AgentRuntime,
  say: (s: string) => void = () => {},
): Promise<Receipt> {
  say('Reading Lighter again before signing…')
  const fresh = await readAndPropose(key.account, rule, limits, rt)
  if (!stillValid(approved, fresh.proposal)) throw new StaleProposalError(`The numbers changed, so nothing was sent. Now: ${fresh.proposal.reason}`)
  const plan = fresh.proposal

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
  const reading = await readAndPropose(key.account, rule, limits, rt)
  const p = reading.proposal
  if (!('side' in p)) return { reading }
  try {
    return { reading, receipt: await sendApproved(key, rule, limits, p, rt) }
  } catch (e) {
    if (e instanceof StaleProposalError) return { reading }
    throw e
  }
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
