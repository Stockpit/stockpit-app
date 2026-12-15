import { useEffect, useState } from 'react'
import type { StockMarket } from '@/data/lighter-markets'
import { describeRule, ruleProblemAcross, skippedMarkets, type CarryRule, type Limits, type MarketSpec, type Side } from '@/lib/agent-rule'
import { closestHint, scanMarkets, sizeThatFits } from '@/lib/market-scan'
import { ruleFromWords, WORDS_EXAMPLE, type RuleFromWords } from '@/lib/rule-from-words'
import { ruleInDollars } from '@/lib/rule-in-dollars'
import { RULE_TEMPLATES, type RuleTemplate } from '@/lib/rule-templates'
import { RuleBacktestPanel } from '@/sections/rule-backtest-panel'

// Edit rule (owner's decision, 3 Dec 2026, PLAN 14.7): words on top, numbers below, and a live preview of what the draft
// would do on the latest market read, before anything is saved. In setup it also holds the limits and saves as the user
// types (owner, 3 Dec 2026: one place to edit, no jumping between steps and panels).

type Props = {
  rule: CarryRule
  /** The markets the key is locked to, with their symbols; before the key exists, the ones picked in setup. */
  keyMarkets: { id: number; symbol: string }[]
  /** False before the key is locked: the markets are only picked, not locked yet. Defaults to true. */
  locked?: boolean
  /** The latest board read: every stock perp with its funding rate. */
  board: StockMarket[]
  /** Fresh specs of the key's markets, for the hard checks (size, leverage cap); null until the first read. */
  specs: MarketSpec[] | null
  limits: Limits
  /** The limits in plain words, shown when they are not edited here. */
  limitsLine: string
  busy: boolean
  /** Saves the rule with the limits (unchanged unless `editLimits`), so one save carries both. */
  onSave: (r: CarryRule, l: Limits) => void
  /** The limits are edited here too and saved with the rule. */
  editLimits?: boolean
  /** Save each valid change as it is typed, with no Save button (setup, before the agent runs). */
  autoSave?: boolean
}

/** Lighter's smallest order is $10, so a smaller largest position could never trade. */
const limitsValid = (l: Limits) => l.maxPositionUsd >= 10 && l.dailyLossPct > 0 && l.dailyLossPct <= 100

export function AgentRulePanel({ rule, keyMarkets, locked = true, board, specs, limits, limitsLine, busy, onSave, editLimits = false, autoSave }: Props) {
  const [draft, setDraft] = useState<CarryRule>(rule)
  const [words, setWords] = useState('')
  const [understood, setUnderstood] = useState<RuleFromWords | null>(null)
  const [template, setTemplate] = useState<string | null>(null)
  const symbols = keyMarkets.map((m) => m.symbol)
  const [draftLimits, setDraftLimits] = useState<Limits>(limits)
  const limitsChanged = editLimits && JSON.stringify(draftLimits) !== JSON.stringify(limits)
  const changed = JSON.stringify(draft) !== JSON.stringify(rule) || limitsChanged
  const problem = !limitsValid(draftLimits)
    ? "Largest position must be at least $10 (Lighter's smallest order), and the day's loss between 1 and 100%."
    : specs
      ? ruleProblemAcross(draft, specs, draftLimits)
      : null
  const skips = specs ? skippedMarkets(draft, specs, draftLimits) : []
  const save = () => onSave(draft, editLimits ? draftLimits : limits)

  // In setup every valid change is kept at once; a draft with a problem waits until it is fixed.
  useEffect(() => {
    if (autoSave && changed && !problem) save()
    // save reads the same draft and limits; running on those two is enough.
  }, [autoSave, draft, draftLimits])

  // Two scans of at most a few dozen markets per keystroke: cheap, so no memo.
  const mine = scanMarkets(
    draft,
    board.filter((m) => keyMarkets.some((k) => k.id === m.id)),
  )
  const all = scanMarkets(draft, board)
  const hint = closestHint(draft, mine, all)
  // A market skipped only because the size is under Lighter's smallest there: the size that fits, at today's price.
  const fitsAt = (id: number) => {
    const m = specs?.find((s) => s.id === id)
    const n = m ? sizeThatFits(draft, draftLimits, m) : null
    return n === null ? '' : `; $${n} or more fits`
  }

  const setField = (k: keyof CarryRule) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [k]: Number(e.target.value) })
  // The profit target is optional: an empty box removes it (0 also means none), so typing "0.5" is not cut short.
  const setTakeProfit = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { takeProfitPct: _, ...rest } = draft
    setDraft(e.target.value === '' ? rest : { ...rest, takeProfitPct: Number(e.target.value) })
  }
  const setSide = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const { only: _, ...rest } = draft
    setDraft(e.target.value ? { ...rest, only: e.target.value as Side } : rest)
  }
  const readWords = (e: React.FormEvent) => {
    e.preventDefault()
    const r = ruleFromWords(words, keyMarkets, draft)
    setUnderstood(r)
    setTemplate(null)
    setDraft(r.rule)
  }
  const pickTemplate = (t: RuleTemplate) => {
    setDraft({ ...t.rule })
    setUnderstood(null)
    setTemplate(t.name)
  }

  return (
    <div className="rule-panel">
      {!editLimits && <p className="setup-small">Your limits: {limitsLine}</p>}
      <div className="rule-templates" role="group" aria-label="Start from a template">
        <p className="setup-legend">Start from a template</p>
        <ul>
          {RULE_TEMPLATES.map((t) => (
            <li key={t.name}>
              <button type="button" className={`rule-template${template === t.name ? ' is-picked' : ''}`} aria-pressed={template === t.name} onClick={() => pickTemplate(t)}>
                <strong>{t.name}</strong>
                <span>{t.why}</span>
              </button>
            </li>
          ))}
        </ul>
        {template && <p className="agent-words-read">Filled from "{template}". Check the numbers below; you can change any of them.</p>}
      </div>

      <form className="agent-words" onSubmit={readWords}>
        <label className="setup-field">
          <span>Say it in your own words</span>
          <textarea rows={3} value={words} placeholder={WORDS_EXAMPLE} onChange={(e) => setWords(e.target.value)} />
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
        <NumberField label="Take profit at a gain of, % (empty: none)" value={draft.takeProfitPct} onChange={setTakeProfit} />
        {editLimits && (
          <>
            <NumberField
              label="Largest position, $"
              value={draftLimits.maxPositionUsd}
              onChange={(e) => setDraftLimits({ ...draftLimits, maxPositionUsd: Number(e.target.value) })}
            />
            <NumberField
              label="No new trades after a day's loss of, %"
              value={draftLimits.dailyLossPct}
              onChange={(e) => setDraftLimits({ ...draftLimits, dailyLossPct: Number(e.target.value) })}
            />
          </>
        )}
      </fieldset>
      {!problem && <p className="setup-small">{ruleInDollars(draft)}</p>}
      <p className="setup-small">
        {locked
          ? `Markets: the ${symbols.length} your key is locked to (${symbols.join(', ')}). To change them, pick markets in the Markets step of setup and lock a new key.`
          : `Markets: the ${symbols.length} you picked in the Markets step (${symbols.join(', ') || 'none yet'}), not locked yet. Change them there.`}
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
        {hint && <p className="rule-preview-hint">{hint}</p>}
      </div>
      <p className="agent-rule-text">{describeRule(draft, symbols)}</p>
      {specs && specs.length > 0 && !problem && <RuleBacktestPanel rule={draft} limits={editLimits ? draftLimits : limits} specs={specs} />}
      {problem && <p className="setup-error">{problem}</p>}
      {!problem && skips.length > 0 && (
        <p className="setup-small">
          Skipped with this rule, because of Lighter's limits there: {skips.map((x) => `${x.symbol} (${x.why}${fitsAt(x.id)})`).join(', ')}. The agent uses the next best
          market.
        </p>
      )}

      {autoSave ? (
        <p className="setup-note" role="status">
          {problem ? 'Not saved until this is fixed.' : 'Saved in this browser as you type.'}
        </p>
      ) : (
        <div className="setup-row">
          <button type="button" className="setup-btn is-main" disabled={!changed || Boolean(problem) || busy} onClick={save}>
            {editLimits ? 'Save rule and limits' : 'Save rule'}
          </button>
          {changed && (
            <button
              type="button"
              className="setup-link"
              onClick={() => {
                setDraft(rule)
                setDraftLimits(limits)
              }}
            >
              Undo changes
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function NumberField({ label, value, onChange }: { label: string; value: number | undefined; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) {
  return (
    <label className="setup-field is-narrow">
      <span>{label}</span>
      <input type="number" inputMode="decimal" step={1} value={value !== undefined && Number.isFinite(value) ? value : ''} onChange={onChange} />
    </label>
  )
}
