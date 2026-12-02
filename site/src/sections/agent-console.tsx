import { useCallback, useEffect, useRef, useState } from 'react'
import { AgentLogView, AgentLoop, useAgentLog, type LoopStage } from '@/components/agent-loop-log'
import { AgentReceiptList } from '@/components/agent-receipt-list'
import { StepNote } from '@/components/setup-step'
import type { LighterAccount } from '@/data/lighter-account'
import type { StockMarket } from '@/data/lighter-markets'
import { useAction } from '@/hooks/use-action'
import type { SavedAgentKey } from '@/lib/agent-key-store'
import { DEFAULT_RULE, describeRule, entrySide, ruleProblem, waitReason, type CarryRule, type Side } from '@/lib/agent-rule'
import { ruleFromWords, type RuleFromWords } from '@/lib/rule-from-words'
import { AgentHandOver, AgentServerPanel } from '@/sections/agent-server-panel'
import { describePosition, readAndPropose, sendApproved, stopAll, type Reading, type Receipt } from '@/lib/agent-run'
import { browserAgentRuntime } from '@/lib/browser-agent-runtime'
import { addReceipt, DEFAULT_LIMITS, loadLimits, loadOnServer, loadReceipts, loadRule, loadStopped, saveOnServer, saveRule, saveStopped } from '@/lib/agent-store'
import { clock, usd } from '@/lib/format-number'

type Props = { address?: string; agentKey: SavedAgentKey | null; markets: StockMarket[]; account: LighterAccount | null | undefined; nextStep: string | null }
type Fact = [string, React.ReactNode]

/** How often the open page reads Lighter again for a new proposal. */
const READ_EVERY_MS = 60_000
/** The market board refreshes this often; the preview reads along with it. */
const BOARD_EVERY_MS = 30_000
const PREVIEW_MARKET = 'NVDA'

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

function AgentIdle({ address, account, nextStep, markets }: Props) {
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
      <AgentPreview markets={markets} />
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

/**
 * Before setup: the default rule run against live NVDA reads from the market board, so the loop is visible from the
 * first second. It decides with the same entrySide/waitReason as the real agent, has no account and sends nothing.
 */
function AgentPreview({ markets }: { markets: StockMarket[] }) {
  const { lines, add } = useAgentLog()
  const [stage, setStage] = useState<LoopStage | null>(null)
  const [lastAt, setLastAt] = useState<number | null>(null)
  const ruleLogged = useRef(false)
  const m = markets.find((x) => x.symbol === PREVIEW_MARKET) ?? markets[0]

  // A new board read is a new array, so m is a new object every 30 seconds.
  useEffect(() => {
    if (!m) return
    const rule: CarryRule = { ...DEFAULT_RULE, market: m.id }
    add('read', `read ${m.symbol} · price ${usd(m.price)} · funding ${yearPct(m.fundingAprPct)}`)
    if (m.fundingAprPct === null) {
      add('hold', `hold · no ${m.symbol} funding rate from Lighter yet`)
      setStage('check')
    } else {
      if (!ruleLogged.current) add('rule', `rule · open $${rule.sizeUsd} at ${rule.leverage}x once funding reaches ${rule.enterAprPct}% a year`)
      ruleLogged.current = true
      const side = entrySide(rule, m.fundingAprPct)
      add(side ? 'act' : 'hold', side ? `→ would propose: open ${side} ${m.symbol}. Preview only, nothing sent.` : `hold · ${waitReason(rule, m.fundingAprPct)}`)
      setStage(side ? 'propose' : 'check')
    }
    setLastAt(Date.now())
  }, [m, add])

  return (
    <ConsolePanel title="Agent loop · preview">
      <AgentLoop stage={stage} upTo="propose" nextReadAt={lastAt === null ? null : lastAt + BOARD_EVERY_MS} label={`Default rule on ${m?.symbol ?? PREVIEW_MARKET}, live from Lighter`} />
      <AgentLogView lines={lines} empty="reading Lighter…" />
      <p className="setup-small">The agent's rule check on live prices, before you set anything up. It has no account and sends nothing.</p>
    </ConsolePanel>
  )
}

function AgentLive({ address, agentKey, markets }: Props & { address: string; agentKey: SavedAgentKey }) {
  const name = (id: number) => markets.find((m) => m.id === id)?.symbol ?? `#${id}`
  const firstMarket = agentKey?.markets[0]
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
  const [stage, setStage] = useState<LoopStage | null>(null)
  const [lastRead, setLastRead] = useState<number | null>(null)
  const act = useAction()
  const { lines, add } = useAgentLog()

  useEffect(() => {
    if (!address || firstMarket === undefined) return
    const saved = loadRule(address, firstMarket)
    // A saved rule for a market the key may no longer trade falls back to the key's first market.
    const usable = agentKey?.markets.includes(saved.market) ? saved : { ...saved, market: firstMarket }
    setRule(usable)
    setDraft(usable)
    setStopped(loadStopped(address))
    setOnServer(loadOnServer(address))
    setReceipts(loadReceipts(address))
  }, [address, firstMarket, agentKey?.markets])

  const read = useCallback(async () => {
    if (!address || !agentKey || !rule) return
    setStage('read')
    try {
      const r = await readAndPropose(agentKey.account, rule, loadLimits(address), browserAgentRuntime(address))
      setReading(r)
      setReadError(null)
      add('read', `read ${r.spec.symbol} · price ${usd(r.spec.mark)} · funding ${yearPct(r.spec.fundingAprPct)}`, r.readAt)
      add('read', `read account #${agentKey.account} · free margin ${usd(r.account.available)} · ${describePosition(r.account, rule.market, r.spec.symbol)}`, r.readAt)
      const p = r.proposal
      if ('side' in p) {
        add('act', `→ propose ${p.kind} ${p.side} ${p.base} ${p.symbol} ≈ ${usd(p.notionalUsd)}${p.kind === 'open' ? ` at ${p.leverage}x` : ''} · waiting for your approve`, r.readAt)
        setStage('approve')
      } else {
        add(p.kind === 'blocked' ? 'warn' : 'hold', `${p.kind} · ${p.reason}`, r.readAt)
        setStage('check')
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setReadError(msg)
      add('warn', `could not read Lighter · ${msg}`)
      setStage(null)
    }
    setLastRead(Date.now())
  }, [address, agentKey, rule, add])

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
  const problem = spec ? ruleProblem(draft, spec, limits) : null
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

  const approve = () =>
    act.run(async (say) => {
      if (!order) return
      const r = await sendApproved(agentKey, rule, loadLimits(address), order, browserAgentRuntime(address), say)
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

  return (
    <>
      <AgentCard status={status} tone={onServer ? 'live' : stopped ? 'stopped' : 'live'} facts={keyFacts}>
        <p className="agent-rule-text">{describeRule(rule, name(rule.market))}</p>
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

      <ConsolePanel title="Agent loop">
        <AgentLoop
          stage={stopped ? null : act.busy ? 'send' : stage}
          nextReadAt={stopped || lastRead === null ? null : lastRead + READ_EVERY_MS}
          label={onServer ? 'Our server acts on your rule; this page reads along' : stopped ? 'Stopped' : `Rule on ${name(rule.market)}, reading Lighter every minute`}
        />
        <AgentLogView lines={lines} empty="starting…" />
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
                <button type="button" className="setup-link" disabled={act.busy} onClick={() => void read()}>
                  Read again
                </button>
              </div>
            )}
            <StepNote note={act.note} error={act.error} />
            {reading && <p className="setup-small">Read from Lighter at {clock(reading.readAt)}. Reads again every minute while this page is open.</p>}
          </div>
        </ConsolePanel>

        <ConsolePanel title="Market and position">
          <dl className="setup-facts is-two">
            <div>
              <dt>{spec?.symbol ?? name(rule.market)} price</dt>
              <dd className="num">{spec ? usd(spec.mark) : '…'}</dd>
            </div>
            <div>
              <dt>Funding now</dt>
              <dd className="num">{spec ? yearPct(spec.fundingAprPct) : '…'}</dd>
            </div>
            <div>
              <dt>Position</dt>
              <dd>{reading ? describePosition(reading.account, rule.market, reading.spec.symbol) : '…'}</dd>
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
                </p>
              )}
            </form>
          )}
          <fieldset className="setup-row" disabled={onServer}>
            <legend className="setup-legend">Your rule</legend>
            <label className="setup-field">
              <span>Market</span>
              <select value={draft.market} onChange={setField('market')}>
                {agentKey.markets.map((id) => (
                  <option key={id} value={id}>
                    {name(id)}
                  </option>
                ))}
              </select>
            </label>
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
          {changed && <p className="agent-rule-text">{describeRule(draft, name(draft.market))}</p>}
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
