import { useEffect, useRef, useState, type ReactNode } from 'react'
import { StepNote } from '@/components/setup-step'
import type { LighterAccount } from '@/data/lighter-account'
import { noServerAgent, publicAgent, signIn, type ServerState } from '@/data/agent-server'
import { readMarketSpecs, readTradingAccount, type TradingAccount } from '@/data/lighter-trading'
import { useAgentTrades } from '@/data/use-agent-trades'
import { useAction } from '@/hooks/use-action'
import { saveAgentKey, type SavedAgentKey } from '@/lib/agent-key-store'
import { clock, dayDate, hourMinute } from '@/lib/us-time'
import type { MarketSpec } from '@/lib/agent-rule'
import type { PublicAgent } from '@/lib/agent-run'
import { exitWatch } from '@/lib/exit-watch'
import { positionFacts } from '@/lib/position-facts'
import { AgentPositionCard } from '@/sections/agent-position-card'
import { AgentResults } from '@/sections/agent-results'

// Connect wallet = sign in (owner, 4 Dec 2026). The agent belongs to the account and our server keeps its key, so a
// browser without the key asks in public whether the account has an agent. No agent: setup, with no signature. An agent:
// the wallet is asked once to sign "Sign in to Stockpit" (no gas, sends nothing), the server answers the key, and the
// page shows the full console. If the user cancels, the agent's public status, position and results stay in view with a
// Sign in button; changing anything waits for sign-in.

type Props = {
  address: string
  account: LighterAccount
  setup: ReactNode
  /** Signed in: this browser now holds the account's agent key. */
  onKey: (key: SavedAgentKey, state: ServerState) => void
  /** Whether the agent shows here in place of setup, so the page can hide the setup preview. */
  onShown?: (shown: boolean) => void
}

const READ_EVERY_MS = 60_000

const day = (unix: number) => dayDate(unix * 1000)

/** What the public read said: still asking, no agent, the agent, or no answer from our server. */
type Seen = { kind: 'loading' } | { kind: 'none' } | { kind: 'agent'; agent: PublicAgent } | { kind: 'unknown' }

/** The open position, read from Lighter every minute. Closing waits for sign-in. */
function PublicPosition({ agent }: { agent: Pick<PublicAgent, 'account' | 'markets' | 'rule' | 'status' | 'stopping' | 'mode'> }) {
  const [read, setRead] = useState<{ specs: MarketSpec[]; account: TradingAccount; readAt: Date } | null>(null)
  const marketsKey = agent.markets.join(',')
  useEffect(() => {
    let alive = true
    const markets = marketsKey.split(',').map(Number)
    // A failed read keeps the last good one, whose read time stays on the card.
    const go = () =>
      Promise.all([readMarketSpecs(markets), readTradingAccount(agent.account)])
        .then(([specs, account]) => alive && setRead({ specs, account, readAt: new Date() }))
        .catch(() => {})
    void go()
    const t = setInterval(go, READ_EVERY_MS)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [agent.account, marketsKey])

  if (!read) return null
  const held = read.specs.find((m) => (read.account.positions.get(m.id)?.base ?? 0) !== 0)
  const pos = held && read.account.positions.get(held.id)
  if (!held || !pos) return <p className="setup-small">No open position in the agent's markets on Lighter at {clock(read.readAt)}.</p>
  const facts = positionFacts(pos, held, agent.rule)
  // The public view does not say which positions our server watches in Ask first, so only a stopped agent is named here.
  return <AgentPositionCard facts={facts} exits={agent.status === 'stopped' ? exitWatch(agent, facts) : null} readAt={read.readAt} />
}

function PublicResults(agent: { account: number; since: number; markets: number[] }) {
  return <AgentResults read={useAgentTrades(agent, 0)} sinceLabel="since it was saved on our server" openPnl={null} />
}

export function AgentSignIn({ address, account, setup, onKey, onShown }: Props) {
  const act = useAction()
  const [seen, setSeen] = useState<Seen>({ kind: 'loading' })
  // The wallet is asked by itself once per wallet and account; after a cancel only the Sign in button asks again.
  const asked = useRef('')

  useEffect(() => {
    setSeen({ kind: 'loading' })
    const ctl = new AbortController()
    const read = () =>
      publicAgent(account.index, ctl.signal).then(
        (agent) => setSeen(agent ? { kind: 'agent', agent } : { kind: 'none' }),
        () => !ctl.signal.aborted && setSeen((was) => (was.kind === 'agent' ? was : { kind: 'unknown' })),
      )
    void read()
    const t = setInterval(read, READ_EVERY_MS)
    return () => {
      ctl.abort()
      clearInterval(t)
    }
  }, [address, account.index])

  const shown = seen.kind === 'agent'
  useEffect(() => {
    onShown?.(shown)
    return () => onShown?.(false)
  }, [onShown, shown])

  const signInNow = () =>
    act.run(async (say) => {
      say('Sign "Sign in to Stockpit" in your wallet. It sends nothing and costs nothing.')
      try {
        const r = await signIn(account.index, address)
        saveAgentKey(r.key)
        act.setNote(null)
        onKey(r.key, { agent: r.agent, receipts: r.receipts })
      } catch (e) {
        if (!noServerAgent(e)) throw e
        setSeen({ kind: 'none' })
        act.setNote(null)
      }
    })

  useEffect(() => {
    const who = `${address}:${account.index}`
    if (seen.kind !== 'agent' || asked.current === who) return
    asked.current = who
    void signInNow()
  }, [seen.kind, address, account.index])

  const signInButton = (
    <button type="button" className="setup-btn is-main" disabled={act.busy} onClick={() => void signInNow()}>
      Sign in
    </button>
  )

  if (seen.kind === 'loading') return <p className="setup-small">Asking our server whether account #{account.index} has an agent…</p>
  if (seen.kind === 'none') return <>{setup}</>
  if (seen.kind === 'unknown')
    return (
      <>
        <section className="money-card" aria-label="Sign in to your agent">
          <div className="money-card-main">
            <h2 className="money-card-label">Our server did not answer</h2>
            <p className="money-card-sub">If this account already has an agent, sign in to open it. It sends nothing and costs nothing.</p>
            <StepNote note={act.note} error={act.error} />
          </div>
          <div className="money-card-actions">{signInButton}</div>
        </section>
        {setup}
      </>
    )

  const agent = seen.agent
  return (
    <section className="strip-wrap" aria-label="Your agent">
      <p className="console-setup-head">
        <span className="console-setup-title">
          Your agent · account #{agent.account} · {agent.mode === 'server' ? 'Autopilot' : 'Ask first'}
        </span>
      </p>
      <p className={`agent-proposal ${agent.status === 'running' ? 'is-order' : 'is-stopped'}`}>
        {agent.status === 'running' ? 'Running. ' : 'Stopped. '}
        {agent.note}
      </p>
      <p className="setup-small">
        Server checked at {hourMinute(agent.updatedAt)}. Key expires {day(agent.validUntil)}.
      </p>
      <PublicPosition agent={agent} />
      <div className="setup-row">{signInButton}</div>
      <p className="setup-small">
        Sign in to stop it, change its mode or rule, or approve orders. Your wallet signs a message: it sends nothing and costs nothing.
      </p>
      <StepNote note={act.note} error={act.error} />
      {agent.createdAt && <PublicResults account={agent.account} since={agent.createdAt} markets={agent.markets} />}
    </section>
  )
}
