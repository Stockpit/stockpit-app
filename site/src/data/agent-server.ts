import type { AgentKey, Receipt, ServerAgent } from '@/lib/agent-run'
import type { CarryRule, Limits } from '@/lib/agent-rule'
import { loadSigner } from '@/lib/browser-signer-loader'
import { LIGHTER_CHAIN_ID } from '@/lib/lighter-chain'
import { activateAgentKey, createAuthToken } from '@/lib/lighter-signer'

// "Run on its own": the agent Worker (../agent). The hand-over sends the agent key's seed; every later call proves
// itself with a Lighter login token signed by that key, which the server checks with Lighter.

export type ServerState = { agent: ServerAgent | null; receipts?: Receipt[] }

/** An error from the agent server, with its HTTP status: 404 no agent here, 403 Lighter did not accept the key. */
export class AgentServerError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

async function post<T = ServerState>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`/api/agent/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const j = (await r.json().catch(() => null)) as (T & { error?: string }) | null
  if (!r.ok || !j) throw new AgentServerError(j?.error ?? `The agent server answered ${r.status}.`, r.status)
  return j
}

/**
 * The server cannot be trading with this key: it holds no agent for it (404), or Lighter no longer accepts the key
 * (403), so any order the server signed would be refused too. Only then may the browser take the key back without
 * the server's confirmation. Anything else (server down, network) keeps the key on the server.
 */
export const serverCannotTrade = (e: unknown) => e instanceof AgentServerError && (e.status === 404 || e.status === 403)

async function token(key: AgentKey) {
  await loadSigner()
  await activateAgentKey(key.seed, LIGHTER_CHAIN_ID, key.account, key.slot)
  return createAuthToken(key.account, key.slot)
}

/** `notRestricted`: the user ticked that they do not live in, and are not in, a country Lighter excludes. */
export const handOver = (key: AgentKey, rule: CarryRule, limits: Limits, notRestricted: boolean) =>
  post('hand-over', { account: key.account, slot: key.slot, seed: key.seed, rule, limits, notRestricted })

const signed = (path: 'status' | 'stop' | 'resume' | 'forget') => async (key: AgentKey) =>
  post(path, { account: key.account, slot: key.slot, token: await token(key) })

export const serverStatus = signed('status')
export const serverStop = signed('stop')
export const serverResume = signed('resume')
export const serverForget = signed('forget')

/** A one-time t.me link (15 minutes) that makes @stockpitai_bot follow this agent in the chat that opens it. */
export const telegramLink = async (key: AgentKey) =>
  post<{ url: string; expiresAt: number }>('telegram-link', { account: key.account, slot: key.slot, token: await token(key) })
