import { useState, type ReactNode } from 'react'

// Setup as one strip across the top (owner's decision, 3 Dec 2026, PLAN 14.2): five numbered steps in a row, only one
// open below it (the next one to do, or the one the user picks). Under the open step, a button goes on to the next one
// (owner, 3 Dec 2026: after picking markets there was no way on). Once all are done it folds into one line.

export type StripStep = {
  title: string
  done: boolean
  /** The step's part is filled in, so the user may go on, even before it counts as done (markets count only once locked). Defaults to done. */
  ready?: boolean
  /** Why the user cannot go on yet, shown beside the disabled button. */
  notReady?: string
  /** The step itself, a SetupStep <li>. */
  node: ReactNode
}

export function SetupStrip({ steps }: { steps: StripStep[] }) {
  const next = steps.findIndex((s) => !s.done)
  const allDone = next === -1
  const [picked, setPicked] = useState<number | null>(null)
  const open = picked ?? (allDone ? 0 : next)
  const done = steps.filter((s) => s.done).length

  const strip = (
    <div className="strip">
      <ol className="strip-steps" aria-label="Setup steps">
        {steps.map((s, i) => {
          // Done once it counts (markets and rule only count when the key locks them); Ready when its part is filled in.
          const ready = !s.done && Boolean(s.ready)
          const state = s.done ? 'done' : ready ? 'ready' : i === next ? 'now' : 'later'
          return (
            <li key={s.title}>
              <button type="button" className={`strip-step is-${state} ${i === open ? 'is-open' : ''}`} aria-expanded={i === open} onClick={() => setPicked(i)}>
                <span className="strip-num num">0{i + 1}</span>
                <span className="strip-title">{s.title}</span>
                <span className="strip-state">{s.done ? 'Done' : ready ? 'Ready' : 'To do'}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <ol className="setup strip-open">{steps[open].node}</ol>
      {open < steps.length - 1 && (
        <div className="strip-next">
          <button type="button" className="setup-btn is-main" disabled={!(steps[open].ready ?? steps[open].done)} onClick={() => setPicked(open + 1)}>
            Next: {steps[open + 1].title}
          </button>
          {!(steps[open].ready ?? steps[open].done) && steps[open].notReady && <span className="setup-small">{steps[open].notReady}</span>}
        </div>
      )}
    </div>
  )

  if (allDone)
    return (
      <details className="strip-done">
        <summary>
          <span className="console-setup-title">Setup done</span>
          <span className="console-setup-count">Change it</span>
        </summary>
        {strip}
      </details>
    )

  return (
    <section className="strip-wrap" aria-label="Setup">
      <p className="console-setup-head">
        <span className="console-setup-title">Setup · no agent on this account yet</span>
        <span className="console-setup-count num">
          {done} of {steps.length}
        </span>
      </p>
      {strip}
    </section>
  )
}
