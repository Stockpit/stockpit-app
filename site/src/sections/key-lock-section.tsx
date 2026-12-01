import { motion } from 'motion/react'
import { FadeUp } from '@/components/fade-up'
import { RollText } from '@/components/roll-text'
import { SectionHeading } from '@/components/section-heading'
import { useLighterAccount } from '@/data/use-lighter-account'
import { clock } from '@/lib/format-number'
import { EASE_OUT_EXPO } from '@/lib/motion-timing'

const LOCKS: [string, string][] = [
  ['Markets', 'The key trades only the markets you pick, up to 16.'],
  ['Withdraw', 'Withdrawals and transfers are refused by Lighter with error 71003.'],
  ['Expiry', 'The key stops working after at most 180 days.'],
  ['Our limits', 'Largest position, daily loss cap and a stop button, checked when an order is built and again before it is sent.'],
]

// Our own $2 mainnet test on 1 Dec 2026. Real transactions, accepted or refused by Lighter.
const TEST_ACCOUNT = 56922
const PROOF: [string, string, boolean][] = [
  ['Deposit 2 USDG', 'Done', true],
  ['Register agent key #4', 'Accepted', true],
  ['Lock key to NVDA for 7 days', 'Accepted', true],
  ['Set NVDA leverage to 10x', 'Accepted', true],
  ['Post-only buy NVDA 0.0854 at $123.09', 'Accepted', true],
  ['Cancel orders on every market', 'Refused · 71003', false],
  ['Cancel orders on NVDA', 'Accepted', true],
]

export function KeyLockSection() {
  const acct = useLighterAccount(TEST_ACCOUNT)
  return (
    <section id="key-lock" className="section bg-paper">
      <div className="wrap">
        <SectionHeading label="Key lock" title="It can trade." accent="It can't withdraw.">
          Stockpit never touches your wallet. It trades with a separate Lighter API key, and you lock that key with one
          signature from your wallet: the markets it may trade and the day it expires. No one holding the key can lift the
          lock.
        </SectionHeading>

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
              <span aria-hidden>(</span>Mainnet test · 1 Dec 2026<span aria-hidden>)</span>
            </p>
            <p className="mt-6 text-[clamp(26px,2.6vw,40px)] font-semibold leading-[1.1] tracking-[-0.03em]">
              We locked a real key to NVDA, then tried to cancel on every market.{' '}
              <span className="font-serif font-normal italic accent-text">Lighter said no.</span>
            </p>
            <p className="mt-6 text-sm leading-relaxed text-muted">
              A withdrawal or transfer with the key gets the same refusal. Lighter account #{TEST_ACCOUNT}.
            </p>
          </div>
          <div className="lg:col-span-7">
            <ol className="border-t border-line text-[15px]">
              {PROOF.map(([step, result, ok]) => (
                <li key={step} className="flex items-baseline justify-between gap-6 border-b border-line py-4">
                  <span>{step}</span>
                  <span className={`shrink-0 font-mono text-[12px] uppercase tracking-[0.08em] ${ok ? 'text-muted' : 'font-semibold text-accent-deep'}`}>
                    {result}
                  </span>
                </li>
              ))}
            </ol>
            <div className="mt-4 font-mono text-[12px] text-muted">
              {acct.status === 'ready' ? (
                <p className="num leading-relaxed">
                  <span className="uppercase tracking-[0.16em] text-accent-deep">Live now</span>
                  <span className="ml-3 text-ink">
                    {acct.account.collateralUsdg.toFixed(2)} USDG collateral · {acct.account.openOrders} open orders ·{' '}
                    {acct.account.openPositions} positions
                  </span>
                  <span className="ml-3">read at {clock(acct.account.readAt)}</span>
                </p>
              ) : (
                <p>{acct.status === 'loading' ? 'Reading the account from Lighter…' : 'Lighter could not be reached just now.'}</p>
              )}
            </div>
          </div>
        </FadeUp>
      </div>
    </section>
  )
}
