import { nextNonce, sendTx, type LighterReply } from '@/data/lighter-account'
import { accountView, readMarketSpec, readTradingAccount, type TradingAccount } from '@/data/lighter-trading'
import type { SavedAgentKey } from '@/lib/agent-key-store'
import { closeOrder, propose, stillValid, type CarryRule, type Limits, type MarketSpec, type OrderPlan, type Proposal } from '@/lib/agent-rule'
import { dayStartEquity, type Receipt } from '@/lib/agent-store'
import { LIGHTER_CHAIN_ID, TX_TYPE } from '@/lib/lighter-chain'
import { activateAgentKey, signCancelMarket, signLeverage, signMarketOrder } from '@/lib/lighter-signer'

// "Ask first" runs in the browser: read Lighter, propose, and only after the user clicks Approve, read again, check
// again, sign with the agent key and send. Nothing here touches the wallet, and the key cannot withdraw or transfer.

export type Reading = { spec: MarketSpec; account: TradingAccount; proposal: Proposal; readAt: Date }

export async function readAndPropose(wallet: string, accountIndex: number, rule: CarryRule, limits: Limits): Promise<Reading> {
  const [spec, account] = await Promise.all([readMarketSpec(rule.market), readTradingAccount(accountIndex)])
  const view = accountView(account, dayStartEquity(wallet, account.equity))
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
async function send(what: string, txType: number, txInfo: string): Promise<Sent> {
  try {
    const r: LighterReply = await sendTx(txType, txInfo)
    return { what, code: r.code, message: r.message, txHash: r.tx_hash }
  } catch (e) {
    return { what, code: 0, message: `no answer from Lighter (${e instanceof Error ? e.message : String(e)}). Check the position.` }
  }
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function signer(key: SavedAgentKey) {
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
  wallet: string,
  key: SavedAgentKey,
  rule: CarryRule,
  limits: Limits,
  approved: OrderPlan,
  say: (s: string) => void,
): Promise<Receipt> {
  say('Reading Lighter again before signing…')
  const fresh = await readAndPropose(wallet, key.account, rule, limits)
  if (!stillValid(approved, fresh.proposal)) throw new Error(`The numbers changed, so nothing was sent. Now: ${fresh.proposal.reason}`)
  const plan = fresh.proposal

  say('Signing with the agent key…')
  const next = await signer(key)
  const sent: Sent[] = []
  if (plan.kind === 'open') {
    const lev = await send(`Leverage ${plan.leverage}x on ${plan.symbol}`, TX_TYPE.updateLeverage, await signLeverage(key.account, plan.market, plan.leverage, next()))
    sent.push(lev)
    if (lev.code !== 200) return receipt(plan, sent)
  }
  say('Sending the order to Lighter…')
  sent.push(await send(orderLabel(plan), TX_TYPE.createOrder, await signMarketOrder(key.account, plan, next())))

  await pause(2000)
  const after = await readTradingAccount(key.account).then((a) => describePosition(a, plan.market, plan.symbol)).catch(() => undefined)
  return { ...receipt(plan, sent), after }
}

function receipt(plan: OrderPlan, sent: Sent[]): Receipt {
  return { at: Date.now(), action: orderLabel(plan), reason: plan.reason, sent }
}

/**
 * Stop: cancel open orders and close the position in every market the key may trade. Closing uses reduce-only market
 * orders, so they can only shrink a position, never open or flip one.
 */
export async function stopAll(key: SavedAgentKey, say: (s: string) => void): Promise<Receipt> {
  say('Reading positions…')
  const account = await readTradingAccount(key.account)
  const next = await signer(key)
  const sent: Sent[] = []
  const touched: MarketSpec[] = []
  for (const market of key.markets) {
    const spec = await readMarketSpec(market)
    const p = account.positions.get(market)
    if (p?.openOrders || (p && p.base !== 0)) touched.push(spec)
    if (p?.openOrders) {
      say(`Cancelling ${spec.symbol} orders…`)
      sent.push(await send(`Cancel ${spec.symbol} orders`, TX_TYPE.cancelAllOrders, await signCancelMarket(key.account, market, next())))
    }
    if (p && p.base !== 0) {
      say(`Closing the ${spec.symbol} position…`)
      const close = closeOrder(spec, p.base, 1, 'You pressed Stop.')
      sent.push(await send(orderLabel(close), TX_TYPE.createOrder, await signMarketOrder(key.account, close, next())))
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
    reason: 'You pressed Stop.',
    sent,
    after,
  }
}
