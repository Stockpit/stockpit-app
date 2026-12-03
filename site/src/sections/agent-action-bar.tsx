import type { ReactNode } from 'react'

// The action bar (owner's decision, 3 Dec 2026, PLAN 14.1, 14.7, 14.8): stuck to the top on wide screens and to the
// bottom on phones, so the agent's state, what it proposes now and the one button that matters are always in reach.

export type BarMode = 'ask' | 'server'

type Props = {
  status: string
  tone: 'idle' | 'live' | 'stopped'
  /** The mode now, or null before setup is done (the switch is shown but off). */
  mode: BarMode | null
  onMode: (m: BarMode) => void
  /** What the agent proposes or why it holds, in one short line. */
  now: ReactNode
  /** The buttons for "now": Review, Stop, Start again. */
  actions?: ReactNode
  /** A short extra beside the status, e.g. whether Telegram follows the server agent. */
  aside?: ReactNode
  /** The rule in one line, and the button that opens the editor. */
  rule: string
  onEditRule?: () => void
}

export function AgentActionBar({ status, tone, mode, onMode, now, actions, aside, rule, onEditRule }: Props) {
  return (
    <div className={`action-bar is-${tone}`} role="region" aria-label="Agent">
      <div className="action-bar-row">
        <p className="action-status" role="status">
          {status}
          {aside}
        </p>
        <div className="mode-switch" role="group" aria-label="Mode">
          {(['ask', 'server'] as const).map((m) => (
            <button key={m} type="button" className={mode === m ? 'is-on' : ''} aria-pressed={mode === m} disabled={mode === null} onClick={() => onMode(m)}>
              {m === 'ask' ? 'Ask first' : 'Run on its own'}
            </button>
          ))}
        </div>
        <p className="action-now" aria-live="polite">
          {now}
        </p>
        {actions && <div className="action-buttons">{actions}</div>}
      </div>
      <div className="action-bar-rule">
        <p className="action-rule-text">
          <span className="action-rule-label">Rule</span> {rule}
        </p>
        {onEditRule && (
          <button type="button" className="setup-link" onClick={onEditRule}>
            Edit rule
          </button>
        )}
      </div>
    </div>
  )
}
