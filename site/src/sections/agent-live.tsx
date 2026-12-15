import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { StepNote } from '@/components/setup-step'
import { SidePanel } from '@/components/side-panel'
import {
  AgentServerError,
  guardPosition,
  keyGone,
  noServerAgent,
  postReceipt,
  saveAgent,
  saveServerRule,
  serverResume,
  serverStatus,
  serverStop,
  type ServerState,
} from '@/data/agent-server'
import { buttonCommands, ruleCommands } from '@/data/command-list'
import { useAgentTrades } from '@/data/use-agent-trades'
import { useAction } from '@/hooks/use-action'
import { usePageLog } from '@/hooks/use-page-log'
import { checkedRow, orderRows, type FeedRow } from '@/lib/agent-feed'
import { forgetAgentKey, type SavedAgentKey } from '@/lib/agent-key-store'
import { ruleProblemAcross, skippedMarkets, type CarryRule, type Limits, type NotNow } from '@/lib/agent-rule'
import { readAndPropose, sendApproved, stopAll, type Guard, type Reading, type Receipt } from '@/lib/agent-run'
import { limitsText, loadLimits, loadNotNow, saveNotNow } from '@/lib/agent-store'
import { browserAgentRuntime } from '@/lib/browser-agent-runtime'
import { capitalize } from '@/lib/capitalize'
import { exitWatch, serverCloses } from '@/lib/exit-watch'
import { usd } from '@/lib/format-number'
import { outcomeText } from '@/lib/lighter-answer'
import { scanMarkets } from '@/lib/market-scan'
import { ticketFacts } from '@/lib/order-ticket'
import { positionFacts } from '@/lib/position-facts'
import { staleNote } from '@/lib/stale-read'
import { readCommand, type TerminalCommand } from '@/lib/terminal-command'
import { clock, dayDate } from '@/lib/us-time'
import type { ConsoleProps } from '@/sections/agent-console'
import { AgentMoneyCard } from '@/sections/agent-money-card'
import { AgentOrderTicket } from '@/sections/agent-order-ticket'
import { AgentOwnOrder } from '@/sections/agent-own-order'
import { AgentNoPosition, AgentPositionCard } from '@/sections/agent-position-card'
import { AccountButton, RiskLine } from '@/sections/agent-preview'
import { AgentProposalCard } from '@/sections/agent-proposal-card'
import { AgentResults } from '@/sections/agent-results'
import { AgentRulePanel } from '@/sections/agent-rule-panel'
import { AgentRuleRows } from '@/sections/agent-rule-rows'
import { AgentModePanel, TelegramLogo } from '@/sections/agent-server-panel'
import { AgentWithdraw } from '@/sections/agent-withdraw'
import { AppTerminal, useShownMarket } from '@/sections/app-terminal'

/** How often the open page reads Lighter again for a new proposal. */
const READ_EVERY_MS = 60_000
/** How many of those reads the log keeps: two hours. */
const MAX_CHECKS = 120
/** Stop waits this long for the second press. */
const ARMED_MS = 6000
/** In plain words; the browser's own error ("Failed to fetch") goes to the log only. */
const NOT_ANSWERING = 'Lighter is not answering. The agent tries again every minute.'

/** Which side panel is open: the agent's order ticket, the rule editor, the mode, or how to withdraw. */
type Open = { kind: 'ticket' } | { kind: 'rule' } | { kind: 'mode' } | { kind: 'withdraw' } | null

// The agent this browser holds the key for. Ask first reads Lighter while this page is open and nothing opens until the
// user approves; our server closes it at the user's exits. On Autopilot the server acts and this page reads along.
export function AgentLive({
  address,
  agentKey,
  markets,
  marketsReadAt,
  account,
  ready,
  onAddFunds,
  rule: pageRule,
  onSaveRule,
  onSaveLimits,
  setup,
  initialServer,
  onKeyGone,
}: ConsoleProps & { address: string; agentKey: SavedAgentKey }) {
  const name = (id: number) => markets.find((m) => m.id === id)?.symbol ?? `#${id}`
  const symbols = agentKey.markets.map(name)
  // Saved state is read at mount, not in an effect after it: that effect changed `read` and fired extra passes at once
  // (3 Dec 2026: the log showed each pass three times).
  const [notNow, setNotNow] = useState<NotNow[]>(() => loadNotNow(address))
  const [reading, setReading] = useState<Reading | null>(null)
  const [checks, setChecks] = useState<FeedRow[]>([])
  const [readError, setReadError] = useState<string | null>(null)
  const [armStop, setArmStop] = useState(false)
  // The agent as our server holds it for the account (owner, 4 Dec 2026): mode, status, rule, limits and receipts are the
  // same in every browser. Null until the server answers; no proposal is made before that, so a page never trades in a
  // mode the account already left.
  const [server, setServer] = useState<ServerState | null>(initialServer)
  const [serverError, setServerError] = useState<string | null>(null)
  const [sheet, setSheet] = useState(false)
  const [open, setOpen] = useState<Open>(null)
  const act = useAction()
  const { rows: pageRows, add } = usePageLog()

  const agent = server?.agent ?? null
  const known = agent !== null
  const onServer = agent?.mode === 'server'
  const stopped = agent?.status === 'stopped'
  // By their text, so a new answer with the same rule and guards does not start an extra pass.
  const ruleText = JSON.stringify(agent?.rule ?? pageRule)
  const limitsText_ = JSON.stringify(agent?.limits ?? loadLimits(address))
  const guardsText = JSON.stringify(agent?.guards ?? [])
  const rule = useMemo(() => JSON.parse(ruleText) as CarryRule, [ruleText])
  const limits = useMemo(() => JSON.parse(limitsText_) as Limits, [limitsText_])
  const guards = useMemo(() => JSON.parse(guardsText) as Guard[], [guardsText])
  const receipts = server?.receipts ?? []

  // The page's own copy (setup strip, this browser) follows the server's rule and limits.
  useEffect(() => {
    if (!agent) return
    onSaveRule(rule)
    onSaveLimits(limits)
    // Only when the server's text changes.
  }, [ruleText, limitsText_, known])

  // The page hands a new function each render; a ref keeps the server check from restarting with it.
  const onGone = useRef(onKeyGone)
  onGone.current = onKeyGone
  const gone = useCallback(() => {
    forgetAgentKey(address)
    onGone.current()
  }, [address])

  // The page's rule when this key has to be saved on our server for the first time.
  const firstRule = useRef({ rule: pageRule, limits: loadLimits(address) })
  const failed = useCallback(
    (e: unknown) => {
      setServerError(errorText(e))
      add('No answer', 'down', 'Our server', [`Could not get this agent from our server. ${errorText(e)}`])
    },
    [add],
  )
  const refresh = useCallback(async () => {
    try {
      setServer(await serverStatus(agentKey))
      setServerError(null)
    } catch (e) {
      if (keyGone(e)) return gone()
      if (!noServerAgent(e)) return failed(e)
      // A key from before 4 Dec 2026 lived only in this browser: save it on our server as Ask first, so the wallet's other
      // browsers get the same agent.
      try {
        setServer(await saveAgent(agentKey, firstRule.current.rule, firstRule.current.limits))
        setServerError(null)
      } catch (e2) {
        if (keyGone(e2)) return gone()
        failed(e2)
      }
    }
  }, [agentKey, gone, add, failed])

  // Once a minute, so a mode, rule or Stop set in another browser shows here too.
  useEffect(() => {
    void refresh()
    const t = window.setInterval(() => void refresh(), READ_EVERY_MS)
    return () => window.clearInterval(t)
  }, [refresh])

  const read = useCallback(async () => {
    try {
      const r = await readAndPropose(agentKey, rule, limits, browserAgentRuntime(address), notNow)
      setReading(r)
      setChecks((was) => [checkedRow(r), ...was].slice(0, MAX_CHECKS))
      setReadError(null)
    } catch (e) {
      const msg = errorText(e)
      setReadError(msg)
      add('No answer', 'down', 'Lighter', [`Could not read Lighter. ${msg}`])
    }
  }, [address, agentKey, rule, limits, add, notNow])

  useEffect(() => {
    if (act.error) add('Failed', 'down', act.error, [act.error])
  }, [act.error, add])

  // A stopped agent is read too: a position that is still open has to stay in sight (13 Dec 2026: one was not).
  useEffect(() => {
    if (!known) return
    void read()
    // Also in a background tab (owner, 3 Dec 2026: the page stays open for hours behind other tabs). Browsers slow hidden
    // tabs' timers to about once a minute, the same pace as here.
    const t = window.setInterval(() => void read(), READ_EVERY_MS)
    return () => window.clearInterval(t)
  }, [read, known])

  // A deposit changes the page's account read; read Lighter again now instead of waiting up to a minute.
  const collateral = account?.collateral
  const seenCollateral = useRef(collateral)
  useEffect(() => {
    if (seenCollateral.current === collateral) return
    seenCollateral.current = collateral
    if (known) void read()
  }, [collateral, read, known])

  const keyIds = agentKey.markets.join(',')
  const keyScan = useMemo(
    () =>
      scanMarkets(
        rule,
        markets.filter((m) => agentKey.markets.includes(m.id)),
      ),
    [rule, markets, keyIds],
  )

  // Proposals count only in Ask first; on Autopilot the server acts and this page reads along.
  const proposal = reading?.proposal
  const asking = known && !onServer && !stopped
  // A margin block says how much is missing; the panel offers Add USDG with that amount.
  const needsUsd = asking && proposal && 'needsUsd' in proposal ? proposal.needsUsd : undefined
  const order = asking && proposal && 'side' in proposal ? proposal : null
  // A close our server makes by itself within a minute: there is nothing to approve.
  const autoClose = order && reading && serverCloses(order, reading, rule, guards) ? order : null
  const toApprove = autoClose ? null : order
  const close = () => setOpen(null)

  /** Shown here at once, then kept on our server for every browser and the Telegram chat. */
  const record = (r: Receipt) => {
    setServer((s) => s && { ...s, receipts: [r, ...(s.receipts ?? [])] })
    postReceipt(agentKey, r).then(setServer, (e: unknown) => add('Failed', 'down', 'Receipt not saved on our server', [errorText(e)]))
  }

  // The tab title says when an order waits for approval, so a background tab still gets noticed.
  const waiting = toApprove && `Approve? ${toApprove.kind} ${toApprove.side} ${toApprove.symbol}`
  useEffect(() => {
    if (!waiting) return
    const before = document.title
    document.title = `${waiting} · Stockpit`
    return () => {
      document.title = before
    }
  }, [waiting])

  // What is open, from the same read. The agent holds at most one; a second one was made by hand and shows under it.
  const positions = (reading?.specs ?? []).flatMap((m) => {
    const p = reading?.account.positions.get(m.id)
    if (!p || p.base === 0) return []
    const facts = positionFacts(p, m, rule)
    return [{ facts, exits: agent && exitWatch(agent, facts) }]
  })
  const facts = positions[0]?.facts ?? null
  const openPnl = reading && {
    usd: agentKey.markets.reduce((sum, id) => sum + (reading.account.positions.get(id)?.unrealizedPnl ?? 0), 0),
    readAt: reading.readAt,
  }
  const stoppedText = !facts
    ? 'Stopped in every browser. Nothing is sent until you start it again.'
    : agent?.stopping
      ? `Stopped, but your ${facts.side} on ${facts.symbol} is not closed yet. Our server tries again every minute.`
      : `Stopped, but your ${facts.side} on ${facts.symbol} is still open. Start again, or close it on Lighter.`
  // Only this page proposes the close of a position our server does not watch, so the browser asks before closing it.
  const pageNeeded = positions.some((p) => p.exits?.closes === 'page')
  useEffect(() => {
    if (!pageNeeded) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pageNeeded])

  // "Not now": nothing is sent; this market and side are not proposed again for an hour, or until the pay dips under the
  // open level. The read that follows can propose the next market.
  const notNowOrder = () => {
    if (!order || order.kind !== 'open') return
    const next = [...notNow.filter((n) => !(n.market === order.market && n.side === order.side)), { market: order.market, side: order.side, at: Date.now() }]
    saveNotNow(address, next)
    setNotNow(next)
    add('You', 'muted', `Not now: ${order.side} ${order.symbol}`, ['Not proposed again for an hour, or until its pay dips under your open level.'])
    close()
  }

  const approve = () =>
    act.run(async (say) => {
      if (!order) return
      close()
      if (order.kind === 'open') {
        say('Asking our server to take over the stop…')
        setServer(await guardPosition(agentKey, { market: order.market, side: order.side, by: 'rule' }))
      }
      const receipt = await sendApproved(agentKey, rule, limits, order, browserAgentRuntime(address), notNow, say)
      record(receipt)
      say(outcomeText(receipt))
      await read()
    })

  // Stop is for the account: our server cancels orders, closes positions and marks the agent stopped, so every page
  // stops proposing too. If our server does not answer, this page closes everything itself with the key it holds.
  // It takes two presses; the first one wears off.
  useEffect(() => {
    if (!armStop) return
    const t = window.setTimeout(() => setArmStop(false), ARMED_MS)
    return () => window.clearTimeout(t)
  }, [armStop])
  const stop = () => {
    if (!armStop) return setArmStop(true)
    setArmStop(false)
    void act.run(async (say) => {
      say('Stopping: cancel orders, close positions…')
      try {
        const s = await serverStop(agentKey)
        setServer(s)
        say(s.agent?.note ?? 'Stopped everywhere.')
      } catch (e) {
        if (e instanceof AgentServerError && e.status < 500) throw e
        const { receipt, left } = await stopAll(agentKey, browserAgentRuntime(address), say)
        record(receipt)
        const done = left ? `tried to close everything itself, but not all of it is closed (${left})` : 'closed everything itself'
        say(`Our server did not answer, so this page ${done}. Press Stop again once it answers, so it stays stopped.`)
      }
      await read()
    })
  }

  const resume = () =>
    act.run(async (say) => {
      setServer(await serverResume(agentKey))
      say('Started again.')
    })

  const saveNewRule = (r: CarryRule, l: Limits) =>
    act.run(async (say) => {
      say('Saving the rule on our server…')
      setServer(await saveServerRule(agentKey, r, l))
      onSaveRule(r)
      onSaveLimits(l)
      setReading(null)
      say('Rule saved. The agent uses it from the next minute.')
      close()
    })

  const stale = staleNote(readError, reading?.readAt)
  const serverWait = serverError
    ? `Could not get this agent from our server. ${serverError} The agent waits and asks again every minute.`
    : 'Asking our server for this agent…'

  // What the agent is doing now, as the first line of the log.
  const state = (kind: string, tone: FeedRow['tone'], text: string, more: (string | undefined)[], market?: number): FeedRow => ({
    key: 'now',
    at: reading?.readAt.getTime() ?? Date.now(),
    kind,
    tone,
    text,
    more: [...more.filter((x): x is string => Boolean(x)), ...(reading ? [`Read from Lighter at ${clock(reading.readAt)}.`] : [])],
    market,
  })
  const nowRow = (): FeedRow => {
    if (act.busy) return state('Working', 'gold', act.note ?? 'Working…', [])
    if (!known) return state(serverError ? 'No answer' : 'Checking', serverError ? 'down' : 'muted', 'Our server', [serverWait])
    if (stopped) return state('Stopped', 'down', facts ? `${facts.symbol} ${facts.side} still open` : 'Nothing is sent', [stoppedText], facts?.market)
    if (stale) return state('No answer', 'down', 'Lighter', [stale])
    if (!proposal) return state(readError ? 'No answer' : 'Reading', readError ? 'down' : 'muted', 'Lighter', [readError ? NOT_ANSWERING : undefined])
    if ('side' in proposal) {
      const text = capitalize(`${proposal.kind === 'open' ? '' : 'close '}${proposal.side} ${proposal.symbol}, ${usd(proposal.notionalUsd)}`)
      if (toApprove) return state('Asks', 'gold', text, [proposal.reason, 'Nothing is sent until you approve it.'], proposal.market)
      return state(proposal.kind === 'open' ? 'Opens' : 'Closes', 'gold', text, [proposal.reason, 'Our server sends it within a minute. There is nothing to approve.'], proposal.market)
    }
    if (proposal.kind === 'blocked') return state('Blocked', 'down', needsUsd ? `Needs ${usd(needsUsd)} more` : 'No order now', [proposal.reason])
    if (facts) return state('Holds', 'up', `${facts.symbol} ${facts.side}`, [proposal.reason], facts.market)
    const best = keyScan.best
    return state('Waits', 'muted', best?.side && best.carryPct !== null ? `${best.symbol} ${best.side}s collect ${best.carryPct.toFixed(1)}%` : 'For a market past your level', [proposal.reason], best?.id)
  }

  const trades = useAgentTrades({ account: agentKey.account, since: agentKey.createdAt, markets: agentKey.markets }, receipts[0]?.at ?? 0)
  // The newest read is the line on top, so the ones before it are the history.
  const past = [...checks.slice(1), ...pageRows, ...orderRows(trades.orders, receipts, name)].sort((a, b) => b.at - a.at)

  // The server checks the rule against every locked market before Autopilot starts; say why before the user tries.
  const ruleProblem = reading ? ruleProblemAcross(rule, reading.specs, limits) : null
  // Markets the rule passes over because of Lighter's limits there: marked in the table, named in the mode panel.
  const skips = reading ? skippedMarkets(rule, reading.specs, limits) : []

  // The rule being changed beside the agent; it starts again from the server's copy whenever that changes.
  const [draft, setDraft] = useState(rule)
  useEffect(() => setDraft(rule), [rule])
  const draftProblem = reading ? ruleProblemAcross(draft, reading.specs, limits) : null

  const [shown, setShown] = useShownMarket(facts?.market ?? order?.market, keyScan.best?.id)
  const keyMarkets = useMemo(() => markets.filter((m) => agentKey.markets.includes(m.id)), [markets, keyIds])

  /** What a typed line did, in a few words; empty when the screen already shows it. */
  const answerTo = (c: TerminalCommand): string => {
    if (c.kind === 'market') {
      setShown(c.id)
      return ''
    }
    if (c.kind === 'named') return 'Orders come from your rule. To trade only one market, press Change markets and lock just that one.'
    if (c.kind === 'unknown') return 'Not a command or one of your markets. Clear the line to see what works.'
    if (c.kind === 'rule') {
      setDraft(c.rule)
      return `${c.heard.join(', ')}. Press Save rule to use it.`
    }
    if (act.busy) return 'Still working on the last one.'
    if (!known) return serverWait
    if (c.kind === 'stop') {
      if (stopped) return 'Already stopped.'
      stop()
      return armStop ? '' : 'Press Enter again to close everything.'
    }
    if (c.kind === 'start') {
      if (!stopped) return 'Already running.'
      void resume()
      return ''
    }
    if (!toApprove) return 'Nothing is waiting for you.'
    void approve()
    return ''
  }
  const run = (text: string) => {
    const c = readCommand(text, keyMarkets, draft)
    const answer = answerTo(c)
    // Looking at another chart is not worth a line.
    if (c.kind !== 'market') add('You', 'plain', `> ${text.trim()}`, answer ? [answer] : [])
    return { text: answer, showPanel: c.kind === 'rule' }
  }

  const ownStart =
    order?.kind === 'open'
      ? { market: order.market, side: order.side, sizeUsd: rule.sizeUsd, leverage: order.leverage }
      : { market: agentKey.markets[0], side: 'short' as const, sizeUsd: rule.sizeUsd, leverage: rule.leverage }

  const statusNow = (): { text: string; tone: 'live' | 'stopped' | 'idle' } => {
    if (!known) return { text: 'Checking', tone: 'idle' }
    if (stopped) return { text: 'Stopped', tone: 'stopped' }
    return { text: onServer ? 'Autopilot' : 'Ask first', tone: 'live' }
  }
  /** Why nothing is open, or what happens next. */
  const nextText = () => {
    if (!known) return serverWait
    if (stopped) return stoppedText
    if (toApprove) return 'The agent waits for your answer. Nothing is sent until you approve.'
    return stale ?? proposal?.reason ?? 'Reading Lighter…'
  }
  const modeText = () => {
    if (!known) return serverWait
    if (stopped) return 'Stopped. It opens nothing until you start it again.'
    return onServer ? 'Opens and closes by itself.' : 'Opens after you approve. Closes by itself.'
  }
  const jobNote = <StepNote note={act.note} error={act.error} />
  const mainButton = stopped ? (
    <button type="button" className="term-go" disabled={act.busy} onClick={() => void resume()}>
      Start again
    </button>
  ) : (
    <button type="button" className={`term-go is-stop ${armStop ? 'is-armed' : ''}`} disabled={act.busy} onClick={stop} onBlur={() => setArmStop(false)}>
      {armStop ? 'Press again: close all' : 'Stop'}
    </button>
  )
  const mode = (value: 'ask' | 'server', label: string) => (
    <button type="button" aria-pressed={known && onServer === (value === 'server')} disabled={!known} onClick={() => setOpen({ kind: 'mode' })}>
      {label}
    </button>
  )

  return (
    <>
      <AppTerminal
        status={statusNow()}
        account={<AccountButton text={`#${agentKey.account}`} onClick={() => setup.open('wallet')} />}
        markets={keyMarkets}
        marketsReadAt={marketsReadAt}
        scan={keyScan}
        rule={rule}
        skipped={new Map(skips.map((x) => [x.id, x.why]))}
        shown={shown}
        onMarket={setShown}
        marketsFoot={{
          text: `The ${symbols.length === 1 ? 'market' : `${symbols.length} markets`} your agent may trade. A click only shows the chart.`,
          change: { label: 'Change markets', onClick: () => setup.open('markets') },
        }}
        facts={positions.find((p) => p.facts.market === shown)?.facts ?? null}
        proposedStop={toApprove && { market: toApprove.market, price: ticketFacts(toApprove, rule).stop?.price ?? null }}
        orders={trades.orders}
        feed={{ rows: [nowRow(), ...past], empty: 'Reading Lighter…' }}
        tabs={[
          {
            id: 'position',
            label: 'Position',
            body:
              positions.length > 0 && reading ? (
                positions.map((p) => <AgentPositionCard key={p.facts.market} facts={p.facts} exits={p.exits} readAt={reading.readAt} />)
              ) : (
                <AgentNoPosition known={reading !== null} last={trades.orders.at(-1)} name={name} text={nextText()} />
              ),
          },
          { id: 'results', label: 'Results', body: <AgentResults read={trades} openPnl={openPnl} /> },
        ]}
        side={
          <>
            <AgentMoneyCard
              ready={ready}
              money={reading ? { free: reading.account.available, total: reading.account.equity } : account && { free: account.available, total: account.collateral }}
              lighterDown={readError !== null}
              onAdd={onAddFunds}
              onWithdraw={() => setOpen({ kind: 'withdraw' })}
            />
            {toApprove && (
              <AgentProposalCard
                plan={toApprove}
                rule={rule}
                reading={reading}
                busy={act.busy}
                onApprove={() => void approve()}
                onNotNow={toApprove.kind === 'open' ? notNowOrder : undefined}
                onDetails={() => setOpen({ kind: 'ticket' })}
              />
            )}
            {needsUsd && proposal && (
              <section className="term-ask">
                <h2>Needs {usd(needsUsd)} more</h2>
                <p>{proposal.reason}</p>
                <button type="button" className="term-go" disabled={act.busy || !ready} onClick={onAddFunds}>
                  Add USDG
                </button>
              </section>
            )}
            <section>
              <div className="term-modes" role="group" aria-label="Mode">
                {mode('ask', 'Ask first')}
                {mode('server', 'Autopilot')}
              </div>
              <p className="term-mode-note">{modeText()}</p>
              <AgentRuleRows
                rule={rule}
                draft={draft}
                onDraft={setDraft}
                problem={draftProblem}
                busy={act.busy || !known}
                onSave={() => void saveNewRule(draft, limits)}
                onEdit={() => setOpen({ kind: 'rule' })}
              />
            </section>
            <div className="term-foot">
              <p>
                {symbols.length === 1
                  ? `It trades only ${symbols[0]}, one position at a time.`
                  : `It picks the best paying of its ${symbols.length} markets, one position at a time. Clicking a market only shows its chart.`}{' '}
                Its key works until {dayDate(agentKey.validUntil * 1000)}.
              </p>
              <button type="button" className="term-link" onClick={() => setup.open('markets')}>
                Change markets
              </button>
              <button type="button" className="term-link" disabled={!known} onClick={() => setOpen({ kind: 'mode' })}>
                Telegram {agent?.telegramLinked ? 'is on' : 'is off'}
              </button>
            </div>
            <RiskLine />
          </>
        }
        sideEnd={
          <>
            {jobNote}
            {mainButton}
          </>
        }
        bar={
          toApprove && !act.busy ? (
            <button type="button" className="term-go" onClick={() => setSheet(true)}>
              Review the order
            </button>
          ) : (
            <>
              {jobNote}
              {mainButton}
            </>
          )
        }
        sheetLabel="Agent"
        sheetOpen={sheet}
        onSheet={setSheet}
        command={{ placeholder: 'Type a command: stop, nvda, open at 20%', hints: [...buttonCommands, ...ruleCommands], run }}
        foot={
          agent && (
            <button type="button" onClick={() => setOpen({ kind: 'mode' })}>
              <TelegramLogo />
              {agent.telegramLinked ? 'Telegram on' : 'Telegram off'}
            </button>
          )
        }
      />

      <SidePanel open={open?.kind === 'ticket'} title="Order ticket" onClose={close}>
        {order ? (
          <AgentOrderTicket
            plan={order}
            rule={rule}
            reading={reading}
            readAt={reading?.readAt ?? null}
            busy={act.busy}
            onApprove={() => void approve()}
            onNotNow={order.kind === 'open' ? notNowOrder : undefined}
            ownOrder={
              <AgentOwnOrder
                agentKey={agentKey}
                address={address}
                markets={reading?.specs ?? []}
                rule={rule}
                start={ownStart}
                busy={act.busy}
                run={act.run}
                onSent={(r) => {
                  record(r)
                  close()
                  void read()
                }}
                onAddFunds={() => {
                  close()
                  onAddFunds()
                }}
              />
            }
          />
        ) : (
          <p className="console-empty">The agent no longer proposes an order. {proposal?.reason}</p>
        )}
      </SidePanel>

      <SidePanel open={open?.kind === 'withdraw'} title="Withdraw" onClose={close}>
        <AgentWithdraw
          free={reading?.account.available ?? account?.available ?? null}
          total={reading?.account.equity ?? account?.collateral ?? null}
          readAt={reading?.readAt ?? null}
        />
      </SidePanel>

      <SidePanel open={open?.kind === 'rule'} title="Edit rule" onClose={close}>
        <AgentRulePanel
          rule={rule}
          keyMarkets={agentKey.markets.map((id) => ({ id, symbol: name(id) }))}
          board={markets}
          specs={reading?.specs ?? null}
          limits={limits}
          limitsLine={limitsText(limits)}
          busy={act.busy}
          onSave={(r, l) => void saveNewRule(r, l)}
          editLimits
        />
        <p className="setup-small">Saved on our server: every browser and the server use it from the next minute, also for a position that is already open.</p>
        <StepNote note={null} error={act.error} />
      </SidePanel>

      <SidePanel open={open?.kind === 'mode'} title="Mode" onClose={close}>
        {agent && (
          <AgentModePanel
            agentKey={agentKey}
            agent={agent}
            markets={symbols.join(', ')}
            ruleProblem={ruleProblem}
            skipsLine={skips.length ? skips.map((x) => `${x.symbol} (${x.why})`).join(', ') : null}
            onState={setServer}
            onRemoved={() => {
              close()
              gone()
            }}
            busy={act.busy}
          />
        )}
      </SidePanel>
    </>
  )
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
