import { readMarketSpec, readTradingAccount } from '@/data/lighter-trading'
import { ruleProblem, type CarryRule, type Limits } from '@/lib/agent-rule'
import { runOnce, stopAll, type AgentKey, type AgentRuntime } from '@/lib/agent-run'
import { LIGHTER_CHAIN_ID } from '@/lib/lighter-chain'
import { isRestrictedCountry } from '@/lib/lighter-restricted'
import { activateAgentKey, createAuthToken } from '@/lib/lighter-signer'
import { courierSend, type CourierEnv } from './courier'
import { KeyCheckError, readKeyLock } from './lighter-key-check'
import { openSeed, sealSeed } from './seal'
import { bootSigner } from './signer-boot'
import { addReceipt, dayStart, forgetAgent, getAgent, noteIfChanged, putAgent, recentReceipts, runningAgents, setStatus, toView, type AgentRow } from './store'

// "Run on its own": /api/agent/* for the site, and a cron tick every minute that runs each running agent's rule.

type Env = CourierEnv & { DB: D1Database; AGENT_SEAL_KEY: string }

// Orders leave from Tokyo, so Lighter cannot see where the user is. Stockpit refuses Lighter's restricted countries
// itself: by the request's country, and by the user's own statement (the terms test residence, not only location).

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

/** What every call answers with: the agent as stored now (without its seed) and its latest receipts. */
async function agentState(env: Env, account: number): Promise<Response> {
  const row = await getAgent(env.DB, account)
  return json(200, { agent: row ? toView(row) : null, receipts: await recentReceipts(env.DB, account) })
}

class BadRequest extends Error {}
class NoAgent extends Error {}

const int = (v: unknown, name: string) => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) throw new BadRequest(`${name} must be a whole number`)
  return v
}
const num = (v: unknown, name: string) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new BadRequest(`${name} must be a number`)
  return v
}

function readRule(v: unknown): CarryRule {
  const r = (v ?? {}) as Record<string, unknown>
  return {
    market: int(r.market, 'rule.market'),
    enterAprPct: num(r.enterAprPct, 'rule.enterAprPct'),
    exitAprPct: num(r.exitAprPct, 'rule.exitAprPct'),
    sizeUsd: num(r.sizeUsd, 'rule.sizeUsd'),
    leverage: num(r.leverage, 'rule.leverage'),
    stopLossPct: num(r.stopLossPct, 'rule.stopLossPct'),
  }
}

function readLimits(v: unknown): Limits {
  const l = (v ?? {}) as Record<string, unknown>
  const limits = { maxPositionUsd: num(l.maxPositionUsd, 'limits.maxPositionUsd'), dailyLossPct: num(l.dailyLossPct, 'limits.dailyLossPct') }
  if (limits.maxPositionUsd < 10 || limits.dailyLossPct <= 0 || limits.dailyLossPct > 100) throw new BadRequest('limits are out of range')
  return limits
}

function runtime(env: Env, row: AgentRow): AgentRuntime {
  return { ready: bootSigner, sendTx: courierSend(env), dayStart: (equity) => dayStart(env.DB, row, equity, new Date()) }
}

async function agentKey(env: Env, row: AgentRow): Promise<AgentKey> {
  return { account: row.account, slot: row.slot, seed: await openSeed(env.AGENT_SEAL_KEY, row.account, row.slot, row.seed_sealed), markets: JSON.parse(row.markets) }
}

/**
 * Hand-over: the browser sends the agent key's seed with the rule and limits. The server rebuilds the key, logs in to
 * Lighter with it, and keeps it only if Lighter shows it registered on that account and locked to markets and a date.
 */
async function handOver(req: Request, env: Env): Promise<Response> {
  const country = (req as Request & { cf?: { country?: string } }).cf?.country ?? ''
  if (isRestrictedCountry(country)) return json(451, { error: `Lighter is not available in ${country}, so Stockpit cannot run an agent for you there.` })

  const b = (await req.json()) as Record<string, unknown>
  if (b.notRestricted !== true) throw new BadRequest('Confirm that you do not live in, and are not in, a country where Lighter is not available.')
  const account = int(b.account, 'account')
  const slot = int(b.slot, 'slot')
  const seed = typeof b.seed === 'string' ? b.seed.replace(/^0x/, '').toLowerCase() : ''
  if (!/^[0-9a-f]{64}$/.test(seed)) throw new BadRequest('seed must be 32 bytes in hex')
  const rule = readRule(b.rule)
  const limits = readLimits(b.limits)

  await bootSigner()
  const pubkey = await activateAgentKey(seed, LIGHTER_CHAIN_ID, account, slot)
  const lock = await readKeyLock(account, slot, await createAuthToken(account, slot))
  if (lock.pubkey !== pubkey) throw new KeyCheckError('This key is not the one Lighter holds at that slot.')
  if (!lock.markets.includes(rule.market)) throw new KeyCheckError('The rule trades a market the key is not locked to.')

  const [spec, acct] = await Promise.all([readMarketSpec(rule.market), readTradingAccount(account)])
  const problem = ruleProblem(rule, spec, limits)
  if (problem) throw new BadRequest(problem)

  const now = Date.now()
  await putAgent(
    env.DB,
    {
      account,
      wallet: acct.wallet,
      slot,
      pubkey,
      seed_sealed: await sealSeed(env.AGENT_SEAL_KEY, account, slot, seed),
      markets: JSON.stringify(lock.markets),
      valid_until: lock.validUntil,
      rule: JSON.stringify(rule),
      limits: JSON.stringify(limits),
      status: 'running',
    },
    now,
  )
  await addReceipt(env.DB, account, { at: now, action: 'Handed to the server: running on its own', reason: `Key #${slot}, locked to ${lock.markets.length} market(s) until ${new Date(lock.validUntil * 1000).toISOString().slice(0, 10)}.`, sent: [] })
  return agentState(env, account)
}

/** Every other call proves itself the same way: a login token signed by the same key the server holds. */
async function authorized(req: Request, env: Env): Promise<AgentRow> {
  const b = (await req.json()) as Record<string, unknown>
  const account = int(b.account, 'account')
  const slot = int(b.slot, 'slot')
  if (typeof b.token !== 'string' || b.token.length === 0) throw new BadRequest('token is missing')
  // Lighter first, so nobody can learn whether an account has an agent here without holding its key.
  const lock = await readKeyLock(account, slot, b.token)
  const row = await getAgent(env.DB, account)
  if (!row || row.slot !== slot) throw new NoAgent('This account has no agent on the server.')
  if (lock.pubkey !== row.pubkey) throw new KeyCheckError('The key on Lighter changed since it was handed over.')
  return row
}

async function route(req: Request, env: Env): Promise<Response> {
  const path = new URL(req.url).pathname
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  if (path === '/api/agent/hand-over') return handOver(req, env)

  const row = await authorized(req, env)
  const now = Date.now()
  if (path === '/api/agent/status') {
    return agentState(env, row.account)
  }
  if (path === '/api/agent/stop') {
    await setStatus(env.DB, row.account, 'stopped', 'Stopped by you.', now)
    const r = await stopAll(await agentKey(env, row), runtime(env, row))
    await addReceipt(env.DB, row.account, r)
    return agentState(env, row.account)
  }
  if (path === '/api/agent/resume') {
    if (row.valid_until <= now / 1000) throw new KeyCheckError('The key has expired. Lock it again in step 4 and hand it over again.')
    await setStatus(env.DB, row.account, 'running', 'Started again by you.', now)
    return agentState(env, row.account)
  }
  if (path === '/api/agent/forget') {
    // The seed is deleted. Receipts stay so the history still adds up.
    await forgetAgent(env.DB, row.account)
    return json(200, { agent: null })
  }
  return json(404, { error: 'unknown path' })
}

/** One tick for one agent. Never throws: whatever happens ends up in the agent's note. */
async function tick(env: Env, row: AgentRow) {
  const now = Date.now()
  try {
    if (row.valid_until <= now / 1000) {
      await setStatus(env.DB, row.account, 'stopped', 'The key expired, so the agent stopped. Lock it again in step 4 and hand it over again.', now)
      return
    }
    const { reading, receipt } = await runOnce(await agentKey(env, row), JSON.parse(row.rule), JSON.parse(row.limits), runtime(env, row))
    if (!receipt) return await noteIfChanged(env.DB, row, reading.proposal.reason, now)
    await addReceipt(env.DB, row.account, receipt)
    if (receipt.sent.every((s) => s.code === 200)) return await noteIfChanged(env.DB, row, `Sent: ${receipt.action}.`, now)
    // Anything not accepted (refused, or no answer) stops the agent instead of retrying every minute: a refusal such as
    // "not enough margin" would repeat, and an unanswered send may have landed. The user looks, then presses Start.
    await setStatus(env.DB, row.account, 'stopped', `Stopped: Lighter did not accept "${receipt.action}". See the receipt, then press Start again.`, now)
  } catch (e) {
    await noteIfChanged(env.DB, row, `Could not run this minute: ${e instanceof Error ? e.message : String(e)}`, now)
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      return await route(req, env)
    } catch (e) {
      if (e instanceof BadRequest) return json(400, { error: e.message })
      if (e instanceof NoAgent) return json(404, { error: e.message })
      if (e instanceof KeyCheckError) return json(403, { error: e.message })
      if (e instanceof SyntaxError) return json(400, { error: 'body must be JSON' })
      console.log(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }))
      return json(500, { error: 'Something went wrong on the server.' })
    }
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const rows = await runningAgents(env.DB)
    // One at a time: the signer holds one active key per account and each tick reads Lighter a few times.
    ctx.waitUntil((async () => {
      for (const row of rows) await tick(env, row)
    })())
  },
}

