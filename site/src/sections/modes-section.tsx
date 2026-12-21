import { motion } from 'motion/react'
import { SectionHeading } from '@/components/section-heading'
import { EASE_OUT_EXPO } from '@/lib/motion-timing'

const MODES = [
  {
    name: 'Ask first',
    tag: '01 · Default',
    steps: [
      'The agent spots a setup that matches your rule.',
      'You get the order with its reason on the page, while it is open.',
      'You press Approve. Your browser signs it and sends it. Our server then closes it at your exits, page closed or not.',
    ],
    signer: 'Your browser to open, our server to close',
  },
  {
    name: 'Autopilot',
    tag: '02 · Wallets with 1M $STOCKPIT',
    steps: [
      'The agent watches your markets day and night, weekends too.',
      'When your rule fires, it signs and sends the order inside your limits.',
      'You get the receipt. One button stops it.',
    ],
    signer: 'Our server, inside your limits',
  },
]

// Two huge rows. On hover a tinted fill sweeps up behind the row and the title slides in.
export function ModesSection() {
  return (
    <section id="modes" className="section bg-paper">
      <div className="wrap">
        <SectionHeading label="Two modes" title="Approve each trade," accent="or let it run.">
          Both modes use the same rules and the same limits. The only difference is who opens a trade. Our server
          closes it at your exits in both, with a sealed copy of the agent key, and that key can't withdraw.
        </SectionHeading>
        <ol>
          {MODES.map((m, i) => (
            <motion.li
              key={m.name}
              className="mode"
              initial={{ opacity: 0, y: 60 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-10% 0px' }}
              transition={{ duration: 1, ease: EASE_OUT_EXPO, delay: i * 0.1 }}
            >
              <div>
                <p className="mode-tag">{m.tag}</p>
                <h3 className="mode-title mt-4">{m.name}</h3>
              </div>
              <div className="grid gap-6">
                <ul className="mode-steps">
                  {m.steps.map((s, j) => (
                    <li key={s}>
                      <span>0{j + 1}</span>
                      {s}
                    </li>
                  ))}
                </ul>
                <p className="mode-key">
                  SIGNED BY <b className="ml-2">{m.signer}</b>
                </p>
              </div>
            </motion.li>
          ))}
        </ol>
      </div>
    </section>
  )
}
