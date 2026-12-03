import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AgentLogView, useAgentLog } from '@/components/agent-loop-log'
import { AgentCycle, AgentHeadline, MarketLedger, noteSteps, ReadingGuide, useNoteLog, type CycleStep } from '@/components/agent-watch'
import { StepNote } from '@/components/setup-step'
import { SidePanel } from '@/components/side-panel'
import type { LighterAccount } from '@/data/lighter-account'
import type { StockMarket } from '@/data/lighter-markets'
import { useMarketNote } from '@/data/market-note'
import { useAction } from '@/hooks/use-action'
import type { SavedAgentKey } from '@/lib/agent-key-store'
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
import { describePositions, readAndPropose, readCloseNow, sendApproved, sendCloseNow, stopAll, type Reading, type Receipt } from '@/lib/agent-run'
import {
  addReceipt,
  limitsText,
  loadLimits,
  loadNotNow,
  loadOnServer,
  loadReceipts,
  loadStopped,
  saveNotNow,
  saveOnServer,
  saveStopped,
} from '@/lib/agent-store'
import { browserAgentRuntime } from '@/lib/browser-agent-runtime'
import { usd } from '@/lib/format-number'
import { staleNote } from '@/lib/stale-read'
import { scanMarkets, type Scan } from '@/lib/market-scan'
import { positionFacts } from '@/lib/position-facts'
import { AgentActionBar } from '@/sections/agent-action-bar'
import { AgentOrderTicket } from '@/sections/agent-order-ticket'
import { AgentOwnOrder } from '@/sections/agent-own-order'
import { AgentPositionCard } from '@/sections/agent-position-card'
import { AgentResults } from '@/sections/agent-results'
import { AgentRulePanel } from '@/sections/agent-rule-panel'
import { AgentHandOver, AgentServerPanel, TelegramLogo } from '@/sections/agent-server-panel'
import { serverStatus } from '@/data/agent-server'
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
// open and nothing is sent until the user approves in the order ticket.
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
function AgentIdle({ address, account, accountError, ready, onAddFunds, markets, marketsReadAt, rule, setup }: Props) {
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
  rule,
  onSaveRule,
  onSaveLimits,
  setup,
}: Props & { address: string; agentKey: SavedAgentKey }) {
  const name = (id: number) => markets.find((m) => m.id === id)?.symbol ?? `#${id}`
  const symbols = agentKey.markets.map(name)
  // Saved state is read at mount, not in an effect after it: that effect changed `read` and fired extra passes at once
  // (3 Dec 2026: the pass log showed each pass three times), and a stopped agent read once before it knew it was stopped.
  const [notNow, setNotNow] = useState<NotNow[]>(() => loadNotNow(address))
  const [reading, setReading] = useState<Reading | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [stopped, setStopped] = useState(() => loadStopped(address))
  const [armStop, setArmStop] = useState(false)
  const [receipts, setReceipts] = useState<Receipt[]>(() => loadReceipts(address))
  const [onServer, setOnServer] = useState(() => loadOnServer(address))
  const [lastRead, setLastRead] = useState<number | null>(null)
  const [open, setOpen] = useState<Open>(null)
  const [telegram, setTelegram] = useState<boolean | null>(null)
  const act = useAction()
  const { lines, add } = useAgentLog()
  const note = useMarketNote()
  useNoteLog(note, add)

  const read = useCallback(async () => {
    if (!address || !agentKey || !rule) return
    try {
      const r = await readAndPropose(agentKey, rule, loadLimits(address), browserAgentRuntime(address), notNow)
      setReading(r)
      setReadError(null)
      add(
        'read',
        `read ${r.specs.length} market${r.specs.length === 1 ? '' : 's'}${r.spec ? ` · ${r.spec.symbol} price ${usd(r.spec.mark)}, funding ${yearPct(r.spec.fundingAprPct)}` : ''}`,
        r.readAt,
      )
      add('read', `read account #${agentKey.account} · free margin ${usd(r.account.available)} · ${describePositions(r.account, r.specs)}`, r.readAt)
      const p = r.proposal
      if ('side' in p) {
        add(
          'act',
          `→ propose ${p.kind} ${p.side} ${p.base} ${p.symbol} ≈ ${usd(p.notionalUsd)}${p.kind === 'open' ? ` at ${p.leverage}x` : ''} · waiting for your approve`,
          r.readAt,
        )
      } else {
        add(p.kind === 'blocked' ? 'warn' : 'hold', `${p.kind} · ${p.reason}`, r.readAt)
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setReadError(msg)
      add('warn', `could not read Lighter · ${msg}`)
    }
    setLastRead(Date.now())
  }, [address, agentKey, rule, add, notNow])

  // What the approve and stop jobs say, and how they end, goes into the log too.
  useEffect(() => {
    if (act.note) add('ok', act.note)
  }, [act.note, add])
  useEffect(() => {
    if (act.error) add('warn', act.error)
  }, [act.error, add])

  useEffect(() => {
    if (stopped) return
    void read()
    // Also in a background tab (owner, 3 Dec 2026: the page stays open for hours behind other tabs). Browsers slow hidden
    // tabs' timers to about once a minute, the same pace as here.
    const t = window.setInterval(() => void read(), READ_EVERY_MS)
    return () => window.clearInterval(t)
  }, [read, stopped])

  // A deposit changes the page's account read; read Lighter again now instead of waiting up to a minute.
  const collateral = account?.collateral
  const seenCollateral = useRef(collateral)
  useEffect(() => {
    if (seenCollateral.current === collateral) return
    seenCollateral.current = collateral
    void read()
  }, [collateral, read])

  // While the server runs the agent, the bar says whether a Telegram chat follows it. Read again when a panel closes,
  // since connecting Telegram happens in the server panel.
  useEffect(() => {
    if (!onServer) return setTelegram(null)
    if (open) return
    let alive = true
    serverStatus(agentKey)
      .then((s) => alive && setTelegram(s.agent?.telegramLinked ?? null))
      .catch(() => alive && setTelegram(null))
    return () => {
      alive = false
    }
  }, [onServer, open, agentKey])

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
  const limits = loadLimits(address)
  const proposal = reading?.proposal
  // A margin block says how much is missing; the bar's main button becomes Add USDG with that amount.
  const needsUsd = proposal && 'needsUsd' in proposal ? proposal.needsUsd : undefined
  const order = proposal && 'side' in proposal ? proposal : null
  const record = (r: Receipt) => setReceipts(addReceipt(address, r))
  const close = () => setOpen(null)

  // In "Ask first" this page is the agent: closing it stops the proposals, closes included. The browser asks before it
  // closes, and the tab title says when an order waits for approval, so a background tab still gets noticed.
  const askFirstRunning = !onServer && !stopped
  useEffect(() => {
    if (!askFirstRunning) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [askFirstRunning])
  const waiting = askFirstRunning && order ? `Approve? ${order.kind} ${order.side} ${order.symbol}` : null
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
    const ok = r.sent.every((s) => s.code === 200)
    const unknown = r.sent.some((s) => s.code === 0)
    say(
      ok
        ? `Lighter accepted it. ${r.after ? `Now: ${r.after}.` : ''}`
        : unknown
          ? 'No answer from Lighter for part of it. See the receipt and check the position.'
          : 'Lighter refused part of it. See the receipt.',
    )
  }

  const approve = () =>
    act.run(async (say) => {
      if (!order) return
      close()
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

  const stop = () => {
    if (!armStop) return setArmStop(true)
    setArmStop(false)
    saveStopped(address, true)
    setStopped(true)
    void act.run(async (say) => {
      const r = await stopAll(agentKey, browserAgentRuntime(address), say)
      record(r)
      say(r.sent.length ? `Stopped. ${r.after ? `Now: ${r.after}.` : ''}` : 'Stopped. Nothing was open.')
      await read()
    })
  }

  const resume = () => {
    saveStopped(address, false)
    setStopped(false)
    act.setNote(null)
  }

  const saveNewRule = (r: CarryRule) => {
    onSaveRule(r)
    setReading(null)
    add('ok', `rule saved · ${describeRule(r, symbols)}`)
    close()
  }

  const stale = staleNote(readError, reading?.readAt)

  // The latest pass, step by step, from the same reading the bar shows.
  const at = reading?.readAt
  const decisionStep: CycleStep = act.busy
    ? {
        label: 'Sending',
        text: 'Checking again with fresh reads, then signing with the agent key and sending to Lighter.',
        tone: 'act',
      }
    : stale
      ? { label: 'Decision', text: stale, tone: 'warn' }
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
  const headline = onServer
    ? 'Our server reads Lighter every minute and acts on your rule. This page reads along.'
    : stopped
      ? 'Stopped. The agent makes no proposals until you start it again.'
      : order
        ? `The agent proposes to ${order.kind} a ${order.side} on ${order.symbol}. Nothing is sent until you approve it in the order ticket.`
        : proposal
          ? proposal.reason
          : 'Reading Lighter…'

  const barNow = onServer
    ? 'Running on our server. It sends orders without asking. Its receipts are in the server panel.'
    : stopped
      ? 'Stopped. No proposals until you start it again.'
      : act.busy
        ? (act.note ?? 'Working…')
        : stale
          ? stale
          : order
            ? `Proposes: ${order.kind} ${order.side} ${order.symbol} ≈ ${usd(order.notionalUsd)}${order.kind === 'open' ? ` at ${order.leverage}x` : ''}.`
            : proposal
              ? withLabel(proposal.kind === 'blocked' ? 'Blocked' : 'Holding', proposal.reason)
              : readError
                ? NOT_ANSWERING
                : 'Reading Lighter…'

  const barActions = onServer ? (
    <button type="button" className="setup-btn" onClick={() => setOpen({ kind: 'mode' })}>
      Server and Telegram
    </button>
  ) : stopped ? (
    <button type="button" className="setup-btn" disabled={act.busy} onClick={resume}>
      Start again
    </button>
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

  // The server checks the rule against every locked market at hand-over; say why before the user tries.
  const handOverProblem = reading ? ruleProblemAcross(rule, reading.specs, limits) : null
  // Markets the rule passes over because of Lighter's limits there: marked in the ledger, named in the hand-over panel.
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

  return (
    <>
      <AgentActionBar
        status={onServer ? 'Running · Run on its own' : stopped ? 'Stopped · Ask first' : 'Running · Ask first'}
        tone={stopped && !onServer ? 'stopped' : 'live'}
        now={barNow}
        actions={barActions}
        aside={
          onServer && telegram !== null ? (
            <span className="action-telegram">
              <TelegramLogo />
              {telegram ? 'Telegram on' : 'Telegram off'}
            </span>
          ) : undefined
        }
        rule={{
          text: describeRule(rule, symbols),
          actions: onServer ? [] : [{ label: 'Edit rule', onClick: () => setOpen({ kind: 'rule' }) }],
        }}
        mode={{
          text: onServer
            ? 'Run on its own: our server sends orders every minute, also with this page closed. It still cannot withdraw.'
            : 'Ask first: runs only while this page is open (behind other tabs is fine). Close it and the agent stops. Nothing is sent until you approve.',
          actions: [{ label: onServer ? 'Manage' : 'Change', onClick: () => setOpen({ kind: 'mode' }) }],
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
            <AgentPositionCard facts={facts} readAt={reading.readAt} busy={act.busy || onServer} onClose={() => void askCloseNow(facts.market)} />
          )}
          <Panel title="Agent">
            <AgentHeadline>{headline}</AgentHeadline>
            <AgentCycle
              title={onServer ? 'Our server acts on your rule, this page reads along' : stopped ? 'Stopped' : 'Latest pass'}
              steps={liveSteps}
              nextReadAt={stopped || lastRead === null ? null : lastRead + READ_EVERY_MS}
            />
            <div className="setup-row">
              <button type="button" className="setup-link" disabled={act.busy || stopped} onClick={() => void read()}>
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
        <AgentResults accountIndex={agentKey.account} since={agentKey.createdAt} markets={agentKey.markets} receipts={receipts} />
      </div>

      <SidePanel open={open?.kind === 'ticket'} title="Order ticket" onClose={close}>
        {order ? (
          <AgentOrderTicket
            plan={order}
            source="agent"
            account={agentKey.account}
            stopLossPct={rule.stopLossPct}
            freeUsd={reading?.account.available ?? null}
            readAt={reading?.readAt ?? null}
            busy={act.busy}
            onApprove={() => void approve()}
            onNotNow={order.kind === 'open' ? notNowOrder : undefined}
            ownOrder={
              <AgentOwnOrder
                agentKey={agentKey}
                address={address}
                markets={reading?.specs ?? []}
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
            account={agentKey.account}
            stopLossPct={rule.stopLossPct}
            freeUsd={reading?.account.available ?? null}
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
          onSave={saveNewRule}
          onSaveLimits={onSaveLimits}
        />
      </SidePanel>

      <SidePanel open={open?.kind === 'mode'} title={onServer ? 'Running on its own' : 'Run on its own'} onClose={close}>
        {onServer ? (
          <AgentServerPanel
            agentKey={agentKey}
            onLeave={() => {
              saveOnServer(address, false)
              setOnServer(false)
              close()
            }}
          />
        ) : (
          <>
            {handOverProblem && <p className="setup-error">Fix the rule first (Edit rule): {handOverProblem}</p>}
            {!handOverProblem && skips.length > 0 && (
              <p className="setup-small">The server skips {skips.map((x) => `${x.symbol} (${x.why})`).join(', ')} and uses the next best market.</p>
            )}
            <AgentHandOver
              agentKey={agentKey}
              rule={rule}
              limits={limits}
              markets={symbols.join(', ')}
              disabled={act.busy || Boolean(handOverProblem)}
              onDone={() => {
                saveOnServer(address, true)
                setOnServer(true)
                close()
              }}
            />
          </>
        )}
      </SidePanel>
    </>
  )
}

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
          (Key & start step). From then on it proposes real orders, and nothing is sent until you approve.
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
