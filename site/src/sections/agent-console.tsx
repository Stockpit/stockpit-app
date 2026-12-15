import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AgentLogView, useAgentLog } from '@/components/agent-loop-log'
import { AgentCycle, AgentHeadline, MarketLedger, noteSteps, ReadingGuide, useNoteLog, type CycleStep } from '@/components/agent-watch'
import { StepNote } from '@/components/setup-step'
import { SidePanel } from '@/components/side-panel'
import type { LighterAccount } from '@/data/lighter-account'
import type { StockMarket } from '@/data/lighter-markets'
import { useMarketNote } from '@/data/market-note'
import { useAction } from '@/hooks/use-action'
import { forgetAgentKey, type SavedAgentKey } from '@/lib/agent-key-store'
import {
  DEFAULT_RULE,
  describeRule,
  ruleProblemAcross,
  skippedMarkets,
  type CarryRule,
  type Limits,
  type NotNow,
  type OrderPlan,
  type Side,
} from '@/lib/agent-rule'
import { describePositions, readAndPropose, readCloseNow, sendApproved, sendCloseNow, stopAll, type Guard, type Reading, type Receipt } from '@/lib/agent-run'
import { limitsText, loadLimits, loadNotNow, saveNotNow } from '@/lib/agent-store'
import { browserAgentRuntime } from '@/lib/browser-agent-runtime'
import { exitWatch, serverCloses } from '@/lib/exit-watch'
import { usd } from '@/lib/format-number'
import { staleNote } from '@/lib/stale-read'
import { scanMarkets, type Scan } from '@/lib/market-scan'
import { outcomeText } from '@/lib/lighter-answer'
import { positionFacts } from '@/lib/position-facts'
import { AgentActionBar } from '@/sections/agent-action-bar'
import { AgentOrderTicket } from '@/sections/agent-order-ticket'
import { AgentOwnOrder } from '@/sections/agent-own-order'
import { AgentPositionCard } from '@/sections/agent-position-card'
import { AgentResults } from '@/sections/agent-results'
import { AgentRulePanel } from '@/sections/agent-rule-panel'
import { AgentModePanel, TelegramLogo } from '@/sections/agent-server-panel'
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
import { AgentMoneyCard } from '@/sections/agent-money-card'
import { AgentWithdraw } from '@/sections/agent-withdraw'

type Props = {
  address?: string
  agentKey: SavedAgentKey | null
  markets: StockMarket[]
  /** When the market board's latest read came back from Lighter. */
  marketsReadAt: Date | null
  account: LighterAccount | null | undefined
  /** Why the account could not be read, while Lighter does not answer. */
  accountError: string | null
  /** The wallet is connected and on Robinhood Chain, so it can sign a deposit. */
  ready: boolean
  /** Opens the page's Add USDG panel. */
  onAddFunds: () => void
  /** The user's rule (saved per wallet, the default until they change it); the page owns it so setup and agent share one. */
  rule: CarryRule
  onSaveRule: (r: CarryRule) => void
  /** Saves the limits; the page owns them like the rule. */
  onSaveLimits: (l: Limits) => void
  /** The setup strip, shown under the action bar. */
  setup: ReactNode
  /** The setup preview (no key yet). Off while the page shows this account's agent from our server in place of setup. */
  preview?: boolean
  /** What sign-in already read from our server, so the console needs no second ask. */
  initialServer?: ServerState | null
  /** The key was removed (here or in another browser) and is gone from this browser too. */
  onKeyGone?: () => void
}

/** How often the open page reads Lighter again for a new proposal. */
const READ_EVERY_MS = 60_000
/** In plain words; the browser's own error ("Failed to fetch") goes to the log only. */
const NOT_ANSWERING = 'Lighter is not answering. The agent tries again every minute.'
/** The market board refreshes this often; the preview reads along with it. */
const BOARD_EVERY_MS = 30_000

const yearPct = (n: number | null) => (n === null ? 'no data yet' : `${n.toFixed(1)}% a year`)
const sidePlural = (s: Side) => (s === 'long' ? 'longs' : 'shorts')
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

// /app as one dashboard (owner's decision, 3 Dec 2026, PLAN 14): the action bar on top (bottom on phones), the setup
// strip, then the agent on the left and the markets on the right, and below them the results and receipts. Money in and
// out sits on the bar's Money line.
// Before the key is locked it runs as a preview with the user's rule (the default until they change it); after, "Ask first" reads Lighter while this page is
// open and nothing opens until the user approves in the order ticket; our server then closes it at the user's exits.
export function AgentConsole(props: Props) {
  // Keyed by wallet: another wallet is another agent, so its saved state is read fresh at mount.
  return props.address && props.agentKey ? (
    <AgentLive key={props.address} {...props} address={props.address} agentKey={props.agentKey} />
  ) : (
    <AgentIdle {...props} />
  )
}

/** "Holding. …" for the bar, unless the reason already starts with that word (3 Dec 2026: "Holding. Holding the short."). */
const withLabel = (label: string, reason: string) => (reason.startsWith(label) ? reason : `${label}. ${reason}`)

/** What the rule makes of one scan, in the words the headline, the steps and the log all use. */
function previewDecision(r: CarryRule, scan: Scan) {
  const open = scan.opening[0]
  const best = scan.best
  if (open?.side && open.carryPct !== null)
    return {
      opens: true,
      text: `Would propose: open a $${r.sizeUsd} ${open.side} on ${open.symbol} at ${r.leverage}x. ${capital(sidePlural(open.side))} there collect ${open.carryPct.toFixed(1)}% a year, past the ${r.enterAprPct}% open level.`,
      headline: `${scan.opening.length} of ${scan.rows.length} stock perps pay past the ${r.enterAprPct}% open level. Best: ${open.symbol}, where ${sidePlural(open.side)} collect ${open.carryPct.toFixed(1)}% a year.`,
    }
  if (best?.side && best.carryPct !== null && best.toOpenPct !== null)
    return {
      opens: false,
      text: `Hold. Closest is ${best.symbol}: ${sidePlural(best.side)} collect ${best.carryPct.toFixed(1)}% a year, ${best.toOpenPct.toFixed(1)}% short of ${r.enterAprPct}%.`,
      headline: `Watching ${scan.rows.length} stock perps. Best pay right now: ${best.symbol}, where ${sidePlural(best.side)} collect ${best.carryPct.toFixed(1)}% a year. The rule opens at ${r.enterAprPct}%, so the agent waits.`,
    }
  return {
    opens: false,
    text: 'Hold. Lighter gave no funding rates in this read.',
    headline: 'Lighter gave no funding rates in this read, so the agent waits.',
  }
}

/**
 * Before setup: under the setup strip, the user's rule (the default until changed) held against every stock perp from the
 * market board, every 30 seconds, so the agent is visible at work from the first second. It decides with the same entrySide as the real agent (scanMarkets), has no
 * account and sends nothing.
 */
function AgentIdle({ address, account, accountError, ready, onAddFunds, markets, marketsReadAt, rule, setup, preview = true }: Props) {
  const { lines, add } = useAgentLog()
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [lastAt, setLastAt] = useState<number | null>(null)
  const r = rule
  const isDefault = JSON.stringify(rule) === JSON.stringify(DEFAULT_RULE)
  const scan = useMemo(() => scanMarkets(rule, markets), [rule, markets])
  const decision = previewDecision(rule, scan)
  const note = useMarketNote()
  useNoteLog(note, add)

  // A new board read is a new array, so this runs once per read (every 30 seconds).
  useEffect(() => {
    if (!markets.length) return
    const at = marketsReadAt ?? new Date()
    add('read', `read ${markets.length} stock perps from Lighter`, at)
    add(decision.opens ? 'act' : 'hold', `${decision.opens ? '→ ' : ''}${decision.text}${decision.opens ? ' Preview only, nothing sent.' : ''}`, at)
    setLastAt(Date.now())
    // decision is derived from markets, so markets alone marks a new read.
  }, [markets, add])

  const steps: CycleStep[] = [
    {
      label: 'Read',
      at: marketsReadAt ?? undefined,
      text: markets.length
        ? `${markets.length} stock perps from Lighter, with the funding each side pays.${scan.noData ? ` ${scan.noData} had no funding rate.` : ''}`
        : 'Reading every stock perp on Lighter…',
    },
    ...noteSteps(note),
    {
      label: 'Rule check',
      at: marketsReadAt ?? undefined,
      text: `${isDefault ? 'Default rule' : 'Your rule'}: open $${r.sizeUsd} at ${r.leverage}x on the side Lighter pays, once that pay reaches ${r.enterAprPct}% a year. ${scan.opening.length} of ${scan.rows.length} reached it.`,
    },
    {
      label: 'Decision',
      text: (
        <>
          {decision.text} {decision.opens && <strong>Preview only, nothing is sent.</strong>}
        </>
      ),
      tone: decision.opens ? 'act' : 'hold',
    },
  ]

  return (
    <>
      {/* The money card stays in sight during setup too (owner, 3 Dec 2026): add or take out USDG at any time. */}
      <AgentMoneyCard
        connected={Boolean(address)}
        ready={ready}
        money={account && { index: account.index, free: account.available, total: account.collateral }}
        readAt={null}
        lighterDown={accountError !== null}
        onAdd={onAddFunds}
        onWithdraw={() => setWithdrawOpen(true)}
      />
      {setup}
      {preview && (
        <div className="dash-grid">
          <div className="dash-left">
            <Panel title="Agent · preview">
              <AgentHeadline>{markets.length ? decision.headline : 'Reading every stock perp on Lighter…'}</AgentHeadline>
              <PreviewFacts count={scan.rows.length} />
              <AgentCycle title="Latest pass" steps={steps} nextReadAt={lastAt === null ? null : lastAt + BOARD_EVERY_MS} />
              <ReadingGuide />
              <div className="watch-history">
                <h3 className="watch-history-title">Pass log</h3>
                <AgentLogView lines={lines} empty="reading Lighter…" />
              </div>
            </Panel>
          </div>
          <aside className="dash-right" aria-label="Markets">
            <Panel title={`Markets · ${scan.rows.length} stock perps`}>
              <MarketLedger scan={scan} enterAprPct={r.enterAprPct} readAt={marketsReadAt} top={12} />
              <p className="setup-small">Every stock perp on Lighter, live. After setup this list shows only the markets your key is locked to.</p>
            </Panel>
          </aside>
        </div>
      )}
      <SidePanel open={withdrawOpen} title="Withdraw" onClose={() => setWithdrawOpen(false)}>
        <AgentWithdraw free={account?.available ?? null} total={account?.collateral ?? null} readAt={null} />
      </SidePanel>
    </>
  )
}

/** Which side panel is open: the order ticket (the agent's proposal or a Close now), the rule editor, or the mode. */
type Open = { kind: 'ticket' } | { kind: 'close'; plan: OrderPlan; readAt: Date } | { kind: 'rule' } | { kind: 'mode' } | { kind: 'withdraw' } | null

function AgentLive({
  address,
  agentKey,
  markets,
  account,
  ready,
  onAddFunds,
  rule: pageRule,
  onSaveRule,
  onSaveLimits,
  setup,
  initialServer = null,
  onKeyGone,
}: Props & { address: string; agentKey: SavedAgentKey }) {
  const name = (id: number) => markets.find((m) => m.id === id)?.symbol ?? `#${id}`
  const symbols = agentKey.markets.map(name)
  // Saved state is read at mount, not in an effect after it: that effect changed `read` and fired extra passes at once
  // (3 Dec 2026: the pass log showed each pass three times).
  const [notNow, setNotNow] = useState<NotNow[]>(() => loadNotNow(address))
  const [reading, setReading] = useState<Reading | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [armStop, setArmStop] = useState(false)
  // The agent as our server holds it for the account (owner, 4 Dec 2026): mode, status, rule, limits and receipts are the
  // same in every browser. Null until the server answers; no proposal is made before that, so a page never trades in a
  // mode the account already left.
  const [server, setServer] = useState<ServerState | null>(initialServer)
  const [serverError, setServerError] = useState<string | null>(null)
  const [lastRead, setLastRead] = useState<number | null>(null)
  const [open, setOpen] = useState<Open>(null)
  const act = useAction()
  const { lines, add } = useAgentLog()
  const note = useMarketNote()
  useNoteLog(note, add)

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
    onGone.current?.()
  }, [address])

  // The page's rule when this key has to be saved on our server for the first time.
  const firstRule = useRef({ rule: pageRule, limits: loadLimits(address) })
  const failed = useCallback(
    (e: unknown) => {
      setServerError(errorText(e))
      add('warn', `could not ask our server for this agent · ${errorText(e)}`)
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
        add('ok', 'saved this agent on our server as Ask first, so your other browsers can sign in to it')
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
      setReadError(null)
      add(
        'read',
        `read ${r.specs.length} market${r.specs.length === 1 ? '' : 's'}${r.spec ? ` · ${r.spec.symbol} price ${usd(r.spec.mark)}, funding ${yearPct(r.spec.fundingAprPct)}` : ''}`,
        r.readAt,
      )
      add('read', `read account #${agentKey.account} · free margin ${usd(r.account.available)} · ${describePositions(r.account, r.specs)}`, r.readAt)
      const p = r.proposal
      if (stopped) {
        add('hold', 'stopped · nothing is proposed or sent', r.readAt)
      } else if ('side' in p) {
        // The server sends this itself on its next minute: there is nothing here to approve.
        const byServer = onServer || serverCloses(p, r, rule, guards)
        add(
          'act',
          `→ ${byServer ? 'rule says' : 'propose'} ${p.kind} ${p.side} ${p.base} ${p.symbol} ≈ ${usd(p.notionalUsd)}${p.kind === 'open' ? ` at ${p.leverage}x` : ''} · ${byServer ? 'our server sends it, nothing to approve here' : 'waiting for your approve'}`,
          r.readAt,
        )
      } else {
        add(p.kind === 'blocked' ? 'warn' : 'hold', `${p.kind} · ${p.reason}`, r.readAt)
      }
    } catch (e) {
      const msg = errorText(e)
      setReadError(msg)
      add('warn', `could not read Lighter · ${msg}`)
    }
    setLastRead(Date.now())
  }, [address, agentKey, rule, limits, guards, add, notNow, onServer, stopped])

  // What the approve and stop jobs say, and how they end, goes into the log too.
  useEffect(() => {
    if (act.note) add('ok', act.note)
  }, [act.note, add])
  useEffect(() => {
    if (act.error) add('warn', act.error)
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

  const spec = reading?.spec
  // Proposals count only in Ask first; on Autopilot the server acts and this page reads along.
  const proposal = reading?.proposal
  const asking = known && !onServer && !stopped
  // A margin block says how much is missing; the bar's main button becomes Add USDG with that amount.
  const needsUsd = asking && proposal && 'needsUsd' in proposal ? proposal.needsUsd : undefined
  const order = asking && proposal && 'side' in proposal ? proposal : null
  // A close our server makes by itself within a minute. Review stays there for whoever wants it sooner.
  const autoClose = order && reading && serverCloses(order, reading, rule, guards) ? order : null
  const close = () => setOpen(null)

  /** Shown here at once, then kept on our server for every browser and the Telegram chat. */
  const record = (r: Receipt) => {
    setServer((s) => s && { ...s, receipts: [r, ...(s.receipts ?? [])] })
    postReceipt(agentKey, r).then(setServer, (e: unknown) => add('warn', `receipt not saved on our server · ${errorText(e)}`))
  }

  // The tab title says when an order waits for approval, so a background tab still gets noticed.
  const waiting = order && !autoClose ? `Approve? ${order.kind} ${order.side} ${order.symbol}` : null
  useEffect(() => {
    if (!waiting) return
    const before = document.title
    document.title = `${waiting} · Stockpit`
    return () => {
      document.title = before
    }
  }, [waiting])

  // The open position, if any, from the same read (the agent holds at most one; a hand-made second one shows in the log).
  const held = reading?.specs.find((m) => (reading.account.positions.get(m.id)?.base ?? 0) !== 0)
  const heldPos = held && reading ? reading.account.positions.get(held.id) : undefined
  const facts = held && heldPos ? positionFacts(heldPos, held, rule) : null
  const exits = agent && facts ? exitWatch(agent, facts) : null
  const openPnl = reading && {
    usd: agentKey.markets.reduce((sum, id) => sum + (reading.account.positions.get(id)?.unrealizedPnl ?? 0), 0),
    readAt: reading.readAt,
  }
  const stoppedText = !facts
    ? 'Stopped in every browser. Nothing is sent until you start it again.'
    : agent?.stopping
      ? `Stopped, but your ${facts.side} on ${facts.symbol} is not closed yet. Our server tries again every minute.`
      : `Stopped, but your ${facts.side} on ${facts.symbol} is still open, with no stop loss. Press Close position.`
  // Only this page proposes the close of a position our server does not watch, so the browser asks before closing it.
  const pageNeeded = exits?.closes === 'page'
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
    add('hold', `Not now by you · ${order.side} ${order.symbol}. Not proposed again for an hour, or until its pay dips under your open level.`)
    close()
  }

  const sent = (r: Receipt, say: (s: string) => void) => {
    record(r)
    say(outcomeText(r))
  }

  const approve = () =>
    act.run(async (say) => {
      if (!order) return
      close()
      if (order.kind === 'open') {
        say('Asking our server to take over the stop…')
        setServer(await guardPosition(agentKey, { market: order.market, side: order.side, by: 'rule' }))
      }
      sent(await sendApproved(agentKey, rule, limits, order, browserAgentRuntime(address), notNow, say), say)
      await read()
    })

  const askCloseNow = (market: number) =>
    act.run(async (say) => {
      say('Reading the position from Lighter…')
      const r = await readCloseNow(agentKey, market)
      say('')
      if ('side' in r.proposal) setOpen({ kind: 'close', plan: r.proposal, readAt: r.readAt })
      else say(r.proposal.reason)
    })

  const confirmCloseNow = (plan: OrderPlan) =>
    act.run(async (say) => {
      close()
      sent(await sendCloseNow(agentKey, plan.market, plan, browserAgentRuntime(address), say), say)
      await read()
    })

  // Stop is for the account: our server cancels orders, closes positions and marks the agent stopped, so every page
  // stops proposing too. If our server does not answer, this page closes everything itself with the key it holds.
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
      say('')
      add('ok', `rule saved · ${describeRule(r, symbols)}`)
      close()
    })

  const stale = staleNote(readError, reading?.readAt)
  const serverWait = serverError
    ? `Could not get this agent from our server. ${serverError} The agent waits and asks again every minute.`
    : 'Asking our server for this agent…'

  // The latest pass, step by step, from the same reading the bar shows.
  const at = reading?.readAt
  const decisionStep: CycleStep = act.busy
    ? {
        label: 'Sending',
        text: 'Checking again with fresh reads, then signing with the agent key and sending to Lighter.',
        tone: 'act',
      }
    : !known
      ? { label: 'Decision', text: serverWait, tone: serverError ? 'warn' : 'hold' }
      : stopped
        ? { label: 'Decision', at, text: stoppedText, tone: facts ? 'warn' : 'hold' }
        : stale
          ? { label: 'Decision', text: stale, tone: 'warn' }
          : onServer
            ? {
                label: 'Decision',
                at,
                text: proposal ? `Our server decides on the same read every minute. ${proposal.reason ?? ''}` : 'Our server decides every minute.',
                tone: 'hold',
              }
            : autoClose
              ? { label: 'Decision', at, text: `Close ${autoClose.side} ${autoClose.base} ${autoClose.symbol}. Our server sends it within a minute. ${autoClose.reason}`, tone: 'act' }
              : order
                ? {
                    label: 'Decision',
                    at,
                    text: `Proposes: ${order.kind} ${order.side} ${order.base} ${order.symbol} ≈ ${usd(order.notionalUsd)}${order.kind === 'open' ? ` at ${order.leverage}x` : ''}. Waiting for you in the order ticket.`,
                    tone: 'act',
                  }
                : proposal
                  ? {
                      label: 'Decision',
                      at,
                      text: `${proposal.kind === 'blocked' ? 'Blocked' : 'Hold'}. ${proposal.reason}`,
                      tone: proposal.kind === 'blocked' ? 'warn' : 'hold',
                    }
                  : {
                      label: 'Decision',
                      text: readError ? NOT_ANSWERING : 'Waiting for the first read.',
                      tone: readError ? 'warn' : 'hold',
                    }
  const liveSteps: CycleStep[] = [
    {
      label: 'Read markets',
      at,
      text: reading
        ? `${reading.specs.length} market${reading.specs.length === 1 ? '' : 's'} your key is locked to (${symbols.join(', ')}).${spec ? ` ${spec.symbol}: price ${usd(spec.mark)}, funding ${yearPct(spec.fundingAprPct)}.` : ''}`
        : 'Reading Lighter…',
    },
    {
      label: 'Read account',
      at,
      text: reading
        ? `Account #${agentKey.account}: free margin ${usd(reading.account.available)}, ${describePositions(reading.account, reading.specs)}.`
        : 'Reading Lighter…',
    },
    ...noteSteps(note),
    { label: 'Rule check', at, text: describeRule(rule, symbols) },
    decisionStep,
  ]
  const headline = !known
    ? serverWait
    : stopped
      ? stoppedText
      : onServer
        ? 'Our server reads Lighter every minute and acts on your rule. This page reads along.'
        : autoClose
          ? `${autoClose.reason} Our server closes the ${autoClose.side} on ${autoClose.symbol} within a minute, or press Review to send it now.`
          : order
            ? `The agent proposes to ${order.kind} a ${order.side} on ${order.symbol}. Nothing is sent until you approve it in the order ticket.`
            : proposal
              ? proposal.reason
              : 'Reading Lighter…'

  const barNow = act.busy
    ? (act.note ?? 'Working…')
    : !known
      ? serverWait
      : stopped
        ? stoppedText
        : onServer
          ? 'Running on our server. It sends orders without asking. Its receipts are below.'
          : stale
            ? stale
            : autoClose
              ? `Our server closes the ${autoClose.side} on ${autoClose.symbol} within a minute. ${autoClose.reason}`
              : order
                ? `Proposes: ${order.kind} ${order.side} ${order.symbol} ≈ ${usd(order.notionalUsd)}${order.kind === 'open' ? ` at ${order.leverage}x` : ''}.`
                : proposal
                  ? withLabel(proposal.kind === 'blocked' ? 'Blocked' : 'Holding', proposal.reason)
                  : readError
                    ? NOT_ANSWERING
                    : 'Reading Lighter…'

  const barActions = stopped ? (
    <>
      {facts && !agent?.stopping && (
        // The same request as Stop: our server closes everything and keeps trying until nothing is open.
        <button type="button" className={`setup-btn ${armStop ? 'agent-stop is-armed' : 'is-main'}`} disabled={act.busy} onClick={stop} onBlur={() => setArmStop(false)}>
          {armStop ? 'Press again: close it' : 'Close position'}
        </button>
      )}
      <button type="button" className="setup-btn" disabled={act.busy} onClick={() => void resume()}>
        Start again
      </button>
    </>
  ) : (
    <>
      {order && (
        <button type="button" className="setup-btn is-main" disabled={act.busy} onClick={() => setOpen({ kind: 'ticket' })}>
          Review
        </button>
      )}
      {needsUsd && (
        <button type="button" className="setup-btn is-main" disabled={act.busy || !ready} onClick={onAddFunds}>
          Add USDG ({usd(needsUsd)} more)
        </button>
      )}
      <button type="button" className={`setup-btn agent-stop ${armStop ? 'is-armed' : ''}`} disabled={act.busy} onClick={stop} onBlur={() => setArmStop(false)}>
        {armStop ? 'Press again: close all' : 'Stop'}
      </button>
    </>
  )

  // The server checks the rule against every locked market before Autopilot starts; say why before the user tries.
  const ruleProblem = reading ? ruleProblemAcross(rule, reading.specs, limits) : null
  // Markets the rule passes over because of Lighter's limits there: marked in the ledger, named in the mode panel.
  const skips = reading ? skippedMarkets(rule, reading.specs, limits) : []

  const ownStart =
    order && order.kind === 'open'
      ? {
          market: order.market,
          side: order.side,
          sizeUsd: rule.sizeUsd,
          leverage: order.leverage,
        }
      : {
          market: agentKey.markets[0],
          side: 'short' as const,
          sizeUsd: rule.sizeUsd,
          leverage: rule.leverage,
        }

  const modeName = onServer ? 'Autopilot' : 'Ask first'
  return (
    <>
      <AgentActionBar
        status={!known ? 'Checking' : `${stopped ? 'Stopped' : 'Running'} · ${modeName}`}
        tone={stopped || !known ? 'stopped' : 'live'}
        now={barNow}
        actions={barActions}
        aside={
          agent ? (
            <span className="action-telegram">
              <TelegramLogo />
              {agent.telegramLinked ? 'Telegram on' : 'Telegram off'}
            </span>
          ) : undefined
        }
        rule={{
          text: describeRule(rule, symbols),
          actions: known ? [{ label: 'Edit rule', onClick: () => setOpen({ kind: 'rule' }) }] : [],
        }}
        mode={{
          text: !known
            ? serverWait
            : onServer
              ? 'Autopilot: our server sends orders every minute, also with every page closed. Only you can withdraw, not the agent.'
              : 'Ask first: nothing opens until you approve it here. Our server closes it at your exits, page open or not.',
          actions: known ? [{ label: 'Change', onClick: () => setOpen({ kind: 'mode' }) }] : [],
        }}
      />
      <StepNote note={act.busy ? null : act.note} error={act.error} />
      <AgentMoneyCard
        connected
        ready={ready}
        money={
          reading
            ? { index: agentKey.account, free: reading.account.available, total: reading.account.equity }
            : account && { index: account.index, free: account.available, total: account.collateral }
        }
        readAt={reading?.readAt ?? null}
        lighterDown={readError !== null}
        onAdd={onAddFunds}
        onWithdraw={() => setOpen({ kind: 'withdraw' })}
      />
      {setup}

      <div className="dash-grid">
        <div className="dash-left">
          {facts && reading && (
            <AgentPositionCard facts={facts} exits={exits} readAt={reading.readAt} busy={act.busy} onClose={onServer || stopped ? undefined : () => void askCloseNow(facts.market)} />
          )}
          <Panel title="Agent">
            <AgentHeadline>{headline}</AgentHeadline>
            <AgentCycle
              title={stopped ? 'Stopped' : onServer ? 'Our server acts on your rule, this page reads along' : 'Latest pass'}
              steps={liveSteps}
              nextReadAt={!known || lastRead === null ? null : lastRead + READ_EVERY_MS}
            />
            <div className="setup-row">
              <button type="button" className="setup-link" disabled={act.busy || !known} onClick={() => void read()}>
                Read again now
              </button>
            </div>
            <ReadingGuide />
            <div className="watch-history">
              <h3 className="watch-history-title">Pass log</h3>
              <AgentLogView lines={lines} empty="starting…" />
            </div>
          </Panel>
        </div>
        <aside className="dash-right" aria-label="Markets">
          <Panel title={`Your markets · ${keyScan.rows.length}`}>
            <MarketLedger
              scan={keyScan}
              enterAprPct={rule.enterAprPct}
              readAt={reading?.readAt ?? null}
              top={16}
              skipped={new Map(skips.map((x) => [x.id, x.why]))}
            />
            <p className="setup-small">Held against your rule. The agent opens on the one that pays most, one position at a time.</p>
          </Panel>
        </aside>
      </div>

      <div className="dash-bottom">
        <AgentResults
          accountIndex={agentKey.account}
          since={agentKey.createdAt}
          markets={agentKey.markets}
          receipts={receipts}
          openPnl={openPnl}
        />
      </div>

      <SidePanel open={open?.kind === 'ticket'} title="Order ticket" onClose={close}>
        {order ? (
          <AgentOrderTicket
            plan={order}
            source="agent"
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

      <SidePanel open={open?.kind === 'close'} title="Close now" onClose={close}>
        {open?.kind === 'close' && (
          <AgentOrderTicket
            plan={open.plan}
            source="close-now"
            rule={rule}
            reading={reading}
            readAt={open.readAt}
            busy={act.busy}
            onApprove={() => void confirmCloseNow(open.plan)}
          />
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

/**
 * What in the preview is already real and what setup changes (owner's request, 3 Dec 2026: people must see the preview
 * is live data, not a placeholder, and that it becomes theirs once the wallet and key are in).
 */
function PreviewFacts({ count }: { count: number }) {
  return (
    <dl className="preview-facts">
      <div>
        <dt>Live now</dt>
        <dd>
          Real prices and funding from Lighter for {count || 'every'} stock perps, read every 30 seconds. The agent runs your rule (Rule & limits step) on them.
          It has no account yet, so it sends nothing.
        </dd>
      </div>
      <div>
        <dt>After setup</dt>
        <dd>
          Your markets (Markets step) replace this list, the rule stays yours to change any time (Edit rule), and your account, positions and results show here
          (Key & start step). From then on it proposes real orders, and nothing opens until you approve.
        </dd>
      </div>
    </dl>
  )
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="console-panel">
      <h2 className="console-panel-title">{title}</h2>
      {children}
    </section>
  )
}
