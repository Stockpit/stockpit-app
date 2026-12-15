import { useState } from 'react'
import { presetChoices, presetValue, rulePresets, withPreset } from '@/data/rule-presets'
import type { CarryRule } from '@/lib/agent-rule'
import { ruleChanges } from '@/lib/rule-changes'
import { ruleInDollars } from '@/lib/rule-in-dollars'

type Props = {
  /** The rule on our server, and the one being changed here. */
  rule: CarryRule
  draft: CarryRule
  onDraft: (r: CarryRule) => void
  /** Why the draft cannot be saved, or null. */
  problem: string | null
  busy: boolean
  onSave: () => void
  /** Opens the full editor: words, templates, close level, limits, the 30-day test on any of its markets. */
  onEdit: () => void
}

/** The rule as a few lines: a click on one opens its choices, and Save rule shows once something changed. */
export function AgentRuleRows({ rule, draft, onDraft, problem, busy, onSave, onEdit }: Props) {
  const [open, setOpen] = useState<string | null>(null)
  const changes = ruleChanges(rule, draft)
  return (
    <div className="term-rule">
      {rulePresets.map((p) => {
        const now = presetValue(draft, p.field)
        const isOpen = open === p.field
        return (
          <div key={p.field}>
            <button type="button" className="term-rule-row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.field)}>
              <span>{p.label}</span>
              <span className="num">{p.text(now)}</span>
            </button>
            {isOpen && (
              <div className="term-choices num" role="group" aria-label={p.label}>
                {presetChoices(p, now).map((v) => (
                  <button key={String(v)} type="button" aria-pressed={v === now} onClick={() => onDraft(withPreset(draft, p.field, v))}>
                    {p.text(v)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
      {changes.length > 0 && (
        <>
          <p className="is-change">Not saved yet: {changes.join(', ')}.</p>
          <p className={problem ? 'is-down' : undefined}>{problem ?? ruleInDollars(draft)}</p>
          <div className="term-pair">
            <button type="button" className="term-go" disabled={busy || problem !== null} onClick={onSave}>
              Save rule
            </button>
            <button type="button" className="term-btn" onClick={() => onDraft(rule)}>
              Undo
            </button>
          </div>
        </>
      )}
      <button type="button" className="term-link" onClick={onEdit}>
        Edit the whole rule
      </button>
    </div>
  )
}
