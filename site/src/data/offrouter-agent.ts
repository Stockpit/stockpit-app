import { useEffect, useState } from 'react'

// Stockpit's market agent on OffRouter Studio (built 7 Dec 2026): it runs inside OffRouter's hardware enclave, reads
// every stock perp on Lighter every four hours and writes a short summary. It only reads; orders never go through it.
// Its standing is public: OffRouter serves it with CORS open, no key needed (read 8 Dec 2026).

export const OFFROUTER_AGENT_ID = '0x3ca045a0b56e544a6a62610f210af323'
export const OFFROUTER_AGENT_URL = `https://offrouter.org/agents/${OFFROUTER_AGENT_ID}`
export const OFFROUTER_PUBLIC_URL = `https://offrouter.org/v1/studio/agents/${OFFROUTER_AGENT_ID}/public`
/** OffRouter's own enclave attestation as JSON: an Intel TDX quote with its event log and VM config (read 9 Dec 2026). */
export const OFFROUTER_ATTESTATION_URL = 'https://offrouter.org/v1/gateway/attestation'
/** The schedule set in Studio. The public read does not carry it, so the next run is counted from the last one. */
export const RUN_EVERY_SEC = 4 * 3600
/** OffRouter credits are USDG, counted in its 6 decimals: "50000" is $0.05. */
const USDG_UNITS = 1e6
const REFRESH_MS = 60_000

export type AgentRun = {
  at: number
  /** 'scheduled': its four-hourly read. 'task': a test run we started. 'eval': a task the judge gave it. */
  kind: string
  ok: boolean
  steps: number
  /** USDG paid from the agent's own wallet for this run. */
  usd: number
  /** One receipt per model call, signed in the enclave. */
  receipts: string[]
  /** Why a run failed, as OffRouter words it ("model_502", "no_action"). */
  note: string | null
}

export type OffRouterAgent = {
  status: string
  model: string
  tools: string[]
  /** The agent's own wallet on Robinhood Chain, which pays for its runs. */
  wallet: string
  goodRuns: number
  failedRuns: number
  lastGoodRunAt: number | null
  judge: { score: number; passed: boolean; at: number; expiresAt: number | null; tasks: number; ownTasks: number } | null
  runs: AgentRun[]
}

type Raw = {
  status?: string
  model?: string
  tools?: string[]
  address?: string
  stats?: { good_runs?: number; failed_runs?: number; last_good_run_at?: number | null }
  evaluation?: { score?: number; passed?: boolean; at?: number; results?: { source?: string }[] } | null
  standing?: { working?: { expires_at?: number } }
  runs?: { at: number; kind: string; ok: boolean; steps?: number; spent?: string; receipts?: string[]; note?: string }[]
}

/** The public read, cut down to what the site shows. Runs come newest first, as OffRouter sends them. */
export function parseAgent(raw: Raw): OffRouterAgent {
  const e = raw.evaluation
  return {
    status: raw.status ?? 'unknown',
    model: raw.model ?? '',
    tools: raw.tools ?? [],
    wallet: raw.address ?? '',
    goodRuns: raw.stats?.good_runs ?? 0,
    failedRuns: raw.stats?.failed_runs ?? 0,
    lastGoodRunAt: raw.stats?.last_good_run_at ?? null,
    judge:
      e && typeof e.score === 'number' && typeof e.at === 'number'
        ? {
            score: e.score,
            passed: e.passed === true,
            at: e.at,
            expiresAt: raw.standing?.working?.expires_at ?? null,
            tasks: e.results?.length ?? 0,
            ownTasks: e.results?.filter((r) => r.source === 'builder').length ?? 0,
          }
        : null,
    runs: (raw.runs ?? []).map((r) => ({
      at: r.at,
      kind: r.kind,
      ok: r.ok,
      steps: r.steps ?? 0,
      usd: Number(r.spent ?? 0) / USDG_UNITS,
      receipts: r.receipts ?? [],
      note: r.note ?? null,
    })),
  }
}

/** "2h 5m", "40m", "under a minute". */
export function span(sec: number): string {
  const m = Math.floor(Math.max(0, sec) / 60)
  if (m < 1) return 'under a minute'
  const h = Math.floor(m / 60)
  return h ? `${h}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`
}

/** The line under the heading: awake or not, when it last worked, when it runs next. */
export function pulse(a: OffRouterAgent, nowSec: number): string[] {
  const bits = [a.status === 'active' ? 'Awake' : `Not running (${a.status})`]
  if (a.lastGoodRunAt) bits.push(`last good run ${span(nowSec - a.lastGoodRunAt)} ago`)
  const lastScheduled = a.runs.find((r) => r.kind === 'scheduled')
  if (a.status === 'active' && lastScheduled) {
    const left = lastScheduled.at + RUN_EVERY_SEC - nowSec
    bits.push(left > 0 ? `next run in ${span(left)}` : 'next run due now')
  }
  return bits
}

export const RUN_KIND: Record<string, string> = { scheduled: 'Scheduled read', task: 'Test task', eval: 'Judge task' }
const RUN_NOTE: Record<string, string> = { model_502: "the model's server failed", no_action: 'it ended without an answer' }

/** One run in words: "Scheduled read · 5 steps · $0.05" or "Scheduled read · failed: the model's server failed · $0.02". */
export function runLine(r: AgentRun): string {
  const what = RUN_KIND[r.kind] ?? r.kind
  const result = r.ok ? `${r.steps} step${r.steps === 1 ? '' : 's'}` : `failed: ${r.note ? (RUN_NOTE[r.note] ?? r.note) : 'no reason given'}`
  return `${what} · ${result} · $${r.usd.toFixed(2)}`
}

/** The JSON receipt itself: hashes and a signature, never what was asked or answered. */
export const receiptJsonUrl = (id: string) => `https://offrouter.org/v1/private/receipts/${encodeURIComponent(id)}`

export async function readOffRouterAgent(signal?: AbortSignal): Promise<OffRouterAgent> {
  const r = await fetch(OFFROUTER_PUBLIC_URL, { signal })
  if (!r.ok) throw new Error(`OffRouter: HTTP ${r.status}`)
  return parseAgent((await r.json()) as Raw)
}

/** The agent's standing, re-read every minute. A failed read keeps the last good one and says when it was. */
export function useOffRouterAgent(): { agent: OffRouterAgent | null; readAt: number | null; error: string | null } {
  const [state, setState] = useState<{ agent: OffRouterAgent | null; readAt: number | null; error: string | null }>({
    agent: null,
    readAt: null,
    error: null,
  })
  useEffect(() => {
    let alive = true
    const ctrl = new AbortController()
    const load = () =>
      readOffRouterAgent(ctrl.signal)
        .then((agent) => alive && setState({ agent, readAt: Date.now(), error: null }))
        .catch((e: unknown) => alive && !ctrl.signal.aborted && setState((s) => ({ ...s, error: e instanceof Error ? e.message : String(e) })))
    void load()
    const t = window.setInterval(load, REFRESH_MS)
    return () => {
      alive = false
      ctrl.abort()
      window.clearInterval(t)
    }
  }, [])
  return state
}

