import { useCallback, useEffect, useMemo, useState } from 'react'
import { AgentLogView, useAgentLog } from '@/components/agent-loop-log'
import { AgentCycle, AgentHeadline, MarketLedger, noteSteps, ReadingGuide, useNoteLog, type CycleStep } from '@/components/agent-watch'
import { AgentReceiptList } from '@/components/agent-receipt-list'
import { StepNote } from '@/components/setup-step'
import type { LighterAccount } from '@/data/lighter-account'
import { useMarketNote } from '@/data/market-note'
import type { StockMarket } from '@/data/lighter-markets'
import { useAction } from '@/hooks/use-action'
import type { SavedAgentKey } from '@/lib/agent-key-store'
import { DEFAULT_RULE, describeRule, ruleProblemAcross, type CarryRule, type NotNow, type Side } from '@/lib/agent-rule'
import { scanMarkets, type Scan } from '@/lib/market-scan'
import { ruleFromWords, type RuleFromWords } from '@/lib/rule-from-words'
import { AgentHandOver, AgentServerPanel } from '@/sections/agent-server-panel'
import { describePositions, readAndPropose, sendApproved, stopAll, type Reading, type Receipt } from '@/lib/agent-run'
import { browserAgentRuntime } from '@/lib/browser-agent-runtime'
import { addReceipt, DEFAULT_LIMITS, loadLimits, loadNotNow, loadOnServer, loadReceipts, loadRule, loadStopped, saveNotNow, saveOnServer, saveRule, saveStopped } from '@/lib/agent-store'
import { AgentOwnOrder } from '@/sections/agent-own-order'
import { clock, usd } from '@/lib/format-number'

type Props = {
  address?: string
  agentKey: SavedAgentKey | null
  markets: StockMarket[]
  /** When the market board's latest read came back from Lighter. */
  marketsReadAt: Date | null
  account: LighterAccount | null | undefined
  nextStep: string | null
}
type Fact = [string, React.ReactNode]

/** How often the open page reads Lighter again for a new proposal. */
const READ_EVERY_MS = 60_000
/** The market board refreshes this often; the preview reads along with it. */
const BOARD_EVERY_MS = 30_000

const day = (unix: number) => new Date(unix * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const limitsText = (address?: string) => {
  const l = address ? loadLimits(address) : DEFAULT_LIMITS
  return `Positions up to $${l.maxPositionUsd.toLocaleString('en-US')}. No new trades after a ${l.dailyLossPct}% loss in a day.`
}

const yearPct = (n: number | null) => (n === null ? 'no data yet' : `${n.toFixed(1)}% a year`)

// /app's main column. Before the key is locked: the agent card says what is missing, and the account reads from Lighter.
// After: "Ask first" reads Lighter while this page is open and turns the rule into one proposal. Nothing is sent until the
// user presses Approve; then it reads and checks again, signs with the locked agent key and sends.
export function AgentConsole(props: Props) {
  return props.address && props.agentKey ? <AgentLive {...props} address={props.address} agentKey={props.agentKey} /> : <AgentIdle {...props} />
}

function AgentIdle({ address, account, nextStep, markets, marketsReadAt }: Props) {
  return (
    <>
      <AgentCard
        status="Not running"
        tone="idle"
        facts={[
          ['Mode', 'Ask first: you approve each trade'],
          ['Markets', 'Picked in setup'],
          ['Key', 'Not made yet'],
          ['Limits', limitsText(address)],
        ]}
      >
        <p className="agent-card-next">{nextStep ? `Finish setup to start it. Next: ${nextStep}.` : 'Finish setup to start it.'}</p>
      </AgentCard>
      <AgentPreview markets={markets} readAt={marketsReadAt} />
      <div className="console-panels">
        <ConsolePanel title="Your account">
          {account ? (
            <dl className="setup-facts is-two">
              <div>
                <dt>Collateral</dt>
                <dd className="num">{usd(account.collateral)}</dd>
              </div>
              <div>
                <dt>Free margin</dt>
                <dd className="num">{usd(account.available)}</dd>
              </div>
              <div>
                <dt>Open positions</dt>
                <dd className="num">{account.positions}</dd>
              </div>
              <div>
                <dt>Open orders</dt>
                <dd className="num">{account.openOrders}</dd>
              </div>
            </dl>
          ) : (
            <p className="console-empty">{account === null ? 'No Lighter account for this wallet yet. Your first deposit opens one.' : address ? 'Reading Lighter…' : 'Connect a wallet to see it.'}</p>
          )}
        </ConsolePanel>
        <ConsolePanel title="Feed">
          <p className="console-empty">Every order the agent sends shows here with Lighter's answer.</p>
        </ConsolePanel>
      </div>
    </>
  )
}

const sidePlural = (s: Side) => (s === 'long' ? 'longs' : 'shorts')
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** What the default rule makes of one scan, in the words the headline, the steps and the log all use. */
function previewDecision(scan: Scan) {
  const r = DEFAULT_RULE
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
  return { opens: false, text: 'Hold. Lighter gave no funding rates in this read.', headline: 'Lighter gave no funding rates in this read, so the agent waits.' }
}

/**
 * Before setup: the default rule held against every stock perp from the market board, every 30 seconds, so the agent
 * is visible at work from the first second. It decides with the same entrySide as the real agent (scanMarkets), has no
 * account and sends nothing.
 */
function AgentPreview({ markets, readAt }: { markets: StockMarket[]; readAt: Date | null }) {
  const { lines, add } = useAgentLog()
  const [lastAt, setLastAt] = useState<number | null>(null)
  const scan = useMemo(() => scanMarkets(DEFAULT_RULE, markets), [markets])
  const decision = previewDecision(scan)
  const r = DEFAULT_RULE
  const note = useMarketNote()
  useNoteLog(note, add)

  // A new board read is a new array, so this runs once per read (every 30 seconds).
  useEffect(() => {
    if (!markets.length) return
    const at = readAt ?? new Date()
    add('read', `read ${markets.length} stock perps from Lighter`, at)
    add(decision.opens ? 'act' : 'hold', `${decision.opens ? '→ ' : ''}${decision.text}${decision.opens ? ' Preview only, nothing sent.' : ''}`, at)
    setLastAt(Date.now())
    // decision is derived from markets, so markets alone marks a new read.
  }, [markets, add])

  if (!markets.length) {
    return (
      <ConsolePanel title="Agent · preview">
        <AgentHeadline>Reading every stock perp on Lighter…</AgentHeadline>
      </ConsolePanel>
    )
  }

  const steps: CycleStep[] = [
    {
      label: 'Read',
      at: readAt ?? undefined,
      text: `${markets.length} stock perps from Lighter, with the funding each side pays.${scan.noData ? ` ${scan.noData} had no funding rate.` : ''}`,
    },
    ...noteSteps(note),
    {
      label: 'Rule check',
      at: readAt ?? undefined,
      text: `Default rule: open $${r.sizeUsd} at ${r.leverage}x on the side Lighter pays, once that pay reaches ${r.enterAprPct}% a year. ${scan.opening.length} of ${scan.rows.length} reached it.`,
    },
    { label: 'Decision', text: <>{decision.text} {decision.opens && <strong>Preview only, nothing is sent.</strong>}</>, tone: decision.opens ? 'act' : 'hold' },
  ]

  return (
    <ConsolePanel title="Agent · preview">
      <AgentHeadline>{decision.headline}</AgentHeadline>
      <p className="setup-small">
        A preview with the default rule, live from Lighter, before you set anything up. It has no account and sends nothing. Your own rule and markets come in setup.
      </p>
      <AgentCycle title="Latest pass" steps={steps} nextReadAt={lastAt === null ? null : lastAt + BOARD_EVERY_MS} />
      <MarketLedger scan={scan} enterAprPct={r.enterAprPct} readAt={readAt} />
      <ReadingGuide />
      <div className="watch-history">
        <h3 className="watch-history-title">Pass log</h3>
        <AgentLogView lines={lines} empty="reading Lighter…" />
      </div>
    </ConsolePanel>
  )
}

function AgentLive({ address, agentKey, markets }: Props & { address: string; agentKey: SavedAgentKey }) {
  const name = (id: number) => markets.find((m) => m.id === id)?.symbol ?? `#${id}`
  const symbols = agentKey.markets.map(name)
  const [notNow, setNotNow] = useState<NotNow[]>([])
  const [rule, setRule] = useState<CarryRule | null>(null)
  const [draft, setDraft] = useState<CarryRule | null>(null)
  const [words, setWords] = useState('')
  const [understood, setUnderstood] = useState<RuleFromWords | null>(null)
  const [reading, setReading] = useState<Reading | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [stopped, setStopped] = useState(false)
  const [armStop, setArmStop] = useState(false)
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [onServer, setOnServer] = useState(false)
  const [lastRead, setLastRead] = useState<number | null>(null)
  const act = useAction()
  const { lines, add } = useAgentLog()
  const note = useMarketNote()
  useNoteLog(note, add)

  useEffect(() => {
    if (!address) return
    const saved = loadRule(address)
    setRule(saved)
    setDraft(saved)
    setNotNow(loadNotNow(address))
    setStopped(loadStopped(address))
    setOnServer(loadOnServer(address))
    setReceipts(loadReceipts(address))
  }, [address])

  const read = useCallback(async () => {
    if (!address || !agentKey || !rule) return
    try {
      const r = await readAndPropose(agentKey, rule, loadLimits(address), browserAgentRuntime(address), notNow)
      setReading(r)
      setReadError(null)
      add('read', `read ${r.specs.length} market${r.specs.length === 1 ? '' : 's'}${r.spec ? ` · ${r.spec.symbol} price ${usd(r.spec.mark)}, funding ${yearPct(r.spec.fundingAprPct)}` : ''}`, r.readAt)
      add('read', `read account #${agentKey.account} · free margin ${usd(r.account.available)} · ${describePositions(r.account, r.specs)}`, r.readAt)
      const p = r.proposal
      if ('side' in p) {
        add('act', `→ propose ${p.kind} ${p.side} ${p.base} ${p.symbol} ≈ ${usd(p.notionalUsd)}${p.kind === 'open' ? ` at ${p.leverage}x` : ''} · waiting for your approve`, r.readAt)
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
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') void read()
    }, READ_EVERY_MS)
    return () => window.clearInterval(t)
  }, [read, stopped])

  if (!rule || !draft) {
    return <AgentCard status="Loading" tone="idle" facts={[]} />
  }

  const spec = reading?.spec
  const limits = loadLimits(address)
  const problem = reading ? ruleProblemAcross(draft, reading.specs, limits) : null
  const changed = JSON.stringify(draft) !== JSON.stringify(rule)
  const proposal = reading?.proposal
  const order = proposal && 'side' in proposal ? proposal : null

  const setField = (k: keyof CarryRule) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setDraft({ ...draft, [k]: Number(e.target.value) })

  const setSide = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const { only: _, ...rest } = draft
    setDraft(e.target.value ? { ...rest, only: e.target.value as Side } : rest)
  }

  // Only the markets the key is locked to, so words can never pick a market the agent cannot trade.
  const readWords = (e: React.FormEvent) => {
    e.preventDefault()
    const keyMarkets = agentKey.markets.map((id) => ({ id, symbol: name(id) }))
    const r = ruleFromWords(words, keyMarkets, draft)
    setUnderstood(r)
    setDraft(r.rule)
  }

  const save = () => {
    saveRule(address, draft)
    setRule(draft)
    setReading(null)
  }

  const record = (r: Receipt) => setReceipts(addReceipt(address, r))

  // "Not now": nothing is sent; this market and side are not proposed again for an hour, or until the pay dips under the
  // open level. The read that follows can propose the next market.
  const notNowOrder = () => {
    if (!order || order.kind !== 'open') return
    const next = [...notNow.filter((n) => !(n.market === order.market && n.side === order.side)), { market: order.market, side: order.side, at: Date.now() }]
    saveNotNow(address, next)
    setNotNow(next)
    add('hold', `Not now by you · ${order.side} ${order.symbol}. Not proposed again for an hour, or until its pay dips under your open level.`)
  }

  const approve = () =>
    act.run(async (say) => {
      if (!order) return
      const r = await sendApproved(agentKey, rule, loadLimits(address), order, browserAgentRuntime(address), notNow, say)
      record(r)
      const ok = r.sent.every((s) => s.code === 200)
      const unknown = r.sent.some((s) => s.code === 0)
      say(ok ? `Lighter accepted it. ${r.after ? `Now: ${r.after}.` : ''}` : unknown ? 'No answer from Lighter for part of it. See the receipt below and check the position.' : 'Lighter refused part of it. See the receipt below.')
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

  const keyFacts: Fact[] = [
    ['Mode', onServer ? 'Runs on its own, on our server' : 'Ask first: you approve each trade'],
    ['Markets', agentKey.markets.map(name).join(', ')],
    ['Key valid until', day(agentKey.validUntil)],
    ['Limits', limitsText(address)],
  ]
  const status = onServer ? 'Running on our server' : stopped ? 'Stopped' : 'Running while this page is open'

  // The latest pass, step by step, from the same reading the Now panel shows.
  const at = reading?.readAt
  const decisionStep: CycleStep = act.busy
    ? { label: 'Sending', text: 'Checking again with fresh reads, then signing with the agent key and sending to Lighter.', tone: 'act' }
    : order
      ? {
          label: 'Decision',
          at,
          text: `Proposes: ${order.kind} ${order.side} ${order.base} ${order.symbol} ≈ ${usd(order.notionalUsd)}${order.kind === 'open' ? ` at ${order.leverage}x` : ''}. Waiting for you to approve.`,
          tone: 'act',
        }
      : proposal
        ? { label: 'Decision', at, text: `${proposal.kind === 'blocked' ? 'Blocked' : 'Hold'}. ${proposal.reason}`, tone: proposal.kind === 'blocked' ? 'warn' : 'hold' }
        : { label: 'Decision', text: readError ? `Could not read Lighter: ${readError}` : 'Waiting for the first read.', tone: readError ? 'warn' : 'hold' }
  const liveSteps: CycleStep[] = [
    {
      label: 'Read market',
      at,
      text: reading ? `${reading.specs.length} market${reading.specs.length === 1 ? '' : 's'} your key is locked to (${symbols.join(', ')}).${spec ? ` ${spec.symbol}: price ${usd(spec.mark)}, funding ${yearPct(spec.fundingAprPct)}.` : ''}` : 'Reading Lighter…',
    },
    {
      label: 'Read account',
      at,
      text: reading ? `Account #${agentKey.account}: free margin ${usd(reading.account.available)}, ${describePositions(reading.account, reading.specs)}.` : 'Reading Lighter…',
    },
    ...noteSteps(note),
    { label: 'Rule check', at, text: describeRule(rule, symbols) },
    decisionStep,
  ]
  const liveHeadline = onServer
    ? 'Our server reads Lighter every minute and acts on your rule. This page reads along.'
    : stopped
      ? 'Stopped. The agent makes no proposals until you start it again.'
      : order
        ? `The agent proposes to ${order.kind} a ${order.side} on ${order.symbol}. Nothing is sent until you approve.`
        : proposal
          ? proposal.reason
          : 'Reading Lighter…'

  return (
    <>
      <AgentCard status={status} tone={onServer ? 'live' : stopped ? 'stopped' : 'live'} facts={keyFacts}>
        <p className="agent-rule-text">{describeRule(rule, symbols)}</p>
        {!onServer && (
          <div className="setup-row">
            {stopped ? (
              <button type="button" className="setup-btn" disabled={act.busy} onClick={resume}>
                Start again
              </button>
            ) : (
              <button type="button" className={`setup-btn agent-stop ${armStop ? 'is-armed' : ''}`} disabled={act.busy} onClick={stop} onBlur={() => setArmStop(false)}>
                {armStop ? 'Press again: cancel orders and close all' : 'Stop'}
              </button>
            )}
          </div>
        )}
      </AgentCard>

      <ConsolePanel title="Agent">
        <AgentHeadline>{liveHeadline}</AgentHeadline>
        <AgentCycle
          title={onServer ? 'This page reads along; our server acts on your rule' : stopped ? 'Stopped' : 'Latest pass'}
          steps={liveSteps}
          nextReadAt={stopped || lastRead === null ? null : lastRead + READ_EVERY_MS}
        />
        <ReadingGuide />
        <div className="watch-history">
          <h3 className="watch-history-title">Pass log</h3>
          <AgentLogView lines={lines} empty="starting…" />
        </div>
      </ConsolePanel>

      <div className="console-panels">
        <ConsolePanel title="Now">
          <div className="agent-now" aria-live="polite">
            {onServer ? (
              <p className="console-empty">The server reads Lighter every minute and acts on your rule. Its receipts are below.</p>
            ) : stopped ? (
              <p className="agent-proposal is-stopped">Stopped. The agent makes no proposals until you start it again.</p>
            ) : order ? (
              <div className="agent-proposal is-order">
                <p className="agent-proposal-head">
                  {order.kind === 'open' ? 'Open' : 'Close'} {order.side} {order.base} {order.symbol}
                  <span className="num">
                    {' '}
                    ≈ {usd(order.notionalUsd)}
                    {order.kind === 'open' ? ` at ${order.leverage}x` : ''}, worst price {usd(order.worstPrice)}
                  </span>
                </p>
                <p className="agent-proposal-why">{order.reason}</p>
              </div>
            ) : proposal ? (
              <p className={`agent-proposal is-${proposal.kind}`}>{proposal.reason}</p>
            ) : (
              <p className="agent-proposal">{readError ? `Could not read Lighter: ${readError}` : 'Reading Lighter…'}</p>
            )}
            {!onServer && !stopped && (
              <div className="setup-row">
                {order && (
                  <button type="button" className="setup-btn is-main" disabled={act.busy || changed} onClick={() => void approve()}>
                    Approve and send
                  </button>
                )}
                {order?.kind === 'open' && (
                  <button type="button" className="setup-btn" disabled={act.busy} onClick={notNowOrder}>
                    Not now
                  </button>
                )}
                <button type="button" className="setup-link" disabled={act.busy} onClick={() => void read()}>
                  Read again
                </button>
              </div>
            )}
            <StepNote note={act.note} error={act.error} />
            {reading && <p className="setup-small">Read from Lighter at {clock(reading.readAt)}. Reads again every minute while this page is open.</p>}
            {!onServer && !stopped && (
              <AgentOwnOrder
                agentKey={agentKey}
                address={address}
                markets={reading?.specs ?? []}
                start={order && order.kind === 'open' ? { market: order.market, side: order.side, sizeUsd: rule.sizeUsd, leverage: order.leverage } : { market: agentKey.markets[0], side: 'short', sizeUsd: rule.sizeUsd, leverage: rule.leverage }}
                busy={act.busy}
                run={act.run}
                onSent={(r) => {
                  record(r)
                  void read()
                }}
              />
            )}
          </div>
        </ConsolePanel>

        <ConsolePanel title="Market and position">
          <dl className="setup-facts is-two">
            <div>
              <dt>{spec?.symbol ?? 'Market'} price</dt>
              <dd className="num">{spec ? usd(spec.mark) : '…'}</dd>
            </div>
            <div>
              <dt>Funding now</dt>
              <dd className="num">{spec ? yearPct(spec.fundingAprPct) : '…'}</dd>
            </div>
            <div>
              <dt>Position</dt>
              <dd>{reading ? describePositions(reading.account, reading.specs) : '…'}</dd>
            </div>
            <div>
              <dt>Free margin</dt>
              <dd className="num">{reading ? usd(reading.account.available) : '…'}</dd>
            </div>
          </dl>
        </ConsolePanel>
      </div>

      {onServer ? (
        <ConsolePanel title="On our server">
          <AgentServerPanel
            agentKey={agentKey}
            onLeave={() => {
              saveOnServer(address, false)
              setOnServer(false)
            }}
          />
        </ConsolePanel>
      ) : (
        <ConsolePanel title="Feed">
          {receipts.length ? <AgentReceiptList receipts={receipts} title="Receipts from Lighter" /> : <p className="console-empty">Every order the agent sends shows here with Lighter's answer.</p>}
          <p className="setup-small">
            Approve signs with the agent key in this browser. Your wallet is not asked, and the key cannot withdraw or transfer.
          </p>
        </ConsolePanel>
      )}

      <ConsolePanel title="Rule">
        <details className="console-edit" open={changed || undefined}>
          <summary>{onServer ? 'See the rule (take the key back to this browser to change it)' : 'Change the rule'}</summary>
          {!onServer && (
            <form className="agent-words" onSubmit={readWords}>
              <label className="setup-field">
                <span>Say it in your own words (English or Indonesian)</span>
                <textarea
                  rows={2}
                  value={words}
                  placeholder="short NVDA kalau funding di atas 15% setahun, maksimal $50, stop kalau rugi 5%"
                  onChange={(e) => setWords(e.target.value)}
                />
              </label>
              <button type="submit" className="setup-btn" disabled={!words.trim()}>
                Fill the rule from these words
              </button>
              {understood && (
                <p className="agent-words-read">
                  {understood.heard.length ? `Understood: ${understood.heard.join(', ')}.` : 'Nothing in these words matched a rule field.'}
                  {understood.assumed.length > 0 && ` Kept as before: ${understood.assumed.join(', ')}.`} Check the fields below, then save.
                  {understood.marketNote && ` ${understood.marketNote}`}
                </p>
              )}
            </form>
          )}
          <fieldset className="setup-row" disabled={onServer}>
            <legend className="setup-legend">Your rule</legend>
            <p className="setup-small">
              Markets: the {symbols.length} your key is locked to ({symbols.join(', ')}). The agent opens on whichever pays most, one position at a time. To
              change them, pick markets in step 3 and lock a new key.
            </p>
            <label className="setup-field">
              <span>Side</span>
              <select value={draft.only ?? ''} onChange={setSide}>
                <option value="">Whichever Lighter pays</option>
                <option value="short">Short only</option>
                <option value="long">Long only</option>
              </select>
            </label>
            <NumberField label="Open at, % a year" value={draft.enterAprPct} step={1} onChange={setField('enterAprPct')} />
            <NumberField label="Close under, % a year" value={draft.exitAprPct} step={1} onChange={setField('exitAprPct')} />
            <NumberField label="Size, $" value={draft.sizeUsd} step={1} onChange={setField('sizeUsd')} />
            <NumberField label="Leverage, x" value={draft.leverage} step={1} onChange={setField('leverage')} />
            <NumberField label="Stop at a loss of, %" value={draft.stopLossPct} step={1} onChange={setField('stopLossPct')} />
          </fieldset>
          {changed && <p className="agent-rule-text">{describeRule(draft, symbols)}</p>}
          {problem && <p className="setup-error">{problem}</p>}
          {changed && (
            <div className="setup-row">
              <button type="button" className="setup-btn is-main" disabled={Boolean(problem) || act.busy} onClick={save}>
                Save rule
              </button>
              <button type="button" className="setup-link" onClick={() => setDraft(rule)}>
                Undo changes
              </button>
            </div>
          )}
        </details>
      </ConsolePanel>

      {!onServer && (
        <ConsolePanel title="Run on its own">
          <AgentHandOver
            agentKey={agentKey}
            rule={rule}
            limits={limits}
            markets={agentKey.markets.map(name).join(', ')}
            disabled={act.busy || changed || Boolean(problem)}
            onDone={() => {
              saveOnServer(address, true)
              setOnServer(true)
            }}
          />
        </ConsolePanel>
      )}
    </>
  )
}

/** The agent itself: what state it is in, what it may trade, until when, within which limits. */
function AgentCard({ status, tone, facts, children }: { status: string; tone: 'idle' | 'live' | 'stopped'; facts: Fact[]; children?: React.ReactNode }) {
  return (
    <section className={`agent-card is-${tone}`} aria-labelledby="agent-card-title">
      <div className="agent-card-head">
        <h2 id="agent-card-title" className="agent-card-title">
          Your agent
        </h2>
        <span className="agent-status" role="status">
          {status}
        </span>
      </div>
      {facts.length > 0 && (
        <dl className="agent-card-facts">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </section>
  )
}

function ConsolePanel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="console-panel">
      <h2 className="console-panel-title">{title}</h2>
      {children}
    </section>
  )
}

function NumberField({ label, value, step, onChange }: { label: string; value: number; step: number; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) {
  return (
    <label className="setup-field is-narrow">
      <span>{label}</span>
      <input type="number" inputMode="decimal" step={step} value={Number.isFinite(value) ? value : ''} onChange={onChange} />
    </label>
  )
}
