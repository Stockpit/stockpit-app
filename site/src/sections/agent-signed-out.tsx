import { useEffect, useMemo, useState } from 'react'
import { StepNote } from '@/components/setup-step'
import { readMarketSpecs, readTradingAccount, type TradingAccount } from '@/data/lighter-trading'
import { useAgentTrades } from '@/data/use-agent-trades'
import type { AgentSignIn } from '@/hooks/use-agent-sign-in'
import { orderRows, type FeedRow } from '@/lib/agent-feed'
import type { MarketSpec } from '@/lib/agent-rule'
import type { PublicAgent } from '@/lib/agent-run'
import { exitWatch } from '@/lib/exit-watch'
import { scanMarkets } from '@/lib/market-scan'
import { positionFacts } from '@/lib/position-facts'
import { marketNamed } from '@/lib/terminal-command'
import { clock, dayDate } from '@/lib/us-time'
import type { ConsoleProps } from '@/sections/agent-console'
import { AccountButton, RiskLine } from '@/sections/agent-preview'
import { AgentPositionCard } from '@/sections/agent-position-card'
import { AgentResults } from '@/sections/agent-results'
import { AppTerminal, useShownMarket } from '@/sections/app-terminal'

type Read = { specs: MarketSpec[]; account: TradingAccount; readAt: Date }

const READ_EVERY_MS = 60_000

/** The agent's markets and its account, read from Lighter every minute, with nothing that needs a key. */
function useAccountRead(account: number, markets: number[]): Read | null {
  const [read, setRead] = useState<Read | null>(null)
  const marketsKey = markets.join(',')
  useEffect(() => {
    let alive = true
    const ids = marketsKey.split(',').map(Number)
    // A failed read keeps the last good one, whose read time stays on the card.
    const go = () =>
      Promise.all([readMarketSpecs(ids), readTradingAccount(account)])
        .then(([specs, a]) => alive && setRead({ specs, account: a, readAt: new Date() }))
        .catch(() => {})
    void go()
    const t = setInterval(go, READ_EVERY_MS)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [account, marketsKey])
  return read
}

/** The account's agent in a browser that has not signed in: everything public is in view, changing it waits for the key. */
export function AgentSignedOut({ agent, signIn, markets: board, marketsReadAt, setup }: ConsoleProps & { agent: PublicAgent; signIn: AgentSignIn }) {
  const [sheet, setSheet] = useState(false)
  const read = useAccountRead(agent.account, agent.markets)
  const trades = useAgentTrades(agent.createdAt ? { account: agent.account, since: agent.createdAt, markets: agent.markets } : null, 0)
  const marketsKey = agent.markets.join(',')
  const markets = useMemo(() => board.filter((m) => marketsKey.split(',').includes(String(m.id))), [board, marketsKey])
  const scan = useMemo(() => scanMarkets(agent.rule, markets), [agent.rule, markets])

  const held = read?.specs.find((m) => (read.account.positions.get(m.id)?.base ?? 0) !== 0)
  const position = held && read?.account.positions.get(held.id)
  const facts = held && position ? positionFacts(position, held, agent.rule) : null
  const openPnl = read && { usd: agent.markets.reduce((sum, id) => sum + (read.account.positions.get(id)?.unrealizedPnl ?? 0), 0), readAt: read.readAt }
  const [shown, setShown] = useShownMarket(facts?.market, scan.best?.id)

  const running = agent.status === 'running'
  const now: FeedRow = { key: 'now', at: agent.updatedAt, kind: running ? 'Running' : 'Stopped', tone: running ? 'up' : 'down', text: agent.note ?? '', more: agent.note ? [agent.note] : [] }
  const name = (id: number) => markets.find((m) => m.id === id)?.symbol ?? `#${id}`
  const rows = [now, ...orderRows(trades.orders, [], name, 'Filled on Lighter. Sign in to see why.')]

  const button = (
    <button type="button" className="term-go" disabled={signIn.busy} onClick={signIn.signInNow}>
      {signIn.busy ? 'Waiting for your wallet…' : 'Sign in'}
    </button>
  )
  const mode = agent.mode === 'server' ? 'Autopilot' : 'Ask first'
  return (
    <AppTerminal
      status={{ text: running ? mode : 'Stopped', tone: running ? 'live' : 'stopped' }}
      account={<AccountButton text={`#${agent.account}`} onClick={() => setup.open('wallet')} />}
      markets={markets}
      marketsReadAt={marketsReadAt}
      scan={scan}
      rule={agent.rule}
      shown={shown}
      onMarket={setShown}
      marketsFoot={{ text: `The ${markets.length} markets this agent may trade. Sign in to change them.` }}
      facts={facts}
      orders={trades.orders}
      feed={{ rows, empty: 'Reading Lighter…' }}
      tabs={[
        {
          id: 'position',
          label: 'Position',
          body:
            facts && read ? (
              // The public view does not say which positions our server watches in Ask first, so only a stopped agent is named here.
              <AgentPositionCard facts={facts} exits={running ? null : exitWatch(agent, facts)} readAt={read.readAt} />
            ) : (
              <p className="term-note is-alone">{read ? `No open position in the agent's markets on Lighter at ${clock(read.readAt)}.` : 'Reading Lighter…'}</p>
            ),
        },
        { id: 'results', label: 'Results', body: <AgentResults read={trades} sinceLabel="since it was saved on our server" openPnl={openPnl} /> },
      ]}
      side={
        <>
          <section className="term-ask">
            <h2>Your agent is {running ? 'running' : 'stopped'}</h2>
            <p>Sign in to stop it, change its mode or rule, or approve orders. Your wallet signs a message: it sends nothing and costs nothing.</p>
            <dl className="num">
              <div>
                <dt>Mode</dt>
                <dd>{mode}</dd>
              </div>
              <div>
                <dt>Key works until</dt>
                <dd>{dayDate(agent.validUntil * 1000)}</dd>
              </div>
              <div>
                <dt>Server checked</dt>
                <dd>{clock(agent.updatedAt)}</dd>
              </div>
            </dl>
          </section>
          <RiskLine />
        </>
      }
      sideEnd={
        <>
          <StepNote note={signIn.note} error={signIn.error} />
          {button}
        </>
      }
      bar={button}
      sheetLabel="Agent"
      sheetOpen={sheet}
      onSheet={setSheet}
      command={{
        placeholder: 'Type a market: nvda',
        hints: [],
        run: (text) => {
          const found = marketNamed(text, markets)
          if (found) setShown(found.id)
          return { text: found ? '' : 'Sign in to use the other commands.' }
        },
      }}
    />
  )
}
