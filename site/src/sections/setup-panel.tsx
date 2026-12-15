import { useEffect, useState, type ReactNode } from 'react'
import { SidePanel } from '@/components/side-panel'
import { stepFromHash } from '@/lib/setup-order'

// Setup: the steps as a short list beside the chart, each opening in the side panel (owner's decision, 3 Dec 2026, PLAN
// 14.2; in the terminal since 15 Dec 2026). Under the open step, a button goes on to the next one (owner, 3 Dec 2026:
// after picking markets there was no way on). Each step has an id: /app#rule opens that step, a link to #wallet inside a
// step opens step 01, and picking a step writes its id into the address, so a copied link opens the same step.

export type SetupStepItem = {
  /** The address hash that opens this step, like #rule. */
  id: string
  title: string
  done: boolean
  /** The step's part is filled in, so the user may go on, even before it counts as done (markets count only once locked). Defaults to done. */
  ready?: boolean
  /** What is filled in so far, in a few words, shown in the list. */
  summary?: string
  /** Why the user cannot go on yet, shown beside the disabled button. */
  notReady?: string
  /** The step itself, a SetupStep <li>. */
  node: ReactNode
}

export type Setup = { steps: SetupStepItem[]; open: (id: string) => void }

/** Which step is open in the side panel, kept in the address. `ids` never change while the page is open. */
export function useSetupStep(ids: readonly string[]) {
  const fromHash = () => {
    const i = stepFromHash(window.location.hash, ids)
    return i === null ? null : ids[i]
  }
  const [open, setOpen] = useState<string | null>(fromHash)
  useEffect(() => {
    const onHash = () => {
      const id = fromHash()
      if (id) setOpen(id)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const show = (id: string | null) => {
    setOpen(id)
    // replaceState fires no hashchange, so a later link to the same step still opens it.
    window.history.replaceState(null, '', id ? `#${id}` : window.location.pathname + window.location.search)
  }
  return [open, show] as const
}

/** The first step that is not done, or undefined once all are. */
export const nextStep = (steps: SetupStepItem[]) => steps.find((s) => !s.done)

const stateWord = (s: SetupStepItem) => (s.done ? 'Done' : (s.summary ?? (s.ready ? 'Ready' : 'To do')))

/** The steps beside the chart, before there is an agent. */
export function SetupList({ steps, open }: Setup) {
  const next = nextStep(steps)
  return (
    <section className="term-setup" aria-label="Setup">
      <h2>
        Set up your agent <span className="num">{steps.filter((s) => s.done).length} of {steps.length}</span>
      </h2>
      <ol>
        {steps.map((s, i) => (
          <li key={s.id}>
            <button type="button" className="term-rule-row" aria-current={s === next ? 'step' : undefined} onClick={() => open(s.id)}>
              <span>
                {i + 1}. {s.title}
              </span>
              <span className={s.done ? 'is-up' : undefined}>{stateWord(s)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** The open step, with the others one click away. */
export function SetupPanel({ steps, open, onOpen }: { steps: SetupStepItem[]; open: string | null; onOpen: (id: string | null) => void }) {
  const at = steps.findIndex((s) => s.id === open)
  const step = steps[at]
  const after = steps[at + 1]
  const mayGoOn = step && (step.ready ?? step.done)
  return (
    <SidePanel open={Boolean(step)} title="Setup" wide onClose={() => onOpen(null)}>
      {step && (
        <div className="strip">
          <ol className="strip-steps" aria-label="Setup steps">
            {steps.map((s, i) => (
              <li key={s.id}>
                <button type="button" className={`strip-step is-${s.done ? 'done' : s.ready ? 'ready' : 'later'} ${s === step ? 'is-open' : ''}`} aria-current={s === step ? 'step' : undefined} onClick={() => onOpen(s.id)}>
                  <span className="strip-num num">0{i + 1}</span>
                  <span className="strip-title">{s.title}</span>
                  <span className="strip-state">{s.done ? 'Done' : s.ready ? 'Ready' : 'To do'}</span>
                </button>
              </li>
            ))}
          </ol>
          <ol className="setup strip-open">{step.node}</ol>
          {after && (
            <div className="strip-next">
              <button type="button" className="setup-btn is-main" disabled={!mayGoOn} onClick={() => onOpen(after.id)}>
                Next: {after.title}
              </button>
              {!mayGoOn && step.notReady && <span className="setup-small">{step.notReady}</span>}
            </div>
          )}
          {!after && steps.every((s) => s.done) && (
            <div className="strip-next">
              <button type="button" className="setup-btn is-main" onClick={() => onOpen(null)}>
                Go to your agent
              </button>
            </div>
          )}
        </div>
      )}
    </SidePanel>
  )
}
