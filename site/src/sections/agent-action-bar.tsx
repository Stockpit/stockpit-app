import type { ReactNode } from 'react'

// The action bar (owner's decision, 3 Dec 2026, PLAN 14.1, 14.7, 14.8): stuck to the top on wide screens and to the
// bottom on phones, so the agent's state, what it proposes now and the one button that matters are always in reach.
// Under it, two quiet lines that change rarely: the rule and the mode, each with its own link (owner's decision, 3 Dec
// 2026: the mode is a line like the rule, not a switch in the top row).

type Line = { text: string; action?: { label: string; onClick: () => void } }

type Props = {
  /** The agent's state with its mode, e.g. "Running · Ask first". */
  status: string
  tone: 'idle' | 'live' | 'stopped'
  /** What the agent proposes or why it holds, in one short line. */
  now: ReactNode
  /** The buttons for "now": Review, Stop, Start again. */
  actions?: ReactNode
  /** A short extra beside the status, e.g. whether Telegram follows the server agent. */
  aside?: ReactNode
  /** The rule in one line, and Edit rule. */
  rule: Line
  /** What the mode means in one line, and Change. */
  mode: Line
}

export function AgentActionBar({ status, tone, now, actions, aside, rule, mode }: Props) {
  return (
    <div className={`action-bar is-${tone}`} role="region" aria-label="Agent">
      <div className="action-bar-row">
        <p className="action-status" role="status">
          {status}
          {aside}
        </p>
        <p className="action-now" aria-live="polite">
          {now}
        </p>
        {actions && <div className="action-buttons">{actions}</div>}
      </div>
      <dl className="action-lines">
        <BarLine label="Rule" line={rule} />
        <BarLine label="Mode" line={mode} />
      </dl>
    </div>
  )
}

function BarLine({ label, line }: { label: string; line: Line }) {
  return (
    <div className="action-line">
      <dt className="action-line-label">{label}</dt>
      <dd className="action-line-text">{line.text}</dd>
      {line.action && (
        <dd className="action-line-act">
          <button type="button" className="setup-link" onClick={line.action.onClick}>
            {line.action.label}
          </button>
        </dd>
      )}
    </div>
  )
}
