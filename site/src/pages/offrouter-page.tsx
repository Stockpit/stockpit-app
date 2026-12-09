import { MotionConfig } from 'motion/react'
import { CustomCursor } from '@/components/custom-cursor'
import { AgentPulse, AgentRuns, BuiltOnRow, judgeText } from '@/components/offrouter-proof'
import { SectionLabel } from '@/components/section-label'
import { SplitTextReveal } from '@/components/split-text-reveal'
import { OFFROUTER_AGENT_URL, OFFROUTER_PUBLIC_URL, useOffRouterAgent } from '@/data/offrouter-agent'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

const ON_LIGHTER: [string, string][] = [
  ['Your account and your USDG', 'Deposited to Lighter from your own wallet. Stockpit never holds it.'],
  ['Every order', 'Signed by your wallet in Ask first, or by the locked key in Run on its own, and sent to Lighter.'],
  ['The key lock', 'Lighter refuses any withdrawal or transfer from the agent key (71003). See the security page.'],
]
const ON_OFFROUTER: [string, string][] = [
  ['The market agent', 'Every four hours it reads every stock perp on Lighter and writes a short summary.'],
  ['The AI notes on the home page', 'Each one written by the model links the receipt the enclave signed for it. When none can be made, code writes a plain note and says so.'],
]

/** A ticked list of what lives where, in the security page's style. */
function CheckList({ items }: { items: [string, string][] }) {
  return (
    <ul className="sec-list">
      {items.map(([what, note]) => (
        <li key={what}>
          <span className="sec-mark is-ok" aria-hidden>
            ✓
          </span>
          <strong>{what}</strong>
          <span className="text-muted">{note}</span>
        </li>
      ))}
    </ul>
  )
}

// /offrouter: which part of Stockpit runs where, and how anyone can check the part that runs on OffRouter.
export function OffRouterPage() {
  const { agent, readAt, error } = useOffRouterAgent()
  const steps: [string, string][] = [
    ['Sealed', 'The agent runs inside a hardware enclave on OffRouter. Its instructions and its wallet key stay inside attested hardware, so neither we nor OffRouter read its prompts.'],
    [agent?.judge ? `Judged ${agent.judge.score}/100` : 'Judged', judgeText(agent)],
    [agent ? `Alive: ${agent.goodRuns} good runs` : 'Alive', 'It works on a schedule and pays for every run from its own wallet on Robinhood Chain. Failed runs stay on the list, with their reason.'],
    ['Receipted', 'Each model call gets a receipt signed in the enclave: hashes and a signature, never what was asked or answered. The receipt links below open OffRouter\'s check of that signature in your browser.'],
    ['Reads only', `Its one tool reads web pages${agent?.tools.length ? ` (${agent.tools.join(', ')})` : ''}. It has no Lighter key and cannot send, change or cancel an order.`],
  ]

  return (
    <MotionConfig reducedMotion="user">
      <CustomCursor />
      <SiteHeader home={false} />
      <main className="wrap app-main sec-main">
        <div className="section-head">
          <SectionLabel>OffRouter</SectionLabel>
          <h1 className="display" aria-label="Trades on Lighter. AI on OffRouter.">
            <SplitTextReveal text="Trades on Lighter." onMount />
            <SplitTextReveal text="AI on OffRouter." onMount className="is-serif" unitClassName="accent-text" delay={0.18} />
          </h1>
          <p className="lead">
            Stockpit is built on Lighter: your money and your orders live there. Its AI runs on OffRouter, the private AI
            layer for Robinhood Chain, where it is sealed, judged and receipted.
          </p>
          <BuiltOnRow />
          <AgentPulse agent={agent} readAt={readAt} error={error} />
        </div>

        <section className="sec-block" aria-labelledby="or-lighter">
          <h2 id="or-lighter" className="setup-title">On Lighter</h2>
          <CheckList items={ON_LIGHTER} />
        </section>

        <section className="sec-block" aria-labelledby="or-offrouter">
          <h2 id="or-offrouter" className="setup-title">On OffRouter</h2>
          <CheckList items={ON_OFFROUTER} />
        </section>

        <section className="sec-block" aria-labelledby="or-steps">
          <h2 id="or-steps" className="setup-title">Step by step</h2>
          <ol className="sec-list">
            {steps.map(([what, note], i) => (
              <li key={i}>
                <span className="sec-mark is-ok" aria-hidden>
                  {i + 1}
                </span>
                <strong>{what}</strong>
                <span className="text-muted">{note}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="sec-block" aria-labelledby="or-agent">
          <h2 id="or-agent" className="setup-title">The agent</h2>
          <dl className="setup-facts">
            <div>
              <dt>Status</dt>
              <dd>{agent?.status ?? 'no data yet'}</dd>
            </div>
            <div>
              <dt>Model</dt>
              <dd>{agent?.model || 'no data yet'}</dd>
            </div>
            <div>
              <dt>Good runs</dt>
              <dd className="num">{agent ? `${agent.goodRuns} (${agent.failedRuns} failed)` : 'no data yet'}</dd>
            </div>
            <div>
              <dt>Its wallet</dt>
              <dd className="num">
                {agent?.wallet ? (
                  <a className="underline underline-offset-4" href={`https://robinhoodchain.blockscout.com/address/${agent.wallet}`} target="_blank" rel="noopener noreferrer">
                    {agent.wallet.slice(0, 6)}…{agent.wallet.slice(-4)}
                  </a>
                ) : (
                  'no data yet'
                )}
              </dd>
            </div>
          </dl>
        </section>

        <section className="sec-block" aria-labelledby="or-runs">
          <h2 id="or-runs" className="setup-title">Every run</h2>
          <p className="setup-why">
            The latest 12, newest first, as OffRouter lists them: its scheduled reads, our test tasks and the judge's tasks.
          </p>
          <AgentRuns runs={agent ? agent.runs.slice(0, 12) : null} />
        </section>

        <section className="sec-block" aria-labelledby="or-check">
          <h2 id="or-check" className="setup-title">Check it yourself</h2>
          <p className="setup-why">
            <a className="underline underline-offset-4" href={OFFROUTER_AGENT_URL} target="_blank" rel="noopener noreferrer">
              Its page on OffRouter
            </a>
            , the{' '}
            <a className="underline underline-offset-4" href={OFFROUTER_PUBLIC_URL} target="_blank" rel="noopener noreferrer">
              raw public read
            </a>{' '}
            this page shows, and{' '}
            <a className="underline underline-offset-4" href="https://offrouter.org/proof" target="_blank" rel="noopener noreferrer">
              OffRouter's receipt check
            </a>
            .
          </p>
        </section>
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
