import type { ReactNode } from 'react'

export type StepState = 'done' | 'now' | 'later'

const STATE_WORD: Record<StepState, string> = { done: 'Done', now: 'Next', later: 'Waiting' }

// One row of the /app setup: number, title, a one-line why, its status word, then the step's own controls.
// A later step stays readable but its controls are hidden until the steps before it are done; `waiting` says what it
// still needs and links to the step that gives it.
export function SetupStep({ n, title, why, state, waiting, children }: { n: number; title: string; why: string; state: StepState; waiting?: ReactNode; children?: ReactNode }) {
  return (
    <li className={`setup-step is-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
      <span className="setup-num">0{n}</span>
      <div className="setup-body">
        <div className="setup-head">
          <h2 className="setup-title">{title}</h2>
          <span className="setup-state">{STATE_WORD[state]}</span>
        </div>
        <p className="setup-why">{why}</p>
        {state === 'later' && waiting && <div className="setup-controls">{waiting}</div>}
        {state !== 'later' && children && <div className="setup-controls">{children}</div>}
      </div>
    </li>
  )
}

/** Progress line and error under a step's buttons. role=status so screen readers hear updates. */
export function StepNote({ note, error }: { note: string | null; error: string | null }) {
  if (!note && !error) return null
  return (
    <div className="setup-note" role="status">
      {error ? <span className="setup-error">{error}</span> : note}
    </div>
  )
}
