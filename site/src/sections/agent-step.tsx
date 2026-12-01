import { useCallback, useEffect, useState } from 'react'
import { SetupStep, StepNote, type StepState } from '@/components/setup-step'
import type { StockMarket } from '@/data/lighter-markets'
import { useAction } from '@/hooks/use-action'
import type { SavedAgentKey } from '@/lib/agent-key-store'
import { describeRule, ruleProblem, type CarryRule } from '@/lib/agent-rule'
import { describePosition, readAndPropose, sendApproved, stopAll, type Reading } from '@/lib/agent-run'
import { addReceipt, loadLimits, loadReceipts, loadRule, loadStopped, saveRule, saveStopped, type Receipt } from '@/lib/agent-store'
import { clock, usd } from '@/lib/format-number'

type Props = { state: StepState; address?: string; agentKey: SavedAgentKey | null; markets: StockMarket[] }

/** How often the open page reads Lighter again for a new proposal. */
const READ_EVERY_MS = 60_000

const yearPct = (n: number | null) => (n === null ? 'no data yet' : `${n.toFixed(1)}% a year`)

// Step 6, "Ask first": the agent reads Lighter while this page is open and turns the rule into one proposal. Nothing is
// sent until the user presses Approve; then it reads and checks again, signs with the locked agent key and sends.
export function AgentStep({ state, address, agentKey, markets }: Props) {
  const name = (id: number) => markets.find((m) => m.id === id)?.symbol ?? `#${id}`
  const firstMarket = agentKey?.markets[0]
  const [rule, setRule] = useState<CarryRule | null>(null)
  const [draft, setDraft] = useState<CarryRule | null>(null)
  const [reading, setReading] = useState<Reading | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [stopped, setStopped] = useState(false)
  const [armStop, setArmStop] = useState(false)
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const act = useAction()

  useEffect(() => {
    if (!address || firstMarket === undefined) return
    const saved = loadRule(address, firstMarket)
    // A saved rule for a market the key may no longer trade falls back to the key's first market.
    const usable = agentKey?.markets.includes(saved.market) ? saved : { ...saved, market: firstMarket }
    setRule(usable)
    setDraft(usable)
    setStopped(loadStopped(address))
    setReceipts(loadReceipts(address))
  }, [address, firstMarket, agentKey?.markets])

  const read = useCallback(async () => {
    if (!address || !agentKey || !rule) return
    try {
      setReading(await readAndPropose(address, agentKey.account, rule, loadLimits(address)))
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
    return <SetupStep n={6} title="Ask first" why="The agent proposes, you approve. Each trade is signed only after you press Approve." state={state} />
  }

  const spec = reading?.spec
  const limits = loadLimits(address)
  const problem = spec ? ruleProblem(draft, spec, limits) : null
  const changed = JSON.stringify(draft) !== JSON.stringify(rule)
  const proposal = reading?.proposal
  const order = proposal && 'side' in proposal ? proposal : null

  const setField = (k: keyof CarryRule) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setDraft({ ...draft, [k]: Number(e.target.value) })

  const save = () => {
    saveRule(address, draft)
    setRule(draft)
    setReading(null)
  }

  const record = (r: Receipt) => setReceipts(addReceipt(address, r))

  const approve = () =>
    act.run(async (say) => {
      if (!order) return
      const r = await sendApproved(address, agentKey, rule, loadLimits(address), order, say)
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
      const r = await stopAll(agentKey, say)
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
    <SetupStep n={6} title="Ask first" why="The agent proposes, you approve. Each trade is signed only after you press Approve." state={state}>
      <fieldset className="setup-row">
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

        {stopped ? (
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

      {receipts.length > 0 && (
        <div className="agent-receipts">
          <h3 className="setup-legend">Receipts</h3>
          <ol>
            {receipts.map((r) => (
              <li key={r.at} className="agent-receipt">
                <p className="agent-receipt-head">
                  <time className="num" dateTime={new Date(r.at).toISOString()}>
                    {new Date(r.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </time>{' '}
                  {r.action}
                </p>
                <p className="setup-small">{r.reason}</p>
                <ul>
                  {r.sent.map((s, i) => (
                    <li key={i} className={s.code === 200 ? 'is-ok' : s.code === 0 ? 'is-unknown' : 'is-refused'}>
                      {s.what}: {s.code === 200 ? 'accepted by Lighter' : s.code === 0 ? s.message : `refused, ${s.code}${s.message ? ` ${s.message}` : ''}`}
                      {s.txHash && <span className="num"> · tx {s.txHash.slice(0, 10)}…</span>}
                    </li>
                  ))}
                </ul>
                {r.after && <p className="setup-small">After: {r.after}.</p>}
              </li>
            ))}
          </ol>
        </div>
      )}

      <p className="setup-small">
        Proposals come only while this page is open; proposals by Telegram while you are away come later. Approve signs
        with the agent key in this browser. Your wallet is not asked, and the key cannot withdraw or transfer.
      </p>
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
