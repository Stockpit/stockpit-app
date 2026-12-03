import { useState } from 'react'
import type { StockMarket } from '@/data/lighter-markets'
import { describeRule, ruleProblemAcross, skippedMarkets, type CarryRule, type Limits, type MarketSpec, type Side } from '@/lib/agent-rule'
import { scanMarkets } from '@/lib/market-scan'
import { ruleFromWords, type RuleFromWords } from '@/lib/rule-from-words'

// Edit rule (owner's decision, 3 Dec 2026, PLAN 14.7): words on top, numbers below, and a live preview of what the draft
// would do on the latest market read, before anything is saved.

type Props = {
  rule: CarryRule
  /** The markets the key is locked to, with their symbols. */
  keyMarkets: { id: number; symbol: string }[]
  /** The latest board read: every stock perp with its funding rate. */
  board: StockMarket[]
  /** Fresh specs of the key's markets, for the hard checks (size, leverage cap); null until the first read. */
  specs: MarketSpec[] | null
  limits: Limits
  /** The limits from setup step 5, in plain words. */
  limitsLine: string
  busy: boolean
  onSave: (r: CarryRule) => void
}

export function AgentRulePanel({ rule, keyMarkets, board, specs, limits, limitsLine, busy, onSave }: Props) {
  const [draft, setDraft] = useState<CarryRule>(rule)
  const [words, setWords] = useState('')
  const [understood, setUnderstood] = useState<RuleFromWords | null>(null)
  const symbols = keyMarkets.map((m) => m.symbol)
  const changed = JSON.stringify(draft) !== JSON.stringify(rule)
  const problem = specs ? ruleProblemAcross(draft, specs, limits) : null
  const skips = specs ? skippedMarkets(draft, specs, limits) : []

  // Two scans of at most a few dozen markets per keystroke: cheap, so no memo.
  const mine = scanMarkets(
    draft,
    board.filter((m) => keyMarkets.some((k) => k.id === m.id)),
  )
  const all = scanMarkets(draft, board)

  const setField = (k: keyof CarryRule) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [k]: Number(e.target.value) })
  const setSide = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const { only: _, ...rest } = draft
    setDraft(e.target.value ? { ...rest, only: e.target.value as Side } : rest)
  }
  const readWords = (e: React.FormEvent) => {
    e.preventDefault()
    const r = ruleFromWords(words, keyMarkets, draft)
    setUnderstood(r)
    setDraft(r.rule)
  }

  return (
    <div className="rule-panel">
      <p className="setup-small">Your limits, set in setup step 5: {limitsLine}</p>
      <form className="agent-words" onSubmit={readWords}>
        <label className="setup-field">
          <span>Say it in your own words (English or Indonesian)</span>
          <textarea
            rows={3}
            value={words}
            placeholder="short kalau funding di atas 15% setahun, maksimal $50, stop kalau rugi 5%"
            onChange={(e) => setWords(e.target.value)}
          />
        </label>
        <button type="submit" className="setup-btn" disabled={!words.trim()}>
          Fill the rule from these words
        </button>
        {understood && (
          <p className="agent-words-read">
            {understood.heard.length ? `Understood: ${understood.heard.join(', ')}.` : 'Nothing in these words matched a rule field.'}
            {understood.assumed.length > 0 && ` Kept as before: ${understood.assumed.join(', ')}.`} Check the numbers below.
            {understood.marketNote && ` ${understood.marketNote}`}
          </p>
        )}
      </form>

      <fieldset className="rule-fields">
        <legend className="setup-legend">The numbers</legend>
        <label className="setup-field">
          <span>Side</span>
          <select value={draft.only ?? ''} onChange={setSide}>
            <option value="">Whichever Lighter pays</option>
            <option value="short">Short only</option>
            <option value="long">Long only</option>
          </select>
        </label>
        <NumberField label="Open at, % a year" value={draft.enterAprPct} onChange={setField('enterAprPct')} />
        <NumberField label="Close under, % a year" value={draft.exitAprPct} onChange={setField('exitAprPct')} />
        <NumberField label="Size, $" value={draft.sizeUsd} onChange={setField('sizeUsd')} />
        <NumberField label="Leverage, x" value={draft.leverage} onChange={setField('leverage')} />
        <NumberField label="Stop at a loss of, %" value={draft.stopLossPct} onChange={setField('stopLossPct')} />
      </fieldset>
      <p className="setup-small">
        Markets: the {symbols.length} your key is locked to ({symbols.join(', ')}). To change them, pick markets in setup step 3 and lock a new key.
      </p>

      <div className="rule-preview" aria-live="polite">
        <p className="rule-preview-count num">
          {mine.opening.length} of {mine.rows.length}
        </p>
        <p className="rule-preview-text">
          of your markets would open with this rule right now
          {all.rows.length > 0 && ` (${all.opening.length} of all ${all.rows.length} stock perps)`}.
          {mine.opening[0]?.carryPct != null &&
            mine.opening[0].side &&
            ` First: ${mine.opening[0].symbol}, ${mine.opening[0].side}s collect ${mine.opening[0].carryPct.toFixed(1)}% a year.`}
        </p>
      </div>
      <p className="agent-rule-text">{describeRule(draft, symbols)}</p>
      {problem && <p className="setup-error">{problem}</p>}
      {!problem && skips.length > 0 && (
        <p className="setup-small">
          Skipped with this rule, because of Lighter's limits there: {skips.map((x) => `${x.symbol} (${x.why})`).join(', ')}. The agent uses the next best
          market.
        </p>
      )}

      <div className="setup-row">
        <button type="button" className="setup-btn is-main" disabled={!changed || Boolean(problem) || busy} onClick={() => onSave(draft)}>
          Save rule
        </button>
        {changed && (
          <button type="button" className="setup-link" onClick={() => setDraft(rule)}>
            Undo changes
          </button>
        )}
      </div>
    </div>
  )
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) {
  return (
    <label className="setup-field is-narrow">
      <span>{label}</span>
      <input type="number" inputMode="decimal" step={1} value={Number.isFinite(value) ? value : ''} onChange={onChange} />
    </label>
  )
}
