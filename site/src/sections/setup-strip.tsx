import { useEffect, useRef, useState, type ReactNode } from 'react'
import { stepFromHash } from '@/lib/setup-order'

// Setup as one strip across the top (owner's decision, 3 Dec 2026, PLAN 14.2): five numbered steps in a row, only one
// open below it (the next one to do, or the one the user picks). Under the open step, a button goes on to the next one
// (owner, 3 Dec 2026: after picking markets there was no way on). Once all are done it folds into one line.
// Each step has an id: /app#rule opens that step and scrolls to the strip, a link to #wallet inside a step opens step 01,
// and picking a step writes its id into the address, so a copied link opens the same step (10 Dec 2026).

export type StripStep = {
  /** The address hash that opens this step, like #rule. */
  id: string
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
  const ids = steps.map((s) => s.id)
  const fromHash = () => (typeof window === 'undefined' ? null : stepFromHash(window.location.hash, ids))
  const [picked, setPicked] = useState<number | null>(fromHash)
  const top = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (fromHash() !== null) top.current?.scrollIntoView({ block: 'start' })
    const onHash = () => {
      const i = fromHash()
      if (i === null) return
      setPicked(i)
      top.current?.scrollIntoView({ block: 'start' })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
    // Once per page: the step ids never change while it is open.
  }, [])

  const pick = (i: number) => {
    setPicked(i)
    // replaceState fires no hashchange, so a later link to the same step still opens it.
    window.history.replaceState(null, '', `#${ids[i]}`)
  }
  const open = picked ?? (allDone ? 0 : next)
  const done = steps.filter((s) => s.done).length

  const strip = (
    <div className="strip" ref={top}>
      <ol className="strip-steps" aria-label="Setup steps">
        {steps.map((s, i) => {
          // Done once it counts (markets and rule only count when the key locks them); Ready when its part is filled in.
          const ready = !s.done && Boolean(s.ready)
          const state = s.done ? 'done' : ready ? 'ready' : i === next ? 'now' : 'later'
          return (
            <li key={s.title}>
              <button type="button" className={`strip-step is-${state} ${i === open ? 'is-open' : ''}`} aria-expanded={i === open} onClick={() => pick(i)}>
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
          <button type="button" className="setup-btn is-main" disabled={!(steps[open].ready ?? steps[open].done)} onClick={() => pick(open + 1)}>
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
