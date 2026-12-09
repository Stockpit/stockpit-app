import { receiptUrl } from '@/data/market-note'
import { OFFROUTER_AGENT_URL, pulse, runLine, type AgentRun, type OffRouterAgent } from '@/data/offrouter-agent'
import { clock, dayDate, dayTime } from '@/lib/us-time'

// What the site shows of Stockpit's market agent on OffRouter: the two layers it is built on, its live standing, and
// its runs with the receipts the enclave signed. Shared by the home section, the top of /docs and the footer.

/** Trades on Lighter, AI on OffRouter: both official marks, each linking to where it can be checked. */
export function BuiltOnRow({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const h = size === 'sm' ? 32 : 44
  return (
    <div className={`built-on is-${size}`}>
      <a href="https://lighter.xyz" target="_blank" rel="noopener noreferrer">
        <img src="/logos/built-on-lighter.svg" alt="Built on Lighter" height={h} width={Math.round((h * 701) / 192)} />
      </a>
      <a href={OFFROUTER_AGENT_URL} className="built-on-offrouter" target="_blank" rel="noopener noreferrer">
        <img src="/logos/offrouter.svg" alt="" width={h * 0.62} height={h * 0.62} />
        <span>
          <span className="built-on-kicker">AI on</span> OffRouter
        </span>
      </a>
    </div>
  )
}

/** "Awake · last good run 2h ago · next run in 1h 55m", or why there is nothing to show. */
export function AgentPulse({ agent, readAt, error }: { agent: OffRouterAgent | null; readAt: number | null; error: string | null }) {
  if (!agent) return <p className="agent-pulse">{error ? 'OffRouter is not answering right now.' : 'Reading OffRouter…'}</p>
  return (
    <p className="agent-pulse">
      <span className={`agent-pulse-dot${agent.status === 'active' ? ' is-on' : ''}`} aria-hidden />
      {pulse(agent, Math.floor(Date.now() / 1000)).join(' · ')}
      {error && readAt && <span className="text-muted"> · OffRouter is not answering, read at {clock(readAt)}</span>}
    </p>
  )
}

/** The judge's line: a score that has run out says so instead of being shown as current. */
export function judgeText(agent: OffRouterAgent | null, nowMs = Date.now()): string {
  const j = agent?.judge
  if (!j) return 'No score yet.'
  const fresh = j.tasks - j.ownTasks
  const tasks = `A private judge gave it ${j.tasks} tasks, ${fresh} of them picked by the judge and never seen before. 70 passes.`
  if (j.expiresAt && j.expiresAt * 1000 < nowMs) return `${tasks} The score from ${dayDate(j.at * 1000)} ran out on ${dayDate(j.expiresAt * 1000)}, so it has to be judged again.`
  return `${tasks} Scored ${dayDate(j.at * 1000)}${j.expiresAt ? `, good until ${dayDate(j.expiresAt * 1000)}` : ''}.`
}

/** Runs newest first. Each model call in a run has a receipt; the link opens OffRouter's check of its signature. */
export function AgentRuns({ runs }: { runs: AgentRun[] | null }) {
  if (!runs) return <p className="setup-why">No data yet.</p>
  if (!runs.length) return <p className="setup-why">No runs yet.</p>
  return (
    <ol className="agent-receipts">
      {runs.map((r) => (
        <li key={`${r.at}-${r.kind}`} className="agent-receipt">
          <p className="agent-receipt-head">{dayTime(r.at * 1000)}</p>
          <p className={r.ok ? 'is-ok-line' : 'is-refused-line'}>{runLine(r)}</p>
          {r.receipts.length > 0 && (
            <p className="agent-run-receipts">
              Receipts:{' '}
              {r.receipts.map((id, i) => (
                <a key={id} href={receiptUrl(id)} target="_blank" rel="noopener noreferrer" aria-label={`Check receipt ${id}`}>
                  {i + 1}
                </a>
              ))}
            </p>
          )}
        </li>
      ))}
    </ol>
  )
}
