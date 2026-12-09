import { motion } from 'motion/react'
import { AgentPulse, AgentRuns, BuiltOnRow, judgeText } from '@/components/offrouter-proof'
import { RollText } from '@/components/roll-text'
import { SectionHeading } from '@/components/section-heading'
import { OFFROUTER_AGENT_URL, OFFROUTER_ATTESTATION_URL, OFFROUTER_PUBLIC_URL, useOffRouterAgent } from '@/data/offrouter-agent'
import { EASE_OUT_EXPO } from '@/lib/motion-timing'

// Stockpit is built on Lighter: money and orders live there. Its AI runs on OffRouter, sealed in an enclave, judged and
// receipted. This section says which is which and shows the agent's standing live from OffRouter's public read.
export function OffRouterSection() {
  const { agent, readAt, error } = useOffRouterAgent()
  const rows: [string, string][] = [
    ['Sealed', 'It runs inside a hardware enclave on OffRouter. Its instructions and its wallet key stay inside attested hardware.'],
    [agent?.judge ? `Judged ${agent.judge.score}/100` : 'Judged', judgeText(agent)],
    [
      agent ? `${agent.goodRuns} good runs` : 'Alive',
      `Every four hours it reads every stock perp on Lighter and writes a short summary, paid from its own wallet.${agent ? ` ${agent.failedRuns} runs failed, shown with their reason.` : ''}`,
    ],
  ]

  return (
    <section id="offrouter" className="section bg-paper">
      <div className="wrap">
        <SectionHeading label="AI on OffRouter" title="Trades on Lighter." accent="AI on OffRouter.">
          Your money and every order stay on Lighter. Stockpit's market agent runs on OffRouter, the private AI layer for
          Robinhood Chain. It reads the market and writes about it. It never holds your key and never sends an order.
        </SectionHeading>
        <BuiltOnRow />
        <AgentPulse agent={agent} readAt={readAt} error={error} />

        <ul className="big-list mt-10">
          {rows.map(([k, v], i) => (
            <motion.li
              key={i}
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-10% 0px' }}
              transition={{ duration: 1, ease: EASE_OUT_EXPO, delay: i * 0.08 }}
            >
              <div className="big-row roll-host">
                <span className="big-row-num">0{i + 1}</span>
                <span className="big-row-title">
                  <RollText text={k} />
                </span>
                <span className="big-row-meta">{v}</span>
              </div>
            </motion.li>
          ))}
        </ul>

        <div className="mt-16 grid gap-4">
          <p className="section-label">Latest runs, live from OffRouter</p>
          <AgentRuns runs={agent ? agent.runs.slice(0, 4) : null} />
        </div>

        <div className="mt-10 flex flex-wrap items-center gap-6">
          <a href="/docs#docs-built" className="pill-btn">
            How it works, step by step →
          </a>
          <a href={OFFROUTER_AGENT_URL} className="underline underline-offset-4" target="_blank" rel="noopener noreferrer">
            Its page on OffRouter ↗
          </a>
          <a href={OFFROUTER_PUBLIC_URL} className="underline underline-offset-4" target="_blank" rel="noopener noreferrer">
            Its runs and score as data ↗
          </a>
          <a href={OFFROUTER_ATTESTATION_URL} className="underline underline-offset-4" target="_blank" rel="noopener noreferrer">
            OffRouter's enclave attestation (Intel TDX quote) as data ↗
          </a>
        </div>
      </div>
    </section>
  )
}
