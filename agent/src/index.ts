import { publicStatusBody, TEAM_ACCOUNT } from './public-status'
import { readStockMarkets } from '@/data/lighter-markets'
import { readMarketSpecs, readTradingAccount } from '@/data/lighter-trading'
import { readTokenBalance } from '@/data/token-balance'
import { carryRuleFrom, ruleProblemAcross, type CarryRule, type Limits } from '@/lib/agent-rule'
import { guardsFor, stopAll, type AgentKey, type AgentMode, type AgentRuntime, type Guard, type Receipt } from '@/lib/agent-run'
import { LIGHTER_CHAIN_ID } from '@/lib/lighter-chain'
import { isRestrictedCountry } from '@/lib/lighter-restricted'
import { activateAgentKey, createAuthToken } from '@/lib/lighter-signer'
import { personalSignSigner, readWalletLoginMessage, WALLET_LOGIN_MAX_AGE_MS } from '@/lib/wallet-proof'
import { askTick } from './ask-exits'
import { autopilotTick } from './autopilot-tick'
import { courierSend, type CourierEnv } from './courier'
import { KeyCheckError, readKeyLock, type KeyLock } from './lighter-key-check'
import { autopilotPause, HolderError, requireHolder, utcDay } from './holder'
import { ALERT_USAGE, checkAlerts, listText, MAX_ALERTS_PER_CHAT, parseAlert, setText } from './funding-alerts'
import { allAlerts, chatAlerts, putAlert, removeAlert, saveSteps } from './funding-alerts-store'
import { needsMore, readSummary, sendSummaries, SUMMARY_TIME, SUMMARY_TOKENS } from './daily-summary'
import { castVote, countVotes, voteCount, VoteError } from './vote'
import { firstRuleText, ruleChangeReceipt } from './rule-history'
import { makeNote, NOTE_EVERY_MIN } from './market-note'
import { askOffRouter, noModel } from './offrouter'
import { openSeed, sealSeed } from './seal'
import { bootSigner } from './signer-boot'
import { stopTick } from './stop-tick'
import { outageStep, pushBack, pushDown } from './outage'
import {
  addReceipt,
  agentByChat,
  beginStop,
  dayStart,
  getAgent,
  getGuards,
  getNote,
  isMuted,
  linkChat,
  muteChat,
  unmuteChat,
  lockIfChanged,
  noteIfChanged,
  outageIfChanged,
  putAgent,
  putGuard,
  putLinkCode,
  putNote,
  recentReceipts,
  removeAgent,
  replaceGuards,
  runningAgents,
  serverChats,
  setHolderDay,
  setMode,
  setRule,
  setStatus,
  setSummaryOff,
  takeLinkCode,
  toPublicView,
  toView,
  usdOn,
  wasRemoved,
  type AgentRow,
} from './store'
import { checkCourier, isHealthSlot, pushCourierDown } from './courier-health'
import { HELP, LINK_TTL_MS, linkUrl, marketsText, newLinkCode, NOT_LINKED, parseCommand, pushReceipt, pushStopped, receiptsText, RESUMED, statusText, STOPPED, UNKNOWN } from './telegram'

// The agent server (owner, 4 Dec 2026: the agent belongs to the Lighter account, not to a browser). /api/agent/* keeps
// each account's sealed key, rule, limits, mode, status and receipts, so every browser the wallet signs in to shows the
// same agent. A cron tick every minute runs the rule for agents on Autopilot. In "Ask first" an open page
// proposes, the user approves, and the page reports what it sent here; the same tick then runs the exits of what it opened
// (ask-exits.ts).

type Env = CourierEnv & {
  DB: D1Database
  AGENT_SEAL_KEY: string
  /** OffRouter prepaid key, for the shared market note only. Without it, code writes every note and nothing is spent. */
  OFFROUTER_KEY?: string
  /** @stockpitai_bot. Without both, the bot is off: no webhook, no messages, everything else works. */
  TELEGRAM_BOT_TOKEN?: string
  TELEGRAM_WEBHOOK_SECRET?: string
  /** The courier's Supabase project's public anon key. Only used for the daily check, to keep that project awake. */
  SUPABASE_ANON_KEY?: string
}

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

/** What every call answers with: the agent as stored now (without its seed) and its latest receipts. */
async function agentState(env: Env, account: number): Promise<Response> {
  const [row, guards, receipts] = await Promise.all([getAgent(env.DB, account), getGuards(env.DB, account), recentReceipts(env.DB, account)])
  return json(200, { agent: row ? toView(row, guards) : null, receipts })
}

class BadRequest extends Error {}
class NoAgent extends Error {}
/** The key was removed with "Remove agent"; a browser copy may not bring it back. */
class Gone extends Error {}
/** A request from a country Lighter does not serve. */
class Restricted extends Error {}
/** The account's agent on our server uses another key: this browser's copy is an old one and must not replace it. */
class Replaced extends Error {}

type Body = Record<string, unknown>

function readMode(v: unknown): AgentMode {
  if (v === 'ask' || v === 'server') return v
  throw new BadRequest('mode must be "ask" or "server"')
}

/** Orders from our server leave from Tokyo, so Lighter cannot see where the user is: refuse its restricted countries here. */
function refuseRestricted(req: Request, b: Body) {
  const country = (req as Request & { cf?: { country?: string } }).cf?.country ?? ''
  if (isRestrictedCountry(country)) throw new Restricted(`Lighter is not available in ${country}, so Stockpit cannot run an agent for you there.`)
  if (b.notRestricted !== true) throw new BadRequest('Confirm that you do not live in, and are not in, a country where Lighter is not available.')
}

function readReceipt(v: unknown): Receipt {
  const r = v as Record<string, unknown> | null
  if (!r || typeof r !== 'object' || typeof r.at !== 'number' || typeof r.action !== 'string' || typeof r.reason !== 'string' || !Array.isArray(r.sent))
    throw new BadRequest('receipt is malformed')
  if (JSON.stringify(r).length > 8000) throw new BadRequest('receipt is too long')
  return r as unknown as Receipt
}

/** The position an Ask first page is about to open, for our server to run its exits. */
function readGuard(v: unknown, markets: number[], now: number): Guard {
  const g = (v ?? {}) as Record<string, unknown>
  const market = int(g.market, 'guard.market')
  if (!markets.includes(market)) throw new BadRequest('That market is not one your agent key is locked to.')
  if (g.side !== 'long' && g.side !== 'short') throw new BadRequest('guard.side must be "long" or "short"')
  if (g.by !== 'rule' && g.by !== 'own') throw new BadRequest('guard.by must be "rule" or "own"')
  return { market, side: g.side, by: g.by, at: now }
}

const int = (v: unknown, name: string) => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) throw new BadRequest(`${name} must be a whole number`)
  return v
}
const num = (v: unknown, name: string) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new BadRequest(`${name} must be a number`)
  return v
}

function readRule(v: unknown): CarryRule {
  const r = carryRuleFrom(v)
  if ('error' in r) throw new BadRequest(r.error)
  return r.rule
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
 * Saves the agent key on our server, in either mode. The browser sends the seed with the rule, limits and mode; the server
 * rebuilds the key, logs in to Lighter with it, and keeps it only if Lighter shows it registered on that account and
 * locked to markets and a date. Setup saves it as Ask first; Autopilot also needs the country and $STOCKPIT checks.
 */
async function saveAgent(req: Request, b: Body, env: Env): Promise<Response> {
  const mode = readMode(b.mode ?? 'server')
  if (mode === 'server') refuseRestricted(req, b)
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
  if (await wasRemoved(env.DB, account, pubkey)) throw new Gone('This agent key was removed. Set up a new key in the Key & start step.')
  // Only a key the user just made in setup may take the place of the account's agent; an old browser copy may not.
  const current = await getAgent(env.DB, account)
  if (current && current.pubkey !== pubkey && b.replace !== true) throw new Replaced("This account's agent uses another key now. Sign in to open it.")
  // The rule runs on every market the key is locked to, so it must fit each of them (size, leverage cap).
  const [specs, acct] = await Promise.all([readMarketSpecs(lock.markets), readTradingAccount(account)])
  const problem = ruleProblemAcross(rule, specs, limits)
  if (problem) throw new BadRequest(problem)
  if (mode === 'server') await requireHolder(acct.wallet)

  const now = Date.now()
  // Before the new mode is stored: what our server traded on its own keeps its exits in Ask first.
  if (current && current.mode !== mode) await replaceGuards(env.DB, account, mode === 'ask' ? guardsFor(acct, lock.markets, now) : [])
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
      mode,
    },
    now,
  )
  if (mode === 'server') await setHolderDay(env.DB, { account, holder_day: null }, utcDay(now))
  const lockText = `Key #${slot}, locked to ${lock.markets.length} market(s) until ${new Date(lock.validUntil * 1000).toISOString().slice(0, 10)}.`
  await addReceipt(env.DB, account, { at: now, action: mode === 'server' ? 'Saved on our server: Autopilot' : 'Saved on our server: Ask first', reason: `${lockText}\n${firstRuleText(rule, limits, specs.map((s) => s.symbol))}`, sent: [] })
  return agentState(env, account)
}

/**
 * Sign in: the account's wallet signs a plain message (no gas, sends nothing) in a browser without the agent key. The
 * wallet must own the account on Lighter before anything about our server is said. Answers the key itself, so the
 * browser holds the same agent as every other one (owner, 4 Dec 2026), with the agent's state.
 */
async function signIn(b: Body, env: Env): Promise<Response> {
  const account = int(b.account, 'account')
  if (typeof b.message !== 'string' || typeof b.signature !== 'string') throw new BadRequest('message and signature are needed')
  const m = readWalletLoginMessage(b.message)
  if (!m || m.account !== account) throw new BadRequest('This is not a Stockpit sign-in message for that account.')
  if (Math.abs(Date.now() - m.at) > WALLET_LOGIN_MAX_AGE_MS) throw new BadRequest('This signature is too old or too far ahead. Sign again.')
  let signer: string
  try {
    signer = personalSignSigner(b.message, b.signature)
  } catch {
    throw new BadRequest('The signature could not be read.')
  }
  if (signer !== m.wallet) throw new KeyCheckError('The signature is not from the wallet the message names.')
  const owner = (await readTradingAccount(account)).wallet.toLowerCase()
  if (owner !== signer) throw new KeyCheckError(`This wallet does not own Lighter account #${account}.`)
  const row = await getAgent(env.DB, account)
  if (!row) throw new NoAgent('Our server has no agent for this account.')
  const seed = await openSeed(env.AGENT_SEAL_KEY, row.account, row.slot, row.seed_sealed)
  const [guards, receipts] = await Promise.all([getGuards(env.DB, account), recentReceipts(env.DB, account)])
  return json(200, { agent: toView(row, guards), receipts, key: { slot: row.slot, seed, pubKey: row.pubkey } })
}

/** GET /api/agent/status: the team agent and the latest note as anyone may see them, with proof links. Two D1 reads. */
async function publicStatus(env: Env): Promise<Response> {
  const [team, note] = await Promise.all([getAgent(env.DB, TEAM_ACCOUNT), getNote(env.DB)])
  const body = publicStatusBody(team ? toPublicView(team) : null, note, Date.now())
  return Response.json(body, { headers: { 'cache-control': 'public, max-age=60' } })
}

/** GET /api/agent/public?account=N: the agent as anyone may see it, or null. One D1 read, no write. */
async function publicAgent(req: Request, env: Env): Promise<Response> {
  const raw = new URL(req.url).searchParams.get('account') ?? ''
  if (!/^\d{1,15}$/.test(raw)) throw new BadRequest('account must be a whole number')
  const row = await getAgent(env.DB, Number(raw))
  return json(200, { agent: row ? toPublicView(row) : null })
}

/**
 * Every other call proves itself with a Lighter login token signed by the agent key, which every signed-in browser
 * holds. Lighter is asked first, so nobody can learn more than the public view without the key.
 */
async function authorized(b: Body, env: Env): Promise<{ row: AgentRow; lock: KeyLock }> {
  const account = int(b.account, 'account')
  const slot = int(b.slot, 'slot')
  if (typeof b.token !== 'string' || b.token.length === 0) throw new BadRequest('token is missing')
  const lock = await readKeyLock(account, slot, b.token)
  const row = await getAgent(env.DB, account)
  if (!row) throw new NoAgent('This account has no agent on the server.')
  // Lighter accepted this browser's key, so a different key on our server means this copy is an old one.
  if (row.slot !== slot || lock.pubkey !== row.pubkey) throw new Replaced("This account's agent uses another key now. Sign in to open it.")
  return { row, lock }
}

const telegramOn = (env: Env) => Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_WEBHOOK_SECRET)

/** Sends one message to a linked chat, unless it sent /stop. Never throws: a Telegram failure must not stop or retry a trade. */
async function tell(env: Env, chatId: string | null, text: string) {
  if (!chatId || !telegramOn(env)) return
  try {
    if (await isMuted(env.DB, chatId)) return
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    })
    if (!r.ok) console.log(JSON.stringify({ telegram: r.status }))
  } catch (e) {
    console.log(JSON.stringify({ telegram: e instanceof Error ? e.message : String(e) }))
  }
}

/** The reply to one message in a private chat. Reads only: nothing here signs or changes an agent's trading. */
async function answer(env: Env, chatId: string, text: string): Promise<string> {
  const c = parseCommand(text)
  if (c.cmd === 'help' || (c.cmd === 'start' && !c.code)) return HELP
  if (c.cmd === 'start' && c.code) {
    const account = await takeLinkCode(env.DB, c.code, Date.now())
    if (account === null) return 'This link has expired or was already used. Make a new one in the app: press Change next to Mode, then Connect Telegram.'
    if (!(await getAgent(env.DB, account))) return 'That agent is no longer on the server, so there is nothing to follow.'
    await linkChat(env.DB, account, chatId)
    await unmuteChat(env.DB, chatId)
    return `Linked to the agent for Lighter account #${account}. You will get a message whenever it sends orders or stops.\n\nSend /status to see it now.`
  }
  if (c.cmd === 'stop') {
    await muteChat(env.DB, chatId, Date.now())
    return STOPPED
  }
  if (c.cmd === 'resume') {
    await unmuteChat(env.DB, chatId)
    return RESUMED
  }
  if (c.cmd === 'markets') {
    const { markets, readAt } = await readStockMarkets()
    return marketsText(markets, readAt)
  }
  if (c.cmd === 'alert') {
    const a = parseAlert(c.args)
    if (!a) return ALERT_USAGE
    const { markets } = await readStockMarkets()
    const m = markets.find((x) => x.symbol.toUpperCase() === a.symbol)
    if (!m) return `Lighter Robinhood has no stock perp called ${a.symbol}. /markets shows some that do.`
    if (!(await putAlert(env.DB, chatId, a.symbol, a.apr, Date.now()))) return `You already have ${MAX_ALERTS_PER_CHAT} alerts. Remove one with /unalert first.`
    return setText(a.symbol, a.apr, m.fundingAprPct)
  }
  if (c.cmd === 'alerts') return listText(await chatAlerts(env.DB, chatId))
  if (c.cmd === 'unalert') {
    if (!c.symbol) return 'Send /unalert and a symbol, like /unalert NVDA. /alerts lists yours.'
    await removeAlert(env.DB, chatId, c.symbol)
    return `No more ${c.symbol} alert. /alerts lists the rest.`
  }
  if (c.cmd === 'unknown') return UNKNOWN
  const row = await agentByChat(env.DB, chatId)
  if (!row) return NOT_LINKED
  if (c.cmd === 'summary') {
    if (c.set === 'off') {
      await setSummaryOff(env.DB, row.account, true)
      return 'No more daily summary. Orders, stops and alerts still arrive. /summary on brings it back.'
    }
    const held = await readTokenBalance(row.wallet)
    if (held < SUMMARY_TOKENS) return needsMore(held)
    if (c.set === 'on') {
      await setSummaryOff(env.DB, row.account, false)
      return `Daily summary on. It arrives every day at ${SUMMARY_TIME}.`
    }
    return readSummary(row, Date.now())
  }
  if (c.cmd === 'receipts') return receiptsText(await recentReceipts(env.DB, row.account, 5))
  const view = toView(row)
  const [specs, account] = await Promise.all([readMarketSpecs(view.markets).catch(() => null), readTradingAccount(row.account).catch(() => null)])
  return statusText(view, specs ?? view.markets.map((id) => ({ id, symbol: `#${id}` })), account, new Date())
}

/** Compares in constant time, so the answer's timing says nothing about how much of a guess was right. */
function sameSecret(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given)
  const b = new TextEncoder().encode(expected)
  let diff = a.length ^ b.length
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i]
  return diff === 0
}

/** Telegram's webhook. The reply rides on the webhook's own answer, so a command costs one request. */
async function telegramWebhook(req: Request, env: Env): Promise<Response> {
  if (!telegramOn(env)) return json(404, { error: 'unknown path' })
  if (!sameSecret(req.headers.get('x-telegram-bot-api-secret-token') ?? '', env.TELEGRAM_WEBHOOK_SECRET!)) return json(401, { error: 'bad secret' })
  const u = (await req.json()) as { message?: { chat?: { id: number; type?: string }; text?: string } }
  const chat = u.message?.chat
  const text = u.message?.text
  if (!chat || typeof text !== 'string') return json(200, {})
  const reply =
    chat.type === 'private'
      ? await answer(env, String(chat.id), text).catch((e) => `Could not read that right now: ${e instanceof Error ? e.message : String(e)}`)
      : 'Stockpit only talks in a private chat, so your agent stays yours. Message me directly.'
  return json(200, { method: 'sendMessage', chat_id: chat.id, text: reply, disable_web_page_preview: true })
}

/** Every 15 minutes: one Lighter read against every funding alert. Writes and messages only for alerts that changed. */
async function runFundingAlerts(env: Env) {
  try {
    const alerts = await allAlerts(env.DB)
    if (!alerts.length || !telegramOn(env)) return
    const { markets, readAt } = await readStockMarkets()
    const steps = checkAlerts(alerts, markets, readAt)
    await saveSteps(env.DB, steps)
    for (const s of steps) if (s.fire) await tell(env, s.alert.chatId, s.fire)
    if (steps.length) console.log(JSON.stringify({ alerts: alerts.length, changed: steps.length, fired: steps.filter((s) => s.fire).length }))
  } catch (e) {
    console.log(JSON.stringify({ alerts: e instanceof Error ? e.message : String(e) }))
  }
}

/**
 * The shared market note for /app: the same for everyone, so anyone may read it. Cached for a minute at the edge; the
 * note itself changes every 15 minutes.
 */
async function marketNote(env: Env): Promise<Response> {
  const n = await getNote(env.DB)
  const note = n && {
    text: n.text,
    source: n.source,
    paused: n.paused === 1,
    facts: JSON.parse(n.facts) as string[],
    readAt: n.read_at,
    madeAt: n.made_at,
    receipt: n.receipt,
  }
  return Response.json({ note }, { headers: { 'cache-control': 'public, max-age=60' } })
}

/** Every 15 minutes: read every stock perp, write the shared note, book its dollars. Never throws into the agent ticks. */
async function writeMarketNote(env: Env, now: number) {
  try {
    const day = new Date(now).toISOString().slice(0, 10)
    const [{ markets, readAt }, prevRow, used] = await Promise.all([readStockMarkets(), getNote(env.DB), usdOn(env.DB, day)])
    const prev = prevRow && { snapshot: JSON.parse(prevRow.snapshot) as Record<string, number>, readAt: prevRow.read_at }
    const ask = env.OFFROUTER_KEY ? askOffRouter(env.OFFROUTER_KEY) : noModel
    const n = await makeNote(markets, readAt.getTime(), prev, used, ask)
    const row = { text: n.text, source: n.source, paused: n.paused ? 1 : 0, facts: JSON.stringify(n.facts), snapshot: JSON.stringify(n.snapshot), read_at: n.readAt, receipt: n.receipt }
    await putNote(env.DB, row, n.usd, day, Date.now())
    console.log(JSON.stringify({ note: n.source, paused: n.paused, usd: n.usd, usedToday: used + n.usd, receipt: n.receipt }))
  } catch (e) {
    console.log(JSON.stringify({ note: 'failed', error: e instanceof Error ? e.message : String(e) }))
  }
}

async function route(req: Request, env: Env): Promise<Response> {
  const path = new URL(req.url).pathname
  if (req.method === 'GET' && path === '/api/agent/market-note') return marketNote(env)
  if (req.method === 'GET' && path === '/api/agent/public') return publicAgent(req, env)
  if (req.method === 'GET' && path === '/api/agent/status') return publicStatus(env)
  if (req.method === 'GET' && path === '/api/agent/vote') return Response.json(await voteCount(env.DB, Date.now()), { headers: { 'cache-control': 'public, max-age=15' } })
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  if (path === '/telegram') return telegramWebhook(req, env)
  const b = (await req.json()) as Body
  if (path === '/api/agent/save') return saveAgent(req, b, env)
  if (path === '/api/agent/sign-in') return signIn(b, env)
  if (path === '/api/agent/vote') return json(200, await castVote(env.DB, b, Date.now()))

  const { row, lock } = await authorized(b, env)
  const now = Date.now()
  if (path === '/api/agent/status') {
    return agentState(env, row.account)
  }
  if (path === '/api/agent/stop') {
    // In both modes: the server holds the key, so Stop works from any browser and stops every page's proposals too.
    // What cannot be closed right now is closed by the tick: the answer says so instead of failing halfway.
    await beginStop(env.DB, row.account, now)
    await stopTick(env.DB, row, await agentKey(env, row), runtime(env, row), (text) => tell(env, row.chat_id, text), now, true)
    return agentState(env, row.account)
  }
  if (path === '/api/agent/resume') {
    if (row.valid_until <= now / 1000) throw new KeyCheckError('The key has expired. Lock it again in the Key & start step.')
    // Never refused for a low balance: a position may be open, and its exits run only while the agent does.
    const paused = row.mode === 'server' ? await autopilotPause(env.DB, row, now) : null
    await setStatus(env.DB, row.account, 'running', paused ?? 'Started again by you.', now)
    return agentState(env, row.account)
  }
  if (path === '/api/agent/mode') {
    const mode = readMode(b.mode)
    if (mode === row.mode) return agentState(env, row.account)
    if (mode === 'server') {
      refuseRestricted(req, b)
      const problem = ruleProblemAcross(JSON.parse(row.rule), await readMarketSpecs(lock.markets), JSON.parse(row.limits))
      if (problem) throw new BadRequest(problem)
      await requireHolder(row.wallet)
      await setHolderDay(env.DB, row, utcDay(now))
      await setMode(env.DB, row.account, 'server', 'running', 'Autopilot is on.', now)
      await replaceGuards(env.DB, row.account, [])
    } else {
      // Guards first: if the switch failed halfway, an open position would be left without its exits.
      await replaceGuards(env.DB, row.account, guardsFor(await readTradingAccount(row.account), lock.markets, now))
      await setMode(env.DB, row.account, 'ask', row.status, 'Ask first: an open page proposes, you approve, and our server runs the exits.', now)
    }
    await addReceipt(env.DB, row.account, { at: now, action: mode === 'server' ? 'Switched to Autopilot' : 'Switched to Ask first', reason: 'Changed by you.', sent: [] })
    return agentState(env, row.account)
  }
  if (path === '/api/agent/rule') {
    const rule = readRule(b.rule)
    const limits = readLimits(b.limits)
    const specs = await readMarketSpecs(lock.markets)
    const problem = ruleProblemAcross(rule, specs, limits)
    if (problem) throw new BadRequest(problem)
    const change = ruleChangeReceipt({ rule: JSON.parse(row.rule), limits: JSON.parse(row.limits) }, { rule, limits }, specs.map((s) => s.symbol), now)
    if (!change) return agentState(env, row.account)
    await setRule(env.DB, row.account, JSON.stringify(rule), JSON.stringify(limits), now)
    await addReceipt(env.DB, row.account, change)
    return agentState(env, row.account)
  }
  if (path === '/api/agent/guard') {
    // An Ask first page asks this before it sends an approved open, so no position starts without our server on its exits.
    if (row.mode !== 'ask') throw new BadRequest('This agent is not in Ask first any more.')
    if (row.status !== 'running') throw new BadRequest('This agent is stopped. Press Start again first.')
    await putGuard(env.DB, row.account, readGuard(b.guard, lock.markets, now))
    return agentState(env, row.account)
  }
  if (path === '/api/agent/receipt') {
    // What an Ask first page sent to Lighter, so every browser and the Telegram chat see it.
    const receipt = readReceipt(b.receipt)
    await addReceipt(env.DB, row.account, receipt)
    await tell(env, row.chat_id, pushReceipt(receipt))
    return agentState(env, row.account)
  }
  if (path === '/api/agent/lock') {
    // After "Lock again": the markets and date as Lighter shows them now.
    await lockIfChanged(env.DB, row, lock.markets, lock.validUntil, now)
    return agentState(env, row.account)
  }
  if (path === '/api/agent/telegram-link') {
    if (!telegramOn(env)) return json(503, { error: 'Telegram is not switched on for this server yet.' })
    const code = newLinkCode()
    const expires = now + LINK_TTL_MS
    await putLinkCode(env.DB, code, row.account, expires, now)
    return json(200, { url: linkUrl(code), expiresAt: expires })
  }
  if (path === '/api/agent/remove') {
    // Stop first (cancel orders, close positions), then forget the key for good. Receipts stay so the history adds up.
    const { receipt } = await stopAll(await agentKey(env, row), runtime(env, row), undefined, 'You removed the agent.')
    await addReceipt(env.DB, row.account, receipt)
    await removeAgent(env.DB, row.account, row.pubkey, now)
    return json(200, { agent: null, receipts: [] })
  }
  return json(404, { error: 'unknown path' })
}

/** Tracks whether the agent could run this minute and tells the chat when that changes for long enough. Never throws. */
async function trackOutage(env: Env, row: AgentRow, ok: boolean, now: number, why = '') {
  try {
    const since = row.failing_since
    const step = outageStep({ since, told: row.failing_told === 1 }, ok, now)
    await outageIfChanged(env.DB, row, step.next.since, step.next.told)
    if (step.tell === 'down' && since !== null) await tell(env, row.chat_id, pushDown(since, now, why))
    if (step.tell === 'back' && since !== null) await tell(env, row.chat_id, pushBack(since, now))
  } catch (e) {
    console.log(JSON.stringify({ outage: e instanceof Error ? e.message : String(e) }))
  }
}

/** The daily courier check. Silent when the courier answers; otherwise every chat that depends on it hears why. Never throws. */
async function runCourierHealth(env: Env) {
  try {
    const h = await checkCourier(env)
    console.log(JSON.stringify({ courier_check: h.ok ? 'ok' : h.why }))
    if (h.ok) return
    for (const chat of await serverChats(env.DB)) await tell(env, chat, pushCourierDown(h.why))
  } catch (e) {
    console.log(JSON.stringify({ courier_check_error: e instanceof Error ? e.message : String(e) }))
  }
}

/** What holders get on the clock: the daily summary, and the last count once the vote has closed. Never throws. */
async function runHolderExtras(env: Env, now: number) {
  try {
    if (telegramOn(env)) await sendSummaries(env.DB, now, (chatId, text) => tell(env, chatId, text))
    await countVotes(env.DB, now)
  } catch (e) {
    console.log(JSON.stringify({ holder_extras: e instanceof Error ? e.message : String(e) }))
  }
}

/** One tick for one agent. Never throws: whatever happens ends up in the agent's note. */
async function tick(env: Env, row: AgentRow) {
  const now = Date.now()
  try {
    if (row.valid_until <= now / 1000) {
      const note = 'The key expired, so the agent stopped and cannot close positions. Lock it again in the Key & start step, then press Start again.'
      await setStatus(env.DB, row.account, 'stopped', note, now)
      await tell(env, row.chat_id, pushStopped(note))
      return
    }
    const run = row.stopping ? stopTick : row.mode === 'ask' ? askTick : autopilotTick
    await run(env.DB, row, await agentKey(env, row), runtime(env, row), (text) => tell(env, row.chat_id, text), now)
    await trackOutage(env, row, true, now)
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e)
    await noteIfChanged(env.DB, row, `Could not run this minute: ${why}`, now)
    await trackOutage(env, row, false, now, why)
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
      if (e instanceof Gone) return json(410, { error: e.message })
      if (e instanceof Replaced) return json(409, { error: e.message })
      if (e instanceof Restricted) return json(451, { error: e.message })
      if (e instanceof VoteError) return json(e.status, { error: e.message })
      if (e instanceof HolderError) return json(e.status, { error: e.message })
      if (e instanceof SyntaxError) return json(400, { error: 'body must be JSON' })
      console.log(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }))
      return json(500, { error: 'Something went wrong on the server.' })
    }
  },

  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    // The note runs beside the agents, so a slow model answer never delays a trade.
    if (new Date(event.scheduledTime).getUTCMinutes() % NOTE_EVERY_MIN === 0) {
      ctx.waitUntil(writeMarketNote(env, event.scheduledTime))
      ctx.waitUntil(runFundingAlerts(env))
    }
    if (isHealthSlot(event.scheduledTime)) ctx.waitUntil(runCourierHealth(env))
    ctx.waitUntil(runHolderExtras(env, event.scheduledTime))
    const rows = await runningAgents(env.DB)
    // One at a time: the signer holds one active key per account and each tick reads Lighter a few times.
    ctx.waitUntil((async () => {
      for (const row of rows) await tick(env, row)
    })())
  },
}

