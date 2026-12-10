import { motion } from 'motion/react'
import { FadeUp } from '@/components/fade-up'
import { RollText } from '@/components/roll-text'
import { SectionHeading } from '@/components/section-heading'
import { AGENT_ORDERS_PROOF_URL, KEY_LOCK_PROOF_URL, PROOF, TEST_ACCOUNT, WITHDRAW_PROOF } from '@/data/key-lock-proof'
import { EASE_OUT_EXPO } from '@/lib/motion-timing'

const LOCKS: [string, string][] = [
  ['Markets', 'The key trades only the markets you pick, up to 16.'],
  ['Withdraw', "The agent's key can't withdraw or transfer. Only you can, from your wallet."],
  ['Expiry', 'The key stops working after at most 180 days.'],
  ['Our limits', 'Largest position, daily loss cap and a stop button, checked when an order is built and again before it is sent.'],
]

export function KeyLockSection() {
  return (
    <section id="key-lock" className="section bg-paper">
      <div className="wrap">
        <SectionHeading label="Key lock" title="It can open and close positions." accent="Only you can withdraw.">
          Runs on Lighter Robinhood. Your money stays in your own account. The agent trades with a separate key that your
          wallet locks with one signature, to the markets you pick and a date it expires. The exchange refuses any
          withdrawal or transfer from that key, so not even Stockpit can move your money.
        </SectionHeading>
        <a href="https://lighter.xyz" className="mt-8 inline-block" rel="noopener noreferrer" target="_blank">
          <img src="/logos/built-on-lighter.svg" alt="Built on Lighter" width={175} height={48} />
        </a>

        <ul className="big-list">
          {LOCKS.map(([k, v], i) => (
            <motion.li
              key={k}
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

        <FadeUp className="mt-24 grid gap-10 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-5">
            <p className="section-label">
              Mainnet test · 1 Dec 2026
            </p>
            <p className="mt-6 text-[clamp(26px,2.6vw,40px)] font-semibold leading-[1.1] tracking-[-0.03em]">
              We locked a real key to NVDA, then tried to cancel on every market.{' '}
              <span className="font-serif font-normal italic accent-text">The exchange said no.</span>
            </p>
            <p className="mt-6 text-sm leading-relaxed text-muted">
              A withdrawal with the key gets the same refusal: we tried $1 on 9 Dec 2026 and Lighter said 71003. Every
              code and the raw replies are on the{' '}
              <a className="underline underline-offset-4" href="/security">
                security page
              </a>
              . As data:{' '}
              <a className="underline underline-offset-4" href={KEY_LOCK_PROOF_URL}>
                the withdrawal test
              </a>{' '}
              (Lighter's replies word for word),{' '}
              <a className="underline underline-offset-4" href={AGENT_ORDERS_PROOF_URL}>
                the agent's own orders
              </a>{' '}
              (6 filled on 3-4 Dec, each tx hash matched to Lighter) and{' '}
              <a className="underline underline-offset-4" href={`/api/v1/accounts/${TEST_ACCOUNT}/trades`}>
                the trades of our own account #{TEST_ACCOUNT}
              </a>
              , live from Lighter.
            </p>
          </div>
          <div className="lg:col-span-7">
            <ol className="border-t border-line text-[15px]">
              {[...PROOF, WITHDRAW_PROOF[1]].map(([step, result, ok]) => (
                <li key={step} className="flex items-baseline justify-between gap-6 border-b border-line py-4">
                  <span>{step}</span>
                  <span className={`shrink-0 font-mono text-[12px] uppercase tracking-[0.08em] ${ok ? 'text-muted' : 'font-semibold text-accent-deep'}`}>
                    {result}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </FadeUp>
      </div>
    </section>
  )
}
