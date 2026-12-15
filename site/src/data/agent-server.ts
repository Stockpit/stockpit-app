import type { SavedAgentKey } from '@/lib/agent-key-store'
import type { AgentKey, AgentMode, Guard, PublicAgent, Receipt, ServerAgent } from '@/lib/agent-run'
import type { CarryRule, Limits } from '@/lib/agent-rule'
import { loadSigner } from '@/lib/browser-signer-loader'
import { LIGHTER_CHAIN_ID } from '@/lib/lighter-chain'
import { activateAgentKey, createAuthToken } from '@/lib/lighter-signer'
import { walletRequest } from '@/lib/browser-wallet'
import { walletLoginMessage } from '@/lib/wallet-proof'

// The agent Worker (../agent). The agent belongs to the account (owner, 4 Dec 2026): our server keeps the sealed key in
// both modes, with the mode, rule, limits, status and receipts, so every browser the wallet signs in to shows the same
// agent. Every call after sign-in proves itself with a Lighter login token signed by the agent key, which the server
// checks with Lighter.

export type ServerState = { agent: ServerAgent | null; receipts?: Receipt[] }

/** An error from the agent server, with its HTTP status: 404 no agent, 403 Lighter refused the key, 409 the account's agent
 * uses another key, 410 key removed. */
export class AgentServerError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

/**
 * This browser's copy is no longer the account's agent: the user removed it ("Remove agent", maybe in another browser),
 * or the account's agent uses another key now. Signing in again gets the current one.
 */
export const keyGone = (e: unknown) => e instanceof AgentServerError && (e.status === 410 || e.status === 409)
/** Our server has no agent for this key (saved before 4 Dec 2026, or never saved). */
export const noServerAgent = (e: unknown) => e instanceof AgentServerError && e.status === 404

async function post<T = ServerState>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`/api/agent/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const j = (await r.json().catch(() => null)) as (T & { error?: string }) | null
  if (!r.ok || !j) throw new AgentServerError(j?.error ?? `The agent server answered ${r.status}.`, r.status)
  return j
}

async function proof(key: AgentKey) {
  await loadSigner()
  await activateAgentKey(key.seed, LIGHTER_CHAIN_ID, key.account, key.slot)
  return { account: key.account, slot: key.slot, token: await createAuthToken(key.account, key.slot) }
}

/**
 * Saves the key with the rule and limits on our server, as Ask first. `replace`: a key the user just made in setup, which
 * takes the place of any older agent on the account; without it our server refuses to swap the account's agent (409).
 */
export const saveAgent = (key: AgentKey, rule: CarryRule, limits: Limits, replace = false) =>
  post('save', { account: key.account, slot: key.slot, seed: key.seed, rule, limits, mode: 'ask', replace })

/**
 * Sign in: the wallet signs a plain message (no gas, sends nothing), the server checks it owns the account on Lighter and
 * answers the agent key, so this browser holds the same agent as the others. 404 when the account has no agent.
 */
export async function signIn(account: number, wallet: string): Promise<{ key: SavedAgentKey } & ServerState> {
  const message = walletLoginMessage(account, wallet, new Date())
  const signature = await walletRequest<string>('personal_sign', [message, wallet])
  const r = await post<{ key: { slot: number; seed: string; pubKey: string }; agent: ServerAgent; receipts: Receipt[] }>('sign-in', {
    account,
    message,
    signature,
  })
  const key: SavedAgentKey = {
    wallet: wallet.toLowerCase(),
    account,
    slot: r.key.slot,
    seed: r.key.seed,
    pubKey: r.key.pubKey,
    markets: r.agent.markets,
    validUntil: r.agent.validUntil,
    createdAt: r.agent.createdAt ?? Date.now(),
  }
  return { key, agent: r.agent, receipts: r.receipts }
}

/** The account's agent as anyone sees it without signing, or null when our server has none. */
export async function publicAgent(account: number, signal?: AbortSignal): Promise<PublicAgent | null> {
  const r = await fetch(`/api/agent/public?account=${account}`, { signal })
  const j = (await r.json().catch(() => null)) as { agent?: PublicAgent | null; error?: string } | null
  if (!r.ok || !j) throw new AgentServerError(j?.error ?? `The agent server answered ${r.status}.`, r.status)
  return j.agent ?? null
}

const signed = (path: 'status' | 'stop' | 'resume' | 'lock' | 'remove') => async (key: AgentKey) => post(path, await proof(key))

export const serverStatus = signed('status')
/** Stops everywhere: cancels orders, closes positions, and every page stops proposing. */
export const serverStop = signed('stop')
export const serverResume = signed('resume')
/** After "Lock again": the server reads the new markets and date from Lighter. */
export const syncLock = signed('lock')
/** Stops, then the server deletes the key for good. */
export const serverRemove = signed('remove')

export const setMode = async (key: AgentKey, mode: AgentMode, notRestricted = false) => post('mode', { ...(await proof(key)), mode, notRestricted })

export const saveServerRule = async (key: AgentKey, rule: CarryRule, limits: Limits) => post('rule', { ...(await proof(key)), rule, limits })

/**
 * Ask first, right before an approved order opens a position: our server takes over its exits, so they also run with every
 * page closed. It throws when our server cannot, and the caller then sends nothing: no position without its stop.
 */
export async function guardPosition(key: AgentKey, guard: Omit<Guard, 'at'>): Promise<ServerState> {
  try {
    return await post('guard', { ...(await proof(key)), guard })
  } catch (e) {
    throw new Error(`Nothing was sent: our server could not take over the stop for this position. ${e instanceof Error ? e.message : String(e)}`)
  }
}

/** What an Ask first page sent to Lighter, kept for every browser and the Telegram chat. */
export const postReceipt = async (key: AgentKey, receipt: Receipt) => post('receipt', { ...(await proof(key)), receipt })

/** A one-time t.me link (15 minutes) that makes @stockpitai_bot follow this agent in the chat that opens it. */
export const telegramLink = async (key: AgentKey) => post<{ url: string; expiresAt: number }>('telegram-link', await proof(key))
