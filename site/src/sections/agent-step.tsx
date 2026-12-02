import { useCallback, useEffect, useState } from 'react'
import { AgentReceiptList } from '@/components/agent-receipt-list'
import { SetupStep, StepNote, type StepState } from '@/components/setup-step'
import type { StockMarket } from '@/data/lighter-markets'
import { useAction } from '@/hooks/use-action'
import type { SavedAgentKey } from '@/lib/agent-key-store'
import { describeRule, ruleProblem, type CarryRule, type Side } from '@/lib/agent-rule'
import { ruleFromWords, type RuleFromWords } from '@/lib/rule-from-words'
import { AgentHandOver, AgentServerPanel } from '@/sections/agent-server-panel'
import { describePosition, readAndPropose, sendApproved, stopAll, type Reading, type Receipt } from '@/lib/agent-run'
import { browserAgentRuntime } from '@/lib/browser-agent-runtime'
import { addReceipt, loadLimits, loadOnServer, loadReceipts, loadRule, loadStopped, saveOnServer, saveRule, saveStopped } from '@/lib/agent-store'
import { clock, usd } from '@/lib/format-number'

type Props = { state: StepState; address?: string; agentKey: SavedAgentKey | null; markets: StockMarket[] }

/** How often the open page reads Lighter again for a new proposal. */
const READ_EVERY_MS = 60_000

const STEP_WHY = 'Ask first: the agent proposes and you approve each trade. Or hand it to our server to run on its own.'

const yearPct = (n: number | null) => (n === null ? 'no data yet' : `${n.toFixed(1)}% a year`)

// Step 6, "Ask first": the agent reads Lighter while this page is open and turns the rule into one proposal. Nothing is
// sent until the user presses Approve; then it reads and checks again, signs with the locked agent key and sends.
export function AgentStep({ state, address, agentKey, markets }: Props) {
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
  const act = useAction()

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
    try {
      setReading(await readAndPropose(agentKey.account, rule, loadLimits(address), browserAgentRuntime(address)))
      setReadError(null)
    } catch (e) {
      setReadError(e instanceof Error ? e.message : String(e))
    }
  }, [address, agentKey, rule])

  useEffect(() => {
    if (state === 'later' || stopped) return
    void read()
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') void read()
    }, READ_EVERY_MS)
    return () => window.clearInterval(t)
  }, [read, state, stopped])

  if (!address || !agentKey || !rule || !draft) {
    return <SetupStep n={6} title="Run your rule" why={STEP_WHY} state={state} />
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

  return (
    <SetupStep n={6} title="Run your rule" why={STEP_WHY} state={state}>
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
        <legend className="setup-legend">Your rule{onServer ? ' (take the key back to this browser to change it)' : ''}</legend>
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
      <p className="agent-rule-text">{describeRule(draft, name(draft.market))}</p>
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

      <div className="agent-now" aria-live="polite">
        <dl className="setup-facts">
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

        {onServer ? null : stopped ? (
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
        {reading && <p className="setup-small">Read from Lighter at {clock(reading.readAt)}. Reads again every minute while this page is open.</p>}
      </div>

      {onServer ? (
        <AgentServerPanel
          agentKey={agentKey}
          onLeave={() => {
            saveOnServer(address, false)
            setOnServer(false)
          }}
        />
      ) : (
        <>
          <div className="setup-row">
            {order && !stopped && (
              <button type="button" className="setup-btn is-main" disabled={act.busy || changed} onClick={() => void approve()}>
                Approve and send
              </button>
            )}
            {!stopped && (
              <button type="button" className="setup-link" disabled={act.busy} onClick={() => void read()}>
                Read again
              </button>
            )}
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
          <StepNote note={act.note} error={act.error} />

          <AgentReceiptList receipts={receipts} />

          <p className="setup-small">
            Proposals come only while this page is open; proposals by Telegram while you are away come later. Approve signs
            with the agent key in this browser. Your wallet is not asked, and the key cannot withdraw or transfer.
          </p>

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
        </>
      )}
    </SetupStep>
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
