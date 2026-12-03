import { useState, type ReactNode } from 'react'

// Setup as one strip across the top (owner's decision, 3 Dec 2026, PLAN 14.2): five numbered steps in a row, only one
// open below it (the next one to do, or the one the user picks). Once all are done it folds into one line.

export type StripStep = { title: string; done: boolean; /** The step itself, a SetupStep <li>. */ node: ReactNode }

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
          const state = s.done ? 'done' : i === next ? 'now' : 'later'
          return (
            <li key={s.title}>
              <button type="button" className={`strip-step is-${state} ${i === open ? 'is-open' : ''}`} aria-expanded={i === open} onClick={() => setPicked(i)}>
                <span className="strip-num num">0{i + 1}</span>
                <span className="strip-title">{s.title}</span>
                <span className="strip-state">{s.done ? 'Done' : i === next ? 'Next' : 'Waiting'}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <ol className="setup strip-open">{steps[open].node}</ol>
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
        <span className="console-setup-title">Setup</span>
        <span className="console-setup-count num">
          {done} of {steps.length}
        </span>
      </p>
      {strip}
    </section>
  )
}
